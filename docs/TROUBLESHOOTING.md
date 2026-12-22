# Pemecahan Masalah

| Gejala | Penyebab | Tindakan |
|---|---|---|
| "Database belum siap" di dashboard | Inisialisasi belum jalan | Super Admin: menu Setup Sistem → Jalankan inisialisasi |
| `NOT_FOUND` "Aksi tidak dikenal" / fitur baru tidak muncul | `/exec` masih versi lama | Buat New version di Manage deployments |
| `PASSWORD_CHANGE_REQUIRED` | Login pertama atau password direset | Ganti password di layar yang muncul |
| Login terkunci | 5 kali gagal | Tunggu 15 menit atau Super Admin reset password |
| `BUSY` "Sistem sedang sibuk" | Tulis bersamaan | Ulangi beberapa detik kemudian |
| Unggahan ditolak | Tipe file dicek dari isi file; batas ukuran dari konfigurasi | Pakai PDF/JPG/PNG/WEBP di bawah batas |
| PWA tidak bisa memanggil API | `HDE_API_URL` kosong atau salah saat build | Build ulang dengan URL `/exec` penuh |
| Halaman lama setelah deploy | Cache service worker | Muat ulang keras; shell memakai network-first |
