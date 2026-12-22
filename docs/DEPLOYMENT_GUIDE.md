# Panduan Deploy

Aturan: uji dulu, produksi hanya setelah persetujuan, jangan hapus deployment lama, siapkan rollback.

## 1. Google Apps Script (backend)
1. `npm run build && npm test` harus bersih.
2. `clasp push --force` (rootDir `src`).
3. Editor Apps Script → jalankan `initializeHDeCentral()` sekali (aman diulang, hanya menambah).
4. Deploy → Manage deployments → pensil pada deployment `/exec` → Version: **New version** → Deploy. URL `/exec` tidak berubah.
5. **Rollback:** edit deployment yang sama, pilih versi sebelumnya (versi lama tetap tersimpan).

## 2. Cloudflare Pages (PWA)
1. Build dengan URL backend: `HDE_API_URL="https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec" npm run build` (atau isi `build.config.local.json`, sudah di-gitignore). Di Git Bash gunakan URL penuh.
2. Login Wrangler sendiri (`npx wrangler login`); jangan kirim token ke chat.
3. Preview: `npx wrangler pages deploy dist --project-name hde-central --branch preview`.
4. Smoke test di URL preview: login, ganti password, dashboard, buka satu order, unggah dokumen kecil, logout.
5. Produksi (setelah disetujui): `npx wrangler pages deploy dist --project-name hde-central --branch main`.
6. **Rollback:** Cloudflare dashboard → Pages → Deployments → pilih deployment sebelumnya → Rollback.

Header keamanan dan cache ada di `dist/_headers` (dibuat oleh build). CSP hanya mengizinkan koneksi ke `script.google.com` dan `script.googleusercontent.com`.

## 3. Setelah deploy
Buat akun ADMIN_HDE dan LEAD_PBS lewat menu Pengguna. Buat template QC di menu Quality Control (tidak ada checklist bawaan).
