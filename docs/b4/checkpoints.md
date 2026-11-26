# DESCHART B4

## CP0 · Baseline dan gap

- Remote `feat/deschart-b3-live-integration` mengarah ke `3b36561640fca88cc30e6b2cd8d37008eef2f6da`. Perubahan terakhir menguji rute UAT publik dan mempertahankan token Manual Scan. Dua perubahan sebelumnya mematok instalasi Python di Render.
- Tiga migrasi repo (`20261126111943`, `20261126112041`, `20261126131644`) tercatat di project Supabase Deschart. B3 menyimpan snapshot, analisis, job, dan hasil di schema privat. Akun dan riset pribadi belum memiliki skema.
- React memakai sesi, entitlement, Headquarter, Watchlist, preferensi, catatan, dan gambar demo. B3 Screener dan profil menggunakan API FastAPI bila flag build B3 aktif. Headquarter demo tidak menjadi sumber otorisasi server.
- API baca B3 terbuka dalam mode fixture UAT. Manual Scan memerlukan token server dan job belum terikat ke pemilik. Auto EOD sudah memiliki guard runtime dan penjadwal dengan flag terpisah.
- Adapter fixture dan adapter feed berlisensi telah tersedia. Bukti hak pakai, finalitas, cakupan, koreksi dan SLA vendor belum tersedia.
- Baseline lokal: TypeScript dan build B3 berhasil. Pytest mencatat 71 lulus dan lima dilewati karena DSN uji belum disediakan. Pemeriksaan HTTP langsung dari runner mendapat 403 sehingga status hosted belum terverifikasi melalui probe tersebut.

## Urutan implementasi

1. Pertahankan jalur B3. Tambahkan mode B4 eksplisit dengan Supabase Auth, pemulihan sandi dan validasi token server.
2. Tambahkan migrasi entitlement dan data akun dengan batas, RLS, dan verifikasi per peran. Pakai entitlement database untuk akses riset.
3. Hubungkan Watchlist, preferensi, catatan dan gambar ke akun aktif. Impor browser memerlukan tindakan pengguna dan melewati data yang sudah ada di server.
4. Lindungi baca riset dan Manual Scan di mode B4. Pisahkan job milik pengguna dari job publikasi dan riwayat B3.
5. Hubungkan produk ke API yang tersedia. Batasi Headquarter B4 ke konfigurasi RSI yang dicatat dan simpan pengaturan pada job/analisis baru.
6. Verifikasi perilaku autentikasi, RLS, konfigurasi RSI, algoritme, dan UI desktop/mobile. Catat semua hambatan hosted dan eksternal.

## CP1 · Akun
- Mode B4 memakai Supabase Auth (email/password dan PKCE), pemulihan sesi, konfirmasi pendaftaran, serta halaman reset kata sandi. Mode B3 tetap dapat dipakai untuk fixture UAT.
- Validasi token FastAPI diuji dengan respons Supabase terkontrol. Pengiriman email dan alur browser hosted perlu konfigurasi redirect dan uji akun.
- Render melaporkan deployment B3 `dep-dc4b9g95efls73djj2ig` berstatus `live` pada commit baseline. Catat deployment ini untuk rollback bila B4 kelak disetujui.

## CP2 · Keanggotaan
- Free, Trial, VIP Aktif, kedaluwarsa, dan ditangguhkan berasal dari Supabase dan waktu server. Trial 72 jam diklaim sekali per akun dengan email terkonfirmasi. Akun baru mulai dari Free. Penetapan VIP hanya melalui operator yang berwenang.
- Pembayaran dan voucher B4 tidak tersedia. Riset, akun dan pengaturan memakai pemeriksaan sesuai tahap integrasi masing-masing.
- Migrasi `20261126225259` diterapkan di Supabase. PostgreSQL 17 lokal menguji durasi, klaim ulang, penolakan akun belum terverifikasi, isolasi akun, serta penolakan perubahan admin. Pemeriksaan hosted mengonfirmasi RLS aktif, hak baca hanya untuk role authenticated dan hak tulis entitlement ditolak. Dua belas kebijakan B3 masih tercatat.

## CP3 · Data riset pribadi
- Watchlist, pilihan pengaturan, catatan per saham, dan gambar grafik memakai Supabase pada mode B4. Impor browser memerlukan persetujuan di halaman Akun dan tidak menimpa entri server.
- Migrasi `20261126225747` diterapkan. PostgreSQL lokal menguji pencegahan baca/tulis/hapus lintas akun, batas catatan, penggabungan perubahan preferensi dan impor tanpa overwrite. Pemeriksaan hosted mengonfirmasi empat kebijakan pemilik, RLS aktif, dan akses anonim ditolak.

