# DESCHART B3 · Panduan UAT dan handoff B4

## UAT satu layanan

Siapkan Node/Bun, Python 3.12 dan uv. Gunakan satu PostgreSQL uji yang sudah menerapkan tiga migrasi DESCHART, dengan role `deschart_backend` dan TLS terverifikasi. Simpan DSN dan dua kode akses berbeda melalui pengaturan rahasia server. Kode akses Manual Scan diberikan hanya kepada peserta UAT. Kode Auto EOD berada di penyimpanan rahasia penjadwal.

```sh
VITE_DESCHART_B3=1 sh backend/build.sh
DESCHART_B3_PROVIDER=fixture DESCHART_B3_SCAN_LIMIT=12 sh backend/start.sh
```

- `DESCHART_B3_DATABASE_URL` atau `DESCHART_DATABASE_URL` memakai `sslmode=verify-full` dan root CA yang cocok dengan hostname. Gunakan koneksi langsung atau session pooler port 5432. Kunci kerja PostgreSQL bertahan selama sesi, sehingga mode transaction pooler tidak cocok.
- `DESCHART_B3_SCAN_TOKEN` dan `DESCHART_B3_EOD_TOKEN` masing-masing minimal 24 karakter dan berbeda. Scan tersambung ketika DSN dikonfigurasi. Profil saham tetap bisa dibuka dalam mode fixture tanpa DSN.
- Pilih **Demo VIP Aktif**, buka tab **Manual Scan**, masukkan kode UAT, lalu buka hasil atau salah satu profil fixture. Hasil bawaan menampilkan tiga saham berhasil, satu dilewati karena likuiditas, dan satu data belum tersedia.
- Cari kode saham di Screener dan pilih **Buka profil** untuk memakai Planner di luar hasil scan. Tautan dari baris hasil membuka harga dan analisis yang disimpan pada saat scan.
- Jalankan probe dari runtime yang menggunakan kredensial Supabase. Dari direktori `backend`, gunakan `uv run --no-dev python -m tools.verify_b3_login`. Probe menulis dan membaca satu receipt dalam transaksi rollback, memeriksa TLS dan memastikan penulisan di luar hak role ditolak.
- Suite lengkap dari direktori `backend` memakai `uv run --locked python -m pytest -q` setelah build React. Set `DESCHART_B3_TEST_DSN` ke **database uji terpisah** untuk menjalankan tes integrasi yang menyimpan job sintetis. Tes kebijakan Supabase dalam `verify_hosted.sql` memakai rollback.

Pengaturan runtime tanpa `DESCHART_B3_PROVIDER` menutup layanan analisis B3. UI B3 memakai flag build dan menampilkan kegagalan API secara eksplisit. Build tanpa flag tetap menggunakan alur demo yang sudah ada. `render.yaml` mempertahankan konfigurasi deployment yang ada. Render gabungan membutuhkan Node/Bun, Python 3.12 dan uv pada saat build, serta proses tunggal Uvicorn pada `PORT`.

## Integrasi penyedia data

Setelah izin data dikonfirmasi, set `DESCHART_B3_PROVIDER=licensed` dan `DESCHART_B3_UNIVERSE` ke lokasi manifest. Pilih satu transport, `DESCHART_B3_DATA_DIR` atau `DESCHART_B3_FEED_URL`, dengan `DESCHART_B3_FEED_TOKEN` bila diperlukan. Transport HTTPS meminta `{ticker}.json` tanpa mengikuti pengalihan dan menerima maksimal 512 kB per ticker. Gunakan manifest dengan `mode: licensed`, `permission: operator_verified_redistribution`, `source`, `revision`, `updated_at`, `symbols`, `unavailable` dan `gaps`. Pernyataan izin berasal dari operator berdasarkan hak yang diperoleh.

Per ticker, payload `MarketData` mencakup `snapshot`, `revision`, `published_at` dan `reference` jika tersedia. Snapshot membawa `ticker`, `source`, `as_of`, `adjustment` dan candle berurutan. Candle mencakup `date`, OHLC positif, `volume` dalam saham, `traded_value_idr` aktual dari pasar yang sama, dan `finality`. Penyedia dapat mengirim `{"status":"suspended"}` untuk perdagangan yang sedang dihentikan. Bar provisional dapat dipakai sebagai data sementara selama sesi berjalan. Harga mentah serta acuan papan, harga sebelumnya dan fraksi sesi diperlukan untuk kelayakan Planner. Sumber split-adjusted masih dapat digunakan untuk indikator jika sesuai dengan kontrak B2. Deskripsikan latensi, finalitas, kalender BEI, penyesuaian korporasi dan batas API saat memilih penyedia.

