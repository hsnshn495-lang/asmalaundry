(function () {
  "use strict";

  const DATA = window.ASMA_DATA;
  const SUPABASE_CFG = window.ASMA_SUPABASE_CONFIG || {};
  const STORAGE_KEYS = {
    ORDERS: "asma_laundry_orders_v1",
    STAMPS: "asma_laundry_stamps_v1",
    COUNTER: "asma_laundry_receipt_seq_v1"
  };

  let supabaseClient = null;
  let supabaseReady = false;
  let activePromo = null;
  let pendingOrderDraft = null;
  let currentTrackedCode = "ASMA-101";
  let selectedPaymentMethod = "QRIS";
  let paymentTimerInterval = null;
  let paymentModalInstance = null;

  // ---------- Helpers ----------
  function formatIDR(amount) {
    return "Rp " + Number(amount || 0).toLocaleString("id-ID");
  }

  function normalizePhone(phone) {
    return String(phone || "").replace(/\D/g, "");
  }

  function updateDbBadge(state, detail) {
    const badge = document.getElementById("dbConnectionBadge");
    if (!badge) return;
    if (state === "connected") {
      badge.className = "badge bg-success-subtle text-success-emphasis rounded-pill px-3 py-2";
      badge.innerHTML = '<i class="bi bi-cloud-check-fill me-1"></i>Terhubung ke Supabase';
      badge.title = "Data tersimpan secara real-time di Supabase";
    } else if (state === "error") {
      badge.className = "badge bg-warning-subtle text-warning-emphasis rounded-pill px-3 py-2";
      badge.innerHTML = '<i class="bi bi-exclamation-triangle-fill me-1"></i>Supabase Error (Mode Lokal)';
      badge.title = detail || "Periksa URL, Anon Key, atau jalankan supabase/schema.sql";
    } else {
      badge.className = "badge bg-secondary-subtle text-secondary-emphasis rounded-pill px-3 py-2";
      badge.innerHTML = '<i class="bi bi-hdd me-1"></i>Mode Lokal (Belum Config Supabase)';
      badge.title = "Isi URL & Anon Key di js/supabase-config.js untuk mengaktifkan Supabase";
    }
  }

  async function initSupabase() {
    const url = String(SUPABASE_CFG.url || "").trim();
    const anonKey = String(SUPABASE_CFG.anonKey || "").trim();

    if (!url || !anonKey || !window.supabase || typeof window.supabase.createClient !== "function") {
      supabaseClient = null;
      supabaseReady = false;
      updateDbBadge("local");
      return false;
    }

    try {
      supabaseClient = window.supabase.createClient(url, anonKey);
      const { error } = await supabaseClient
        .from("orders")
        .select("receipt_code", { count: "exact", head: true });

      if (error) {
        console.warn("Supabase connection check failed:", error.message);
        supabaseReady = false;
        updateDbBadge("error", error.message);
        return false;
      }

      supabaseReady = true;
      updateDbBadge("connected");
      return true;
    } catch (err) {
      console.warn("Supabase initialization error:", err);
      supabaseReady = false;
      updateDbBadge("error", err && err.message ? err.message : "Koneksi gagal");
      return false;
    }
  }

  function mapRowToOrder(row) {
    return {
      receiptCode: row.receipt_code,
      customerName: row.customer_name,
      phone: row.phone,
      address: row.address,
      serviceId: row.service_id,
      serviceName: row.service_name,
      qty: Number(row.qty),
      unit: row.unit,
      addonsText: row.addons_text || "Tidak ada",
      distance: row.distance || "lte2",
      deliveryFee: Number(row.delivery_fee || 0),
      total: Number(row.total || 0),
      paymentMethod: row.payment_method || "QRIS",
      paymentStatus: row.payment_status || "Lunas",
      orderSource: row.order_source || "website",
      notes: row.notes || "",
      statusIndex: Number(row.status_index || 0),
      pickupDate: row.pickup_date || "",
      pickupSlot: row.pickup_slot || "",
      loyaltyClaimed: Boolean(row.loyalty_claimed),
      createdAt: row.created_at_label || row.created_at || ""
    };
  }

  function mapOrderToRow(order) {
    return {
      receipt_code: order.receiptCode,
      customer_name: order.customerName,
      phone: order.phone,
      address: order.address,
      service_id: order.serviceId,
      service_name: order.serviceName,
      qty: Number(order.qty),
      unit: order.unit,
      addons_text: order.addonsText || "Tidak ada",
      distance: order.distance || "lte2",
      delivery_fee: Number(order.deliveryFee || 0),
      total: Number(order.total || 0),
      payment_method: order.paymentMethod || "QRIS",
      payment_status: order.paymentStatus || "Lunas",
      order_source: order.orderSource || "website",
      notes: order.notes || "",
      status_index: Number(order.statusIndex || 0),
      pickup_date: order.pickupDate || null,
      pickup_slot: order.pickupSlot || "",
      loyalty_claimed: Boolean(order.loyaltyClaimed),
      created_at_label: order.createdAt || ""
    };
  }

  function getLocalOrders() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {
      // Fallback to seed orders
    }
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(DATA.seedOrders));
    return [...DATA.seedOrders];
  }

  function saveLocalOrders(orders) {
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
  }

  async function fetchOrders() {
    if (supabaseReady && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapRowToOrder);
        if (mapped.length > 0) {
          saveLocalOrders(mapped);
          return mapped;
        }
      } else if (error) {
        console.warn("Supabase fetchOrders error:", error.message);
      }
    }
    return getLocalOrders();
  }

  async function persistNewOrder(order) {
    const localOrders = getLocalOrders();
    localOrders.unshift(order);
    saveLocalOrders(localOrders);

    if (supabaseReady && supabaseClient) {
      const { error } = await supabaseClient.from("orders").insert([mapOrderToRow(order)]);
      if (error) {
        console.warn("Supabase insert order error:", error.message);
        updateDbBadge("error", error.message);
      }
    }
  }

  async function persistOrderStatus(receiptCode, nextStatusIndex) {
    const localOrders = getLocalOrders();
    const idx = localOrders.findIndex((o) => o.receiptCode === receiptCode);
    if (idx !== -1) {
      localOrders[idx].statusIndex = nextStatusIndex;
      saveLocalOrders(localOrders);
    }

    if (supabaseReady && supabaseClient) {
      const { error } = await supabaseClient
        .from("orders")
        .update({ status_index: nextStatusIndex })
        .eq("receipt_code", receiptCode);
      if (error) {
        console.warn("Supabase update status error:", error.message);
      }
    }
  }

  async function fetchLoyaltyStamps() {
    if (supabaseReady && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("loyalty_members")
        .select("stamps")
        .eq("phone", "default")
        .maybeSingle();

      if (!error && data && typeof data.stamps === "number") {
        const clamped = Math.max(0, Math.min(5, data.stamps));
        localStorage.setItem(STORAGE_KEYS.STAMPS, String(clamped));
        return clamped;
      }
    }

    const rawStamps = localStorage.getItem(STORAGE_KEYS.STAMPS);
    let stamps = rawStamps === null ? 2 : Number(rawStamps);
    if (!Number.isFinite(stamps) || stamps < 0) stamps = 2;
    if (rawStamps === null) localStorage.setItem(STORAGE_KEYS.STAMPS, String(stamps));
    return Math.min(5, stamps);
  }

  async function persistLoyaltyStamps(stamps, customerName) {
    const clamped = Math.max(0, Math.min(5, Number(stamps) || 0));
    localStorage.setItem(STORAGE_KEYS.STAMPS, String(clamped));

    if (supabaseReady && supabaseClient) {
      const { error } = await supabaseClient.from("loyalty_members").upsert(
        {
          phone: "default",
          customer_name: customerName || "Member Demo ASMA",
          stamps: clamped,
          updated_at: new Date().toISOString()
        },
        { onConflict: "phone" }
      );
      if (error) {
        console.warn("Supabase upsert loyalty error:", error.message);
      }
    }
    return clamped;
  }

  async function syncRemoteCatalogPromosAndSettings() {
    if (!supabaseReady || !supabaseClient) return;

    try {
      // 1. Sync Services
      const { data: svcRows, error: svcErr } = await supabaseClient
        .from("services")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });

      if (!svcErr && Array.isArray(svcRows) && svcRows.length > 0) {
        const nextServices = {};
        const kiloanOpts = [];
        const satuanOpts = [];
        svcRows.forEach((r) => {
          const svc = {
            id: r.id,
            category: r.category,
            label: r.name,
            shortLabel: r.short_name,
            price: Number(r.price),
            unit: r.unit,
            minQty: Number(r.min_qty || 1),
            duration: r.duration,
            prepaidRequired: Boolean(r.prepaid_required)
          };
          nextServices[svc.id] = svc;
          const optHtml = `<option value="${svc.id}">${svc.label} (${formatIDR(svc.price)}/${svc.unit})</option>`;
          if (svc.category === "kiloan") kiloanOpts.push(optHtml);
          else satuanOpts.push(optHtml);
        });
        DATA.services = nextServices;

        const groupedHtml = `
          ${kiloanOpts.length ? `<optgroup label="Layanan Kiloan">${kiloanOpts.join("")}</optgroup>` : ""}
          ${satuanOpts.length ? `<optgroup label="Layanan Satuan">${satuanOpts.join("")}</optgroup>` : ""}
        `;
        ["calcService", "bookService"].forEach((id) => {
          const sel = document.getElementById(id);
          if (!sel) return;
          const prev = sel.value;
          sel.innerHTML = groupedHtml;
          if (nextServices[prev]) sel.value = prev;
          sel.dispatchEvent(new Event("change"));
        });

        const dynSection = document.getElementById("dynamicServicesSection");
        const dynList = document.getElementById("dynamicServicesList");
        if (dynSection && dynList) {
          dynSection.classList.remove("d-none");
          dynList.innerHTML = svcRows
            .map(
              (r) => `
              <div class="col-md-6">
                <div class="price-item-row">
                  <div>
                    <div class="fw-semibold">${r.name}</div>
                    <small class="text-muted">Estimasi: ${r.duration} • Min. ${r.min_qty} ${r.unit}</small>
                  </div>
                  <span class="price-amount">${formatIDR(r.price)}<small class="fw-normal text-muted">/${r.unit}</small></span>
                </div>
              </div>`
            )
            .join("");
        }
      }

      // 2. Sync Promos
      const { data: promoRows, error: promoErr } = await supabaseClient
        .from("promos")
        .select("*")
        .eq("is_active", true);

      if (!promoErr && Array.isArray(promoRows)) {
        const nextPromos = {};
        promoRows.forEach((p) => {
          const code = String(p.code || "").toUpperCase();
          nextPromos[code] = {
            code,
            discountType: p.discount_type || "percent",
            discountPercent: p.discount_type === "percent" ? Number(p.discount_value) : 0,
            discountValue: Number(p.discount_value),
            description: p.description || ""
          };
        });
        DATA.promoCodes = nextPromos;
      }

      // 3. Sync Site Settings
      const { data: settingsRow, error: setErr } = await supabaseClient
        .from("site_settings")
        .select("*")
        .eq("id", "main")
        .maybeSingle();

      if (!setErr && settingsRow) {
        const waNum = String(settingsRow.whatsapp_number || "62895617210609").replace(/\D/g, "");
        const taglineEl = document.getElementById("siteTaglineBadge");
        if (taglineEl) taglineEl.innerHTML = `<i class="bi bi-stars"></i> ${settingsRow.tagline}`;
        const weekdayEl = document.getElementById("siteWeekdayHours");
        if (weekdayEl) weekdayEl.textContent = settingsRow.weekday_hours;
        const weekendEl = document.getElementById("siteWeekendHours");
        if (weekendEl) weekendEl.textContent = settingsRow.weekend_hours;
        const pickupEl = document.getElementById("sitePickupWindow");
        if (pickupEl) pickupEl.textContent = settingsRow.pickup_window;
        const addrEl = document.getElementById("siteOutletAddress");
        if (addrEl) addrEl.textContent = settingsRow.outlet_address;
        const mapsBtn = document.getElementById("siteMapsBtn");
        if (mapsBtn && settingsRow.maps_url) mapsBtn.href = settingsRow.maps_url;

        const footerTag = document.getElementById("siteFooterTagline");
        if (footerTag) footerTag.textContent = settingsRow.tagline;
        const footerHours = document.getElementById("siteFooterHours");
        if (footerHours) {
          footerHours.textContent = `Senin–Jumat: ${settingsRow.weekday_hours} • Sabtu–Minggu: ${settingsRow.weekend_hours}`;
        }
        const footerWa = document.getElementById("siteFooterWaLink");
        if (footerWa) {
          footerWa.href = `https://wa.me/${waNum}`;
          footerWa.textContent = settingsRow.whatsapp_display || waNum;
        }
        const heroWa = document.getElementById("siteHeroWaBtn");
        if (heroWa) {
          heroWa.href = `https://wa.me/${waNum}?text=Halo%20ASMA%20Laundry%2C%20saya%20ingin%20tanya%20lokasi%20dan%20layanan%20laundry.`;
        }
        const waFab = document.getElementById("waFabBtn");
        if (waFab) {
          waFab.href = `https://wa.me/${waNum}?text=Halo%20ASMA%20Laundry%2C%20saya%20ingin%20konsultasi%20atau%20memesan%20layanan%20laundry.`;
        }

        const banner = document.getElementById("sitePromoBanner");
        const bannerText = document.getElementById("sitePromoBannerText");
        if (banner && bannerText && settingsRow.promo_banner_enabled && settingsRow.promo_banner_text) {
          bannerText.textContent = settingsRow.promo_banner_text;
          banner.classList.remove("d-none");
          banner.classList.add("d-flex");
        }

        if (typeof settingsRow.loyalty_reward_discount === "number") {
          DATA.loyaltyRewardDiscount = settingsRow.loyalty_reward_discount;
        }
      }
    } catch (err) {
      console.warn("Optional admin tables sync skipped:", err);
    }
  }

  function generateReceiptCode(orders) {
    let seq = Number(localStorage.getItem(STORAGE_KEYS.COUNTER) || 202601);
    const existingCodes = new Set(orders.map((o) => o.receiptCode.toUpperCase()));
    let candidate = `ASMA-${seq}`;
    while (existingCodes.has(candidate)) {
      seq += 1;
      candidate = `ASMA-${seq}`;
    }
    localStorage.setItem(STORAGE_KEYS.COUNTER, String(seq + 1));
    return candidate;
  }

  function computeServiceEstimate({
    serviceId,
    rawQty,
    packingChecked,
    packingPrice,
    extraChecked,
    extraTierPrice,
    extraQty
  }) {
    const service = DATA.services[serviceId] || DATA.services["kiloan-reguler-cs"];
    const numericQty = Number(rawQty);
    const safeRawQty = Number.isFinite(numericQty) && numericQty > 0 ? numericQty : service.minQty;

    const isKiloan = service.category === "kiloan";
    const belowMinKiloan = isKiloan && safeRawQty < service.minQty;
    const effectiveQty = isKiloan ? Math.max(service.minQty, safeRawQty) : Math.max(1, Math.round(safeRawQty));

    const baseCost = effectiveQty * service.price;
    const packingCost = packingChecked ? Number(packingPrice || 0) : 0;
    const safeExtraQty = Math.max(1, Math.round(Number(extraQty) || 1));
    const extraCost = extraChecked ? Number(extraTierPrice || 0) * safeExtraQty : 0;
    const addonsCost = packingCost + extraCost;

    const addonDescriptions = [];
    if (packingChecked) addonDescriptions.push(`Packing Plastik (${formatIDR(packingCost)})`);
    if (extraChecked) addonDescriptions.push(`Extra Care ${safeExtraQty} pc (${formatIDR(extraCost)})`);

    return {
      service,
      isKiloan,
      belowMinKiloan,
      effectiveQty,
      baseCost,
      addonsCost,
      subtotal: baseCost + addonsCost,
      addonsText: addonDescriptions.length ? addonDescriptions.join(", ") : "Tidak ada"
    };
  }

  function computeDeliveryFee(distance, isKiloan, effectiveQty) {
    if (distance === "gt2") {
      return {
        fee: 0,
        label: "Dikonfirmasi Admin (> 2 km)",
        isFree: false,
        isOutOfRadius: true
      };
    }
    if (isKiloan && effectiveQty >= 4) {
      return {
        fee: 0,
        label: "GRATIS (≤ 2 km & ≥ 4 kg)",
        isFree: true,
        isOutOfRadius: false
      };
    }
    return {
      fee: 5000,
      label: "Rp 5.000 (PP)",
      isFree: false,
      isOutOfRadius: false
    };
  }

  function syncQtyFieldMeta(serviceId, labelEl, unitEl, inputEl) {
    const service = DATA.services[serviceId];
    if (!service) return;
    if (service.category === "kiloan") {
      labelEl.textContent = "Berat Cucian (Kg)";
      unitEl.textContent = "kg";
      inputEl.step = "0.5";
      inputEl.min = "1";
    } else {
      labelEl.textContent = "Jumlah Item (Pcs)";
      unitEl.textContent = "pcs";
      inputEl.step = "1";
      inputEl.min = "1";
      if (Number(inputEl.value) < 1) inputEl.value = "1";
    }
  }

  // ---------- 1. Navbar Scroll Effect ----------
  function initNavbar() {
    const navbar = document.getElementById("mainNavbar");
    window.addEventListener("scroll", () => {
      navbar.classList.toggle("scrolled", window.scrollY > 20);
    });
  }

  // ---------- 2. Price Calculator ----------
  function initCalculator() {
    const calcService = document.getElementById("calcService");
    const calcQty = document.getElementById("calcQty");
    const calcQtyLabel = document.getElementById("calcQtyLabel");
    const calcQtyUnit = document.getElementById("calcQtyUnit");
    const calcMinWarning = document.getElementById("calcMinWarning");

    const calcPackingCheck = document.getElementById("calcPackingCheck");
    const calcPackingTier = document.getElementById("calcPackingTier");
    const calcPackingTile = document.getElementById("calcPackingTile");

    const calcExtraCheck = document.getElementById("calcExtraCheck");
    const calcExtraTier = document.getElementById("calcExtraTier");
    const calcExtraQty = document.getElementById("calcExtraQty");
    const calcExtraTile = document.getElementById("calcExtraTile");

    const calcDurationBadge = document.getElementById("calcDurationBadge");
    const calcSummaryService = document.getElementById("calcSummaryService");
    const calcEffectiveQtyText = document.getElementById("calcEffectiveQtyText");
    const calcBaseCost = document.getElementById("calcBaseCost");
    const calcAddonsCost = document.getElementById("calcAddonsCost");
    const calcTotalCost = document.getElementById("calcTotalCost");
    const btnUseEstimate = document.getElementById("btnUseEstimate");

    function updateCalculator() {
      syncQtyFieldMeta(calcService.value, calcQtyLabel, calcQtyUnit, calcQty);

      calcPackingTier.disabled = !calcPackingCheck.checked;
      calcPackingTile.classList.toggle("active", calcPackingCheck.checked);

      calcExtraTier.disabled = !calcExtraCheck.checked;
      calcExtraQty.disabled = !calcExtraCheck.checked;
      calcExtraTile.classList.toggle("active", calcExtraCheck.checked);

      const est = computeServiceEstimate({
        serviceId: calcService.value,
        rawQty: calcQty.value,
        packingChecked: calcPackingCheck.checked,
        packingPrice: calcPackingTier.value,
        extraChecked: calcExtraCheck.checked,
        extraTierPrice: calcExtraTier.value,
        extraQty: calcExtraQty.value
      });

      calcMinWarning.classList.toggle("d-none", !est.belowMinKiloan);
      calcDurationBadge.textContent = est.service.duration;
      calcSummaryService.textContent = est.service.shortLabel;
      calcEffectiveQtyText.textContent = `${est.effectiveQty} ${est.service.unit}`;
      calcBaseCost.textContent = formatIDR(est.baseCost);
      calcAddonsCost.textContent = formatIDR(est.addonsCost);
      calcTotalCost.textContent = formatIDR(est.subtotal);
    }

    [calcService, calcQty, calcPackingCheck, calcPackingTier, calcExtraCheck, calcExtraTier, calcExtraQty].forEach(
      (el) => {
        el.addEventListener("input", updateCalculator);
        el.addEventListener("change", updateCalculator);
      }
    );

    btnUseEstimate.addEventListener("click", () => {
      document.getElementById("bookService").value = calcService.value;
      document.getElementById("bookQty").value = calcQty.value;

      document.getElementById("bookPackingCheck").checked = calcPackingCheck.checked;
      document.getElementById("bookPackingTier").value = calcPackingTier.value;

      document.getElementById("bookExtraCheck").checked = calcExtraCheck.checked;
      document.getElementById("bookExtraTier").value = calcExtraTier.value;
      document.getElementById("bookExtraQty").value = calcExtraQty.value;

      document.getElementById("bookService").dispatchEvent(new Event("change"));
      document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
    });

    updateCalculator();
  }

  // ---------- 3. Booking Form & Payment Modal ----------
  function initBookingAndPayment() {
    const form = document.getElementById("bookingForm");
    const bookName = document.getElementById("bookName");
    const bookPhone = document.getElementById("bookPhone");
    const bookAddress = document.getElementById("bookAddress");
    const bookService = document.getElementById("bookService");
    const bookQty = document.getElementById("bookQty");
    const bookQtyLabel = document.getElementById("bookQtyLabel");
    const bookQtyUnit = document.getElementById("bookQtyUnit");
    const bookMinWarning = document.getElementById("bookMinWarning");
    const bookExpressNotice = document.getElementById("bookExpressNotice");

    const bookPackingCheck = document.getElementById("bookPackingCheck");
    const bookPackingTier = document.getElementById("bookPackingTier");
    const bookExtraCheck = document.getElementById("bookExtraCheck");
    const bookExtraTier = document.getElementById("bookExtraTier");
    const bookExtraQty = document.getElementById("bookExtraQty");

    const bookDate = document.getElementById("bookDate");
    const bookTimeSlot = document.getElementById("bookTimeSlot");
    const distanceRadios = document.querySelectorAll('input[name="bookDistance"]');
    const gt2Note = document.getElementById("gt2Note");

    const promoInput = document.getElementById("promoInput");
    const btnApplyPromo = document.getElementById("btnApplyPromo");
    const promoFeedback = document.getElementById("promoFeedback");
    const claimLoyaltyCheck = document.getElementById("claimLoyaltyCheck");

    const sumQtyText = document.getElementById("sumQtyText");
    const sumBaseCost = document.getElementById("sumBaseCost");
    const sumAddonsCost = document.getElementById("sumAddonsCost");
    const sumDeliveryCost = document.getElementById("sumDeliveryCost");
    const sumPromoRow = document.getElementById("sumPromoRow");
    const sumPromoCode = document.getElementById("sumPromoCode");
    const sumPromoDiscount = document.getElementById("sumPromoDiscount");
    const sumLoyaltyRow = document.getElementById("sumLoyaltyRow");
    const sumGrandTotal = document.getElementById("sumGrandTotal");

    const orderSuccessBanner = document.getElementById("orderSuccessBanner");
    const generatedReceiptCode = document.getElementById("generatedReceiptCode");
    const btnTrackNewOrder = document.getElementById("btnTrackNewOrder");

    // Set default pickup date to today
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const todayIso = `${yyyy}-${mm}-${dd}`;
    bookDate.value = todayIso;
    bookDate.min = todayIso;

    function getSelectedDistance() {
      const checked = document.querySelector('input[name="bookDistance"]:checked');
      return checked ? checked.value : "lte2";
    }

    function calculateBookingTotals() {
      syncQtyFieldMeta(bookService.value, bookQtyLabel, bookQtyUnit, bookQty);

      bookPackingTier.disabled = !bookPackingCheck.checked;
      bookExtraTier.disabled = !bookExtraCheck.checked;
      bookExtraQty.disabled = !bookExtraCheck.checked;

      const est = computeServiceEstimate({
        serviceId: bookService.value,
        rawQty: bookQty.value,
        packingChecked: bookPackingCheck.checked,
        packingPrice: bookPackingTier.value,
        extraChecked: bookExtraCheck.checked,
        extraTierPrice: bookExtraTier.value,
        extraQty: bookExtraQty.value
      });

      bookMinWarning.classList.toggle("d-none", !est.belowMinKiloan);
      bookExpressNotice.classList.toggle("d-none", !est.service.prepaidRequired);

      const distance = getSelectedDistance();
      gt2Note.classList.toggle("d-none", distance !== "gt2");

      const delivery = computeDeliveryFee(distance, est.isKiloan, est.effectiveQty);

      let promoDiscount = 0;
      if (activePromo) {
        if (activePromo.discountType === "nominal") {
          promoDiscount = Math.min(est.subtotal, Number(activePromo.discountValue || 0));
        } else {
          const pct = Number(activePromo.discountValue || activePromo.discountPercent || 0);
          promoDiscount = Math.round((est.subtotal * pct) / 100);
        }
      }
      const loyaltyDiscount = claimLoyaltyCheck.checked ? DATA.loyaltyRewardDiscount : 0;

      const rawGrandTotal = est.subtotal + delivery.fee - promoDiscount - loyaltyDiscount;
      const grandTotal = Math.max(0, rawGrandTotal);

      sumQtyText.textContent = `${est.effectiveQty} ${est.service.unit}`;
      sumBaseCost.textContent = formatIDR(est.baseCost);
      sumAddonsCost.textContent = formatIDR(est.addonsCost);
      sumDeliveryCost.textContent = delivery.label;

      sumPromoRow.classList.toggle("d-none", promoDiscount === 0);
      if (activePromo) {
        sumPromoCode.textContent = activePromo.code;
        sumPromoDiscount.textContent = `-${formatIDR(promoDiscount)}`;
      }

      sumLoyaltyRow.classList.toggle("d-none", loyaltyDiscount === 0);
      sumGrandTotal.textContent = formatIDR(grandTotal);

      return {
        est,
        distance,
        delivery,
        promoDiscount,
        loyaltyDiscount,
        grandTotal
      };
    }

    bookService.addEventListener("change", () => {
      const service = DATA.services[bookService.value];
      if (service && service.prepaidRequired) {
        bookTimeSlot.value = "Express (Fleksibel 07.00–20.00 WIB)";
      } else if (bookTimeSlot.value.startsWith("Express")) {
        bookTimeSlot.value = "16.00 – 17.30 WIB";
      }
      calculateBookingTotals();
    });

    [
      bookQty,
      bookPackingCheck,
      bookPackingTier,
      bookExtraCheck,
      bookExtraTier,
      bookExtraQty,
      claimLoyaltyCheck,
      ...distanceRadios
    ].forEach((el) => {
      el.addEventListener("input", calculateBookingTotals);
      el.addEventListener("change", calculateBookingTotals);
    });

    btnApplyPromo.addEventListener("click", () => {
      const code = promoInput.value.trim().toUpperCase();
      if (!code) {
        activePromo = null;
        promoFeedback.textContent = "";
        calculateBookingTotals();
        return;
      }
      const found = DATA.promoCodes[code];
      if (found) {
        activePromo = found;
        promoFeedback.className = "d-block mt-1 text-info fw-semibold";
        promoFeedback.textContent = `Promo ${found.code} aktif: ${found.description}`;
      } else {
        activePromo = null;
        promoFeedback.className = "d-block mt-1 text-warning";
        promoFeedback.textContent = 'Kode promo tidak dikenali. Gunakan "HEMAT10" untuk diskon 10%.';
      }
      calculateBookingTotals();
    });

    // Payment Modal setup
    const paymentModalEl = document.getElementById("paymentModal");
    paymentModalInstance = new bootstrap.Modal(paymentModalEl);

    function startPaymentTimer() {
      clearInterval(paymentTimerInterval);
      let remainingSeconds = 15 * 60 - 1;
      const countdownEl = document.getElementById("payCountdown");

      function renderTimer() {
        const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
        const secs = String(remainingSeconds % 60).padStart(2, "0");
        countdownEl.textContent = `${mins}:${secs}`;
      }

      renderTimer();
      paymentTimerInterval = setInterval(() => {
        if (remainingSeconds > 0) {
          remainingSeconds -= 1;
          renderTimer();
        } else {
          clearInterval(paymentTimerInterval);
        }
      }, 1000);
    }

    paymentModalEl.addEventListener("hidden.bs.modal", () => {
      clearInterval(paymentTimerInterval);
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      form.classList.add("was-validated");
      if (!form.checkValidity()) {
        const firstInvalid = form.querySelector(":invalid");
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      const calc = calculateBookingTotals();
      pendingOrderDraft = {
        customerName: bookName.value.trim(),
        phone: bookPhone.value.trim(),
        address: bookAddress.value.trim(),
        serviceId: calc.est.service.id,
        serviceName: calc.est.service.label,
        qty: calc.est.effectiveQty,
        unit: calc.est.service.unit,
        addonsText: calc.est.addonsText,
        distance: calc.distance,
        deliveryFee: calc.delivery.fee,
        total: calc.grandTotal,
        pickupDate: bookDate.value,
        pickupSlot: bookTimeSlot.value,
        loyaltyClaimed: claimLoyaltyCheck.checked
      };

      document.getElementById("payModalTotal").textContent = formatIDR(calc.grandTotal);
      document.getElementById("payModalOrderDesc").textContent =
        `${pendingOrderDraft.customerName} • ${calc.est.service.shortLabel} (${pendingOrderDraft.qty} ${pendingOrderDraft.unit})`;

      startPaymentTimer();
      paymentModalInstance.show();
    });

    const btnSimulatePaySuccess = document.getElementById("btnSimulatePaySuccess");
    btnSimulatePaySuccess.addEventListener("click", async () => {
      if (!pendingOrderDraft) return;

      const originalBtnHtml = btnSimulatePaySuccess.innerHTML;
      btnSimulatePaySuccess.disabled = true;
      btnSimulatePaySuccess.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Menyimpan...';

      try {
        const orders = await fetchOrders();
        const receiptCode = generateReceiptCode(orders);
        const now = new Date();
        const timestamp = now.toLocaleString("id-ID", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        });

        const newOrder = {
          ...pendingOrderDraft,
          receiptCode,
          paymentMethod: selectedPaymentMethod,
          paymentStatus: "Lunas",
          orderSource: "website",
          notes: "",
          statusIndex: 0,
          createdAt: `${timestamp} WIB`
        };

        await persistNewOrder(newOrder);

        // Also register/update customer CRM entry in loyalty_members by phone
        if (supabaseReady && supabaseClient) {
          const normPhone = normalizePhone(pendingOrderDraft.phone);
          if (normPhone) {
            const { data: existingCust } = await supabaseClient
              .from("loyalty_members")
              .select("stamps")
              .eq("phone", normPhone)
              .maybeSingle();
            const prevStamps = existingCust && typeof existingCust.stamps === "number" ? existingCust.stamps : 0;
            const nextCustStamps = pendingOrderDraft.loyaltyClaimed ? 0 : prevStamps + 1;
            await supabaseClient.from("loyalty_members").upsert(
              {
                phone: normPhone,
                customer_name: pendingOrderDraft.customerName,
                address: pendingOrderDraft.address,
                stamps: nextCustStamps,
                updated_at: new Date().toISOString()
              },
              { onConflict: "phone" }
            );
          }
        }

        // Update loyalty stamp count
        let currentStamps = await fetchLoyaltyStamps();
        if (pendingOrderDraft.loyaltyClaimed) {
          currentStamps = 0;
        } else {
          currentStamps = Math.min(5, currentStamps + 1);
        }
        await persistLoyaltyStamps(currentStamps, pendingOrderDraft.customerName);
        await renderLoyaltyCard();

        paymentModalInstance.hide();
        generatedReceiptCode.textContent = receiptCode;
        orderSuccessBanner.classList.remove("d-none");
        form.classList.remove("was-validated");

        // Preload in tracker
        currentTrackedCode = receiptCode;
        document.getElementById("trackingQuery").value = receiptCode;
        await renderTrackingResult(receiptCode);

        orderSuccessBanner.scrollIntoView({ behavior: "smooth", block: "center" });
      } finally {
        btnSimulatePaySuccess.disabled = false;
        btnSimulatePaySuccess.innerHTML = originalBtnHtml;
      }
    });

    btnTrackNewOrder.addEventListener("click", () => {
      document.getElementById("tracking").scrollIntoView({ behavior: "smooth" });
    });

    calculateBookingTotals();
  }

  // ---------- 4. Live Order Tracking ----------
  async function renderTrackingResult(query) {
    const orders = await fetchOrders();
    const cleanQuery = String(query || "").trim();
    const upperQuery = cleanQuery.toUpperCase();
    const phoneQuery = normalizePhone(cleanQuery);

    const found = orders.find((o) => {
      if (o.receiptCode.toUpperCase() === upperQuery) return true;
      if (phoneQuery.length >= 6 && normalizePhone(o.phone).includes(phoneQuery)) return true;
      return false;
    });

    const emptyAlert = document.getElementById("trackingEmptyAlert");
    const resultCard = document.getElementById("trackingResultCard");

    if (!found) {
      emptyAlert.classList.remove("d-none");
      resultCard.classList.add("d-none");
      return;
    }

    currentTrackedCode = found.receiptCode;
    emptyAlert.classList.add("d-none");
    resultCard.classList.remove("d-none");

    const stepInfo = DATA.trackingSteps[found.statusIndex] || DATA.trackingSteps[0];
    document.getElementById("trackReceiptBadge").textContent = found.receiptCode;
    document.getElementById("trackCurrentStatusBadge").textContent = stepInfo.label;
    document.getElementById("trackCustomerName").textContent = found.customerName;
    document.getElementById("trackOrderMeta").textContent =
      `${found.serviceName} • ${found.qty} ${found.unit} • ${found.paymentMethod} • Jadwal: ${found.pickupSlot}`;
    document.getElementById("trackTotalAmount").textContent = formatIDR(found.total);

    const container = document.getElementById("trackerStepsContainer");
    container.innerHTML = DATA.trackingSteps
      .map((step) => {
        let stateClass = "";
        if (step.key < found.statusIndex) stateClass = "completed";
        else if (step.key === found.statusIndex) stateClass = "active";

        return `
          <div class="tracker-step ${stateClass}">
            <div class="step-circle">
              <i class="bi ${step.icon}"></i>
            </div>
            <div>
              <div class="step-label">${step.label}</div>
              <small class="text-muted d-block" style="font-size: 0.72rem;">${step.desc}</small>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function initTracking() {
    const trackingForm = document.getElementById("trackingForm");
    const trackingQuery = document.getElementById("trackingQuery");
    const btnSimulateNextStep = document.getElementById("btnSimulateNextStep");

    trackingForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      await renderTrackingResult(trackingQuery.value);
    });

    document.querySelectorAll(".demo-track-chip").forEach((chip) => {
      chip.addEventListener("click", async () => {
        trackingQuery.value = chip.dataset.code;
        await renderTrackingResult(chip.dataset.code);
      });
    });

    btnSimulateNextStep.addEventListener("click", async () => {
      btnSimulateNextStep.disabled = true;
      try {
        const orders = await fetchOrders();
        const found = orders.find((o) => o.receiptCode === currentTrackedCode);
        if (!found) return;

        const currentStatus = Number(found.statusIndex || 0);
        const nextStatus = currentStatus >= DATA.trackingSteps.length - 1 ? 0 : currentStatus + 1;
        await persistOrderStatus(currentTrackedCode, nextStatus);
        await renderTrackingResult(currentTrackedCode);
      } finally {
        btnSimulateNextStep.disabled = false;
      }
    });

    trackingQuery.value = "ASMA-101";
    await renderTrackingResult("ASMA-101");
  }

  // ---------- 5. Loyalty Stamp Card ----------
  async function renderLoyaltyCard() {
    const stamps = await fetchLoyaltyStamps();

    const grid = document.getElementById("loyaltyStampGrid");
    const statusText = document.getElementById("loyaltyStatusText");

    grid.innerHTML = Array.from({ length: 5 }, (_, i) => {
      const isStamped = i < stamps;
      return `
        <div class="stamp-slot ${isStamped ? "stamped" : ""}">
          <i class="bi ${isStamped ? "bi-patch-check-fill" : "bi-circle"} mb-1"></i>
          <span>Cuci ${i + 1}</span>
        </div>
      `;
    }).join("");

    if (stamps >= 5) {
      statusText.innerHTML = '<span class="text-warning"><i class="bi bi-gift-fill me-1"></i>Reward Siap Diklaim! (Gratis 1 Kg)</span>';
    } else {
      statusText.textContent = `Progres: ${stamps} / 5 Stempel (${5 - stamps} kali lagi gratis 1 Kg!)`;
    }
  }

  async function initLoyalty() {
    await renderLoyaltyCard();

    document.getElementById("btnAddStampDemo").addEventListener("click", async () => {
      const current = await fetchLoyaltyStamps();
      const next = current >= 5 ? 5 : current + 1;
      await persistLoyaltyStamps(next);
      await renderLoyaltyCard();
    });

    document.getElementById("btnResetStampDemo").addEventListener("click", async () => {
      await persistLoyaltyStamps(0);
      await renderLoyaltyCard();
    });
  }

  // ---------- Initialize App ----------
  document.addEventListener("DOMContentLoaded", async () => {
    getLocalOrders(); // Seed initial demo receipts locally if empty
    initNavbar();
    initCalculator();
    initBookingAndPayment();
    await initSupabase();
    await syncRemoteCatalogPromosAndSettings();
    await initTracking();
    await initLoyalty();
  });
})();
