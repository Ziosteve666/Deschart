# UAT privat IDX dari Yahoo Finance

Pengambilan otomatis dari Yahoo membutuhkan izin eksplisit terlebih dahulu. Sebelum menjalankan alat ini, operator harus memverifikasi bahwa izin mencakup metode dan domain akses yfinance, batas permintaan, penyimpanan dan analisis privat, serta penggunaan Supabase atau Render bila data akan dibawa ke UAT hosted. Simpan referensi persetujuan dalam konfigurasi operator. Tanpa izin tersebut, gunakan CSV yang diperoleh melalui cara yang diizinkan dan gunakan impor privat yang sudah tersedia. [Ketentuan Yahoo untuk Indonesia](https://legal.yahoo.com/sg/id/yahoo/terms/otos/index.html) · [Unduhan CSV Yahoo Finance](https://help.yahoo.com/kb/finance/historical-prices-adjusted-close-sln2311.html)

## Audit Zio Quant

- `engines/market_data.py` menormalisasi kode ke `.JK`, memakai kalender dan batas candle final WIB, serta membaca kolom OHLCV dari arsip CSV GZIP. `scripts/update_market_data.py` memakai `yfinance`, interval harian, `auto_adjust=False`, batch 50, dua percobaan ulang, serta validasi cakupan 80% dan data terbaru 50% sebelum menulis arsip. Karena Zio mengisi volume kosong dengan nol, impor arsip Yahoo menolak nol yang asalnya tak dapat diverifikasi.
- `data/daftar_saham.txt` memuat ASII, BBCA, BBRI, BMRI, dan TLKM. Workflow Zio Quant memicu pembaruan terjadwal dan menulis ke branch `data`. Adapter DESCHART berjalan satu kali dari terminal operator, dengan data dan log di luar Git. [Pipeline Zio Quant](https://github.com/Ziosteve666/Zio-Quant/blob/main/scripts/update_market_data.py) · [Workflow Zio Quant](https://github.com/Ziosteve666/Zio-Quant/blob/main/.github/workflows/update_market_data.yml)
- Metadata branch `data` yang dibaca pada 28 November 2026 mencatat 921 ticker, sesi terakhir `2026-10-23`, dan pembaruan `2026-10-23 23:46 WIB`. Ini menetapkan umur arsip lama. Freshness respons Yahoo saat ini masih memerlukan pengambilan yang diizinkan. [Metadata Zio Quant](https://github.com/Ziosteve666/Zio-Quant/blob/data/market_data_meta.json)

## Impor arsip Zio yang diizinkan

Jika operator memiliki hak untuk memperoleh dan memakai salinan arsip, simpan pasangan `market_data.csv.gz` dan `market_data_meta.json` di direktori privat. Format arsip berisi `Ticker,Date,Open,High,Low,Close,Volume` dengan metadata versi 2 dan waktu publikasi WIB. Gunakan batch 1–10 ticker dari terminal operator.

```sh
umask 077
uv run --locked python -m tools.import_zio_private \
  --archive /private/idx/market_data.csv.gz \
  --metadata /private/idx/market_data_meta.json \
  --output /private/idx/zio-pilot.json \
  --confirm-private-use BBCA BBRI BMRI TLKM ASII > /private/idx/zio-pilot-receipt.json
```

Impor ini berjalan tanpa jaringan. Alat memeriksa tanggal arsip terhadap metadata, lalu memvalidasi hingga 120 sesi per ticker dengan parser B7. Batch ditolak jika ada ticker yang hilang atau riwayat terpilih tidak valid. Receipt menampilkan waktu arsip, jumlah candle dan tanggal terakhir per ticker, serta sesi BEI yang diharapkan. Status `historical` berarti bundle boleh dipakai untuk melihat harga historis. Scan tetap membutuhkan data untuk sesi yang diminta. Arsip menghasilkan bundle baru dengan izin `0600`. Simpan cadangan persisten di luar Git dan Render Free.

Gunakan `--source authorized_csv` untuk arsip berformat sama yang berisi OHLCV mentah dari sumber lain dengan hak penggunaan yang terverifikasi. Catat sumber, revisi, dan waktu pengambilan di log privat. Format ini tidak memuat turnover reguler. Uji integrasi lokal 28 November 2026 memakai arsip turunan BEI terbitan Pholenk/IDX-Dataset (ODbL 1.0). Kelima ticker pilot masing-masing memiliki 92 sesi terverifikasi dari 2 Januari hingga 29 Mei 2026. Sesi yang diharapkan saat uji adalah 27 November 2026. [Sumber dan lisensi arsip uji](https://github.com/Pholenk/IDX-Dataset/blob/9bb3b26bd28ab46bc2f3e74a7c03805ce053301b/Readme.md)

## Pengambilan manual

1. Jalankan di komputer operator dengan jaringan yang diizinkan oleh provider. Sediakan direktori milik operator pada penyimpanan privat persisten. Set `DESCHART_YAHOO_ACCESS_APPROVAL` ke referensi persetujuan Yahoo yang sudah diverifikasi. Alat memeriksa keberadaan referensi sebelum memuat yfinance. Referensi tersebut tidak masuk bundle atau log.
2. Pilih nama output baru di luar repository. Dari `backend`, gunakan:

   ```sh
   umask 077
   uv run --locked --with yfinance==1.8.0 python -m tools.fetch_yahoo_private \
     --output /private/idx/pilot.json > /private/idx/pilot-receipt.json
   ```

   Default pilot BBCA.JK, BBRI.JK, BMRI.JK, TLKM.JK, dan ASII.JK. Atur eksplisit hingga 10 ticker berbeda bila dibutuhkan. Session HTTP mengirim identitas DESCHART, membatasi 40 request per batch dengan jeda minimum dua detik, dan menghentikan batch pada penolakan, pengalihan, atau rate limit. Kesalahan jaringan sementara dapat dicoba ulang sekali dengan jeda lima detik. Kuota provider yang lebih ketat harus dipenuhi sebelum eksekusi.
3. Periksa receipt untuk identitas sumber, waktu pengambilan per ticker, tanggal candle terakhir, jumlah candle, dan alasan kegagalan. Output kode 0 berarti semua ticker memiliki setidaknya 80 candle valid dan mencapai sesi final yang diharapkan. Kode 1 menandakan batch tidak lengkap atau output gagal ditulis. Kode 2 menandakan prasyarat tertahan. Riwayat yang valid tetapi tertinggal tetap dicatat tanpa menerbitkan bundle. Bundle terbit secara atomik dengan izin file `0600` pada filesystem lokal yang mendukung hard link. Berkas yang sudah ada dipertahankan.
4. Adapter memeriksa simbol, bursa Jakarta, tipe ekuitas, mata uang IDR, zona Asia/Jakarta, interval harian, rentang tanggal, dan volume lembar saham. Parser DESCHART memeriksa harga dan volume, duplikasi, kelengkapan sesi, serta finalitas berdasarkan kalender IDX yang tersedia. Feed Yahoo memakai OHLC yang telah disesuaikan untuk stock split. Harga penutupan yang disesuaikan untuk dividen tidak dipakai. Nilai transaksi reguler, referensi eksekusi dan aksi korporasi resmi hanya boleh diisi dari sumber yang benar-benar menyediakannya.

## Pemakaian di DESCHART

- Untuk UAT lokal, gunakan konfigurasi B7 privat dengan izin akses pemilik dan storage pemindaian yang sudah ada. Set `DESCHART_B3_PROVIDER=personal_csv`, `DESCHART_PROVIDER=disabled`, dan `DESCHART_B6_CSV_BUNDLE` ke bundle lokal bila belum ada impor aktif di database. Pertahankan Auto EOD OFF. [Runbook B7/B8](../b7/hosted-uat.md)
- Untuk pemuatan durable melalui Headquarter, siapkan satu CSV per ticker dari bundle. Jalankan dari `backend` setelah pembacaan receipt:

  ```sh
  uv run --locked python - /private/idx/pilot.json <<'PY'
  import os
  import sys
  from pathlib import Path
  from app.b6.csv_source import CsvBundle

  os.umask(0o077)
  path = Path(sys.argv[1])
  bundle = CsvBundle.model_validate_json(path.read_bytes())
  folder = path.with_name(path.stem + "-csv")
  folder.mkdir(mode=0o700)
  for ticker, contents in bundle.symbols.items():
      with (folder / (ticker + ".csv")).open("x", encoding="utf-8") as file:
          file.write(contents)
  print(bundle.acquired_at.isoformat(), bundle.final_through)
  PY
  ```

  Masuk dengan akun pemilik terverifikasi. Di **Headquarter → Scan & Data → Impor CSV privat**, pilih jenis sumber yang sesuai dengan bundle, masukkan waktu akuisisi WIB dan sesi final dari bundle, pilih CSV, lalu konfirmasi hak penggunaan. Cek jumlah ticker dan sesi setelah impor. B7 menyimpan satu bundle aktif per pemilik di `deschart_operations.csv_bundles`. Impor dan endpoint riset privat dibatasi untuk pemilik. Schema operasi memiliki RLS dan hak database terbatas.
- Buka profil untuk memeriksa harga, volume, chart, MA20/MA50, RSI, dan Stochastic K/D. Label **Harga historis · sesi terbaru belum tersedia** muncul jika riwayat valid tertinggal dari sesi yang diharapkan. Jalankan **Manual Scan** dan periksa alasan per ticker. Mesin sinyal Stochastic dan RSI Divergence memerlukan turnover aktual. Tanpa itu, Scan melaporkan data belum tersedia dan Screener tidak menerbitkan sinyal. BOW/BOB juga memerlukan basis harga dan referensi aturan perdagangan yang sesuai. CSV ini tidak mendukung setup Planner yang dapat digunakan. Jalur B5 berlisensi dan publikasi `published_eod` memakai kontrak terpisah.
- Simpan salinan bundle dan receipt secara privat sesuai izin. Render Free memiliki filesystem sementara yang hilang saat restart, redeploy atau spin-down dan tidak mendukung disk persisten. Gunakan Supabase yang sudah ada sebagai storage hosted jika diizinkan dan jalur UAT telah disiapkan, lalu uji akses ulang setelah restart. Pertahankan backup operator di storage privat. Tidak ada perubahan konfigurasi Render atau migrasi yang dibutuhkan oleh alat lokal ini. [Batas Render Free](https://render.com/docs/free)

Pengujian terkontrol dapat dijalankan dengan `uv run --locked --with yfinance==1.8.0 python -m pytest -q tests/idx/test_yahoo_private.py` dari `backend`. Tes integrasi database memakai PostgreSQL uji dengan migrasi B7, `DESCHART_B3_TEST_DSN` dan `DESCHART_B6_TEST_ADMIN_DSN`. Tes ini memakai data sintetis dan transport terkontrol. Peningkatan cakupan menunggu bukti pengambilan asli, hasil freshness dan kuota yang disetujui.
