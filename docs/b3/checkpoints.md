# DESCHART B3 · Checkpoint dan hasil uji

| Checkpoint | Status | Bukti |
| --- | --- | --- |
| CP0 · B2 | PARTIAL | Early Watch, konteks Hidden Bullish dan pengaman Planner diuji. RLS dan hak role backend diperiksa di Supabase. Login TLS dari runtime ke Supabase menunggu kredensial. |
| CP1 · Data BEI | PARTIAL | Penyedia file/HTTPS, metadata cakupan, cache dan validasi diuji. Mode fixture aktif pada uji lokal. Feed berlisensi belum tersedia. |
| CP2 · Screener | PASS untuk UAT lokal | Hasil Python menampilkan Golden Cross, Early Watch, Death Cross, kondisi tanpa hasil dan kegagalan sumber. Navigasi memakai analisis tersimpan. |
| CP3 · Profil dan Planner | PASS untuk UAT lokal | OHLCV dan indikator memakai satu snapshot, RSI10 konsisten, marker memakai tanggal peristiwa. Uji browser membuka BOW/BOB dan memuat ulang catatan serta gambar tersimpan. |
| CP4 · Manual Scan | PASS untuk UAT lokal | Job disimpan di PostgreSQL 17 melalui TLS. Uji mengonfirmasi deduplikasi, pembatasan akses dan jumlah saham, hasil sebagian, retry per saham serta hasil lama tetap tersedia. |
| CP5 · Auto EOD | PARTIAL | Pemicu eksternal, finalitas, retry, pemulihan antrean, status hasil sebagian dan deteksi sesi terlewat diuji secara lokal. Penjadwalan dan runtime hosted belum diaktifkan. |
| CP6 · Verifikasi | PARTIAL | Build satu layanan, 65 tes backend, Chromium desktop/mobile, dan RLS Supabase diperiksa. Respons publik Render dari lingkungan Codex terhalang proksi. Waktu cold start dan kapasitas hosted belum diukur. |
| CP7 · Git | PASS | Checkpoint pada `feat/deschart-b3-live-integration`, berbasis B2 `f6b65029d53c2d802fa6b8940fb23b9ac80fffaa`. Status push dan SHA akhir tercatat pada laporan eksekusi. |

## Aturan dan deferral dari audit Opus

- **Stochastic `stochastic.b3.1`.** Jika tidak ada silang yang memenuhi aturan, data sesi terakhir final, K naik di bawah 35 dan jarak D−K 0–3, hasil masuk Early Watch. Kategori ini terpisah dari Golden Cross H-0/H-1, termasuk Golden Cross yang dipantau karena tren. Definisi audit dipakai tanpa membandingkan volume intraday dengan volume final.
- **RSI `rsi-divergence.b2.2` dan tampilan `investor.id.v2`.** Hidden Bullish terkonfirmasi memerlukan dukungan tren naik pada pivot dan sesi final terbaru untuk masuk kandidat utama. Pola lain tetap tercatat sebagai pantauan. Mesin mempertahankan Wilder RSI10, pivot ketat dua candle di kiri dan kanan, pasangan valid terdekat, ambang perubahan harga/RSI, serta validasi garis harga dan RSI. Penyaring zona absolut, crater dan aturan kualitas tambahan menunggu pembuktian empiris. Penghitungan dan tanggal konfirmasi B2 dipertahankan.
- **Planner `trade-planner.b3.1`.** BOW memakai level Support yang sudah dikonfirmasi dan harga masuk pada kisi fraksi. BOB memakai penutupan final yang melampaui Resistance. Volume relatif terhadap median 20 sesi sebelumnya dan tren ditampilkan sebagai konteks. Stop yang tersentuh dan target yang terlewati menahan skenario. Risk/Reward dihitung dari harga masuk yang dinilai dan sesudah biaya. Zona BOB mencakup harga pemicu hingga harga masuk yang lolos penilaian. B3 mempertahankan target dari Resistance terkonfirmasi dan pengaman jarak stop. Ambang volume, batas kejar harga tambahan berbasis ATR, penyaring tren, dan proyeksi target ATR menunggu pengujian. Acuan fraksi yang belum terverifikasi menahan kelayakan.
- Pertanyaan validasi pasar yang masih terbuka mencakup manfaat Early Watch dalam tiga sesi berikutnya, penyaring hidden divergence, volume breakout, biaya dan slippage. Uji fixture memeriksa perilaku aturan dan tidak mengukur hasil investasi.

## Data, database, dan kapasitas

