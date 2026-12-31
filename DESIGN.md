# DESIGN.md · HDe Central

> Jika file ini dan kode berbeda, kode menang sampai pemilik memutuskan. Catat selisihnya di Open questions.
> Disusun dari kode (`web/css/app.css`, `web/js/ui.js`), README, dan percakapan dengan pemilik. Yang belum dikonfirmasi ditandai "(assumed)".

## Product
Aplikasi internal operasional produk HDe milik CV Mabel Solusi Mandiri (tim Product & Business Support). Admin HDe mencatat PO dari end user, memesan barang ke vendor, memantau SPK, rakit, QC, pengiriman, bukti terima, dan stok kantor. Dipakai di laptop kantor dan HP (PWA). Pekerjaan utama layar yang paling sering dipakai (halaman PO): mengisi dan memperbarui satu PO dari awal sampai barang diterima tanpa berpindah-pindah menu.

## Audience and voice
Admin operasional dan Lead PBS (pengawas, hanya melihat). Bukan teknisi sistem. Bahasa Indonesia, kalimat pendek dan kata sehari-hari yang dipakai tim ("SPK", "PI", "QC", "resi"). Tanggal DD/MM/YYYY, zona Asia/Jakarta. Istilah teknis sistem (item, unit, enum) tidak ditampilkan.

## Mood
Words: tenang, jelas, rapi. Never like: dasbor "AI" penuh gradien, kartu KPI besar yang isinya sedikit, formulir panjang tanpa petunjuk urutan.

## Brand
Tema "workspace" yang sama dengan HRIS One: permukaan putih, satu aksen biru (`--blue-600` #3F51C4), batas tipis, latar #F7F8FA, teks navy (`--navy-800`). Font Inter / sistem sans. Ikon garis (SVG outline 1.8px). Radius 8px, spasi skala 4/8/12/16/24/32. Status memakai lencana: ok hijau, warn amber, bad merah, idle abu. Logo "HC" di kotak biru. Token hidup di `web/css/app.css`.

## References
- HRIS One (proyek pemilik) — take: sidebar rel terang, topbar penuh, tab bergaris bawah, aksen biru; avoid: perbedaan warna atau ikon antar-aplikasi.
- Linear, Stripe, Vercel (acuan kualitas) — take: hierarki jelas, tabel padat tapi terbaca; avoid: dekorasi dan animasi berlebih. (assumed)

## Constraints
Desktop (1366) dan HP (390), tanpa scroll ke samping. Tabel berubah jadi kartu di HP. Kontras WCAG AA, fokus keyboard terlihat, hormati `prefers-reduced-motion`. Mode terang saja. Setiap layar punya keadaan kosong, memuat, dan galat. Frontend vanilla JS, satu sumber `web/` yang dibangun ke GAS dan PWA. Tanpa dependensi baru. Hak akses ditegakkan backend; menu hanya kemudahan.

## Decisions log
- 2026-12-31 — Rombak pengisian jadi satu halaman kerja per PO; menu lama tidak dihapus dulu, disembunyikan setelah pemilik puas — fungsi yang ada tidak boleh hilang dan pemilik bisa membandingkan.
- 2026-12-31 — Pemesan (di PO) dan penerima (per pengiriman) dicatat terpisah — segmen B2G, B2B, B2C; pemesan dan penerima bisa berbeda.
- 2026-12-31 — Jumlah pesanan end user dan jumlah order ke vendor dicatat terpisah; selisihnya jadi sisa untuk stok — contoh pesan 5, order 7, kirim 5, simpan 2.
- 2026-12-31 — Unit sisa masuk Stok lewat tombol eksplisit, bukan otomatis — unit yang transit di Mabel tidak boleh terhitung stok.
- 2026-12-31 — Pengiriman punya rute: langsung ke end user, ke Mabel (transit), atau dari Mabel ke end user; daftar "Barang di Mabel" ditampilkan — transit dan pengiriman bertahap terjadi di bisnis ini.
- 2026-12-31 — Tahap vendor: Order ke vendor, SPK turun, Rakit, QC, Siap kirim — dikonfirmasi pemilik.
- 2026-12-31 — Nomor PI dan PO vendor berupa teks dan tanggal, file unggahan opsional — jawaban pemilik.

- 2026-12-31 — Halaman PO dibangun: daftar + tab Barang di Mabel, PO baru, satu halaman kerja per PO (barang, tahap vendor, pengiriman, Mabel, dokumen, riwayat) — mengikuti alur yang disetujui pemilik. Dokumen PO dilipat (opsional) agar pekerjaan utama ada di atas.
- 2026-12-31 — Edit bersamaan ditolak dengan pesan jelas dan halaman di belakang dialog dimuat ulang; tanpa penguncian — jawaban pemilik.
- 2026-12-31 — Pembatalan PO wajib beralasan — jawaban pemilik.

## Open questions
- Apakah Lead PBS perlu melihat layar PO yang baru persis sama (hanya baca)? (assumed ya)
- Setelah layar PO baru dipakai, menu mana yang disembunyikan? Diputuskan pemilik setelah mencoba.
- Peran Admin HDe vs Super Admin tidak berubah. (assumed)
