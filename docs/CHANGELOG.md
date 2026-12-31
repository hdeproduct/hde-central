# Changelog

## 0.9.0 - Halaman kerja PO, 31/12/2026
- Menu **PO** (paling atas di Operasional): daftar PO, PO baru, satu halaman per PO (barang, tahap vendor, SN, QC, pengiriman, bukti terima, dokumen, riwayat), dan tab **Barang di Mabel**. Menu lama (Order, Tracking PO, Unit & SN, Assembly, QC, Delivery) tidak diubah dan tetap berfungsi.
- Kolom baru (ditambahkan oleh `initializeHDeCentral()`): order `pi_number pi_date`; item `vendor_po_number qty_customer` (jumlah dipesan end user; `quantity` tetap jumlah order ke vendor, selisihnya sisa untuk stok); delivery `route` (`DIRECT|TO_MABEL|FROM_MABEL`); unit `location` (`MABEL` saat transit). Tahap vendor baru `SPK_ISSUED`. Segmen `B2C`. Dokumen order bertipe `PI` dan `VENDOR_PO`.
- API: `po.create` (PO langsung dikonfirmasi, unit dibuat, satu transaksi), `po.addItem`, `po.list`, `po.get`, `po.listAtMabel`, `po.toStock`. `delivery.create` menerima `route` dan `receiver_name`; `delivery.getEligibleUnits` menerima `route`. Unit yang tiba di Mabel (`TO_MABEL`) kembali ke gerbang pengiriman dengan `location = MABEL`; `po.toStock` memasukkannya ke Stok per SN dan mengeluarkannya dari PO (`unit_status = STOCKED`).
- Edit bersamaan: `order.update`, `order.updateItem`, `order.updateStatus` menerima `expected_updated_at`; bila data sudah diubah pengguna lain, ditolak dengan `CONFLICT` (409).
- Pembatalan PO wajib beralasan (aturan lama, kini ada di dialognya).

## 0.8.0 - Stok kantor per Serial Number, 31/12/2026
- Tabel baru `T_Stock_Unit` (satu baris per unit fisik: produk, SN, kelompok `SALE|REPLACEMENT`, status `IN_STOCK|OUT`) dan `T_Stock_Move` (riwayat masuk/keluar/pindah, hanya bertambah). Kolom baru `M_Product.min_stock_sale`, `min_stock_replacement`. Dibuat oleh `initializeHDeCentral()`; data lama tidak diubah.
- API: `stock.receive` (maks 300 SN), `stock.issue` (maks 100, alasan `SOLD|REPLACEMENT|ADJUSTMENT|OTHER`, catatan wajib untuk ADJUSTMENT dan OTHER, tautan opsional `order_id`/`case_id`), `stock.transfer`, `stock.setMin`, `stock.listSummary`, `stock.listUnits`, `stock.listMoves`. ADMIN_HDE dapat menulis, LEAD_PBS hanya membaca (`list*`).
- Total dihitung dari baris unit, bukan disimpan. SN unik di seluruh stok (tanpa beda huruf besar/kecil). Unit yang kembali ke kantor memakai baris yang sama.
- UI: menu Stok (Ringkasan, Unit & SN, Riwayat). Stok tidak terhubung otomatis ke Order, Delivery, atau Purna jual: barang keluar dicatat manual.

## 0.7.0 - Login Google dan lupa password, 30/12/2026
- `auth.googleLogin`: ID token Google (Google Identity Services di PWA) diverifikasi ke `oauth2.googleapis.com/tokeninfo` (aud, iss, exp, email_verified), lalu dicocokkan dengan M_User aktif. Tidak ada pendaftaran sendiri. Aktif setelah Script Property `GOOGLE_CLIENT_ID` diisi.
- `auth.forgotPassword` / `auth.resetPassword`: tautan email sekali pakai, berlaku 30 menit, maksimal 3 permintaan per jam per email, jawaban selalu sama (tidak membocorkan email terdaftar). Butuh scope `script.send_mail`.
- `resetPasswordFromEditor()`: pemulihan darurat dari editor GAS lewat Script Property `RESET_PASSWORD_EMAIL`.
- CSP `_headers` mengizinkan `accounts.google.com/gsi`.