Pemindaian memakai urutan manifest hingga batas yang dikonfigurasi. Batas ini berlaku juga saat penyedia mencakup pasar penuh. Satu job menyimpan daftar target, revisi, versi aturan, waktu, dan pengaturan. Analisis historis tidak ditimpa ketika revisi atau konfigurasi berubah. Sebelum memperbesar cakupan, ukur durasi, memori, kuota dan ruang penyimpanan dengan feed aktual.

## Auto EOD

Penjadwal eksternal menjalankan `backend/tools/trigger_eod.sh` dari runner dengan akses ke origin HTTPS B3. Simpan `DESCHART_B3_EOD_URL` dan `DESCHART_B3_EOD_TOKEN` pada runner. Contoh workflow GitHub di `.github/workflows/deschart-b3-eod.yml` memakai jam 16.37, 17.37 dan 18.37 WIB di hari kerja dan hanya berjalan bila variabel `DESCHART_B3_EOD_ENABLED=1`. GitHub Actions membaca event terjadwal dari default branch, sehingga workflow dalam feature branch ini belum aktif. Untuk UAT sebelum persetujuan penggabungan, gunakan runner eksternal yang diizinkan dan panggil skrip yang sama.

Server memeriksa kalender dan tanggal target, finalitas penyedia, serta hasil per kode saham. Tiga sesi bursa terbaru dapat diperiksa sebagai sesi terlewat. Pengulangan sesi lama memerlukan envelope historis yang memang diterbitkan untuk sesi tersebut. Snapshot sesi terbaru tidak diberi tanggal mundur. Job dapat diulang maksimal tiga percobaan dengan jarak minimum satu menit. Progres tiap kode tersimpan dan dapat dilanjutkan ketika proses mulai kembali. Skrip keluar dengan status gagal jika sesi belum tuntas atau hasilnya sebagian.

## Titik integrasi B4

| API B3 | Fungsi dan kontrak |
| --- | --- |
| `GET /api/b3/status` | Mode penyedia, revisi, status penyimpanan, batas scan, jumlah cakupan dan daftar kode tanpa data. |
| `GET /api/b3/screener` | Publikasi terakhir, status sesi, hasil per ticker dan `analysis_id`; kelompok tampilan `investor.id.v2`. |
| `GET /api/b3/stocks/{ticker}` | Satu snapshot untuk OHLCV, MA20/50, RSI, Stochastic, marker, status dan skenario BOW/BOB. `?analysis_id=` membuka hasil tersimpan dengan dataset dan ticker yang cocok. |
| `POST /api/b3/scans` dan `POST /api/b3/scans/{id}/retry` | Kode akses server untuk pekerjaan terbatas. Ganti otorisasi ini dengan sesi aplikasi dan entitlement yang diverifikasi server, serta limiter per akun jika dipakai di produksi. |
| `GET /api/b3/scans/latest` dan `GET /api/b3/scans/{id}` | Status, percobaan dan progres per kode. Saat B4 menyimpan job privat, tambahkan pemilik/tenant dan batasi pembacaan berdasarkan otorisasi. |
| `POST /api/b3/eod/trigger`, `GET /api/b3/eod` | Pemicu khusus penjadwal dan riwayat sesi. Pertahankan akses mesin terpisah dari sesi akun. |

- Empat tabel privat `deschart_market.b3_snapshot`, `b3_analysis`, `b3_job` dan `b3_outcome` ada di luar jalur Data API browser. Akses memakai `deschart_backend` dengan `SET LOCAL ROLE deschart_market_writer`. Snapshot dan analisis bersifat append-only. Role hanya dapat memperbarui kolom proses yang diperlukan.
- B3 mengaktifkan pembacaan dataset secara eksplisit untuk UAT. B4 perlu menerapkan otorisasi server untuk pembacaan sesuai kontrak lisensi dan entitlement. Login demo, Watchlist, gambar dan catatan masih lokal di browser. Sinkronisasi akun memerlukan penyimpanan per pemilik dan kebijakan RLS terpisah.
- `rsi.OwnerConfig` menerima `{"schema_version":"rsi-owner.v1","period":10}`. Hubungkan Headquarter ke penyimpanan revisi dengan audit, pemilik dan waktu berlaku. Setiap job menyimpan pengaturan yang dipakai. Publikasi berikutnya memakai revisi baru.
- Billing memerlukan keputusan penyedia pembayaran, identitas pengguna yang tervalidasi, penyimpanan rahasia server, verifikasi tanda tangan webhook, idempotensi transaksi, dan aturan pemberian entitlement. B3 menyediakan titik otorisasi API untuk integrasi itu. Keputusan trial, VIP, voucher dan checkout berada di B4.
