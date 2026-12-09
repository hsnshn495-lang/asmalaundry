/**
 * Official pricing, operational rules, and demo seed data for ASMA Laundry.
 */
window.ASMA_DATA = {
  brand: {
    name: "ASMA Laundry",
    tagline: "#HappyLaundry - Bersih, Rapi, Wangi & Tepat Waktu",
    whatsappNumber: "62895617210609",
    whatsappDisplay: "0895-6172-10609",
    hours: [
      { days: "Senin – Jumat", time: "07.00 – 20.00 WIB" },
      { days: "Sabtu – Minggu", time: "09.00 – 20.00 WIB" }
    ],
    pickupWindow: "16.00 – 19.30 WIB (Kecuali layanan Express)",
    mapsQueryUrl: "https://www.google.com/maps/search/?api=1&query=ASMA+Laundry",
    mapsEmbedUrl: "https://maps.google.com/maps?q=ASMA%20Laundry&t=&z=15&ie=UTF8&iwloc=&output=embed"
  },

  services: {
    // Layanan Kiloan (Minimum 3 Kg/nota)
    "kiloan-reguler-cs": {
      id: "kiloan-reguler-cs",
      category: "kiloan",
      label: "Reguler (3–4 Hari) — Cuci + Setrika",
      shortLabel: "Reguler Cuci + Setrika",
      price: 7000,
      unit: "kg",
      minQty: 3,
      duration: "3–4 Hari",
      prepaidRequired: false
    },
    "kiloan-reguler-cl": {
      id: "kiloan-reguler-cl",
      category: "kiloan",
      label: "Reguler (3–4 Hari) — Cuci Lipat / Setrika Saja",
      shortLabel: "Reguler Cuci Lipat / Setrika",
      price: 6000,
      unit: "kg",
      minQty: 3,
      duration: "3–4 Hari",
      prepaidRequired: false
    },
    "kiloan-express-cs": {
      id: "kiloan-express-cs",
      category: "kiloan",
      label: "Express (24 Jam) — Cuci + Setrika",
      shortLabel: "Express Cuci + Setrika",
      price: 11000,
      unit: "kg",
      minQty: 3,
      duration: "24 Jam",
      prepaidRequired: true
    },
    "kiloan-express-cl": {
      id: "kiloan-express-cl",
      category: "kiloan",
      label: "Express (24 Jam) — Cuci Lipat / Setrika Saja",
      shortLabel: "Express Cuci Lipat / Setrika",
      price: 10000,
      unit: "kg",
      minQty: 3,
      duration: "24 Jam",
      prepaidRequired: true
    },
    "kiloan-super-cs": {
      id: "kiloan-super-cs",
      category: "kiloan",
      label: "Super Express (Kilat) — Cuci + Setrika",
      shortLabel: "Super Express Cuci + Setrika",
      price: 14000,
      unit: "kg",
      minQty: 3,
      duration: "Kilat (Same Day)",
      prepaidRequired: true
    },
    "kiloan-super-cl": {
      id: "kiloan-super-cl",
      category: "kiloan",
      label: "Super Express (Kilat) — Cuci Lipat / Setrika Saja",
      shortLabel: "Super Express Cuci Lipat / Setrika",
      price: 13000,
      unit: "kg",
      minQty: 3,
      duration: "Kilat (Same Day)",
      prepaidRequired: true
    },

    // Layanan Satuan (Per Item)
    "satuan-jas": {
      id: "satuan-jas",
      category: "satuan",
      label: "Satuan — Jas / Almamater",
      shortLabel: "Jas / Almamater",
      price: 25000,
      unit: "pcs",
      minQty: 1,
      duration: "3–4 Hari",
      prepaidRequired: false
    },
    "satuan-bedcover": {
      id: "satuan-bedcover",
      category: "satuan",
      label: "Satuan — Bedcover",
      shortLabel: "Bedcover",
      price: 20000,
      unit: "pcs",
      minQty: 1,
      duration: "3–4 Hari",
      prepaidRequired: false
    },
    "satuan-seprei": {
      id: "satuan-seprei",
      category: "satuan",
      label: "Satuan — Seprei / Bantal / Selimut / Jaket",
      shortLabel: "Seprei / Bantal / Selimut / Jaket",
      price: 15000,
      unit: "pcs",
      minQty: 1,
      duration: "3–4 Hari",
      prepaidRequired: false
    },
    "satuan-karpet": {
      id: "satuan-karpet",
      category: "satuan",
      label: "Satuan — Karpet",
      shortLabel: "Karpet",
      price: 55000,
      unit: "pcs",
      minQty: 1,
      duration: "4–5 Hari",
      prepaidRequired: false
    }
  },

  addons: {
    packing: {
      id: "packing",
      label: "Packing Plastik",
      tiers: [
        { value: 1000, label: "Standar (Rp 1.000)" },
        { value: 2000, label: "Besar / Tebal (Rp 2.000)" }
      ]
    },
    extracare: {
      id: "extracare",
      label: "Extra Care (Per Item / Pc)",
      tiers: [
        { value: 5000, label: "Ringan (Rp 5.000/pc)" },
        { value: 10000, label: "Menengah (Rp 10.000/pc)" },
        { value: 15000, label: "Intensif / Noda Membandel (Rp 15.000/pc)" }
      ]
    }
  },

  promoCodes: {
    HEMAT10: {
      code: "HEMAT10",
      discountPercent: 10,
      description: "Diskon 10% total biaya layanan"
    }
  },

  loyaltyRewardDiscount: 7000, // Gratis 1 Kg Reguler Cuci + Setrika

  trackingSteps: [
    { key: 0, label: "Diterima", icon: "bi-clipboard-check", desc: "Order diterima & ditimbang" },
    { key: 1, label: "Dicuci", icon: "bi-droplet-half", desc: "Proses pencucian & pewangi higienis" },
    { key: 2, label: "Dijemur", icon: "bi-sun", desc: "Pengeringan optimal bebas apek" },
    { key: 3, label: "Disetrika", icon: "bi-stars", desc: "Setrika uap rapi & lipat presisi" },
    { key: 4, label: "Siap Diantar", icon: "bi-truck", desc: "Selesai & siap diantar / diambil" }
  ],

  seedOrders: [
    {
      receiptCode: "ASMA-101",
      customerName: "Rina Wulandari",
      phone: "081234567890",
      address: "Jl. Melati No. 14 (Dekat Kampus)",
      serviceId: "kiloan-reguler-cs",
      serviceName: "Reguler (3–4 Hari) — Cuci + Setrika",
      qty: 5,
      unit: "kg",
      addonsText: "Packing Plastik (Rp 2.000)",
      distance: "lte2",
      deliveryFee: 0,
      total: 37000,
      paymentMethod: "QRIS",
      statusIndex: 2,
      pickupDate: "2026-12-03",
      pickupSlot: "16.00 – 17.30 WIB",
      createdAt: "2026-12-03 09:15 WIB"
    },
    {
      receiptCode: "ASMA-102",
      customerName: "Budi Santoso",
      phone: "085698765432",
      address: "Perum Griya Asri Blok B2",
      serviceId: "kiloan-express-cs",
      serviceName: "Express (24 Jam) — Cuci + Setrika",
      qty: 3,
      unit: "kg",
      addonsText: "Extra Care 1 pc (Rp 5.000)",
      distance: "lte2",
      deliveryFee: 5000,
      total: 43000,
      paymentMethod: "QRIS",
      statusIndex: 4,
      pickupDate: "2026-12-03",
      pickupSlot: "Express (Fleksibel)",
      createdAt: "2026-12-02 14:40 WIB"
    }
  ]
};