- UAT memakai empat kode rekaan aktif (`UATA`–`UATD`) dan satu kode dengan data belum tersedia (`UATE`). Sesi fixture ialah **26 November 2026** dengan 80 candle per kode. Tidak ada sesi pasar aktual yang diverifikasi melalui feed. Universe B1 sebanyak 921 kode adalah arsip donor.
- Supabase **Deschart** `izitqnzbdjoncrzkjccu` mengonfirmasi `20261126111943` dan `20261126112041`. Migrasi baru `20261126131644_deschart_b3_scans.sql` diterapkan dan cocok dengan MD5 SQL di Supabase `8981a601f4ca17d73647eb5535e08d9d`. Pemeriksaan transaksi rollback membuktikan pembatasan baca/tulis per role. Empat tabel B3 dilindungi RLS dan tidak menyisakan data uji di Supabase.
- Login nyata `deschart_backend` berhasil di PostgreSQL 17 lokal melalui TLS dengan pemeriksaan hostname dan autentikasi kata sandi. Probe Supabase hosted memerlukan DSN role tersebut dan CA yang tepercaya, keduanya melalui pengaturan rahasia runtime UAT yang disetujui.
- Batas bawaan 12 kode per job, maksimum konfigurasi 24, satu pemindaian aktif dan satu pemrosesan ticker pada satu waktu. Uji lokal dengan 80 candle sintetis per kode dan PostgreSQL TLS menghasilkan **0,076 dtk untuk 5**, **0,110 dtk untuk 12**, dan **0,238 dtk untuk 24**. Puncak RSS proses benchmark sekitar **43 MiB**. Worker Uvicorn lokal teramati sekitar **64 MiB RSS**. Pengukuran ini belum mencakup jaringan penyedia, panjang maksimum 512 candle untuk setiap ticker atau Render Free.
- Render `deschart-cp1` di workspace Deschart terverifikasi berada di Singapore, Free, satu instance Node, auto-deploy off. Catatan deployment terakhir berstatus `live` pada `75b520f862d8f69b75ee7650f85800646dacf2f3`. B3 belum dideploy. Peluncuran gabungan menggunakan `backend/build.sh`, `backend/start.sh` dan `/healthz` setelah persetujuan deployment.
- BEI menawarkan Equity EoD dan opsi real-time/delayed dengan lisensi yang berbeda. DESCHART masih memerlukan konfirmasi tertulis atas hak penyimpanan, penayangan dan distribusi sesuai audiens. [Layanan Data BEI](https://www.idx.co.id/id/produk/layanan-data-bei/) · [Syarat Yahoo](https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html)

## Penutupan B3 · 26 November 2026

Baseline penutupan adalah `5f56e299ea313502930c372c836a5091985eb5ad` pada `feat/deschart-b3-live-integration`.

| Checkpoint closure | Status | Bukti |
| --- | --- | --- |
| CP0 · Supabase | PARTIAL | Tiga migrasi dan RLS terkonfirmasi. Uji SQL hosted dengan rollback membuktikan hak role dan penolakan untuk role browser. Setelah rollback, jumlah job dan snapshot B3 tetap nol. Login TLS dengan hostname benar serta penolakan hostname salah diuji pada PostgreSQL 17 lokal. DSN hosted yang disetujui belum tersedia. |
| CP1 · Render | PASS persiapan | Build bersih menyelesaikan TypeScript, Vite, pemasangan Bun 1.4.5, uv 0.13.9, CPython 3.12.14 dan dependensi terkunci. Proses lokal menyajikan aset, SPA dan health check. Dashboard menunjukkan CP1 masih `live`; uji cold-start dan memori hosted menunggu deployment. |
| CP2 · Akses UAT | PASS lokal | Aplikasi, aset, dan API fixture memerlukan kata sandi UAT. Manual Scan memerlukan token terpisah dan terbatas pada lima kode. Startup berhenti bila login PostgreSQL tidak lolos. |
| CP3 · Alur UAT | PASS lokal | Chromium desktop/mobile melewati akses UAT, Demo VIP, Manual Scan dengan kode salah dan benar, profil, indikator, marker Golden Cross, BOW/BOB, serta pemuatan ulang gambar dan catatan. Browser menampilkan kondisi tanpa sinyal RSI untuk fixture tersebut. Tes backend memeriksa kasus sinyal RSI, data basi, retry, finalitas dan hasil parsial. Hasil scan tetap tersedia setelah proses dimulai ulang. |
| CP4 · Auto EOD | PASS dalam kondisi OFF | Trigger ditolak dan pekerjaan EOD yang tertunda tetap berhenti saat proses mulai ulang. Penyedia fixture ditolak bila mode EOD diaktifkan. Tes terisolasi tetap menjalankan alur EOD termasuk percobaan ulang dan penolakan data provisional. |
| CP5 · Penyedia dan Opus | PASS persiapan | Checklist penyedia dipublikasikan. Feed, harga langganan dan lisensi komersial belum tersedia. Mesin analisis dan Wilder RSI10 dipertahankan. |
| CP6 · Verifikasi fokus | PASS lokal | 27 tes backend relevan lulus. Uji API memeriksa HTTP 401, 404 untuk EOD nonaktif, mode fixture, batas scan, rute SPA, aset, dan `/healthz`. Log pengujian bebas dari nilai rahasia yang dipakai runtime. |
| CP7 · Git | PASS | Perubahan tercatat pada branch B3. SHA akhir dan kecocokan remote dilaporkan pada hasil eksekusi. |

Build lokal dari checkout bersih selesai sekitar **12,3 detik**. Dua startup proses lokal, termasuk probe TLS, mencapai health check dalam **1,454** dan **0,401 detik**. Beban browser pada proses pertama mencapai **71,6 MiB RSS**. Pengukuran ini memakai database lokal. Jeda bangun dan penggunaan memori Render harus dicatat setelah deployment yang disetujui.

Rilis UAT memerlukan DSN khusus dan CA Supabase, kata sandi UAT dan kode Manual Scan melalui pengaturan rahasia Render, serta persetujuan founder. Pengaturan, pemeriksaan, dan rollback ke CP1 tercantum pada [panduan UAT Render](hosted-uat.md).
