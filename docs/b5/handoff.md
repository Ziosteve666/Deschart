# DESCHART B5 · Handoff pengembangan

Basis terverifikasi adalah `ebea805b7d0d6c5f5e340bf291c59a9c85ca880d` pada `feat/deschart-b4-master-integration`. Hasil B5 ada pada branch `feat/deschart-b5-market-data-final`.

## Perubahan B5

- Adapter IDX menilai persetujuan hak tampilan, penyimpanan, dan hasil turunan. Ia memeriksa kalender, satuan saham dan rupiah pasar reguler, publikasi, finalitas, riwayat revisi, penyesuaian, serta suspensi dan simbol yang belum tercakup. Fixture memakai scope tersendiri.
- Manual Scan menjalankan semua simbol pada cakupan yang dikonfigurasi. Operator dapat menetapkan `feed.scan_symbols` untuk menentukan cakupan yang lebih kecil daripada daftar pencarian. B4 dan sumber berlisensi menolak pekerjaan yang melewati batas sebelum antrean dibuat. Satu worker menyimpan hasil per ticker, mempertahankan hasil berhasil ketika retry, dan menampilkan progres, alasan per saham, serta waktu retry.
- Auto EOD memilih sesi Asia/Jakarta, memakai kalender yang sama dengan analisis, dan menerbitkan batch berlisensi setelah semua hasil eligible selesai. Trigger mesin bersifat idempoten per sesi dan scope. Pemulihan memakai kunci PostgreSQL, startup, dan permintaan status pada job aktif. Scheduler memproses sesi harapan dan paling banyak satu sesi tertinggal dari tiga sesi terakhir. Retry berjarak minimal 60 dan 120 detik sampai tiga percobaan.
- Screener, profil, KLineChart, indikator, dan Trade Planner memakai artefak yang sama saat dibuka dari arsip. Ringkasan harga dan sinyal di Watchlist menaut ke artefak yang sama. Catatan dan daftar tetap mengikuti akun. Arsip mempertahankan periode dan revisi RSI. Catch-up mencatat konfigurasi aktif ketika job dibuat, sesi target, waktu evaluasi aktual, dan versi feed.
- Agenda Corporate Actions menerima publikasi yang dikonfirmasi atau dibatalkan, dengan referensi pengumuman dan paginasi per revisi. Metadata penyesuaian direkam. Harga tersesuaikan hanya dianalisis sesuai kontrak mesin. Planner memerlukan harga mentah dan referensi/fraksi yang cocok agar setup memenuhi syarat.
- Auth, membership/trial, RLS, penyimpanan akun, konfigurasi RSI Headquarter, mesin Stochastic/RSI, biaya dan grid harga Planner mempertahankan jalur B4. B3 tetap punya jalur akses fixture dan token lama. Semua tabel, peran, batas dan kebijakan memakai enam migrasi yang sudah ada. Keenamnya dijalankan di PostgreSQL 17 lokal. B5 membuat dan menerapkan **0 migrasi baru**.

## Kontrak sumber data

Sebelum mengonfigurasi sumber berlisensi, siapkan bukti tertulis hak tampilan, penyimpanan, dan redistribusi hasil turunan. Pastikan lisensi juga meliputi aksi korporasi jika dipasok. Diperlukan kredensial nyata, batas permintaan provider, SLA publikasi final, versi kalender yang ditinjau, data nilai transaksi pasar reguler, metode penyesuaian, revisi/koreksi, dan aturan papan serta fraksi. Adapter menerima skema JSON DESCHART. Penyedia yang mengirim skema berbeda memerlukan pemetaan, pemeriksaan kualitas, dan uji atas respons aslinya.

| Konfigurasi server | Isi |
| --- | --- |
| `DESCHART_B4_ENABLED=1` | Auth dan entitlement B4 |
| `DESCHART_B3_PROVIDER=licensed` | Adapter IDX berlisensi |
| `DESCHART_B3_UNIVERSE` | Path file manifest operator |
| `DESCHART_B5_DATA_APPROVAL` | Referensi bukti izin yang sama dengan `feed.approval_ref` |
| `DESCHART_B3_DATA_DIR` | Direktori JSON jika memakai file operator |
| `DESCHART_B3_FEED_URL` dan `DESCHART_B3_FEED_TOKEN` | Base URL HTTPS dan bearer jika memakai feed HTTP |
| `DESCHART_B3_SCAN_LIMIT` | Batas 1–24, mulai dari 5 saat UAT. Sesuaikan cakupan dengan jatah provider dan bukti hosted |
| `DESCHART_B3_EOD_ENABLED=0`, `DESCHART_B5_EOD_READY=0` | Auto EOD mati |

