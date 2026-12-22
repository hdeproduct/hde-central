# Laporan Pengujian

Dijalankan: `npm test` (node --test). Hasil terakhir: **35 lulus, 0 gagal**.

| Berkas | Cakupan |
|---|---|
| schema.test.js | Skema, FK, inisialisasi idempoten |
| build.test.js | Hasil build GAS dan PWA |
| flow.test.js | Auth, RBAC, master, order, unit, SN |
| phase3.test.js | Assembly, QC gate, delivery, pengguna, ganti password |
| rules.test.js | Aturan murni (transisi, garansi, tanggal, tipe file) |
| phase4.test.js | Dokumen, after-sales, garansi, pengganti |
| phase5.test.js | Dashboard dan peringatan |

Backend diuji dengan tiruan Apps Script dalam memori (`tests/helpers/gas.js`).

## Belum diverifikasi
- Belum ada pengujian di Google sungguhan untuk Phase 3 sampai 5 (Drive, LockService, CacheService nyata).
- UI diperiksa manual di browser lokal; belum ada tes UI otomatis.
- Belum ada uji beban; `Db.list` membaca seluruh sheet.
- Belum ada UAT oleh pengguna.
