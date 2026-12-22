# Panduan Inisialisasi

1. Salin `src/Local.local.example.js` menjadi `src/Local.local.js` (di-gitignore) dan isi `SPREADSHEET_ID`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_NAME`.
2. `clasp push --force`.
3. Di editor Apps Script jalankan berurutan: `setupScriptProperties`, `initializeHDeCentral`, lalu `createInitialSuperAdmin`. Password sementara muncul sekali di Execution log; login pertama wajib ganti password.
4. Hapus `Local.local.js` dari project Apps Script bila tidak diperlukan lagi (Script Properties sudah tersimpan).
5. `initializeHDeCentral` aman diulang: hanya menambah sheet, kolom, seed, dan folder yang belum ada; tidak menghapus data.
6. Periksa hasilnya di menu Setup Sistem atau `validateDatabaseStructure`.
