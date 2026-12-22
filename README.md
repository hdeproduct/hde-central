# HDe Central

Sistem monitoring operasional produk HDe (CV Mabel Solusi Mandiri). Google Apps Script + Google Sheets + Google Drive, frontend vanilla JS sebagai GAS web app dan PWA (Cloudflare Pages).

## Struktur

- `src/` backend GAS (disinkronkan dengan `clasp`). `Schema.js` adalah sumber tunggal struktur database.
- `web/` frontend. Satu sumber, dua hasil build: `src/Index.html` (GAS, inline) dan `dist/` (PWA).
- `scripts/build.mjs` build script. `tests/` test Node.
- `docs/` dokumentasi dan laporan audit.

## Perintah

- `npm run build` membangun `src/Index.html` dan `dist/`. URL PWA lewat env `HDE_API_URL` atau `build.config.local.json` (`{"apiUrl": "<url /exec>"}`, git-ignored).
- `npm test` menjalankan test.
- `clasp push` mengirim `src/` ke Apps Script. Jalankan `npm run build` dulu.

## Setup pertama (sekali, di editor Apps Script)

1. Salin `src/Local.local.example.js` menjadi `src/Local.local.js`, isi nilainya (file ini git-ignored), lalu `clasp push`.
2. Jalankan `setupScriptProperties()`.
3. Jalankan `initializeHDeCentral()`. Aman diulang. Membuat semua sheet, seed role/kategori/konfigurasi, dan folder Drive.
4. Jalankan `createInitialSuperAdmin()`. Password sementara muncul di Execution log. Wajib diganti saat login pertama.
5. Deploy web app (versi baru) dan login.

## Keamanan

Repository ini PUBLIC. Spreadsheet ID, kredensial, dan Folder ID tidak boleh masuk repo: semuanya disimpan di Script Properties dan `M_Configuration`.