## CP4 · Otorisasi server
- B4 memeriksa token Supabase dan entitlement pada rute B3 yang menyajikan riset, riwayat dan Manual Scan. Pemindaian baru memakai scope pemilik akun. Riwayat lama B3 tetap dapat dibaca sebagai data bersama oleh peserta dengan akses riset.
- Jalur B3 fixture tetap memakai cakupan publik baca dan token Manual Scan ketika mode B4 mati. Otorisasi mesin Auto EOD terpisah.
- Tes API dengan PostgreSQL ber-TLS menguji penolakan anonim/Free, isolasi hasil pemindaian dan arsip lintas akun, serta regresi jalur B3. Penyedia identitas dalam tes tersebut menggunakan respons terkontrol.

## CP5 · Integrasi produk
- Pencarian Home dan tambah cepat Watchlist mengikuti daftar kode penyedia B3 di mode B4. Profil dan Screener menampilkan data dari API analisis. Watchlist menautkan ke profil untuk harga terkini dari penyedia.
- Corporate Actions resmi menunggu feed yang sesuai. Mode B4 menampilkan status belum tersedia. Tampilan demo B3 tetap tersedia di jalurnya.
- Pengujian API mengonfirmasi hasil pencarian fixture, filter kode, dan penolakan tanpa entitlement. TypeScript dan build B4 berhasil.

## CP6 · Konfigurasi RSI
- Headquarter B4 menyediakan perubahan periode RSI Wilder, 2–256, dengan izin admin aktif, nomor revisi dan riwayat waktu/pelaku. Nilai awal tetap 10. Job dan arsip merekam revisi yang digunakan.
- Migrasi \`20261126230514\` diterapkan. PostgreSQL lokal menguji admin/non-admin, akun ditangguhkan, batas periode, penolakan revisi basi dan akses baca terbatas bagi role analisis. Pemeriksaan hosted mengonfirmasi default 10, RLS dan hak akses. Tes API membuktikan profil baru memakai RSI14 setelah perubahan contoh, sementara arsip sebelumnya tetap RSI10.

## CP7 · Penyedia dan Auto EOD
- Manual Scan B4 mencoba memulihkan job yang tertunda dengan lease PostgreSQL. Log mencatat status akhir, sesi, jumlah hasil dan kategori gangguan tanpa token, DSN atau identitas akun.
- Profil meneruskan jeda `Retry-After` ketika penyedia membatasi permintaan. Penjadwal punya rute status tersendiri yang memerlukan token Auto EOD dan hanya membuka job Auto EOD.
- Auto EOD tetap mati. Uji file/HTTPS terkontrol dan fixture lokal mencakup finalitas, rate limit, retry dan otorisasi penjadwal. Feed berlisensi, bukti hak pakai, kalender dan aturan perdagangan yang mutakhir, serta SLA vendor masih diperlukan.

## CP8 · Bukti verifikasi
- Pytest dengan PostgreSQL 17 terpisah dan TLS: **79 lulus, 0 gagal, 0 dilewati**. Termasuk regresi B2/B3, akses Manual Scan, arsip privat, dan perubahan RSI dengan arsip lama tetap RSI10.
- Tiga skrip SQL pada folder ini lulus dengan rollback. Verifikasi hosted mencocokkan nomor migrasi, RLS, grant dan pembatasan fungsi. Security Advisor melaporkan dua peringatan pada fungsi bawaan `public.rls_auto_enable()`. Katalog PostgreSQL mengonfirmasi fungsi tersebut bertipe `event_trigger` dan terpasang sebagai event trigger.
- Playwright dengan Chromium, GoTrue, PostgREST dan Mailpit lokal lulus untuk pendaftaran dan konfirmasi email, login/logout, reset PKCE, trial, pemisahan dua akun, Watchlist, catatan, preferensi, gambar KLineChart, impor berulang, Manual Scan, profil, dan admin RSI. Desktop dan mobile diperiksa. UI demo B3 juga diuji pada browser mobile dengan jalur token scan lama.
- TypeScript, build B3/B4, startup bergaya Render dengan role PostgreSQL khusus dan pemeriksaan bundle memakai nilai pembanding untuk DSN serta token lulus. Build melaporkan peringatan ukuran chunk dan konfigurasi Vite. Pytest melaporkan satu peringatan deprecasi TestClient.
- Hosted B4 belum diperiksa. Percobaan HTTP langsung untuk hosted B3 mendapat 403 dari runner. Render melaporkan deployment B3 berstatus live.

## CP9 · Handoff
- Checkpoint di-commit dan dikirim ke `feat/deschart-b4-master-integration`. Persiapan, smoke test hosted, rollback dan ketergantungan tersedia di [panduan UAT B4](hosted-uat.md).
- Mode B4 masih memerlukan persetujuan deploy, konfigurasi serta verifikasi Auth/email di origin hosted, dan penetapan akun uji. Auto EOD, pembayaran dan katalog data resmi masih menunggu kesiapan masing-masing.
