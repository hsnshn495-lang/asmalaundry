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
      discountType: "percent",
      discountPercent: 10,
      discountValue: 10,
      description: "Diskon 10% total biaya layanan",
      isActive: true
    },
    AKHIRBULAN: {
      code: "AKHIRBULAN",
      discountType: "nominal",
      discountPercent: 0,
      discountValue: 5000,
      description: "Potongan Rp 5.000 promo Akhir Bulan",
      isActive: true
    }
  },

  loyaltyRewardDiscount: 7000, // Gratis 1 Kg Reguler Cuci + Setrika

  trackingSteps: [
    { key: 0, label: "Diterima / Jemput", icon: "bi-clipboard-check", desc: "Menunggu jemput / diterima" },
    { key: 1, label: "Dicuci", icon: "bi-droplet-half", desc: "Proses cuci & pewangi" },
    { key: 2, label: "Dijemur", icon: "bi-sun", desc: "Pengeringan optimal" },
    { key: 3, label: "Disetrika", icon: "bi-stars", desc: "Setrika uap & lipat" },
    { key: 4, label: "Siap Diambil/Antar", icon: "bi-truck", desc: "Siap diambil atau diantar" },
    { key: 5, label: "Selesai", icon: "bi-patch-check-fill", desc: "Pesanan telah selesai" }
  ],

  defaultSiteSettings: {
    id: "main",
    brandName: "ASMA Laundry",
    tagline: "#HappyLaundry - Bersih, Rapi, Wangi & Tepat Waktu",
    weekdayHours: "07.00 – 20.00 WIB",
    weekendHours: "09.00 – 20.00 WIB",
    pickupWindow: "16.00 – 19.30 WIB (Kecuali layanan Express)",
    whatsappNumber: "62895617210609",
    whatsappDisplay: "0895-6172-10609",
    outletAddress: "Outlet Resmi ASMA Laundry",
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=ASMA+Laundry",
    promoBannerEnabled: false,
    promoBannerText: "Promo Akhir Bulan! Gunakan kode AKHIRBULAN untuk potongan Rp 5.000 atau HEMAT10 untuk diskon 10%.",
    loyaltyTarget: 5,
    loyaltyRewardDiscount: 7000
  },

  defaultStaffAccounts: [
    {
      id: 1,
      username: "owner",
      fullName: "Owner ASMA Laundry",
      role: "owner",
      phone: "0895617210609",
      passwordHash: "c9cacf010028694d56492f087a2d2be10db0ba43e2f4c232d1c85a7fa09b8007",
      isActive: true
    },
    {
      id: 2,
      username: "kasir",
      fullName: "Kasir Outlet ASMA",
      role: "kasir",
      phone: "081200000001",
      passwordHash: "02324b4b2271839c0a56e6bcf20456f6bba820f684acde1220acfe03d47b59bb",
      isActive: true
    },
    {
      id: 3,
      username: "kurir",
      fullName: "Kurir Antar-Jemput",
      role: "kurir",
      phone: "081200000002",
      passwordHash: "c6014949ec52df013e9666c01166d92cbebeedbe79e0d90a65b134216a3fb55a",
      isActive: true
    }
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
      paymentStatus: "Lunas",
      orderSource: "website",
      notes: "",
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
      paymentStatus: "Lunas",
      orderSource: "website",
      notes: "",
      statusIndex: 4,
      pickupDate: "2026-12-03",
      pickupSlot: "Express (Fleksibel)",
      createdAt: "2026-12-02 14:40 WIB"
    }
  ]
};
