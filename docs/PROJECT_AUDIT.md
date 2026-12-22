# Project Audit - HDe Central

Tanggal audit: 22/12/2026

## Kondisi aktual

| Area | Temuan |
|------|--------|
| Folder lokal | Kosong sebelum audit. Bukan repository Git. |
| GitHub `hdeproduct/hde-central` | Ada, branch `main`, 1 commit ("Initial commit"), hanya berisi `README.md`. Visibility: PUBLIC. |
| Git lokal | Sudah di-init dan dilacak ke `origin/main`. |
| GitHub CLI | Login sebagai `hdeproduct`. |
| Node / npm | Node v27.0.0-alpha, npm 12.2.3. |
| clasp | v3.4.1, login sebagai hdeproduct@gmail.com. |
| Project GAS | Script ID cocok dan bisa diakses. Isi hanya `Code.js` (fungsi kosong `myFunction`) dan `appsscript.json`. |
| `appsscript.json` | Timezone Asia/Jakarta, runtime V8, webapp `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`. |
| Spreadsheet | Bisa diakses. Judul "HDe Central", hanya berisi `Sheet1`. |
| Cloudflare | Terautentikasi lewat konektor (hdeproduct@gmail.com). Wrangler belum terpasang secara global. |
| Deployment `/exec` | Belum diaudit. Perlu `clasp deployments` untuk memastikan ID milik Script ID di atas. |

## Risiko dan keputusan

1. **Repository PUBLIC.** Aplikasi ini internal. Source code tidak boleh memuat data operasional, kredensial, atau konfigurasi sensitif. Spreadsheet ID dan Folder ID disimpan di Script Properties, bukan di source.
2. **Webapp `ANYONE_ANONYMOUS`.** `Session.getActiveUser()` kosong untuk pengguna anonim. Karena itu autentikasi harus dibuat di level aplikasi: akun terdaftar di `M_User`, password di-hash, session token di cache server. Menyembunyikan menu di frontend tidak dianggap sebagai keamanan.
3. **Tidak ada kode GAS yang perlu dipertahankan.** Project GAS hampir kosong, jadi tidak ada risiko merusak fitur yang sudah berjalan.

## Belum diverifikasi

- Isi deployment `/exec` yang diberikan.
- Apakah Apps Script API aktif untuk akun ini (`clasp push` belum dicoba).
- Folder Drive belum diperiksa. Bisa dibuat saat `initializeDriveFolders()` dijalankan.