## 0.6.0 - Phase 7 (Paritas spreadsheet PO & QC), 22/12/2026
- Kolom baru (ditambahkan otomatis oleh `initializeHDeCentral()`): order `project_name segment contract_date`; item `vendor_id vendor_pic vendor_payment_status vendor_stage`; QC `qc_method`; delivery `estimated_arrival sender_name`.
- API baru: `unit.assignSerials`, `assembly.readyForQc`, `qc.bulkPass` (maks 25 unit per panggilan), `order.listTracking` (dapat dibaca LEAD_PBS). `order.getDetail` kini menyertakan `vendors`.
- UI: field baru di Order baru dan tab Item (Ubah, Isi SN massal, Siap QC), QC lulus terpilih, Pilih semua + estimasi tiba + PIC pengirim di Delivery, menu Tracking PO (filter, ekspor CSV), menu Panduan Pengisian.
- Tidak ada impor data. Data diisi manual atau diimpor sendiri oleh tim.
- Belum: peringatan telat ready-QC/kirim di Dashboard (sudah ada sebagai penanda di Tracking PO).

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

## 0.3.0 - Phase 3 (Operational control), 22/12/2026
- Assembly: penugasan massal (internal, vendor, konfigurasi), log progres tiap perubahan, ON_HOLD wajib kendala, selesai wajib tanggal, batal lalu tugaskan ulang, penanda terlambat.
- QC: template per kategori (versi tidak dapat diubah, buat versi baru), antrian QC, inspeksi dengan snapshot versi template, checklist wajib, FAIL wajib catatan dan ringkasan defect, reinspeksi bertaut ke QC gagal (riwayat tidak dihapus), CONDITIONAL wajib persetujuan teknis.
- Delivery gate: hanya unit QC PASS/CONDITIONAL yang dapat dikirim; unit tidak boleh masuk dua pengiriman aktif; partial delivery; konfirmasi penerimaan (tanggal terima dan penerima wajib), unit yang tidak diterima kembali ke gate; pengiriman gagal/batal mengembalikan unit.
- Order otomatis IN_PROGRESS pada aktivitas operasional pertama.
- Pengguna: tambah, nonaktifkan, ubah role, reset password (khusus SUPER_ADMIN, password sementara tampil sekali, SUPER_ADMIN aktif terakhir dilindungi).
- Ganti password wajib pada login pertama (backend memblokir semua aksi lain sampai diganti).
- Test: 23. Template QC tidak diisi otomatis: checklist resmi harus dibuat oleh perusahaan.

## 0.4.0 - Phase 4: After-Sales, Garansi, Dokumen, Timeline
- Backend: `Documents`, `AfterSales`, `Warranty` modules; `unit.getDetail`; routes `case.*`, `warranty.*`, `document.*`.
- Aturan: kasus hanya untuk unit DELIVERED dan belum REPLACED; klaim garansi hanya lewat `warranty.claim`; RESOLVED/CLOSED wajib resolusi; garansi tidak diturunkan dari tanggal kirim; VOID wajib alasan.
- UI: halaman After-Sales, Garansi, detail unit (timeline), tab Assembly/QC/Delivery/Dokumen di detail order, panel dokumen (unggah/unduh).
- Config baru: `warranty.expiring_soon_days` (default 30, fallback di kode).

## 0.5.0 - Phase 5: Dashboard dan Laporan
- `dashboard.summary`: KPI, distribusi status, dan peringatan dari tanggal target/SLA/garansi yang tercatat (tanpa ambang buatan).
- Dashboard UI dengan KPI, peringatan yang bisa diklik, dan grafik batang status.
- Halaman Laporan (Order, Unit, Assembly, QC, Delivery, After-Sales, Garansi): filter, ekspor CSV (UTF-8, anti formula injection), cetak.
- Batas ekspor 5000 baris per laporan. XLSX belum ada (CSV terbuka di Excel).
