# DESCHART B7/B8 · Laporan penerimaan

**Rekomendasi untuk owner UAT hosted — NO-GO.** B7 lulus UAT lokal. Deploy B8, data IDX asli, dan transaksi Midtrans Sandbox eksternal masih terblokir.

Cabang `feat/deschart-b7-b8-final-integration`. Commit aplikasi B7 `7d5f713ff0f3b25fa49395a9319e7cea25256048`. Commit lanjutan pada cabang yang sama berisi skrip otomatis, runbook, dan laporan B8. Basis B6 yang diverifikasi adalah `013eda60dcf96027d32e099fea87c92d82a98175`.

## Status checkpoint

| Tahap | Status dan bukti |
| --- | --- |
| A · Audit | Cabang dan SHA B6 cocok. Enam migrasi lama ada di repo dan tercatat di Supabase. Render menunjuk B3 dengan auto-deploy OFF. Gap UI Headquarter dan checkout dikonfirmasi. |
| B–C · Data dan riset | Impor CSV privat persisten, pencarian, sumber dan sesi, chart, deteksi gap dan data lama, screener, Manual Scan, Watchlist, Planner, dan arsip diuji lokal. Data IDX asli dan agenda emiten tetap menunggu sumber berizin. |
| D · Auto EOD | Kalender WIB, finality, recovery, retry dan token mesin diuji pada fixture terisolasi. Jeda dan lanjut backend diuji terhadap Postgres. Default OFF. Waktu publikasi candle dan kapasitas hosted masih perlu diuji. |
| E–G · VIP, pembayaran, Headquarter | Keanggotaan, voucher, harga, ledger, audit, dan sembilan tab persisten lulus lokal. Midtrans Sandbox memakai mock deterministik pada pengujian. Awal katalog kosong dan pembayaran `DISABLED`. |
| H · Database dan keamanan | Migrasi additive B7 lulus migrasi, RLS, backup dan restore lokal. Migrasi hosted menunggu backup hosted tervalidasi dan akses operasi. |
| I–K · Integrasi dan B7 | Build, lint, suite backend dan browser desktop/mobile lulus. Commit B7 didorong ke GitHub. |
| L–M · Hosted B8 | Metadata service, deployment rollback, proyek Supabase, kunci publishable dan migrasi lama terkonfirmasi. Akses HTTP/browser ke host UAT, konfigurasi Auth dan TLS Render, migrasi B7, serta deploy B7 belum terverifikasi. Skrip hosted tersedia. |
| N · Performa | Data lokal dan metrik B3 tersedia di bawah. Pengukuran pada B7 hosted masih terblokir. |
| O · Penerimaan | Alur lokal yang diuji lulus. Status owner UAT hosted dan produksi tetap NO-GO. |

## Status rilis

| Pemeriksaan | Status |
| --- | --- |
| CODE COMPLETE | Implementasi B7 dan skrip smoke UAT B8 tersedia pada cabang kerja. |
| LOCAL VERIFIED | Lulus. Backend, SQL, desktop dan mobile. |
| HOSTED VERIFIED | Terblokir. Deploy dan UAT B7 hosted belum berjalan. |
| REAL DATA VERIFIED | Terblokir. CSV IDX asli yang berizin belum tersedia. |
| PAYMENT SANDBOX VERIFIED | Terblokir. Bukti lokal memakai mock. |
| AUTO EOD VERIFIED | Logika lokal teruji. Eksekusi hosted dengan feed nyata terblokir. |
| OWNER UAT READY | NO-GO untuk pengujian hosted pemilik. |
| PRODUCTION READY | NO-GO. |

## Menu yang lulus lokal

- **Login, Daftar, Lupa Kata Sandi, Akun** masing-masing memakai Supabase Auth, dengan konfirmasi dan reset dikirim melalui SMTP lokal. Tes mencakup sesi, pencabutan sesi, akun pemilik, akun Free, dan trial satu kali selama 72 jam.
- **Beranda dan Profil Saham** mendukung pencarian ticker, provenance, harga IDR, volume lembar saham, KLineChart, RSI Wilder, dan penandaan sesi lama. **Trade Planner** menampilkan BOW/BOB, entry, stop, target, dan rasio untuk kasus fixture yang memenuhi kontrak. Setup dibatasi saat referensi perdagangan atau data likuiditas tidak tersedia.
- **Screener** mencakup Golden Cross, Death Cross, Early Watch, RSI Divergence, H-0/H-1, filter kualitas dan likuiditas, Manual Scan, retry, dan arsip. Algoritme B2 tidak diubah. Perubahan harga historis hanya pada tampilan chart CSV final yang tertinggal.
- **Watchlist, Catatan, dan Foto Grafik** menyimpan data per akun. PNG grafik dan gambar anotasi bertahan setelah reload. Akun lain tidak dapat membaca catatan, foto, analisis, atau job privat. **Corporate Actions** menampilkan status tidak tersedia untuk sumber tanpa agenda resmi.
- **Keanggotaan dan Pembayaran** memeriksa hak akses di server, menampilkan status/durasi, memvalidasi voucher dan harga di backend, serta merekonsiliasi status transaksi. Pembelian baru, perpanjangan, expiry, suspend, reaktivasi, disable, grant/revoke, refund dan duplikasi callback diuji. Paket dibuat dan diaktifkan dari Headquarter. Durasi menggunakan bulan kalender WIB. Refund parsial ditandai untuk tinjauan.
- **Developer Headquarter** mencakup ringkasan, daftar pengguna, harga VIP, voucher diskon, voucher VIP gratis, pembayaran, audit, revisi RSI, dan operasi scan/data. Tindakan admin dilindungi API serta izin database. Akun pengelola diproteksi dari suspend dan pencabutan lewat menu pengguna.

