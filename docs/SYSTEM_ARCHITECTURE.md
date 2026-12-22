# Arsitektur HDe Central

## Komponen
- **Backend:** Google Apps Script (`src/`), satu pintu `apiDispatch(json)` (dipakai `google.script.run`) dan `doPost` (JSON `text/plain`, tanpa preflight CORS) untuk PWA.
- **Database:** Google Sheets (25 sheet, lihat `src/Schema.js`; relasi FK didefinisikan di skema dan divalidasi `validateDatabaseStructure`).
- **File:** Google Drive privat, struktur folder dari `DRIVE_TREE`; ID folder disimpan di `M_Configuration`.
- **Frontend:** satu sumber di `web/`. `npm run build` menghasilkan `src/Index.html` (GAS, semua inline) dan `dist/` (PWA, Cloudflare Pages).

## Autentikasi dan RBAC
Web app berjalan sebagai pemilik (`USER_DEPLOYING`, akses anonim), sehingga identitas Google tidak tersedia. Login memakai akun `M_User`: HMAC-SHA256 berulang 1500 putaran dengan salt, sesi di CacheService (TTL default 2 jam, maks 6 jam), kunci login 5 gagal / 15 menit. Akun baru wajib ganti password. RBAC dicek di server pada setiap route (`src/Rbac.js`).

| Role | Hak |
|---|---|
| SUPER_ADMIN | Semua, termasuk pengguna dan setup sistem |
| ADMIN_HDE | Order, unit, assembly, QC, delivery, after-sales, garansi, dokumen, master, laporan |
| LEAD_PBS | Hanya baca (dashboard, laporan, list, detail, audit, verifikasi garansi) |

## Aturan bisnis utama
- ID: `HDE-ORD/UNIT/DLV/CASE-YYYY-NNNNNN` dari `S_Counter`; nomor tidak terbuang saat validasi gagal.
- Unit dibuat saat order CONFIRMED. SN unik global (tidak peka huruf besar/kecil).
- Gerbang QC: PASS atau CONDITIONAL (butuh approver dan catatan) membuka pengiriman; FAIL wajib reinspeksi. Versi template QC tidak berubah setelah dipakai.
- Pengiriman parsial didukung. DELIVERED hanya lewat konfirmasi penerimaan.
- Order COMPLETED hanya bila semua unit aktif DELIVERED.
- Garansi tidak diturunkan dari tanggal kirim: mulai, durasi, dan dasar diisi eksplisit. Akhir = mulai + bulan − 1 hari. Status dihitung; hanya VOID yang disimpan.
- After-sales hanya untuk unit DELIVERED dan belum REPLACED. Klaim garansi hanya lewat `warranty.claim`.
- Audit trail append-only (`T_Activity_Log`). Tidak ada penghapusan data.

## Nilai yang masih default sementara (ubah di `M_Configuration`)
`warranty.expiring_soon_days` = 30. Daftar prioritas dan sumber order adalah default kerja.
