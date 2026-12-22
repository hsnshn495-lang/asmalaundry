(function () {
  "use strict";

  const DATA = window.ASMA_DATA;
  const SUPABASE_CFG = window.ASMA_SUPABASE_CONFIG || {};

  const LOCAL_KEYS = {
    SESSION: "asma_admin_session_v1",
    ORDERS: "asma_laundry_orders_v1",
    SERVICES: "asma_admin_services_v1",
    PROMOS: "asma_admin_promos_v1",
    SETTINGS: "asma_admin_settings_v1",
    EXPENSES: "asma_admin_expenses_v1",
    STAFF: "asma_admin_staff_v1",
    LOYALTY: "asma_admin_crm_v1",
    COUNTER: "asma_laundry_receipt_seq_v1"
  };

  let supabaseClient = null;
  let supabaseReady = false;
  let migrationNeeded = false;
  let currentUser = null;

  let state = {
    orders: [],
    services: [],
    promos: [],
    settings: { ...DATA.defaultSiteSettings },
    customers: [],
    staff: [],
    expenses: []
  };

  const modalRefs = {};

  // ---------- Pure JS SHA-256 Fallback (works on file:// and https://) ----------
  function sha256Pure(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const lengthProperty = "length";
    let i, j;
    let result = "";
    const words = [];
    const asciiBitLength = ascii[lengthProperty] * 8;
    let hash = (sha256Pure.h = sha256Pure.h || []);
    const k = (sha256Pure.k = sha256Pure.k || []);
    let primeCounter = k[lengthProperty];
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii[lengthProperty] % 64) - 56) ascii += "\x00";
    for (i = 0; i < ascii[lengthProperty]; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return "";
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;
    for (j = 0; j < words[lengthProperty]; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15],
          w2 = w[i - 2];
        const a = hash[0],
          e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? 0 : "") + b.toString(16);
      }
    }
    return result;
  }

  async function hashPassword(plainText) {
    const utf8 = unescape(encodeURIComponent(String(plainText || "")));
    if (window.crypto && window.crypto.subtle) {
      try {
        const buf = new TextEncoder().encode(String(plainText || ""));
        const digest = await window.crypto.subtle.digest("SHA-256", buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch (_) {
        // Fallback below
      }
    }
    return sha256Pure(utf8);
  }

  // ---------- Formatters & Helpers ----------
  function formatIDR(amount) {
    return "Rp " + Number(amount || 0).toLocaleString("id-ID");
  }

  function normalizePhone(phone) {
    return String(phone || "").replace(/\D/g, "");
  }

  function toWaUrl(phone, text) {
    let digits = normalizePhone(phone);
    if (digits.startsWith("0")) digits = "62" + digits.slice(1);
    const msg = text ? `?text=${encodeURIComponent(text)}` : "";
    return `https://wa.me/${digits}${msg}`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getOrderDateIso(order) {
    if (order.pickupDate) return String(order.pickupDate).slice(0, 10);
    if (order.createdAtRaw) return String(order.createdAtRaw).slice(0, 10);
    const now = new Date();
    return now.toISOString().slice(0, 10);
  }

  function getStatusMeta(idx) {
    const steps = DATA.trackingSteps || [];
    return steps[idx] || steps[0] || { key: 0, label: "Diterima" };
  }

  function getStatusBadgeClass(idx) {
    if (idx === 0) return "bg-secondary-subtle text-secondary-emphasis";
    if (idx === 1 || idx === 2 || idx === 3) return "bg-warning-subtle text-warning-emphasis";
    if (idx === 4) return "bg-info-subtle text-primary-emphasis";
    return "bg-success-subtle text-success-emphasis";
  }

  function readLocalJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // ignore
    }
    return fallback;
  }

  function writeLocalJson(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  // ---------- Supabase Init ----------
  async function initSupabase() {
    const url = String(SUPABASE_CFG.url || "").trim();
    const anonKey = String(SUPABASE_CFG.anonKey || "").trim();
    const loginHint = document.getElementById("loginDbHint");
    const adminBadge = document.getElementById("adminDbBadge");

    if (!url || !anonKey || !window.supabase) {
      supabaseReady = false;
      if (loginHint) loginHint.textContent = "Mode Lokal (konfigurasi Supabase belum diisi)";
      if (adminBadge) {
        adminBadge.className = "badge bg-secondary-subtle text-secondary-emphasis rounded-pill px-3 py-2 d-none d-sm-inline-block";
        adminBadge.innerHTML = '<i class="bi bi-hdd me-1"></i>Mode Lokal';
      }
      return false;
    }

    try {
      supabaseClient = window.supabase.createClient(url, anonKey);
      const { error } = await supabaseClient.from("orders").select("receipt_code", { head: true, count: "exact" });
      if (error) throw error;

      supabaseReady = true;
      if (loginHint) loginHint.innerHTML = '<span class="text-success fw-semibold"><i class="bi bi-cloud-check-fill me-1"></i>Terhubung ke Supabase</span>';
      if (adminBadge) {
        adminBadge.className = "badge bg-success-subtle text-success-emphasis rounded-pill px-3 py-2 d-none d-sm-inline-block";
        adminBadge.innerHTML = '<i class="bi bi-cloud-check-fill me-1"></i>Supabase Aktif';
      }
      return true;
    } catch (err) {
      supabaseReady = false;
      if (loginHint) loginHint.innerHTML = `<span class="text-warning">Koneksi Supabase gagal (${escapeHtml(err.message)}) — Mode Lokal aktif</span>`;
      if (adminBadge) {
        adminBadge.className = "badge bg-warning-subtle text-warning-emphasis rounded-pill px-3 py-2 d-none d-sm-inline-block";
        adminBadge.innerHTML = '<i class="bi bi-exclamation-triangle-fill me-1"></i>Mode Lokal';
      }
      return false;
    }
  }

  // ---------- Seed Local Defaults if needed ----------
  function ensureLocalSeeds() {
    if (!localStorage.getItem(LOCAL_KEYS.ORDERS)) {
      writeLocalJson(LOCAL_KEYS.ORDERS, DATA.seedOrders);
    }
    if (!localStorage.getItem(LOCAL_KEYS.SERVICES)) {
      const list = Object.values(DATA.services).map((s, idx) => ({
        id: s.id,
        category: s.category,
        name: s.label,
        shortName: s.shortLabel,
        price: s.price,
        unit: s.unit,
        minQty: s.minQty,
        duration: s.duration,
        prepaidRequired: s.prepaidRequired,
        isActive: true,
        sortOrder: idx + 1
      }));
      writeLocalJson(LOCAL_KEYS.SERVICES, list);
    }
    if (!localStorage.getItem(LOCAL_KEYS.PROMOS)) {
      writeLocalJson(LOCAL_KEYS.PROMOS, Object.values(DATA.promoCodes));
    }
    if (!localStorage.getItem(LOCAL_KEYS.SETTINGS)) {
      writeLocalJson(LOCAL_KEYS.SETTINGS, DATA.defaultSiteSettings);
    }
    if (!localStorage.getItem(LOCAL_KEYS.STAFF)) {
      writeLocalJson(LOCAL_KEYS.STAFF, DATA.defaultStaffAccounts);
    }
    if (!localStorage.getItem(LOCAL_KEYS.EXPENSES)) {
      const today = new Date().toISOString().slice(0, 10);
      writeLocalJson(LOCAL_KEYS.EXPENSES, [
        { id: 1, expenseDate: today, category: "Deterjen & Pewangi", description: "Pembelian deterjen cair & parfum laundry 10 liter", amount: 185000, recordedBy: "owner" },
        { id: 2, expenseDate: today, category: "Plastik & Packing", description: "Stok plastik kemasan & hanger laundry", amount: 65000, recordedBy: "owner" }
      ]);
    }
  }

  // ---------- Load All Data from Supabase (with fallback) ----------
  async function loadAllData() {
    ensureLocalSeeds();
    migrationNeeded = false;

    // 1. Orders
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("orders").select("*").order("created_at", { ascending: false });
      if (!error && Array.isArray(data)) {
        state.orders = data.map((r) => ({
          receiptCode: r.receipt_code,
          customerName: r.customer_name,
          phone: r.phone,
          address: r.address,
          serviceId: r.service_id,
          serviceName: r.service_name,
          qty: Number(r.qty),
          unit: r.unit,
          addonsText: r.addons_text || "Tidak ada",
          distance: r.distance || "lte2",
          deliveryFee: Number(r.delivery_fee || 0),
          total: Number(r.total || 0),
          paymentMethod: r.payment_method || "QRIS",
          paymentStatus: r.payment_status || "Lunas",
          orderSource: r.order_source || "website",
          notes: r.notes || "",
          statusIndex: Number(r.status_index || 0),
          pickupDate: r.pickup_date || "",
          pickupSlot: r.pickup_slot || "",
          loyaltyClaimed: Boolean(r.loyalty_claimed),
          createdAt: r.created_at_label || r.created_at || "",
          createdAtRaw: r.created_at || ""
        }));
        writeLocalJson(LOCAL_KEYS.ORDERS, state.orders);
      } else {
        state.orders = readLocalJson(LOCAL_KEYS.ORDERS, DATA.seedOrders);
      }
    } else {
      state.orders = readLocalJson(LOCAL_KEYS.ORDERS, DATA.seedOrders);
    }

    // 2. Services
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("services").select("*").order("sort_order", { ascending: true });
      if (!error && Array.isArray(data)) {
        state.services = data.map((r) => ({
          id: r.id,
          category: r.category,
          name: r.name,
          shortName: r.short_name,
          price: Number(r.price),
          unit: r.unit,
          minQty: Number(r.min_qty || 1),
          duration: r.duration,
          prepaidRequired: Boolean(r.prepaid_required),
          isActive: Boolean(r.is_active),
          sortOrder: Number(r.sort_order || 100)
        }));
        writeLocalJson(LOCAL_KEYS.SERVICES, state.services);
      } else {
        if (error) migrationNeeded = true;
        state.services = readLocalJson(LOCAL_KEYS.SERVICES, []);
      }
    } else {
      state.services = readLocalJson(LOCAL_KEYS.SERVICES, []);
    }

    // 3. Promos
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("promos").select("*").order("created_at", { ascending: false });
      if (!error && Array.isArray(data)) {
        state.promos = data.map((r) => ({
          code: r.code,
          discountType: r.discount_type,
          discountValue: Number(r.discount_value),
          description: r.description,
          isActive: Boolean(r.is_active)
        }));
        writeLocalJson(LOCAL_KEYS.PROMOS, state.promos);
      } else {
        if (error) migrationNeeded = true;
        state.promos = readLocalJson(LOCAL_KEYS.PROMOS, []);
      }
    } else {
      state.promos = readLocalJson(LOCAL_KEYS.PROMOS, []);
    }

    // 4. Site Settings
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("site_settings").select("*").eq("id", "main").maybeSingle();
      if (!error && data) {
        state.settings = {
          id: data.id,
          brandName: data.brand_name,
          tagline: data.tagline,
          weekdayHours: data.weekday_hours,
          weekendHours: data.weekend_hours,
          pickupWindow: data.pickup_window,
          whatsappNumber: data.whatsapp_number,
          whatsappDisplay: data.whatsapp_display,
          outletAddress: data.outlet_address,
          mapsUrl: data.maps_url,
          promoBannerEnabled: Boolean(data.promo_banner_enabled),
          promoBannerText: data.promo_banner_text || "",
          loyaltyTarget: Number(data.loyalty_target || 5),
          loyaltyRewardDiscount: Number(data.loyalty_reward_discount || 7000)
        };
        writeLocalJson(LOCAL_KEYS.SETTINGS, state.settings);
      } else {
        if (error) migrationNeeded = true;
        state.settings = readLocalJson(LOCAL_KEYS.SETTINGS, DATA.defaultSiteSettings);
      }
    } else {
      state.settings = readLocalJson(LOCAL_KEYS.SETTINGS, DATA.defaultSiteSettings);
    }

    // 5. Loyalty Members / CRM
    let loyaltyRows = [];
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("loyalty_members").select("*");
      if (!error && Array.isArray(data)) {
        loyaltyRows = data;
      }
    }
    buildCustomersFromOrdersAndLoyalty(loyaltyRows);

    // 6. Staff Accounts
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("staff_accounts").select("*").order("id", { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        state.staff = data.map((r) => ({
          id: r.id,
          username: r.username,
          fullName: r.full_name,
          role: r.role,
          phone: r.phone || "",
          passwordHash: r.password_hash,
          isActive: Boolean(r.is_active)
        }));
        writeLocalJson(LOCAL_KEYS.STAFF, state.staff);
      } else {
        if (error) migrationNeeded = true;
        state.staff = readLocalJson(LOCAL_KEYS.STAFF, DATA.defaultStaffAccounts);
      }
    } else {
      state.staff = readLocalJson(LOCAL_KEYS.STAFF, DATA.defaultStaffAccounts);
    }

    // 7. Expenses
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("expenses").select("*").order("expense_date", { ascending: false });
      if (!error && Array.isArray(data)) {
        state.expenses = data.map((r) => ({
          id: r.id,
          expenseDate: r.expense_date,
          category: r.category,
          description: r.description,
          amount: Number(r.amount),
          recordedBy: r.recorded_by || "owner"
        }));
        writeLocalJson(LOCAL_KEYS.EXPENSES, state.expenses);
      } else {
        if (error) migrationNeeded = true;
        state.expenses = readLocalJson(LOCAL_KEYS.EXPENSES, []);
      }
    } else {
      state.expenses = readLocalJson(LOCAL_KEYS.EXPENSES, []);
    }

    document.getElementById("adminMigrationAlert").classList.toggle("d-none", !(supabaseReady && migrationNeeded));
  }

  function buildCustomersFromOrdersAndLoyalty(loyaltyRows) {
    const map = new Map();
    const localStamps = readLocalJson(LOCAL_KEYS.LOYALTY, {});

    loyaltyRows.forEach((row) => {
      if (row.phone === "default") return;
      const key = normalizePhone(row.phone);
      if (!key) return;
      map.set(key, {
        phone: row.phone,
        normPhone: key,
        customerName: row.customer_name || "Pelanggan",
        address: row.address || "",
        stamps: Number(row.stamps || 0),
        totalOrders: 0,
        totalSpent: 0,
        orders: []
      });
    });

    state.orders.forEach((o) => {
      const key = normalizePhone(o.phone);
      if (!key) return;
      if (!map.has(key)) {
        map.set(key, {
          phone: o.phone,
          normPhone: key,
          customerName: o.customerName,
          address: o.address || "",
          stamps: typeof localStamps[key] === "number" ? localStamps[key] : 0,
          totalOrders: 0,
          totalSpent: 0,
          orders: []
        });
      }
      const entry = map.get(key);
      entry.customerName = o.customerName || entry.customerName;
      if (o.address && o.address !== "Ambil di Outlet") entry.address = o.address;
      entry.totalOrders += 1;
      entry.totalSpent += Number(o.total || 0);
      entry.orders.push(o);
    });

    state.customers = Array.from(map.values());
  }

  // ---------- Authentication & Role-Based Guard ----------
  async function fetchStaffForLogin() {
    ensureLocalSeeds();
    if (supabaseReady) {
      const { data, error } = await supabaseClient.from("staff_accounts").select("*");
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((r) => ({
          id: r.id,
          username: r.username,
          fullName: r.full_name,
          role: r.role,
          phone: r.phone || "",
          passwordHash: r.password_hash,
          isActive: Boolean(r.is_active)
        }));
      }
    }
    return readLocalJson(LOCAL_KEYS.STAFF, DATA.defaultStaffAccounts);
  }

  function applyRolePermissions(role) {
    const navLinks = document.querySelectorAll("#sidebarNav .nav-link");
    navLinks.forEach((link) => {
      const allowed = (link.dataset.roles || "").split(",");
      link.classList.toggle("d-none", !allowed.includes(role));
    });

    // Customize labels & visibility per role
    const ordersLabel = document.getElementById("navOrdersLabel");
    if (role === "kurir") {
      ordersLabel.textContent = "Daftar Antar-Jemput";
      document.getElementById("kpiRevenueTodayCard").classList.add("d-none");
      document.getElementById("btnOpenWalkinModal").classList.add("d-none");
    } else {
      ordersLabel.textContent = "Manajemen Pesanan";
      document.getElementById("kpiRevenueTodayCard").classList.remove("d-none");
      document.getElementById("btnOpenWalkinModal").classList.remove("d-none");
    }

    document.getElementById("currentUserFullName").textContent = currentUser.fullName;
    const roleBadge = document.getElementById("currentUserRoleBadge");
    roleBadge.textContent = role.toUpperCase();
    roleBadge.className =
      role === "owner"
        ? "badge bg-dark text-white"
        : role === "kasir"
        ? "badge bg-primary text-white"
        : "badge bg-success text-white";
    document.getElementById("currentUserAvatar").textContent = (currentUser.fullName || "A").charAt(0).toUpperCase();
  }

  function switchSection(sectionName) {
    const allowedLink = document.querySelector(`#sidebarNav .nav-link[data-section="${sectionName}"]`);
    if (!allowedLink || allowedLink.classList.contains("d-none")) {
      sectionName = "overview";
    }

    document.querySelectorAll("#sidebarNav .nav-link").forEach((l) => {
      l.classList.toggle("active", l.dataset.section === sectionName);
    });
    document.querySelectorAll(".admin-section").forEach((s) => {
      s.classList.toggle("d-none", s.id !== `sec-${sectionName}`);
    });

    const titles = {
      overview: ["Dashboard Ringkasan", "Pantau performa pesanan, omzet, dan status cucian"],
      orders: [
        currentUser && currentUser.role === "kurir" ? "Daftar Antar-Jemput Kurir" : "Manajemen Pesanan",
        "Kelola pesanan website & walk-in, status cucian, pembayaran, dan struk"
      ],
      services: ["Manajemen Layanan & Harga", "Tambah, ubah, dan atur tarif layanan outlet"],
      customers: ["Manajemen Pelanggan (CRM)", "Database pelanggan, frekuensi cuci, dan poin loyalty"],
      promos: ["Manajemen Promo & Konten Website", "Kelola kode voucher dan informasi halaman depan"],
      staff: ["Manajemen Karyawan & Kurir", "Kelola akun login serta hak akses Owner, Kasir, dan Kurir"],
      finance: ["Laporan Keuangan & Pengeluaran", "Catat pengeluaran operasional dan export laporan Excel / PDF"]
    };
    const [t, sub] = titles[sectionName] || titles.overview;
    document.getElementById("topbarTitle").textContent = t;
    document.getElementById("topbarSubtitle").textContent = sub;

    // Close mobile sidebar
    document.getElementById("adminSidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("show");
  }

  async function enterAdminApp(user) {
    currentUser = user;
    localStorage.setItem(LOCAL_KEYS.SESSION, JSON.stringify(user));
    document.getElementById("loginView").classList.add("d-none");
    document.getElementById("adminShell").classList.remove("d-none");
    applyRolePermissions(user.role);
    await loadAllData();
    renderAllViews();
    switchSection(user.role === "kurir" ? "orders" : "overview");
  }

  function initAuth() {
    const loginForm = document.getElementById("loginForm");
    const loginError = document.getElementById("loginErrorAlert");
    const passInput = document.getElementById("loginPassword");

    document.getElementById("btnTogglePassword").addEventListener("click", () => {
      const isPass = passInput.type === "password";
      passInput.type = isPass ? "text" : "password";
    });

    document.querySelectorAll(".quick-login-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("loginUsername").value = btn.dataset.user;
        document.getElementById("loginPassword").value = btn.dataset.pass;
      });
    });

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginError.classList.add("d-none");
      const username = document.getElementById("loginUsername").value.trim().toLowerCase();
      const password = document.getElementById("loginPassword").value;

      if (!username || !password) {
        loginError.textContent = "Username dan password wajib diisi.";
        loginError.classList.remove("d-none");
        return;
      }

      const btn = document.getElementById("btnLoginSubmit");
      btn.disabled = true;
      try {
        const staffList = await fetchStaffForLogin();
        const inputHash = await hashPassword(password);
        const match = staffList.find(
          (u) => u.username.toLowerCase() === username && u.passwordHash === inputHash
        );

        if (!match) {
          loginError.textContent = "Username atau password salah.";
          loginError.classList.remove("d-none");
          return;
        }
        if (!match.isActive) {
          loginError.textContent = "Akun ini sedang dinonaktifkan oleh Owner.";
          loginError.classList.remove("d-none");
          return;
        }

        await enterAdminApp({
          id: match.id,
          username: match.username,
          fullName: match.fullName,
          role: match.role
        });
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("btnLogout").addEventListener("click", () => {
      localStorage.removeItem(LOCAL_KEYS.SESSION);
      currentUser = null;
      document.getElementById("adminShell").classList.add("d-none");
      document.getElementById("loginView").classList.remove("d-none");
      document.getElementById("loginPassword").value = "";
    });
  }

  // ---------- 1. Overview Rendering ----------
  function renderOverview() {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthPrefix = todayStr.slice(0, 7);
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 6);
    const weekAgoStr = weekAgo.toISOString().slice(0, 10);

    let ordersToday = 0,
      ordersWeek = 0,
      ordersMonth = 0;
    let revToday = 0,
      revMonth = 0;
    let inProgress = 0,
      ready = 0,
      completed = 0;

    const countsByStep = [0, 0, 0, 0, 0, 0];

    state.orders.forEach((o) => {
      const d = getOrderDateIso(o);
      const total = Number(o.total || 0);
      const st = Math.max(0, Math.min(5, Number(o.statusIndex || 0)));
      countsByStep[st] += 1;

      if (d === todayStr) {
        ordersToday += 1;
        revToday += total;
      }
      if (d >= weekAgoStr && d <= todayStr) ordersWeek += 1;
      if (d.startsWith(monthPrefix)) {
        ordersMonth += 1;
        revMonth += total;
      }

      if (st <= 3) inProgress += 1;
      else if (st === 4) ready += 1;
      else completed += 1;
    });

    document.getElementById("kpiOrdersToday").textContent = ordersToday;
    document.getElementById("kpiOrdersWeek").textContent = ordersWeek;
    document.getElementById("kpiOrdersMonth").textContent = ordersMonth;
    document.getElementById("kpiRevenueToday").textContent = formatIDR(revToday);
    document.getElementById("kpiRevenueMonth").textContent = formatIDR(revMonth);
    document.getElementById("kpiInProgress").textContent = inProgress;
    document.getElementById("kpiReadyCount").textContent = ready;
    document.getElementById("kpiCompletedCount").textContent = completed;

    const totalOrders = Math.max(1, state.orders.length);
    const barColors = ["bg-secondary", "bg-primary", "bg-warning", "bg-info", "bg-primary", "bg-success"];
    document.getElementById("overviewStatusBars").innerHTML = DATA.trackingSteps
      .map((step, i) => {
        const count = countsByStep[i] || 0;
        const pct = Math.round((count / totalOrders) * 100);
        return `
          <div>
            <div class="d-flex justify-content-between small fw-semibold mb-1">
              <span>${step.label}</span>
              <span>${count} order (${pct}%)</span>
            </div>
            <div class="status-bar-track">
              <div class="status-bar-fill ${barColors[i] || "bg-primary"}" style="width: ${pct}%"></div>
            </div>
          </div>`;
      })
      .join("");

    document.getElementById("overviewRecentOrdersBody").innerHTML = state.orders
      .slice(0, 6)
      .map((o) => {
        const step = getStatusMeta(o.statusIndex);
        return `
          <tr>
            <td class="fw-bold">${escapeHtml(o.receiptCode)}</td>
            <td>${escapeHtml(o.customerName)}</td>
            <td class="small">${escapeHtml(o.serviceName)} (${o.qty} ${o.unit})</td>
            <td><span class="badge ${getStatusBadgeClass(o.statusIndex)}">${escapeHtml(step.label)}</span></td>
            <td><span class="badge ${o.paymentStatus === "Lunas" ? "bg-success-subtle text-success-emphasis" : "bg-danger-subtle text-danger-emphasis"}">${escapeHtml(o.paymentStatus)}</span></td>
          </tr>`;
      })
      .join("");
  }

  // ---------- 2. Order Management & Thermal Receipt ----------
  function renderOrdersTable() {
    const q = document.getElementById("orderSearchInput").value.trim().toLowerCase();
    const fStatus = document.getElementById("orderFilterStatus").value;
    const fPay = document.getElementById("orderFilterPayStatus").value;
    const fSrc = document.getElementById("orderFilterSource").value;
    const isKurir = currentUser && currentUser.role === "kurir";

    const filtered = state.orders.filter((o) => {
      if (fStatus !== "all" && String(o.statusIndex) !== fStatus) return false;
      if (fPay !== "all" && o.paymentStatus !== fPay) return false;
      if (fSrc !== "all" && o.orderSource !== fSrc) return false;
      if (q) {
        const hay = `${o.receiptCode} ${o.customerName} ${o.phone} ${o.address} ${o.serviceName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tbody = document.getElementById("ordersTableBody");
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Tidak ada pesanan yang sesuai filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((o) => {
        const statusOptions = DATA.trackingSteps
          .map((s) => `<option value="${s.key}" ${Number(o.statusIndex) === s.key ? "selected" : ""}>${s.label}</option>`)
          .join("");
        const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address || "")}`;
        const waLink = toWaUrl(o.phone, `Halo ${o.customerName}, info pesanan ASMA Laundry nota ${o.receiptCode}...`);

        return `
          <tr>
            <td>
              <div class="fw-bold text-primary">${escapeHtml(o.receiptCode)}</div>
              <small class="text-muted d-block">${escapeHtml(getOrderDateIso(o))}</small>
              <span class="badge bg-light text-dark border" style="font-size: 0.7rem;">${escapeHtml(o.orderSource || "website")}</span>
            </td>
            <td>
              <div class="fw-semibold">${escapeHtml(o.customerName)}</div>
              <div class="small text-muted">${escapeHtml(o.phone)}</div>
              <div class="small text-secondary">${escapeHtml(o.address)}</div>
              <div class="mt-1 d-flex gap-1">
                <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success py-0 px-2" style="font-size:0.72rem;"><i class="bi bi-whatsapp"></i> WA</a>
                <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-primary py-0 px-2" style="font-size:0.72rem;"><i class="bi bi-geo-alt"></i> Maps</a>
              </div>
            </td>
            <td>
              <div class="small fw-semibold">${escapeHtml(o.serviceName)}</div>
              <small class="text-muted">${o.qty} ${escapeHtml(o.unit)} • ${escapeHtml(o.pickupSlot || "-")}</small>
              ${o.notes ? `<small class="d-block text-info"><i class="bi bi-chat-left-text me-1"></i>${escapeHtml(o.notes)}</small>` : ""}
            </td>
            <td>
              <div class="fw-bold">${formatIDR(o.total)}</div>
              <small class="text-muted d-block">${escapeHtml(o.paymentMethod)}</small>
              ${
                isKurir
                  ? `<span class="badge ${o.paymentStatus === "Lunas" ? "bg-success" : "bg-danger"}">${escapeHtml(o.paymentStatus)}</span>`
                  : `<button type="button" class="btn btn-sm py-0 px-2 mt-1 ${o.paymentStatus === "Lunas" ? "btn-success" : "btn-outline-danger"} btn-toggle-pay" data-code="${escapeHtml(o.receiptCode)}">${escapeHtml(o.paymentStatus)}</button>`
              }
            </td>
            <td style="min-width: 175px;">
              <select class="form-select form-select-sm order-status-select" data-code="${escapeHtml(o.receiptCode)}">
                ${statusOptions}
              </select>
            </td>
            <td class="text-end text-nowrap">
              <button type="button" class="btn btn-sm btn-outline-dark btn-print-receipt" data-code="${escapeHtml(o.receiptCode)}" title="Cetak Struk / Kirim WA">
                <i class="bi bi-printer"></i>
              </button>
              ${
                currentUser && currentUser.role === "owner"
                  ? `<button type="button" class="btn btn-sm btn-outline-danger btn-delete-order ms-1" data-code="${escapeHtml(o.receiptCode)}" title="Hapus Order"><i class="bi bi-trash"></i></button>`
                  : ""
              }
            </td>
          </tr>`;
      })
      .join("");
  }

  async function updateOrderFields(receiptCode, patchObj) {
    const idx = state.orders.findIndex((o) => o.receiptCode === receiptCode);
    if (idx === -1) return;
    Object.assign(state.orders[idx], patchObj);
    writeLocalJson(LOCAL_KEYS.ORDERS, state.orders);

    if (supabaseReady) {
      const dbPatch = {};
      if (typeof patchObj.statusIndex === "number") dbPatch.status_index = patchObj.statusIndex;
      if (patchObj.paymentStatus) dbPatch.payment_status = patchObj.paymentStatus;
      const { error } = await supabaseClient.from("orders").update(dbPatch).eq("receipt_code", receiptCode);
      if (error) {
        alert("Gagal update ke Supabase: " + error.message);
      }
    }
    renderOverview();
    renderOrdersTable();
    renderFinance();
  }

  function openReceiptModal(receiptCode) {
    const order = state.orders.find((o) => o.receiptCode === receiptCode);
    if (!order) return;
    const step = getStatusMeta(order.statusIndex);

    const html = `
      <div class="thermal-receipt">
        <div class="text-center">
          <div class="fw-bold fs-6">${escapeHtml(state.settings.brandName)}</div>
          <div>${escapeHtml(state.settings.outletAddress)}</div>
          <div>WA: ${escapeHtml(state.settings.whatsappDisplay)}</div>
        </div>
        <div class="thermal-divider"></div>
        <div>Nota   : <strong>${escapeHtml(order.receiptCode)}</strong></div>
        <div>Tanggal: ${escapeHtml(order.createdAt || getOrderDateIso(order))}</div>
        <div>Pelanggan: ${escapeHtml(order.customerName)}</div>
        <div>Telp   : ${escapeHtml(order.phone)}</div>
        <div>Status : ${escapeHtml(step.label)}</div>
        <div class="thermal-divider"></div>
        <div class="fw-bold">${escapeHtml(order.serviceName)}</div>
        <div class="d-flex justify-content-between">
          <span>Jumlah: ${order.qty} ${escapeHtml(order.unit)}</span>
          <span>${formatIDR(Number(order.total) - Number(order.deliveryFee || 0))}</span>
        </div>
        ${
          Number(order.deliveryFee || 0) > 0
            ? `<div class="d-flex justify-content-between"><span>Ongkir</span><span>${formatIDR(order.deliveryFee)}</span></div>`
            : ""
        }
        <div>Add-ons: ${escapeHtml(order.addonsText || "Tidak ada")}</div>
        <div class="thermal-divider"></div>
        <div class="d-flex justify-content-between fw-bold fs-6">
          <span>TOTAL</span>
          <span>${formatIDR(order.total)}</span>
        </div>
        <div class="d-flex justify-content-between">
          <span>Bayar (${escapeHtml(order.paymentMethod)})</span>
          <strong>${escapeHtml(order.paymentStatus)}</strong>
        </div>
        <div class="thermal-divider"></div>
        <div class="text-center">
          <div>Lacak cucian di website dengan nota:</div>
          <strong>${escapeHtml(order.receiptCode)}</strong>
          <div class="mt-1">Terima kasih! #HappyLaundry</div>
        </div>
      </div>`;

    document.getElementById("receiptPreviewContent").innerHTML = html;
    const waText =
      `*NOTA DIGITAL ${state.settings.brandName}*\n` +
      `No. Nota: *${order.receiptCode}*\n` +
      `Pelanggan: ${order.customerName}\n` +
      `Layanan: ${order.serviceName} (${order.qty} ${order.unit})\n` +
      `Status Cucian: *${step.label}*\n` +
      `Total: *${formatIDR(order.total)}* (${order.paymentStatus} - ${order.paymentMethod})\n\n` +
      `Terima kasih telah mencuci di ASMA Laundry! #HappyLaundry`;
    document.getElementById("btnSendReceiptWa").href = toWaUrl(order.phone, waText);

    modalRefs.receipt.show();
  }

  function populateWalkinServiceSelect() {
    const sel = document.getElementById("wiService");
    sel.innerHTML = state.services
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${formatIDR(s.price)}/${escapeHtml(s.unit)})</option>`)
      .join("");
  }

  function recalcWalkinTotal() {
    const svcId = document.getElementById("wiService").value;
    const svc = state.services.find((s) => s.id === svcId);
    if (!svc) return;
    const rawQty = Number(document.getElementById("wiQty").value || 1);
    const effQty = svc.category === "kiloan" ? Math.max(svc.minQty || 3, rawQty) : Math.max(1, rawQty);
    const deliv = Number(document.getElementById("wiDeliveryFee").value || 0);
    document.getElementById("wiTotal").value = Math.round(effQty * svc.price + deliv);
  }

  // ---------- 3. Services Catalog ----------
  function renderServicesTable() {
    const tbody = document.getElementById("servicesTableBody");
    tbody.innerHTML = state.services
      .map(
        (s) => `
      <tr>
        <td><span class="badge ${s.category === "kiloan" ? "bg-info-subtle text-primary-emphasis" : "bg-light text-dark border"}">${escapeHtml(s.category.toUpperCase())}</span></td>
        <td>
          <div class="fw-semibold">${escapeHtml(s.name)}</div>
          <small class="text-muted">${escapeHtml(s.shortName)} ${s.prepaidRequired ? "• Wajib bayar di muka" : ""}</small>
        </td>
        <td class="fw-bold">${formatIDR(s.price)} <small class="fw-normal text-muted">/${escapeHtml(s.unit)}</small></td>
        <td>${s.minQty} ${escapeHtml(s.unit)}</td>
        <td>${escapeHtml(s.duration)}</td>
        <td><span class="badge ${s.isActive ? "bg-success-subtle text-success-emphasis" : "bg-secondary-subtle text-secondary-emphasis"}">${s.isActive ? "Aktif" : "Nonaktif"}</span></td>
        <td class="text-end text-nowrap">
          <button type="button" class="btn btn-sm btn-outline-primary btn-edit-service" data-id="${escapeHtml(s.id)}"><i class="bi bi-pencil"></i></button>
          <button type="button" class="btn btn-sm btn-outline-danger btn-delete-service ms-1" data-id="${escapeHtml(s.id)}"><i class="bi bi-trash"></i></button>
        </td>
      </tr>`
      )
      .join("");
  }

  // ---------- 4. Customers CRM ----------
  function renderCustomersTable() {
    const q = document.getElementById("customerSearchInput").value.trim().toLowerCase();
    const sortBy = document.getElementById("customerSortSelect").value;
    const target = Number(state.settings.loyaltyTarget || 5);
    document.getElementById("customerLoyaltyTargetBadge").textContent = `Target Loyalty: ${target}x Cuci`;

    const list = state.customers
      .filter((c) => {
        if (!q) return true;
        return `${c.customerName} ${c.phone} ${c.address}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortBy === "spent_desc") return b.totalSpent - a.totalSpent;
        if (sortBy === "stamps_desc") return b.stamps - a.stamps;
        return b.totalOrders - a.totalOrders;
      });

    const tbody = document.getElementById("customersTableBody");
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada data pelanggan.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map(
        (c) => `
      <tr>
        <td>
          <div class="fw-bold">${escapeHtml(c.customerName)}</div>
          <a href="${toWaUrl(c.phone)}" target="_blank" rel="noopener noreferrer" class="small text-success text-decoration-none">
            <i class="bi bi-whatsapp me-1"></i>${escapeHtml(c.phone)}
          </a>
        </td>
        <td class="small text-secondary">${escapeHtml(c.address || "-")}</td>
        <td><span class="badge bg-primary-subtle text-primary-emphasis px-3 py-2 rounded-pill">${c.totalOrders}x transaksi</span></td>
        <td class="fw-bold">${formatIDR(c.totalSpent)}</td>
        <td>
          <div class="d-flex align-items-center gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2 btn-cust-stamp" data-phone="${escapeHtml(c.normPhone)}" data-delta="-1">-</button>
            <span class="badge ${c.stamps >= target ? "bg-warning text-dark" : "bg-dark"} px-2 py-1">${c.stamps} / ${target}</span>
            <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2 btn-cust-stamp" data-phone="${escapeHtml(c.normPhone)}" data-delta="1">+</button>
          </div>
        </td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-outline-dark btn-cust-history" data-phone="${escapeHtml(c.normPhone)}">
            <i class="bi bi-clock-history me-1"></i>Riwayat
          </button>
        </td>
      </tr>`
      )
      .join("");
  }

  // ---------- 5. Promos & Website Content ----------
  function renderPromosAndSettings() {
    document.getElementById("promosTableBody").innerHTML = state.promos
      .map(
        (p) => `
      <tr>
        <td><code class="fw-bold">${escapeHtml(p.code)}</code><small class="d-block text-muted">${escapeHtml(p.description)}</small></td>
        <td class="fw-bold">${p.discountType === "percent" ? `${p.discountValue}%` : formatIDR(p.discountValue)}</td>
        <td>
          <button type="button" class="btn btn-xs py-0 px-2 ${p.isActive ? "btn-success" : "btn-secondary"} btn-toggle-promo" data-code="${escapeHtml(p.code)}">
            ${p.isActive ? "Aktif" : "Nonaktif"}
          </button>
        </td>
        <td class="text-end">
          <button type="button" class="btn btn-sm btn-outline-danger btn-delete-promo" data-code="${escapeHtml(p.code)}"><i class="bi bi-trash"></i></button>
        </td>
      </tr>`
      )
      .join("");

    const s = state.settings;
    document.getElementById("setTagline").value = s.tagline || "";
    document.getElementById("setWeekdayHours").value = s.weekdayHours || "";
    document.getElementById("setWeekendHours").value = s.weekendHours || "";
    document.getElementById("setPickupWindow").value = s.pickupWindow || "";
    document.getElementById("setWaNumber").value = s.whatsappNumber || "";
    document.getElementById("setWaDisplay").value = s.whatsappDisplay || "";
    document.getElementById("setOutletAddress").value = s.outletAddress || "";
    document.getElementById("setMapsUrl").value = s.mapsUrl || "";
    document.getElementById("setLoyaltyTarget").value = s.loyaltyTarget || 5;
    document.getElementById("setLoyaltyDiscount").value = s.loyaltyRewardDiscount || 7000;
    document.getElementById("setBannerEnabled").checked = Boolean(s.promoBannerEnabled);
    document.getElementById("setBannerText").value = s.promoBannerText || "";
  }

  // ---------- 6. Staff Accounts ----------
  function renderStaffTable() {
    document.getElementById("staffTableBody").innerHTML = state.staff
      .map(
        (u) => `
      <tr>
        <td class="fw-bold">${escapeHtml(u.username)}</td>
        <td>${escapeHtml(u.fullName)}</td>
        <td><span class="badge ${u.role === "owner" ? "bg-dark" : u.role === "kasir" ? "bg-primary" : "bg-success"}">${escapeHtml(u.role.toUpperCase())}</span></td>
        <td>${escapeHtml(u.phone || "-")}</td>
        <td><span class="badge ${u.isActive ? "bg-success-subtle text-success-emphasis" : "bg-danger-subtle text-danger-emphasis"}">${u.isActive ? "Aktif" : "Nonaktif"}</span></td>
        <td class="text-end text-nowrap">
          <button type="button" class="btn btn-sm btn-outline-primary btn-edit-staff" data-id="${u.id}"><i class="bi bi-pencil"></i></button>
          ${
            currentUser && u.username !== currentUser.username
              ? `<button type="button" class="btn btn-sm btn-outline-danger btn-delete-staff ms-1" data-id="${u.id}"><i class="bi bi-trash"></i></button>`
              : ""
          }
        </td>
      </tr>`
      )
      .join("");
  }

  // ---------- 7. Finance & Export ----------
  function getFinanceDataForSelectedMonth() {
    const monthFilter = document.getElementById("financeMonthFilter").value;
    const monthOrders = state.orders.filter((o) => !monthFilter || getOrderDateIso(o).startsWith(monthFilter));
    const monthExpenses = state.expenses.filter((e) => !monthFilter || String(e.expenseDate || "").startsWith(monthFilter));

    const incomePaid = monthOrders
      .filter((o) => o.paymentStatus === "Lunas")
      .reduce((acc, o) => acc + Number(o.total || 0), 0);
    const incomeUnpaid = monthOrders
      .filter((o) => o.paymentStatus !== "Lunas")
      .reduce((acc, o) => acc + Number(o.total || 0), 0);
    const totalExpense = monthExpenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);
    const netProfit = incomePaid - totalExpense;

    return { monthFilter, monthOrders, monthExpenses, incomePaid, incomeUnpaid, totalExpense, netProfit };
  }

  function renderFinance() {
    const fin = getFinanceDataForSelectedMonth();
    document.getElementById("finIncomePaid").textContent = formatIDR(fin.incomePaid);
    document.getElementById("finIncomeUnpaid").textContent = formatIDR(fin.incomeUnpaid);
    document.getElementById("finTotalExpense").textContent = formatIDR(fin.totalExpense);
    document.getElementById("finNetProfit").textContent = formatIDR(fin.netProfit);

    document.getElementById("finIncomeBody").innerHTML = fin.monthOrders.length
      ? fin.monthOrders
          .map(
            (o) => `
          <tr>
            <td class="fw-bold">${escapeHtml(o.receiptCode)}</td>
            <td>${escapeHtml(o.customerName)}<small class="d-block text-muted">${escapeHtml(getOrderDateIso(o))}</small></td>
            <td><span class="badge ${o.paymentStatus === "Lunas" ? "bg-success-subtle text-success-emphasis" : "bg-danger-subtle text-danger-emphasis"}">${escapeHtml(o.paymentStatus)}</span></td>
            <td class="text-end fw-semibold">${formatIDR(o.total)}</td>
          </tr>`
          )
          .join("")
      : '<tr><td colspan="4" class="text-center text-muted py-3">Belum ada transaksi di bulan ini.</td></tr>';

    document.getElementById("finExpenseBody").innerHTML = fin.monthExpenses.length
      ? fin.monthExpenses
          .map(
            (e) => `
          <tr>
            <td class="small">${escapeHtml(e.expenseDate)}</td>
            <td>
              <span class="badge bg-light text-dark border">${escapeHtml(e.category)}</span>
              <small class="d-block text-secondary">${escapeHtml(e.description)}</small>
            </td>
            <td class="text-end fw-bold text-danger">${formatIDR(e.amount)}</td>
            <td class="text-end">
              <button type="button" class="btn btn-sm btn-outline-danger btn-delete-expense" data-id="${e.id}"><i class="bi bi-trash"></i></button>
            </td>
          </tr>`
          )
          .join("")
      : '<tr><td colspan="4" class="text-center text-muted py-3">Belum ada pengeluaran tercatat di bulan ini.</td></tr>';
  }

  function exportFinanceExcel() {
    const fin = getFinanceDataForSelectedMonth();
    const label = fin.monthFilter || "Semua-Periode";

    if (window.XLSX) {
      const wb = window.XLSX.utils.book_new();
      const summarySheet = window.XLSX.utils.json_to_sheet([
        { Keterangan: "Periode Laporan", Nilai: label },
        { Keterangan: "Pemasukan (Lunas)", Nilai: fin.incomePaid },
        { Keterangan: "Piutang (Belum Bayar)", Nilai: fin.incomeUnpaid },
        { Keterangan: "Total Pengeluaran", Nilai: fin.totalExpense },
        { Keterangan: "Laba Bersih", Nilai: fin.netProfit }
      ]);
      const incomeSheet = window.XLSX.utils.json_to_sheet(
        fin.monthOrders.map((o) => ({
          Nota: o.receiptCode,
          Tanggal: getOrderDateIso(o),
          Pelanggan: o.customerName,
          Layanan: o.serviceName,
          Qty: `${o.qty} ${o.unit}`,
          Metode: o.paymentMethod,
          StatusBayar: o.paymentStatus,
          Total: o.total
        }))
      );
      const expenseSheet = window.XLSX.utils.json_to_sheet(
        fin.monthExpenses.map((e) => ({
          Tanggal: e.expenseDate,
          Kategori: e.category,
          Keterangan: e.description,
          Nominal: e.amount
        }))
      );
      window.XLSX.utils.book_append_sheet(wb, summarySheet, "Ringkasan");
      window.XLSX.utils.book_append_sheet(wb, incomeSheet, "Pemasukan");
      window.XLSX.utils.book_append_sheet(wb, expenseSheet, "Pengeluaran");
      window.XLSX.writeFile(wb, `Laporan-Keuangan-ASMA-Laundry-${label}.xlsx`);
      return;
    }

    // CSV Fallback
    const rows = [
      ["Tipe", "Tanggal", "Ref/Kategori", "Keterangan", "Nominal"],
      ...fin.monthOrders.map((o) => ["Pemasukan", getOrderDateIso(o), o.receiptCode, `${o.customerName} (${o.paymentStatus})`, o.total]),
      ...fin.monthExpenses.map((e) => ["Pengeluaran", e.expenseDate, e.category, e.description, -e.amount]),
      ["Ringkasan", label, "Laba Bersih", "Lunas - Pengeluaran", fin.netProfit]
    ];
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Laporan-Keuangan-ASMA-Laundry-${label}.csv`;
    a.click();
  }

  function exportFinancePdfPrint() {
    const fin = getFinanceDataForSelectedMonth();
    const label = fin.monthFilter || "Semua Periode";
    const container = document.getElementById("printAreaContainer");

    container.innerHTML = `
      <div>
        <h2 style="margin-bottom:4px;">Laporan Keuangan Bulanan — ${escapeHtml(state.settings.brandName)}</h2>
        <p style="margin-top:0;color:#475569;">Periode: <strong>${escapeHtml(label)}</strong> | Dicetak oleh: ${escapeHtml(currentUser ? currentUser.fullName : "Owner")}</p>
        <hr />
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <tr><td style="padding:6px;border:1px solid #cbd5e1;">Pemasukan (Lunas)</td><td style="padding:6px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">${formatIDR(fin.incomePaid)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;">Piutang (Belum Bayar)</td><td style="padding:6px;border:1px solid #cbd5e1;text-align:right;">${formatIDR(fin.incomeUnpaid)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;">Total Pengeluaran</td><td style="padding:6px;border:1px solid #cbd5e1;text-align:right;color:#dc2626;">${formatIDR(fin.totalExpense)}</td></tr>
          <tr><td style="padding:6px;border:1px solid #cbd5e1;font-weight:bold;">Laba Bersih</td><td style="padding:6px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">${formatIDR(fin.netProfit)}</td></tr>
        </table>
        <h4>Rincian Transaksi</h4>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
          <thead><tr><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Nota</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Tanggal</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Pelanggan</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Status Bayar</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:right;">Total</th></tr></thead>
          <tbody>${fin.monthOrders.map((o) => `<tr><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(o.receiptCode)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(getOrderDateIso(o))}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(o.customerName)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(o.paymentStatus)}</td><td style="border:1px solid #cbd5e1;padding:5px;text-align:right;">${formatIDR(o.total)}</td></tr>`).join("")}</tbody>
        </table>
        <h4>Rincian Pengeluaran Operasional</h4>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead><tr><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Tanggal</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Kategori</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">Keterangan</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:right;">Nominal</th></tr></thead>
          <tbody>${fin.monthExpenses.map((e) => `<tr><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(e.expenseDate)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(e.category)}</td><td style="border:1px solid #cbd5e1;padding:5px;">${escapeHtml(e.description)}</td><td style="border:1px solid #cbd5e1;padding:5px;text-align:right;">${formatIDR(e.amount)}</td></tr>`).join("")}</tbody>
        </table>
      </div>`;

    document.body.classList.remove("printing-receipt");
    document.body.classList.add("printing-report");
    window.print();
    setTimeout(() => document.body.classList.remove("printing-report"), 500);
  }

  function renderAllViews() {
    renderOverview();
    renderOrdersTable();
    renderServicesTable();
    renderCustomersTable();
    renderPromosAndSettings();
    renderStaffTable();
    renderFinance();
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    modalRefs.walkin = new bootstrap.Modal(document.getElementById("walkinOrderModal"));
    modalRefs.receipt = new bootstrap.Modal(document.getElementById("receiptModal"));
    modalRefs.service = new bootstrap.Modal(document.getElementById("serviceModal"));
    modalRefs.promo = new bootstrap.Modal(document.getElementById("promoModal"));
    modalRefs.staff = new bootstrap.Modal(document.getElementById("staffModal"));
    modalRefs.expense = new bootstrap.Modal(document.getElementById("expenseModal"));
    modalRefs.custHistory = new bootstrap.Modal(document.getElementById("customerHistoryModal"));

    // Navigation & Sidebar
    document.querySelectorAll("#sidebarNav .nav-link").forEach((link) => {
      link.addEventListener("click", () => switchSection(link.dataset.section));
    });
    document.getElementById("btnGoToOrdersFromOverview").addEventListener("click", () => switchSection("orders"));
    document.getElementById("btnToggleSidebar").addEventListener("click", () => {
      document.getElementById("adminSidebar").classList.toggle("open");
      document.getElementById("sidebarBackdrop").classList.toggle("show");
    });
    document.getElementById("sidebarBackdrop").addEventListener("click", () => {
      document.getElementById("adminSidebar").classList.remove("open");
      document.getElementById("sidebarBackdrop").classList.remove("show");
    });
    document.getElementById("btnRefreshAll").addEventListener("click", async () => {
      await loadAllData();
      renderAllViews();
    });

    // Orders filters & table actions
    ["orderSearchInput", "orderFilterStatus", "orderFilterPayStatus", "orderFilterSource"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderOrdersTable);
      document.getElementById(id).addEventListener("change", renderOrdersTable);
    });

    document.getElementById("ordersTableBody").addEventListener("change", async (e) => {
      const sel = e.target.closest(".order-status-select");
      if (!sel) return;
      await updateOrderFields(sel.dataset.code, { statusIndex: Number(sel.value) });
    });

    document.getElementById("ordersTableBody").addEventListener("click", async (e) => {
      const payBtn = e.target.closest(".btn-toggle-pay");
      if (payBtn) {
        const order = state.orders.find((o) => o.receiptCode === payBtn.dataset.code);
        if (!order) return;
        const nextPay = order.paymentStatus === "Lunas" ? "Belum Bayar" : "Lunas";
        await updateOrderFields(order.receiptCode, { paymentStatus: nextPay });
        return;
      }

      const printBtn = e.target.closest(".btn-print-receipt");
      if (printBtn) {
        openReceiptModal(printBtn.dataset.code);
        return;
      }

      const delBtn = e.target.closest(".btn-delete-order");
      if (delBtn && confirm(`Hapus pesanan ${delBtn.dataset.code}?`)) {
        const code = delBtn.dataset.code;
        state.orders = state.orders.filter((o) => o.receiptCode !== code);
        writeLocalJson(LOCAL_KEYS.ORDERS, state.orders);
        if (supabaseReady) {
          await supabaseClient.from("orders").delete().eq("receipt_code", code);
        }
        renderAllViews();
      }
    });

    // Thermal print
    document.getElementById("btnPrintThermal").addEventListener("click", () => {
      const printArea = document.getElementById("printAreaContainer");
      printArea.innerHTML = document.getElementById("receiptPreviewContent").innerHTML;
      document.body.classList.remove("printing-report");
      document.body.classList.add("printing-receipt");
      window.print();
      setTimeout(() => document.body.classList.remove("printing-receipt"), 500);
    });

    // Walk-in Order Modal
    document.getElementById("btnOpenWalkinModal").addEventListener("click", () => {
      populateWalkinServiceSelect();
      document.getElementById("walkinOrderForm").reset();
      document.getElementById("wiAddress").value = "Ambil di Outlet";
      document.getElementById("wiQty").value = "3";
      recalcWalkinTotal();
      modalRefs.walkin.show();
    });
    ["wiService", "wiQty", "wiDeliveryFee"].forEach((id) => {
      document.getElementById(id).addEventListener("input", recalcWalkinTotal);
      document.getElementById(id).addEventListener("change", recalcWalkinTotal);
    });

    document.getElementById("walkinOrderForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const svc = state.services.find((s) => s.id === document.getElementById("wiService").value) || state.services[0];
      let seq = Number(localStorage.getItem(LOCAL_KEYS.COUNTER) || 202601);
      const codes = new Set(state.orders.map((o) => o.receiptCode.toUpperCase()));
      let receiptCode = `ASMA-${seq}`;
      while (codes.has(receiptCode)) {
        seq += 1;
        receiptCode = `ASMA-${seq}`;
      }
      localStorage.setItem(LOCAL_KEYS.COUNTER, String(seq + 1));

      const todayIso = new Date().toISOString().slice(0, 10);
      const nowLabel = new Date().toLocaleString("id-ID", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) + " WIB";

      const newOrder = {
        receiptCode,
        customerName: document.getElementById("wiName").value.trim(),
        phone: document.getElementById("wiPhone").value.trim(),
        address: document.getElementById("wiAddress").value.trim() || "Ambil di Outlet",
        serviceId: svc.id,
        serviceName: svc.name,
        qty: Number(document.getElementById("wiQty").value || 1),
        unit: svc.unit,
        addonsText: "Tidak ada",
        distance: "lte2",
        deliveryFee: Number(document.getElementById("wiDeliveryFee").value || 0),
        total: Number(document.getElementById("wiTotal").value || 0),
        paymentMethod: document.getElementById("wiPayMethod").value,
        paymentStatus: document.getElementById("wiPayStatus").value,
        orderSource: "walk-in",
        notes: document.getElementById("wiNotes").value.trim(),
        statusIndex: 0,
        pickupDate: todayIso,
        pickupSlot: "Walk-in Outlet",
        loyaltyClaimed: false,
        createdAt: nowLabel,
        createdAtRaw: new Date().toISOString()
      };

      state.orders.unshift(newOrder);
      writeLocalJson(LOCAL_KEYS.ORDERS, state.orders);

      if (supabaseReady) {
        await supabaseClient.from("orders").insert([
          {
            receipt_code: newOrder.receiptCode,
            customer_name: newOrder.customerName,
            phone: newOrder.phone,
            address: newOrder.address,
            service_id: newOrder.serviceId,
            service_name: newOrder.serviceName,
            qty: newOrder.qty,
            unit: newOrder.unit,
            addons_text: newOrder.addonsText,
            distance: newOrder.distance,
            delivery_fee: newOrder.deliveryFee,
            total: newOrder.total,
            payment_method: newOrder.paymentMethod,
            payment_status: newOrder.paymentStatus,
            order_source: "walk-in",
            notes: newOrder.notes,
            status_index: 0,
            pickup_date: todayIso,
            pickup_slot: "Walk-in Outlet",
            loyalty_claimed: false,
            created_at_label: nowLabel
          }
        ]);

        // Auto-increment customer loyalty in CRM
        const normPhone = normalizePhone(newOrder.phone);
        if (normPhone) {
          const existingCust = state.customers.find((c) => c.normPhone === normPhone);
          const nextStamps = (existingCust ? existingCust.stamps : 0) + 1;
          await supabaseClient.from("loyalty_members").upsert(
            {
              phone: normPhone,
              customer_name: newOrder.customerName,
              address: newOrder.address,
              stamps: nextStamps,
              updated_at: new Date().toISOString()
            },
            { onConflict: "phone" }
          );
        }
      }

      await loadAllData();
      renderAllViews();
      modalRefs.walkin.hide();
      openReceiptModal(newOrder.receiptCode);
    });

    // Services CRUD
    document.getElementById("btnOpenAddServiceModal").addEventListener("click", () => {
      document.getElementById("serviceModalTitle").textContent = "Tambah Layanan Baru";
      document.getElementById("serviceForm").reset();
      document.getElementById("svcEditId").value = "";
      document.getElementById("svcActive").checked = true;
      modalRefs.service.show();
    });

    document.getElementById("servicesTableBody").addEventListener("click", async (e) => {
      const editBtn = e.target.closest(".btn-edit-service");
      if (editBtn) {
        const s = state.services.find((x) => x.id === editBtn.dataset.id);
        if (!s) return;
        document.getElementById("serviceModalTitle").textContent = "Edit Layanan";
        document.getElementById("svcEditId").value = s.id;
        document.getElementById("svcCategory").value = s.category;
        document.getElementById("svcUnit").value = s.unit;
        document.getElementById("svcName").value = s.name;
        document.getElementById("svcShortName").value = s.shortName;
        document.getElementById("svcPrice").value = s.price;
        document.getElementById("svcMinQty").value = s.minQty;
        document.getElementById("svcDuration").value = s.duration;
        document.getElementById("svcPrepaid").checked = s.prepaidRequired;
        document.getElementById("svcActive").checked = s.isActive;
        modalRefs.service.show();
        return;
      }

      const delBtn = e.target.closest(".btn-delete-service");
      if (delBtn && confirm("Hapus layanan ini dari katalog?")) {
        const id = delBtn.dataset.id;
        state.services = state.services.filter((x) => x.id !== id);
        writeLocalJson(LOCAL_KEYS.SERVICES, state.services);
        if (supabaseReady) await supabaseClient.from("services").delete().eq("id", id);
        renderServicesTable();
      }
    });

    document.getElementById("serviceForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = document.getElementById("svcEditId").value;
      const category = document.getElementById("svcCategory").value;
      const shortName = document.getElementById("svcShortName").value.trim();
      const id =
        editId ||
        `${category}-${shortName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Date.now().toString().slice(-4)}`;

      const svc = {
        id,
        category,
        unit: document.getElementById("svcUnit").value,
        name: document.getElementById("svcName").value.trim(),
        shortName,
        price: Number(document.getElementById("svcPrice").value || 0),
        minQty: Number(document.getElementById("svcMinQty").value || 1),
        duration: document.getElementById("svcDuration").value.trim(),
        prepaidRequired: document.getElementById("svcPrepaid").checked,
        isActive: document.getElementById("svcActive").checked,
        sortOrder: editId ? (state.services.find((x) => x.id === editId)?.sortOrder || 50) : state.services.length + 1
      };

      const idx = state.services.findIndex((x) => x.id === id);
      if (idx !== -1) state.services[idx] = svc;
      else state.services.push(svc);
      writeLocalJson(LOCAL_KEYS.SERVICES, state.services);

      if (supabaseReady) {
        await supabaseClient.from("services").upsert(
          {
            id: svc.id,
            category: svc.category,
            name: svc.name,
            short_name: svc.shortName,
            price: svc.price,
            unit: svc.unit,
            min_qty: svc.minQty,
            duration: svc.duration,
            prepaid_required: svc.prepaidRequired,
            is_active: svc.isActive,
            sort_order: svc.sortOrder
          },
          { onConflict: "id" }
        );
      }

      renderServicesTable();
      modalRefs.service.hide();
    });

    // Customers CRM
    document.getElementById("customerSearchInput").addEventListener("input", renderCustomersTable);
    document.getElementById("customerSortSelect").addEventListener("change", renderCustomersTable);
    document.getElementById("customersTableBody").addEventListener("click", async (e) => {
      const stampBtn = e.target.closest(".btn-cust-stamp");
      if (stampBtn) {
        const cust = state.customers.find((c) => c.normPhone === stampBtn.dataset.phone);
        if (!cust) return;
        const maxT = Number(state.settings.loyaltyTarget || 5);
        cust.stamps = Math.max(0, Math.min(maxT, cust.stamps + Number(stampBtn.dataset.delta)));
        const localMap = readLocalJson(LOCAL_KEYS.LOYALTY, {});
        localMap[cust.normPhone] = cust.stamps;
        writeLocalJson(LOCAL_KEYS.LOYALTY, localMap);

        if (supabaseReady) {
          await supabaseClient.from("loyalty_members").upsert(
            {
              phone: cust.normPhone,
              customer_name: cust.customerName,
              address: cust.address,
              stamps: cust.stamps,
              updated_at: new Date().toISOString()
            },
            { onConflict: "phone" }
          );
        }
        renderCustomersTable();
        return;
      }

      const histBtn = e.target.closest(".btn-cust-history");
      if (histBtn) {
        const cust = state.customers.find((c) => c.normPhone === histBtn.dataset.phone);
        if (!cust) return;
        document.getElementById("custHistTitle").textContent = `Riwayat Transaksi — ${cust.customerName}`;
        document.getElementById("custHistBody").innerHTML = cust.orders.length
          ? cust.orders
              .map(
                (o) => `
              <tr>
                <td class="fw-bold">${escapeHtml(o.receiptCode)}</td>
                <td>${escapeHtml(getOrderDateIso(o))}</td>
                <td>${escapeHtml(o.serviceName)} (${o.qty} ${o.unit})</td>
                <td><span class="badge ${getStatusBadgeClass(o.statusIndex)}">${escapeHtml(getStatusMeta(o.statusIndex).label)}</span></td>
                <td class="text-end fw-bold">${formatIDR(o.total)}</td>
              </tr>`
              )
              .join("")
          : '<tr><td colspan="5" class="text-center text-muted">Belum ada transaksi.</td></tr>';
        modalRefs.custHistory.show();
      }
    });

    // Promos & Site Settings
    document.getElementById("btnOpenAddPromoModal").addEventListener("click", () => {
      document.getElementById("promoForm").reset();
      document.getElementById("prmActive").checked = true;
      modalRefs.promo.show();
    });

    document.getElementById("promoForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const promo = {
        code: document.getElementById("prmCode").value.trim().toUpperCase(),
        discountType: document.getElementById("prmType").value,
        discountValue: Number(document.getElementById("prmValue").value || 0),
        description: document.getElementById("prmDesc").value.trim(),
        isActive: document.getElementById("prmActive").checked
      };
      const idx = state.promos.findIndex((p) => p.code === promo.code);
      if (idx !== -1) state.promos[idx] = promo;
      else state.promos.unshift(promo);
      writeLocalJson(LOCAL_KEYS.PROMOS, state.promos);

      if (supabaseReady) {
        await supabaseClient.from("promos").upsert(
          {
            code: promo.code,
            discount_type: promo.discountType,
            discount_value: promo.discountValue,
            description: promo.description,
            is_active: promo.isActive
          },
          { onConflict: "code" }
        );
      }
      renderPromosAndSettings();
      modalRefs.promo.hide();
    });

    document.getElementById("promosTableBody").addEventListener("click", async (e) => {
      const toggleBtn = e.target.closest(".btn-toggle-promo");
      if (toggleBtn) {
        const promo = state.promos.find((p) => p.code === toggleBtn.dataset.code);
        if (!promo) return;
        promo.isActive = !promo.isActive;
        writeLocalJson(LOCAL_KEYS.PROMOS, state.promos);
        if (supabaseReady) await supabaseClient.from("promos").update({ is_active: promo.isActive }).eq("code", promo.code);
        renderPromosAndSettings();
        return;
      }
      const delBtn = e.target.closest(".btn-delete-promo");
      if (delBtn && confirm(`Hapus promo ${delBtn.dataset.code}?`)) {
        const code = delBtn.dataset.code;
        state.promos = state.promos.filter((p) => p.code !== code);
        writeLocalJson(LOCAL_KEYS.PROMOS, state.promos);
        if (supabaseReady) await supabaseClient.from("promos").delete().eq("code", code);
        renderPromosAndSettings();
      }
    });

    document.getElementById("siteSettingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      state.settings = {
        ...state.settings,
        id: "main",
        tagline: document.getElementById("setTagline").value.trim(),
        weekdayHours: document.getElementById("setWeekdayHours").value.trim(),
        weekendHours: document.getElementById("setWeekendHours").value.trim(),
        pickupWindow: document.getElementById("setPickupWindow").value.trim(),
        whatsappNumber: normalizePhone(document.getElementById("setWaNumber").value),
        whatsappDisplay: document.getElementById("setWaDisplay").value.trim(),
        outletAddress: document.getElementById("setOutletAddress").value.trim(),
        mapsUrl: document.getElementById("setMapsUrl").value.trim(),
        loyaltyTarget: Number(document.getElementById("setLoyaltyTarget").value || 5),
        loyaltyRewardDiscount: Number(document.getElementById("setLoyaltyDiscount").value || 7000),
        promoBannerEnabled: document.getElementById("setBannerEnabled").checked,
        promoBannerText: document.getElementById("setBannerText").value.trim()
      };
      writeLocalJson(LOCAL_KEYS.SETTINGS, state.settings);

      if (supabaseReady) {
        await supabaseClient.from("site_settings").upsert(
          {
            id: "main",
            brand_name: state.settings.brandName,
            tagline: state.settings.tagline,
            weekday_hours: state.settings.weekdayHours,
            weekend_hours: state.settings.weekendHours,
            pickup_window: state.settings.pickupWindow,
            whatsapp_number: state.settings.whatsappNumber,
            whatsapp_display: state.settings.whatsappDisplay,
            outlet_address: state.settings.outletAddress,
            maps_url: state.settings.mapsUrl,
            promo_banner_enabled: state.settings.promoBannerEnabled,
            promo_banner_text: state.settings.promoBannerText,
            loyalty_target: state.settings.loyaltyTarget,
            loyalty_reward_discount: state.settings.loyaltyRewardDiscount,
            updated_at: new Date().toISOString()
          },
          { onConflict: "id" }
        );
      }
      renderCustomersTable();
      alert("Pengaturan konten website berhasil disimpan!");
    });

    // Staff CRUD
    document.getElementById("btnOpenAddStaffModal").addEventListener("click", () => {
      document.getElementById("staffModalTitle").textContent = "Tambah Akun Karyawan";
      document.getElementById("staffForm").reset();
      document.getElementById("stfEditId").value = "";
      document.getElementById("stfUsername").disabled = false;
      document.getElementById("stfPassHint").textContent = "(Wajib untuk akun baru)";
      document.getElementById("stfActive").checked = true;
      modalRefs.staff.show();
    });

    document.getElementById("staffTableBody").addEventListener("click", async (e) => {
      const editBtn = e.target.closest(".btn-edit-staff");
      if (editBtn) {
        const u = state.staff.find((x) => String(x.id) === editBtn.dataset.id);
        if (!u) return;
        document.getElementById("staffModalTitle").textContent = "Edit Akun Karyawan";
        document.getElementById("stfEditId").value = u.id;
        document.getElementById("stfUsername").value = u.username;
        document.getElementById("stfUsername").disabled = true;
        document.getElementById("stfRole").value = u.role;
        document.getElementById("stfFullName").value = u.fullName;
        document.getElementById("stfPhone").value = u.phone || "";
        document.getElementById("stfPassword").value = "";
        document.getElementById("stfPassHint").textContent = "(Kosongkan jika tidak ubah)";
        document.getElementById("stfActive").checked = u.isActive;
        modalRefs.staff.show();
        return;
      }
      const delBtn = e.target.closest(".btn-delete-staff");
      if (delBtn && confirm("Hapus akun karyawan ini?")) {
        const id = Number(delBtn.dataset.id);
        state.staff = state.staff.filter((x) => x.id !== id);
        writeLocalJson(LOCAL_KEYS.STAFF, state.staff);
        if (supabaseReady) await supabaseClient.from("staff_accounts").delete().eq("id", id);
        renderStaffTable();
      }
    });

    document.getElementById("staffForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = document.getElementById("stfEditId").value;
      const username = document.getElementById("stfUsername").value.trim().toLowerCase();
      const rawPass = document.getElementById("stfPassword").value;

      if (!editId && !rawPass) {
        alert("Password wajib diisi untuk akun baru.");
        return;
      }

      const existing = editId ? state.staff.find((x) => String(x.id) === editId) : null;
      const passwordHash = rawPass ? await hashPassword(rawPass) : existing.passwordHash;
      const staffObj = {
        id: editId ? Number(editId) : Date.now(),
        username,
        fullName: document.getElementById("stfFullName").value.trim(),
        role: document.getElementById("stfRole").value,
        phone: document.getElementById("stfPhone").value.trim(),
        passwordHash,
        isActive: document.getElementById("stfActive").checked
      };

      if (supabaseReady) {
        if (editId) {
          await supabaseClient
            .from("staff_accounts")
            .update({
              full_name: staffObj.fullName,
              role: staffObj.role,
              phone: staffObj.phone,
              password_hash: staffObj.passwordHash,
              is_active: staffObj.isActive
            })
            .eq("id", Number(editId));
        } else {
          await supabaseClient.from("staff_accounts").insert([
            {
              username: staffObj.username,
              full_name: staffObj.fullName,
              role: staffObj.role,
              phone: staffObj.phone,
              password_hash: staffObj.passwordHash,
              is_active: staffObj.isActive
            }
          ]);
        }
        await loadAllData();
      } else {
        if (editId) {
          const idx = state.staff.findIndex((x) => String(x.id) === editId);
          if (idx !== -1) state.staff[idx] = staffObj;
        } else {
          state.staff.push(staffObj);
        }
        writeLocalJson(LOCAL_KEYS.STAFF, state.staff);
      }

      renderStaffTable();
      modalRefs.staff.hide();
    });

    // Finance & Expenses
    const monthInput = document.getElementById("financeMonthFilter");
    monthInput.value = new Date().toISOString().slice(0, 7);
    monthInput.addEventListener("change", renderFinance);

    document.getElementById("btnOpenExpenseModal").addEventListener("click", () => {
      document.getElementById("expenseForm").reset();
      document.getElementById("expDate").value = new Date().toISOString().slice(0, 10);
      modalRefs.expense.show();
    });

    document.getElementById("expenseForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const exp = {
        id: Date.now(),
        expenseDate: document.getElementById("expDate").value,
        category: document.getElementById("expCategory").value,
        description: document.getElementById("expDesc").value.trim(),
        amount: Number(document.getElementById("expAmount").value || 0),
        recordedBy: currentUser ? currentUser.username : "owner"
      };

      if (supabaseReady) {
        await supabaseClient.from("expenses").insert([
          {
            expense_date: exp.expenseDate,
            category: exp.category,
            description: exp.description,
            amount: exp.amount,
            recorded_by: exp.recordedBy
          }
        ]);
        await loadAllData();
      } else {
        state.expenses.unshift(exp);
        writeLocalJson(LOCAL_KEYS.EXPENSES, state.expenses);
      }

      renderFinance();
      modalRefs.expense.hide();
    });

    document.getElementById("finExpenseBody").addEventListener("click", async (e) => {
      const delBtn = e.target.closest(".btn-delete-expense");
      if (!delBtn || !confirm("Hapus catatan pengeluaran ini?")) return;
      const id = Number(delBtn.dataset.id);
      state.expenses = state.expenses.filter((x) => x.id !== id);
      writeLocalJson(LOCAL_KEYS.EXPENSES, state.expenses);
      if (supabaseReady) await supabaseClient.from("expenses").delete().eq("id", id);
      renderFinance();
    });

    document.getElementById("btnExportExcel").addEventListener("click", exportFinanceExcel);
    document.getElementById("btnExportPdf").addEventListener("click", exportFinancePdfPrint);
  }

  // ---------- Initialize ----------
  document.addEventListener("DOMContentLoaded", async () => {
    initAuth();
    bindEvents();
    await initSupabase();

    const saved = readLocalJson(LOCAL_KEYS.SESSION, null);
    if (saved && saved.username && saved.role) {
      await enterAdminApp(saved);
    }
  });
})();