## Uji dan pengukuran

- Regresi lengkap lokal mencatat **123 tes backend lulus**, 12 kelompok browser lulus, tiga skrip SQL B4 lulus, backup/restore PostgreSQL lulus, dan build serta lint lulus. Verifikasi backend/SQL setelah perubahan pemeriksaan token EOD kembali mencatat **123 lulus**.
- Browser fixture menguji sesi **26 November 2026** dengan UATA, UATB, UATC, UATD dan UATE. Manual Scan **selesai sebagian** dengan 3 berhasil, 1 dilewati, 1 tidak tersedia, dan 0 gagal. Durasi scan backend sekitar 0,10 detik pada sampel ini. Browser menerima hasil sekitar 407 ms.
- Uji parser dan alur privat memakai **BBCA.JK, BBRI.JK, TLKM.JK dengan candle sintetis**, sesi akhir **26 November 2026**. Manual Scan terpisah memberi 1 berhasil dan 2 belum tersedia karena likuiditas kurang lengkap dan sesi penutupan yang belum ada. Tidak ada file asli berizin yang tersedia untuk diuji.
- Checkout browser memakai harga Rp55.000 dan diskon 20% dengan IDR final Rp44.000. Callback sandbox tiruan memerlukan sekitar 33 ms dalam satu pengukuran lokal. Tes API mencakup nominal salah, pengguna salah, tanda tangan salah, callback ganda dan berurutan terbalik, status terlambat, gagal, expiry, refund, serta recovery. Transaksi pada Midtrans Sandbox eksternal belum tersedia.
- Stack lokal siap dalam sekitar 1,06 detik, dengan proses web sekitar 81 MiB RSS dan 10,8% CPU pada pengukuran akhir runner, enam koneksi DB saat probe, dan DB uji 11,0 MB. PNG fixture memuat sekitar 100 kB base64. CSV tidak membuka koneksi ke penyedia pasar. Vite masih melaporkan chunk utama sekitar 837 kB sebelum gzip dan peringatan loader. TestClient memunculkan satu peringatan deprekasi.
- Render mencatat satu sampel B3 sekitar 64,1 MiB dari batas 512 MiB, dengan limit CPU 0,15 core. Query hosted Supabase mencatat sekitar 11,75 MB dan lima koneksi aktif, serta nol akun terdaftar, admin aktif, dan job scan ketika diperiksa. CPU usage, cold start, egress, latensi webhook eksternal, dan kapasitas scan B7 belum terukur di hosted. Pertahankan satu instance dan batas 24 ticker hingga ada uji beban dengan feed yang benar. Tidak ada pembelian layanan atau upgrade.

## Blokir hosted dan rollback

- Render menunjukkan B3 `3b36561640fca88cc30e6b2cd8d37008eef2f6da` berstatus Live pada deployment `dep-dc4b9g95efls73djj2ig`. URL target tercatat pada Render. Browser cloud mendapat kegagalan tunnel saat membuka health check. B7 belum dideploy. [Dashboard Render](https://dashboard.render.com/web/srv-dc3uaimi0phs738jl5bg) · [URL target UAT](https://deschart-cp1.onrender.com)
- Migrasi `20261127090000_deschart_b7_operations.sql` sudah diverifikasi lokal. Supabase hosted masih mencatat enam migrasi B1–B4. Backup hosted yang dapat dipulihkan, konfigurasi redirect/Auth, dan TLS runtime belum bisa dibuktikan dari akses sesi. Perubahan source branch tersedia melalui **Render → Settings → Build & Deploy → Branch → Edit**. Jalankan deploy commit B7 setelah kondisi pra-deploy selesai.
- Akun pemilik perlu mendaftar, mengonfirmasi email, dan diprovisi melalui utilitas B6 dengan UUID terverifikasi. Setelah `DESCHART_B6_OWNER_ID` diisi operator, pemilik masuk melalui `/login` dengan email dan kata sandi sendiri. Free Trial dan pembayaran tidak diperlukan untuk akses pemilik. Gunakan akun uji lain untuk pengujian privasi dan pembayaran.
- Data riil membutuhkan CSV IDX yang boleh disimpan dan dianalisis, beserta tanggal akuisisi, basis penyesuaian, sesi final, serta nilai transaksi reguler atau aturan perdagangan untuk fitur yang memerlukannya. Pengambilan otomatis Yahoo membutuhkan izin terlebih dahulu. Batasan ini menjaga Auto EOD **OFF** hingga ada feed berizin, candle final, akses machine-only, kapasitas, dan uji hosted. [Ketentuan Yahoo](https://legal.yahoo.com/sg/en/yahoo/terms/otos/index.html)
- Verifikasi gateway membutuhkan kredensial dan konfigurasi merchant Midtrans Sandbox melalui secret manager. LIVE dikunci. Uji hosted yang memerlukan akun pemilik, akun standard, data aktual, dan akses HTTP tetap menunggu. Siapkan semua prasyarat berdasarkan [runbook B8](hosted-uat.md).
- Jika deploy harus dikembalikan, jeda EOD, gunakan rollback Render ke `dep-dc4b9g95efls73djj2ig`, pulihkan konfigurasi B3 yang dicatat, dan periksa versi serta health. Schema additive B7 tetap tersedia untuk menjaga data. [Panduan rollback](hosted-uat.md#rollback)