Pilih satu jalur input file atau HTTPS. Manifest menyatakan `mode=licensed`, `source`, `revision`, `updated_at`, `permission=operator_verified_redistribution`, `symbols`, dan `unavailable`. Objek `feed` memuat `dataset`, `approval_ref`, `usage` dengan nilai `display`, `storage`, dan `derived`, kuota per menit/hari, `calendar`, `corporate_actions` dan `scan_symbols` opsional. Kalender memiliki `revision`, `source`, `starts`, `ends`, `closures` tambahan, dan jam `final_not_before` WIB. Kalender B5 dapat menambah penutupan dan menunda batas final. Tahun tambahan, pembukaan kembali hari libur, atau batas final yang lebih awal memerlukan pembaruan kalender dasar yang diverifikasi.

- `{TICKER}.json` memuat `snapshot`, `revision`, `published_at`, `audit`, dan `reference` jika tersedia. `snapshot` berisi sesi, OHLCV, `traded_value_idr` aktual dan finalitas. `audit` memuat `dataset`, `universe_revision`, `calendar_revision`, `volume_unit=shares`, `turnover_unit=IDR`, `segment=regular`, `adjustment_revision` dan metode untuk data tersesuaikan. Untuk suspensi, kirim `status=suspended`, ticker, sesi, dataset, revisi universe dan kalender, serta waktu publikasi.
- `sessions/{YYYY-MM-DD}/{TICKER}.json` menyediakan input final untuk Auto EOD dan catch-up. Candle terakhir harus final dan persis tanggal yang diminta. Berkas bisa merupakan revisi historis terbaru dan menyimpan metadata aslinya.
- `corporate-actions.json` berisi sumber, dataset, revisi universe, revisi publikasi, waktu publikasi, dan daftar kejadian. Tiap kejadian memiliki ID stabil, ticker, jenis, status, waktu pengumuman, tanggal efektif dan referensi pengumuman. Gunakan rasio, dividen per saham atau kode baru sesuai jenis. Publikasi kosong berarti tidak ada agenda di batch tersebut.
- Perbarui manifest secara atomik. Ganti revisi saat cakupan, kalender atau hak berubah. Beri batas keras di provider untuk kuota lintas restart. Penghitung DESCHART di memori berlaku per proses dan harinya memakai WIB.

## Pengukuran lokal dan kapasitas hosted

| Sampel lokal | Durasi | CPU proses | Memori puncak | Payload kolom snapshot dan analisis terkompresi |
| --- | --- | --- | --- | --- |
| 5 ticker, 80 candle per ticker | 0,098 dtk | 0,043 dtk | 43,3 MiB | 24.961 byte |
| 24 ticker, 80 candle per ticker, tiga run | 0,201–0,241 dtk | 0,098–0,109 dtk | 43,5–43,9 MiB | 119.827–119.834 byte per run |

Pengukuran mencakup pembuatan job, analisis dan penyimpanan di PostgreSQL 17.12 lokal melalui TLS. Startup dengan `backend/start.sh` mencapai `/healthz` dalam 0,854 detik pada satu percobaan. Proses web mencatat 64,1 MiB saat siap. Payload respons API fixture yang diukur secara terpisah adalah 1.227 byte untuk status job, 6.000 byte untuk Screener, 240 byte untuk satu ticker di Watchlist dan 22.052 byte untuk satu profil dengan 80 candle.

