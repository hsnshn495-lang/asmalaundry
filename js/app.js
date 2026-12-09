(function () {
  "use strict";

  const DATA = window.ASMA_DATA;
  const STORAGE_KEYS = {
    ORDERS: "asma_laundry_orders_v1",
    STAMPS: "asma_laundry_stamps_v1",
    COUNTER: "asma_laundry_receipt_seq_v1"
  };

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

  function getOrders() {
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

  function saveOrders(orders) {
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(orders));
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

      const promoDiscount = activePromo
        ? Math.round((est.subtotal * activePromo.discountPercent) / 100)
        : 0;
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

    document.getElementById("btnSimulatePaySuccess").addEventListener("click", () => {
      if (!pendingOrderDraft) return;

      const orders = getOrders();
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
        statusIndex: 0,
        createdAt: `${timestamp} WIB`
      };

      orders.unshift(newOrder);
      saveOrders(orders);

      // Update loyalty stamp count
      let currentStamps = Number(localStorage.getItem(STORAGE_KEYS.STAMPS) || 2);
      if (pendingOrderDraft.loyaltyClaimed) {
        currentStamps = 0;
      } else {
        currentStamps = Math.min(5, currentStamps + 1);
      }
      localStorage.setItem(STORAGE_KEYS.STAMPS, String(currentStamps));
      renderLoyaltyCard();

      paymentModalInstance.hide();
      generatedReceiptCode.textContent = receiptCode;
      orderSuccessBanner.classList.remove("d-none");
      form.classList.remove("was-validated");

      // Preload in tracker
      currentTrackedCode = receiptCode;
      document.getElementById("trackingQuery").value = receiptCode;
      renderTrackingResult(receiptCode);

      orderSuccessBanner.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    btnTrackNewOrder.addEventListener("click", () => {
      document.getElementById("tracking").scrollIntoView({ behavior: "smooth" });
    });

    calculateBookingTotals();
  }

  // ---------- 4. Live Order Tracking ----------
  function renderTrackingResult(query) {
    const orders = getOrders();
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

  function initTracking() {
    const trackingForm = document.getElementById("trackingForm");
    const trackingQuery = document.getElementById("trackingQuery");
    const btnSimulateNextStep = document.getElementById("btnSimulateNextStep");

    trackingForm.addEventListener("submit", (e) => {
      e.preventDefault();
      renderTrackingResult(trackingQuery.value);
    });

    document.querySelectorAll(".demo-track-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        trackingQuery.value = chip.dataset.code;
        renderTrackingResult(chip.dataset.code);
      });
    });

    btnSimulateNextStep.addEventListener("click", () => {
      const orders = getOrders();
      const idx = orders.findIndex((o) => o.receiptCode === currentTrackedCode);
      if (idx === -1) return;

      const currentStatus = Number(orders[idx].statusIndex || 0);
      orders[idx].statusIndex = currentStatus >= 4 ? 0 : currentStatus + 1;
      saveOrders(orders);
      renderTrackingResult(currentTrackedCode);
    });

    trackingQuery.value = "ASMA-101";
    renderTrackingResult("ASMA-101");
  }

  // ---------- 5. Loyalty Stamp Card ----------
  function renderLoyaltyCard() {
    const rawStamps = localStorage.getItem(STORAGE_KEYS.STAMPS);
    let stamps = rawStamps === null ? 2 : Number(rawStamps);
    if (!Number.isFinite(stamps) || stamps < 0) {
      stamps = 2;
    }
    if (rawStamps === null) {
      localStorage.setItem(STORAGE_KEYS.STAMPS, String(stamps));
    }
    stamps = Math.min(5, stamps);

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

  function initLoyalty() {
    renderLoyaltyCard();

    document.getElementById("btnAddStampDemo").addEventListener("click", () => {
      const current = Number(localStorage.getItem(STORAGE_KEYS.STAMPS) || 0);
      const next = current >= 5 ? 5 : current + 1;
      localStorage.setItem(STORAGE_KEYS.STAMPS, String(next));
      renderLoyaltyCard();
    });

    document.getElementById("btnResetStampDemo").addEventListener("click", () => {
      localStorage.setItem(STORAGE_KEYS.STAMPS, "0");
      renderLoyaltyCard();
    });
  }

  // ---------- Initialize App ----------
  document.addEventListener("DOMContentLoaded", () => {
    getOrders(); // Seed initial demo receipts if empty
    initNavbar();
    initCalculator();
    initBookingAndPayment();
    initTracking();
    initLoyalty();
  });
})();
