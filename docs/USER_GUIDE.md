# Panduan Pengguna

## Alur kerja
1. **Master Data:** isi kategori, produk, customer, vendor, PIC.
2. **Order:** buat order (Received), lalu ubah status ke Validated dan Confirmed. Unit otomatis dibuat saat Confirmed.
3. **Unit & SN:** isi Serial Number tiap unit (unik, 3-64 karakter).
4. **Assembly:** tugaskan PIC dan target, perbarui progres, tandai selesai.
5. **Quality Control:** buat template QC lebih dulu, lalu mulai inspeksi dari antrean. PASS atau CONDITIONAL membuka pengiriman; FAIL perlu reinspeksi.
6. **Delivery:** buat pengiriman, tambah unit yang lolos QC, ubah status, lalu konfirmasi penerimaan.
7. **Garansi:** catat tanggal mulai, durasi, dan dasar garansi (dokumen sumber atau ketentuan).
8. **After-Sales:** buat case untuk unit yang sudah diterima. Klaim garansi dibuat dari menu Garansi.
9. **Dokumen:** unggah PDF/JPG/PNG/WEBP (maks sesuai konfigurasi) dari tab Dokumen.
10. **Dashboard dan Laporan:** pantau peringatan; ekspor laporan ke CSV atau cetak.

## Peran
SUPER_ADMIN mengelola pengguna dan setup. ADMIN_HDE mengelola data operasional. LEAD_PBS hanya melihat.
