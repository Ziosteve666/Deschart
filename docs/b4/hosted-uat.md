# DESCHART B4 · Persiapan UAT di Render

B4 dapat dicoba secara lokal dengan akun sungguhan pada Supabase uji dan data saham sintetis bertanda. UAT hosted B4 menunggu persetujuan deploy dan pemeriksaan email serta domain pada lingkungan tujuan. Render mencatat deployment B3 `dep-dc4b9g95efls73djj2ig` pada commit `3b36561640fca88cc30e6b2cd8d37008eef2f6da` sebagai deployment aktif saat audit, dengan auto-deploy dan preview mati.

## Siapkan sebelum deploy

1. Gunakan branch `feat/deschart-b4-master-integration` dan SHA yang disetujui. Simpan pengaturan Source, build, start dan environment B3 untuk rollback. Bila B3 dan B4 harus berjalan bersamaan, gunakan database pemindaian terpisah. Satu database B3 memiliki satu antrean aktif, termasuk job B4.
2. Gunakan perintah build `sh backend/render-build.sh`, start `sh backend/start.sh`, health path `/healthz`, dan Node/Python yang sama seperti B3. Set `VITE_DESCHART_B4=1` untuk build dan `DESCHART_B4_ENABLED=1` untuk server.
3. Set `VITE_DESCHART_SUPABASE_URL` dan `DESCHART_SUPABASE_URL` ke URL project Supabase yang sama. Set `VITE_DESCHART_SUPABASE_PUBLISHABLE_KEY` dan `DESCHART_SUPABASE_PUBLISHABLE_KEY` ke kunci `sb_publishable_` project tersebut. Kunci publishable boleh terlihat di browser. Masukkan DSN PostgreSQL ber-`sslmode=verify-full` dan CA tepercaya dalam rahasia server sesuai panduan B3. Gunakan role `deschart_backend`.
4. Untuk UAT dengan fixture, set `DESCHART_B3_UAT=1`, `DESCHART_B3_PROVIDER=fixture`, `DESCHART_B3_SCAN_LIMIT=5`, `DESCHART_PROVIDER=disabled` dan `DESCHART_B3_EOD_ENABLED=0`. Biarkan variabel penjadwal GitHub mati. Password UAT dan token Manual Scan lama hanya diperlukan pada mode B3.
5. Di Supabase Auth, konfirmasi bahwa email/password aktif, konfirmasi email tersedia, dan pengiriman email bekerja untuk akun uji yang disetujui. Verifikasi Site URL dan tambahkan URL HTTPS layanannya dengan path `/login` dan `/reset-password` ke Redirect URLs. Pengguna membuka tautan reset di browser yang sama agar penukaran PKCE berhasil. Jangan aktifkan login anonim untuk aplikasi ini.
6. Pastikan riwayat migrasi Supabase mencatat tiga migrasi B4 pada [checkpoints](checkpoints.md). Operator dapat memberi akses admin atau VIP hanya pada akun yang disetujui melalui perubahan terkontrol pada `public.b4_memberships`. Hak admin memerlukan `is_admin=true` dan status `ACTIVE`. VIP memerlukan waktu mulai dan berakhir. Akun baru berstatus Free dan dapat mengklaim satu trial 72 jam setelah konfirmasi email.

## Smoke test hosted setelah persetujuan

- Catat SHA di Render. Buka `/healthz` dan `/login`. Pastikan request langsung tanpa sesi ke `/api/b3/status` mendapat 401.
- Daftar dan konfirmasi email uji. Pastikan Free mendapat 403 di API riset. Klaim trial dua kali dan bandingkan waktu berakhir. Keluar, reset dengan email dan uji kata sandi baru.
- Dari Home, cari `UATA`. Simpan ticker, preferensi, catatan dan satu gambar. Masuk di konteks browser lain dan muat kembali. Pastikan akun kedua tidak dapat membaca catatan, job scan atau arsip peserta pertama. Periksa fixture ditandai sebagai data uji.
- Jalankan satu Manual Scan dengan akun trial atau VIP. Pemeriksaan fixture bawaan mengharapkan tiga hasil berhasil, satu dilewati dan satu belum tersedia. Pastikan Auto EOD mati. Uji tampilan mobile dan desktop setelah semua data selesai dimuat.
- Di Headquarter, pastikan non-admin ditolak. Bila founder menyetujui akun admin uji, coba ubah periode RSI hanya di lingkungan uji, periksa revisi dan arsip lama, lalu pulihkan RSI10 melalui revisi baru.

## Rollback

Rollback ke deployment B3 `dep-dc4b9g95efls73djj2ig` bila masih tersedia, atau deploy ulang SHA B3 `3b36561640fca88cc30e6b2cd8d37008eef2f6da` dengan persetujuan. Pulihkan branch Source B3, perintah, environment, rahasia dan konfigurasi Auth yang telah dicatat. Jika memungkinkan tunggu job B4 tuntas sebelum beralih. Setelah rollback, cek kesehatan, halaman publik dan akses Manual Scan B3 menggunakan token melalui prosedur UAT B3. Biarkan migrasi B4 dan data akun di tempatnya. [Panduan B3](../b3/hosted-uat.md) · [Rollback Render](https://render.com/docs/rollbacks)

## Ketergantungan eksternal

- Entitlement tersedia tanpa pembayaran. Harga, gateway, voucher dan aturan pemberian VIP komersial memerlukan keputusan bisnis terpisah.
- Auto EOD perlu feed IDX berizin tertulis untuk penyimpanan, tampilan dan hasil turunan. Feed perlu OHLCV final, nilai transaksi pasar reguler dalam rupiah, jadwal sesi yang mutakhir, aturan papan/fraksi, koreksi data, penyesuaian aksi korporasi dan SLA/kuota yang terukur. Scheduler memakai kredensial mesin terpisah setelah persetujuan.
- Corporate Actions resmi memerlukan feed publikasi emiten yang sesuai. Watchlist B4 menyimpan daftar dan membuka harga di profil. Ringkasan harga, sinyal, dan aksi korporasi per kartu Watchlist belum terhubung.