- Satu worker proses dan satu lease database menjaga pekerjaan berurutan. Worker melakukan satu transaksi checkpoint per ticker, ditambah operasi pendek untuk pekerjaan dan publikasi. PostgreSQL perlu TLS `verify-full` dengan koneksi langsung atau Supavisor **Session pooler** karena lease melekat ke sesi. Permintaan status browser melambat sampai satu per 10 detik selama job aktif. [Koneksi Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)
- Cache provider menyimpan sampai 32 entri selama 90 detik per entri. Respons masuk dibatasi 512.000 byte. HTTPS mencoba paling banyak sekali ulang untuk kegagalan sementara. Feed rate limit memakai `Retry-After` atau jeda konservatif. Gangguan membatasi permintaan baru untuk sementara. Jatah vendor, latensi, jam publikasi, sesi pooler dan egress hosted masih perlu pengukuran di UAT.
- Render Free mendokumentasikan 512 MB dan 0,1 CPU serta spin-down setelah 15 menit. Supabase Free mendokumentasikan 500 MB database dan 5 GB egress. Penggunaan project sebenarnya perlu diperiksa dari dashboard saat UAT. [Render Compute Plans](https://render.com/docs/compute-plans) · [Render Free](https://render.com/docs/free) · [Supabase Billing](https://supabase.com/docs/guides/platform/billing-on-supabase)
- Estimasi untuk **satu** hasil 24 ticker per hari selama 250 sesi adalah sekitar 30 MB per tahun dari payload contoh, sebelum indeks, job, metadata, WAL, pertumbuhan riwayat, dan hasil privat. Tidak ada penghapusan otomatis. Ukur pertumbuhan database dan egress saat menentukan batas pengguna dan kebijakan penyimpanan.

## Verifikasi lokal

- Pytest memakai PostgreSQL 17.12 lokal dan TLS `verify-full`. Hasilnya **92 lulus, 0 gagal, 0 dilewati**. Cakupan meliputi kontrak adapter, pemisahan fixture, kuota, regresi mesin, akses dan isolasi pemindaian, kalender, retry, idempotensi EOD, pemulihan, arsip, serta aksi korporasi.
- Empat skrip SQL B3/B4 untuk peran, kebijakan baris, membership, data riset dan RSI lulus serta berakhir dengan rollback. Pengujian memakai peran PostgreSQL dan schema Auth lokal yang kompatibel.
- Chromium desktop dan mobile menguji login melalui Auth mock, Manual Scan, arsip Stochastic/RSI, KLineChart, Watchlist, Planner, akses dua akun dan agenda yang belum tersedia. Penyimpanan Watchlist browser memakai PostgREST mock. Isolasi database diperiksa terpisah lewat skrip SQL lokal.
- `npm run lint`, build B3 dan B4, startup dan health check, pemeriksaan sintaks shell, serta smoke scheduler melawan server HTTP fixture lulus. Vite masih melaporkan ukuran chunk dan kompatibilitas loader. Pytest mencatat satu peringatan deprecasi TestClient.

## Satu UAT hosted B4+B5

1. Setelah founder menyetujui, catat deployment aktif, SHA, branch, konfigurasi Auth, build/start, environment, dan sumber data. Siapkan database pemindaian fixture terpisah apabila B3 masih berjalan. Gunakan pengaturan TLS, URL publik, dan kunci publishable sesuai [panduan B4](../b4/hosted-uat.md). Pertahankan auto-deploy dan preview dalam posisi mati.
2. Jalankan build dan start yang sama dengan B4 pada SHA B5 terpilih. Gunakan `VITE_DESCHART_B4=1`, `DESCHART_B4_ENABLED=1`, `DESCHART_B3_PROVIDER=fixture`, `DESCHART_B3_UAT=1`, batas 5 dan legacy provider `disabled`. Pertahankan kedua flag EOD server serta variabel GitHub Actions pada posisi mati. Jalankan verifikasi migrasi B3/B4 sesuai panduan repo. B5 memakai skema yang sudah ada.
3. Uji pada desktop dan mobile. Daftar, konfirmasi email, reset sandi dengan browser yang sama, cek akses Free/Trial/VIP, dan coba Headquarter dengan admin serta non-admin. Pastikan catatan, gambar, preferensi dan Watchlist bertahan di akun yang tepat. Gunakan akun kedua untuk mencoba akses ke job dan artefak privat akun pertama.
4. Uji Home → Screener → profil arsip → simpan Watchlist → Planner. Fixture mengharapkan 3 berhasil, 1 dilewati dan 1 belum tersedia. Lihat label fixture, tanggal sesi, RSI arsip, progres, jeda retry dan status agenda yang belum tersedia. Cek `/healthz` cold start, throughput, memori, kuota provider mock, sesi koneksi dan egress.
5. Data IDX asli memerlukan bukti lisensi dan data provider yang cocok dengan kontrak. Evaluasi finalitas, penutupan khusus, suspensi, koreksi, riwayat target, aksi emiten dan fraksi pada data sumber yang sah sebelum menyalakan publikasi. Auto EOD memerlukan persetujuan tambahan, secret mesin khusus, serta uji cold start, pemulihan, kuota dan pause. Backend menggunakan flag `DESCHART_B5_EOD_READY` tambahan. Scheduler menerapkan kalender server saat trigger dan tetap membutuhkan konfigurasi repository yang disetujui.
6. Untuk rollback, matikan kedua flag Auto EOD, gunakan deployment yang dicatat pada langkah 1, dan pulihkan Source serta environment lama. Opsi B3 historis ada di panduan B4 jika deployment tersebut masih tersedia. Uji kesehatan, login dan akses riset setelah rollback. Skema B3/B4 dan data pengguna tetap tersedia.

Status saat handoff adalah **HOSTED UNVERIFIED**, **REAL DATA BLOCKED**, dan **PRODUCTION NOT READY**. Tidak ada deployment, merge, aktivasi pembayaran, atau perubahan database hosted dalam pengerjaan ini.
