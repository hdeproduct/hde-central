# Changelog

## 0.1.0 - Phase 1 (Foundation), 22/12/2026
- Schema 25 sheet (24 dari spesifikasi + `S_Counter` + kolom tambahan, ditandai komentar di `src/Schema.js`).
- Initializer idempotent: sheet, header, seed role/kategori/konfigurasi, folder Drive.
- Auth level aplikasi (email + password ter-hash, sesi di cache, penguncian login), RBAC, API router.
- Frontend shell: login, layout responsif, dashboard kosong, halaman Setup Sistem. Build ganda GAS + PWA.
- Test: schema, relasi, RBAC, build.

## 0.2.0 - Phase 2 (Core transaction), 22/12/2026
- Master data: kategori, produk, customer, vendor, PIC (buat, ubah, cari, paginasi, audit per field, kode produk unik).
- Order: banyak item per order, validasi di backend, nomor `HDE-ORD-YYYY-NNNNNN`, status dengan aturan transisi, tahan/lanjutkan, batal (alasan wajib).
- Unit: dibuat otomatis saat order CONFIRMED (`HDE-UNIT-YYYY-NNNNNN`), jumlah unit selalu sama dengan quantity, bisa dijalankan ulang tanpa duplikat.
- Serial Number: unik global (tidak peka huruf besar/kecil), unit tanpa SN berstatus PENDING_SERIAL, perubahan SN wajib beralasan dan tercatat.
- Order COMPLETED diblokir sampai semua unit DELIVERED (aturan sudah aktif, modul delivery menyusul).
- Frontend: master data, daftar/form/detail order, daftar unit, dialog SN, riwayat unit. Tabel menjadi kartu di mobile.
- Test: 15 (schema, RBAC, build, dan alur bisnis di atas mock Apps Script).
- Bug yang ditemukan test dan sudah diperbaiki: nomor order loncat jika validasi item gagal.
