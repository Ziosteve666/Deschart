# Preflight CP2 historis di Render Free

Gunakan layanan `deschart-cp1` (`srv-dc3uaimi0phs738jl5bg`) dan branch `migration/idx-market-wide-technical`. Biaya tambahan **US$0/bulan**. Pertahankan tier Free, satu instance dan auto-deploy mati. Tunggu persetujuan Owner sebelum mengubah konfigurasi atau deploy. [Batas Render Free](https://render.com/docs/free)

## Siklus snapshot

Build memakai Git sparse checkout untuk CSV saham pada revisi Pholenk `9bb3b26bd28ab46bc2f3e74a7c03805ce053301b`. Importer memvalidasi katalog 921 ticker, 770 ticker dengan OHLCV, 59.071 candle, tanggal terakhir 29 Mei 2026 dan integritas SQLite. Build menyimpan file referensi baca-saja dan checksum SHA-256 di `backend/.render-idx/`. Checkout CSV berada di direktori sementara build. File snapshot berada di luar Git dan di luar `dist/` yang dilayani web. Akses historis tetap terbatas pada Owner internal, dengan atribusi BEI dan Pholenk serta lisensi ODbL 1.0. [Sumber dan lisensi](https://github.com/Pholenk/IDX-Dataset/blob/9bb3b26bd28ab46bc2f3e74a7c03805ce053301b/licenses/DATA-LICENSE)

Startup memverifikasi checksum salinan kerja privat di penyimpanan sementara, mengaktifkan WAL dan menjalankan satu worker. Spin-down, restart dan redeploy dapat menghapus hasil dan progres scan. Snapshot tersedia kembali dari artefak build sehingga Owner dapat memindai ulang tanpa unduhan CSV saat startup. Pemindaian memakai antrean tunggal yang ada. ID scan dari proses lama tidak dipakai ulang sebagai ID pertama pada proses baru. Akun, keanggotaan dan operasional tetap di Supabase. Mekanisme restore menerima file SQLite berskema sama dengan checksum pendamping. Publikasi snapshot berikutnya memerlukan proses validasi sumber yang berizin. Jalur impor yang ada juga tetap menerima sumber yang disetujui dengan `DESCHART_IDX_DATABASE` pada mode operator.

## Aktivasi setelah persetujuan

1. Simpan ID deployment aktif, SHA, branch, build/start command dan konfigurasi sebelumnya. Pastikan layanan masih Free, tersedia kuota workspace, dan akun Owner berstatus `OWNER_ACTIVE`.
2. Pilih SHA CP2 yang disetujui. Gunakan build `sh backend/render-build.sh`, start `sh backend/start.sh`, dan health check `/healthz`. Set `DESCHART_IDX_SNAPSHOT=1` pada build dan runtime. Flag ini mengaktifkan tampilan IDX saat build. Hapus `DESCHART_IDX_DATABASE` bila terpasang untuk mode lain.
3. Pastikan `DESCHART_B4_ENABLED=1` dan `VITE_DESCHART_B4=1`. Gunakan URL dan publishable key Supabase project `izitqnzbdjoncrzkjccu` yang identik di build dan runtime. Pertahankan DSN TLS, konfigurasi RSI Owner, mode pembayaran dan sumber CSV privat yang sudah disetujui. Jalankan deployment manual. Seluruh impor berlangsung di build sehingga Render Shell tidak diperlukan.
4. Rekam durasi build, checksum dan angka dari log snapshot. Cek pesan restore, `/healthz` dan SHA di `/api/version`. Amati RSS dan latensi scan di layanan Free. Ukuran paket data dan waktu di CI atau mesin lokal dapat berbeda dari Build/Runtime Render.
5. Login sebagai Owner di desktop dan ponsel. Jalankan **Screener → Teknikal pasar → Pindai seluruh pasar**. Cek 921 hasil pada 19 halaman, 151 tidak tersedia, filter, sort, indikator, CSV, serta candlestick BBCA, BBRI, BMRI, TLKM dan ASII. Uji akses tanpa token dan sebagai non-Owner untuk scan, profil dan ekspor. Cek kembali login, Headquarter, membership dan fitur CSV privat yang sudah ada.
6. Setelah layanan spin-down, akses kembali dan catat waktu respons serta pesan restore. Ulangi scan dari UI, bandingkan hasil, cek akun Owner tetap aktif, dan pastikan URL scan lama tidak membuka hasil berbeda. Catat deployment, startup, HTTP, browser dan restart secara terpisah. Konfirmasi tidak ada layanan berbayar baru.

## Rollback

Jika preflight hosted gagal, pulihkan deployment dan pengaturan yang dicatat sebelum perubahan. Kembalikan konfigurasi Source, build/start, dan environment, termasuk `DESCHART_IDX_SNAPSHOT`. Ulangi health check dan login. Data Supabase tidak memerlukan rollback skema. Hasil IDX mode Free dapat dibuat ulang dari snapshot. Jika retensi hasil menjadi syarat, ukur kebutuhan dan kapasitas Supabase untuk hasil scan saja sebelum mengusulkan perubahan skema. [Rollback Render](https://render.com/docs/rollbacks)
