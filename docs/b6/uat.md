# DESCHART B6 · UAT dan pemulihan

B6 memakai branch `feat/deschart-b6-personal-uat` dari B5 `f55b74b3b13240a1cf1cda130908a7f30539616e`. Layanan tujuan adalah Render `deschart-cp1`, dengan deployment B3 `dep-dc4b9g95efls73djj2ig` pada SHA `3b36561640fca88cc30e6b2cd8d37008eef2f6da` sebagai pemulihan. [Render Deschart](https://dashboard.render.com/web/srv-dc3uaimi0phs738jl5bg)

## Sumber data privat

Gunakan file yang sudah Anda peroleh dan boleh gunakan untuk riset privat, penyimpanan, dan analisis. Ketentuan Yahoo meminta izin sebelum pengambilan data otomatis. Unduh manual lewat fasilitas Yahoo Finance jika tersedia untuk akun dan ticker. [Ketentuan Yahoo](https://legal.yahoo.com/sg/id/yahoo/terms/otos/index.html) · [Panduan unduhan CSV Yahoo Finance](https://help.yahoo.com/kb/finance-app-for-ios/download-historical-data-yahoo-finance-sln2311.html)

1. Pilih riwayat harian IDX dalam IDR, volume lembar saham, dan tanggal sesi Asia/Jakarta. Periksa bahwa candle terakhir sudah final dan sesuai jadwal BEI. Simpan waktu unduh sebenarnya dengan zona waktu.
2. Buat bundle dari direktori `backend`. Contoh berikut menunjukkan format tanggal. Ganti tanggal, waktu, dan path sesuai file Anda.

   ```sh
   .venv/bin/python -m tools.pack_personal_csv \
     --source yahoo_csv --adjustment split --currency IDR \
     --volume-unit shares --timezone Asia/Jakarta \
     --acquired-at 2026-11-26T18:00:00+07:00 --final-through 2026-11-26 \
     --output /tmp/deschart-private.json BBCA.JK=/path/BBCA.JK.csv \
     BBRI.JK=/path/BBRI.JK.csv TLKM.JK=/path/TLKM.JK.csv
   ```

3. Pasang bundle sebagai berkas privat yang dapat dibaca server. Di Render, gunakan **Environment → Secret Files**, misalnya `/etc/secrets/deschart-private.json`. Jangan simpan CSV atau bundle di Git. Gunakan `DESCHART_B3_PROVIDER=personal_csv` dan `DESCHART_B6_CSV_BUNDLE` dengan path berkas pada server.
4. Profil menunjukkan sesi, sumber, basis penyesuaian, dan waktu akuisisi. Waktu publikasi hanya ditampilkan bila tersedia. Kolom `Adj Close` terpisah dari OHLC. CSV Yahoo tidak memasok nilai transaksi pasar reguler, harga acuan dan aturan fraksi, maupun agenda emiten. Candle yang valid dapat tampil di chart. Sinyal, validasi likuiditas, dan setup yang memerlukan bidang tersebut menampilkan data belum memadai.
5. CSV sumber lain yang berizin dapat memakai `--source authorized_csv` dan menyertakan kolom `Regular Turnover IDR` berisi nilai transaksi aktual. Adapter B5 `licensed` tetap tersedia untuk data yang memenuhi kontrak lisensi, nilai transaksi, aturan perdagangan, aksi emiten, dan kalender. [Kontrak adapter berlisensi](../b5/handoff.md)

CSV dibatasi 24 ticker, 512 candle per ticker, dan 2 MB per bundle. Gunakan satu file per ticker. Importer memeriksa tanggal, OHLCV, duplikasi, sesi kosong, dan candle setelah tanggal final yang disahkan operator. Kalender repo hanya mencakup 2026–2027. Data lama atau sesi yang belum tersedia akan ditandai oleh pemeriksaan analisis. B6 menggunakan cache proses lokal tanpa request eksternal. Untuk ruang arsip privat, pemindaian yang sama memakai hasil sesi, revisi file, dan pengaturan yang sama. Batasnya 365 job per sumber privat pemilik. Pertahankan arsip saat batas tercapai dan ukur penyimpanan untuk menentukan kebijakan retensi selanjutnya.

## Autentikasi dan akses pemilik

1. Di Supabase Deschart, pastikan Auth email/password aktif dan konfirmasi email diwajibkan. Set **Site URL** ke `https://deschart-cp1.onrender.com` dan tambahkan URL HTTPS dengan path persis `/login` dan `/reset-password` ke **Redirect URLs**. Uji pengiriman konfirmasi dan reset ke kotak masuk yang sah. Buka tautan di browser yang meminta email.
2. Setelah pemilik daftar dan mengonfirmasi email, cocokkan email dengan UUID pengguna di **Supabase → Authentication → Users**. Dengan DSN operator yang tersimpan di pengelola rahasia dan TLS `verify-full`, jalankan dari `backend`:

   ```sh
   .venv/bin/python -m tools.provision_owner --user-id "$OWNER_UUID" --email "$OWNER_CONFIRMED_EMAIL"
   ```

   Alat memakai `DESCHART_B6_PROVISION_DSN`. Masukkan DSN hanya pada sesi operator yang menjalankan alat, lalu hapus dari sesi. Alat mencocokkan akun dan memasang hak B4 secara idempoten. Runtime tetap memakai login DB `deschart_backend`, bukan login operator.
3. Pasang `DESCHART_B6_OWNER_ID=$OWNER_UUID` pada environment backend Render. Masuk dengan email dan kata sandi akun sendiri di `/login`. Halaman **Akun** menampilkan **Pemilik** dan Headquarter membuka revisi RSI. Akses pemilik tidak memerlukan trial atau pembayaran.
4. Untuk mencabut pemberian hak, gunakan alat yang sama dengan `--user-id "$OWNER_UUID" --revoke` dan hapus konfigurasi UUID ketika akun tak lagi boleh menjadi pemilik.

## Checklist sebelum deploy

| Pengaturan | Nilai |
| --- | --- |
| Layanan | Render Deschart → `deschart-cp1`, Singapore, Free |
| Source | `feat/deschart-b6-personal-uat` dan SHA branch yang telah diverifikasi |
| Build / Start / Health | `sh backend/render-build.sh` / `sh backend/start.sh` / `/healthz` |
| Build/runtime B4 | `VITE_DESCHART_B4=1`, `DESCHART_B4_ENABLED=1`; skrip build menyetel B3 UI |
| Supabase | `VITE_DESCHART_SUPABASE_URL` sama dengan `DESCHART_SUPABASE_URL`. Kunci publishable `VITE_DESCHART_SUPABASE_PUBLISHABLE_KEY` dan `DESCHART_SUPABASE_PUBLISHABLE_KEY` harus sama |
| PostgreSQL | `DESCHART_B3_DATABASE_URL` memakai Session pooler atau koneksi langsung, role `deschart_backend`, `sslmode=verify-full`, CA yang cocok |
| Fixture UAT | `DESCHART_B3_PROVIDER=fixture`, `DESCHART_B3_UAT=1`, `DESCHART_B3_SCAN_LIMIT=5`. Tampilkan label data sintetis |
| UAT pemilik dengan CSV | `DESCHART_B3_PROVIDER=personal_csv`, `DESCHART_B3_UAT=0`, `DESCHART_B6_CSV_BUNDLE` dan `DESCHART_B6_OWNER_ID`. Set batas scan sesuai jumlah ticker, paling banyak 24 |
| OFF | `DESCHART_PROVIDER=disabled`, `DESCHART_B3_EOD_ENABLED=0`, `DESCHART_B5_EOD_READY=0`, GitHub Actions variable `DESCHART_B3_EOD_ENABLED=0`. Auto-deploy dan PR previews OFF |

Catat dan simpan konfigurasi B3 sebelum mengubah Source atau environment. Periksa enam migrasi B1–B4, kesiapan email, bundel sumber, dan koneksi role yang terbatas. B6 tidak menambah migrasi. Ambil backup konfigurasi dan prosedur akses sebelum perubahan hosted.

Ubah **Settings → Build & Deploy → Branch** pada layanan yang ada, lalu deploy SHA B6 yang sudah didorong ke GitHub. Periksa `/healthz` dan pastikan `/api/version` menunjukkan `application_release=B6` dan `git_sha` yang cocok. Tanpa sesi, `/api/b3/status` dan `/api/b4/session` harus 401. Pemicu `POST /api/b3/eod/trigger` harus 404. Uji dengan akun terverifikasi biasa dan pemilik pada desktop dan mobile sebelum memberi status UAT siap.

## UAT otomatis lokal

Jalankan dari root repo setelah menginstal dependensi frontend, `uv sync --locked` di `backend`, dan Chromium lokal. Port loopback 55436–55440 harus tersedia. Contoh pemasangan Playwright terpisah dari dependensi aplikasi:

```sh
npm install --prefix /tmp/deschart-playwright --no-save playwright@1.65.1
UAT_PLAYWRIGHT=/tmp/deschart-playwright/node_modules/playwright/index.mjs \
  sh backend/tests/uat/run-local.sh
```

Runner menggunakan PostgreSQL 17 dengan TLS pada koneksi aplikasi, Supabase GoTrue, PostgREST, dan Mailpit dalam Docker. Email konfirmasi dan reset diambil dari kotak surat uji. Playwright meneruskan trafik Auth dan REST ke layanan lokal. Pasar memakai fixture berlabel dan satu intersepsi HTTP 429 untuk kondisi gagal. Semua akun, email, dan database runner bersifat sementara. Gunakan `UAT_CHROMIUM` untuk path Chromium alternatif.

Untuk regresi backend dengan database uji terpisah, gunakan `DESCHART_B3_TEST_DSN` untuk role aplikasi ber-TLS dan `DESCHART_B6_TEST_ADMIN_DSN` untuk database pengujian yang dapat diubah. Dari `backend` jalankan `.venv/bin/python -m pytest -q`. Jalankan skrip SQL verifikasi B3/B4 pada database uji sesuai panduan sebelumnya. Jangan gunakan database hosted sebagai DSN tes.

## Auto EOD dan rollback

**OFF** adalah konfigurasi rilis. Mesin B5 memerlukan kalender Asia/Jakarta, bukti lisensi, data final dan lengkap, token mesin terpisah, dan batas sumber yang terukur. Untuk pause, gunakan `DESCHART_B3_EOD_ENABLED=0` di backend serta variabel GitHub Actions `DESCHART_B3_EOD_ENABLED=0`. Data CSV privat tidak dapat menjalankan Auto EOD. [Operasi B5](../b5/handoff.md)

Untuk rollback, pastikan penjadwal OFF. Gunakan **Deploys → Rollback** ke `dep-dc4b9g95efls73djj2ig` atau deploy ulang SHA B3 dengan pengaturan B3 yang dicatat. Pulihkan Source `feat/deschart-b3-live-integration`, build/start, konfigurasi Auth dan environment yang disimpan. Periksa kesehatan, akses halaman, dan akses Manual Scan B3. Tidak perlu menghapus skema atau data akun. [Prosedur B3](../b3/hosted-uat.md) · [Rollback Render](https://render.com/docs/rollbacks)
