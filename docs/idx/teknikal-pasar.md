# Teknikal pasar IDX

## Hasil untuk pemilik per 28 November 2026

**UAT historis lulus. Data terkini untuk produksi tertahan.** Database SQLite uji privat memuat 921 kode asli dari daftar Zio Quant. Ini daftar pada revisi yang diaudit. Jumlah emiten aktif saat ini memerlukan daftar efek terbaru dari penyedia.

| Pengukuran | Hasil basis data UAT |
|---|---:|
| Kode dengan sedikitnya satu candle OHLCV valid | 770 dari 921 |
| Candle valid dalam kalender yang diperiksa | 59.071 |
| Periode candle valid | 2 Januari sampai 29 Mei 2026 |
| Kode yang mencapai 29 Mei | 693 |
| Kode yang mencapai sesi target 27 November | **0** |
| Kode tanpa candle valid pada periode uji | 145 |
| Kode tanpa berkas sumber | 6 |
| Hasil per pemindaian lengkap, termasuk status tidak tersedia | 921 pada 19 halaman |

Arsip Pholenk/IDX-Dataset berasal dari ringkasan saham BEI. Revisi sumber yang diperiksa adalah HEAD saat audit. Sebanyak 25.051 baris dalam rentang kalender gagal validasi. Enam berkas yang tidak tersedia adalah BACH, EMMI, JECX, JELI, PRDL, dan RANS. Data harga dan volume tetap di penyimpanan uji privat. [Sumber, atribusi dan lisensi ODbL 1.0](https://github.com/Pholenk/IDX-Dataset/blob/9bb3b26bd28ab46bc2f3e74a7c03805ce053301b/Readme.md)

Pada candle terakhir masing-masing ticker, MA20 terdefinisi untuk 394 kode, MA50 untuk 321, RSI(10) untuk 446, RSI(14) untuk 413, Stochastic %K untuk 417 dan %D untuk 396. Perhitungan memerlukan sesi berurutan. Setelah ada celah sesi, periode pemanasan dimulai lagi. Rentang high–low datar juga dapat membuat Stochastic tidak terdefinisi. Pemeriksaan independen membandingkan seluruh OHLCV yang tersimpan dengan ekspor sumber dan memeriksa lima kolom indikator per ticker, termasuk nilai kosong, memakai pandas. Hasil pemindaian menyimpan periode RSI yang dipakai.

Di **Screener → Teknikal pasar**, tekan **Pindai seluruh pasar**. Filter teknikal mencari di seluruh hasil. Klik kode untuk membuka profil, candlestick, volume dan indikator historis. **Unduh cakupan CSV** memuat satu baris per ticker, sesi terakhir, sesi target, jumlah candle, jumlah penolakan, status, alasan dan asal data. BBCA memiliki 92 candle, TRUE memiliki 78, dan ZBRA memiliki 0. Melihat hasil lama memperlihatkan status pada sesi target pemindaian itu.

Bukti browser lokal memakai data pasar historis di atas dan akun uji GoTrue/PostgreSQL. Browser memeriksa keunikan 921 kode di seluruh halaman, pencarian, akses pemilik, penolakan anggota, dan grafik setelah reload. Uji proses terpisah berhenti setelah 50 ticker, lalu melanjutkan pemindaian sampai 921. Uji login, reset kata sandi, Owner, trial/VIP, Headquarter, isolasi akun, checkout dan pemulihan database aplikasi menggunakan lingkungan lokal. Seluruh 174 tes backend lulus pada PostgreSQL uji, beserta lint TypeScript, build, uji browser dan restore backup. Midtrans disimulasikan. Kualitas feed terkini, login hosted dan settlement pembayaran produksi belum diuji pada branch ini.

## Audit Zio Quant

- Revisi program `9d7ae84` menggunakan `data/daftar_saham.txt`. Himpunan 921 kode sama dengan katalog yang dibawa DESCHART. Pengunduh memetakan ticker ke `.JK`, meminta data harian setahun melalui `yf.download(..., auto_adjust=False)`, dalam kelompok 50 dengan maksimal dua retry ketika batch kosong/gagal dan jeda 1,5 detik. Batch yang mengembalikan sebagian ticker langsung diurai. Minimum 20 candle per ticker. Penulisan menunggu rasio sukses minimal 80% dan setidaknya 50% dari ticker yang berhasil mencapai sesi harapan. Candle hari berjalan dibuang sebelum batas final WIB. Volume kosong diubah ke nol pada sumber ini. [Pengunduh dan eksekusi screener](https://github.com/Ziosteve666/Zio-Quant/blob/9d7ae84c94d1b47e5251eb0beefdd44c1e17b542/scripts/update_market_data.py)
- Workflow memiliki delapan jadwal sore hari kerja dan enam percobaan dini hari WIB serta pemicu manual. Publikasi menulis ulang branch `data` dengan arsip gzip panjang, metadata, IHSG dan rekap pemindaian. Rekap berisi hasil dari ticker yang mencapai tanggal maksimum dataset. Pada arsip ini ada satu tanggal rekap dengan RSI Reversal, Stoch/PSAR, Breakout Surge, Trend Reset, MACD, MFI dan Overnight. Scanner Zio menggunakan RSI(10) dengan pengecekan divergence/konfirmasi serta Stochastic lambat (10,5,5) dengan aturan cross, tren dan volume. Perhitungan indikator dasar di jalur teknikal DESCHART tidak menerbitkan hasil strategi tersebut. Kode sumber Zio juga menghitung riwayat sektor, tetapi langkah publish workflow tidak menyalin berkas itu. [Workflow](https://github.com/Ziosteve666/Zio-Quant/blob/9d7ae84c94d1b47e5251eb0beefdd44c1e17b542/.github/workflows/update_market_data.yml)
- Audit branch `data` pada `c3c668e` menghitung 219.778 baris untuk 921 ticker. Tanggal terakhir 833 kode adalah 23 Oktober dan 88 kode adalah 22 Oktober. Log run terakhir yang tercatat menunjukkan 921/921 hasil unduh dan 0% mencapai target saat eksekusi. Publikasi dari run itu dilewati. API GitHub mencatat **0 run pada 24 Oktober–28 November**. Jadwal tertulis saja tidak memastikan job masih berjalan. Penyebab berhentinya jadwal belum diketahui. [Arsip](https://github.com/Ziosteve666/Zio-Quant/tree/c3c668eb0dabb3a12b92a5dc67f13c9d0bc148c9) · [Run dan log](https://github.com/Ziosteve666/Zio-Quant/actions/runs/39999224575)
- Izin pengambilan Yahoo tidak tersedia. Preflight DESCHART berhenti dengan `provider_permission_missing`, kode keluar 2 dan nol percobaan jaringan. Host Yahoo Finance juga tidak tercantum dalam allowlist lingkungan. Tidak ada bukti respons Yahoo untuk 27 November. Endpoint/ekspor B5, kredensial dan referensi kontrak feed terkini tidak disediakan. Arsip berlisensi yang diuji hanya mencapai Mei.

## Penyimpanan dan batas kerja

Skema yang diajukan ada di [schema.sql](../../backend/app/idx/schema.sql). Operator membuat SQLite terpisah untuk tiap dataset dan lingkup izin. Tidak ada DDL Supabase baru. B4 tetap menyediakan otorisasi riset dan konfigurasi RSI Owner. B6/B7 tetap mengelola impor privat sampai 24 ticker. Jalur pasar menangani sampai 2.000 ticker dan 512 candle aktif per ticker serta mempertahankan versi riwayat yang telah diterbitkan.

Satu penulis menyimpan checkpoint per ticker dan menerbitkan daftar cakupan secara atomik. Blok data bulanan identik dipakai bersama oleh versi pemindaian. Koreksi mengganti jendela yang diberikan penyedia. Riwayat sebelumnya dapat digabung bila identitas basis penyesuaian serta kalender cocok. Publikasi yang mundur ditolak. Kegagalan ticker mempertahankan data terakhir dengan alasan kegagalan terbaru. Pekerjaan menggunakan batas waktu pengambilan satu jam, timeout HTTP, serta ledger kuota persisten. Respons penolakan/limit menghentikan permintaan berikutnya. Percobaan berikut pada manifest dan sesi sama memprioritaskan ticker yang gagal. Gunakan `--refresh-same-session` untuk menarik koreksi. Arsip pemindaian tetap terpaut ke data dan periode indikator semula.

Pemindaian diproses di latar belakang, satu job aktif, transaksi per 50 kode. Startup dan polling dapat melanjutkan checkpoint. Pembacaan halaman memakai indeks hasil yang telah dihitung. Sumber historis dibatasi untuk Owner, feed B5 berlisensi memakai entitlement riset. Price × volume tidak dipakai sebagai turnover. Nilai transaksi reguler, referensi eksekusi, penyesuaian aksi korporasi dan finalitas harus tersedia sesuai persyaratan mesin RSI Divergence, Stoch/PSAR dan Trade Planner. Tab teknikal menampilkan observasi OHLCV.

## Reproduksi privat

Dari direktori `backend`, gunakan Python 3.12, dependensi `uv sync --locked`, Git, dan direktori privat pada volume lokal POSIX. Tetapkan `IDX_DB` ke path baru pada volume tersebut. `IDX_REPO` adalah checkout Pholenk/IDX-Dataset yang memuat revisi di atas. Impor membaca objek Git pada SHA yang dipatok. Perintah berikut hanya bekerja pada database yang diberikan.

```sh
umask 077
.venv/bin/python -m tools.idx_market --db "$IDX_DB" archive "$IDX_REPO"
.venv/bin/python -m tools.idx_market --db "$IDX_DB" scan --period 10
.venv/bin/python -m tools.idx_market --db "$IDX_DB" report > "$IDX_DB.coverage.csv"
PYTHONPATH=. .venv/bin/python tests/idx/verify_market_archive.py "$IDX_DB" "$IDX_REPO" 1
```

Angka terakhir adalah ID dari perintah scan. Untuk data Zio yang memang diizinkan bagi pemilik, subperintah `zio-archive --archive FILE.gz --metadata META.json --confirm-private-use` membaca format asli secara streaming, memeriksa identitas/jumlah/tanggal, dan menolak volume nol yang ambigu. Pakai database privat terpisah. Pengujian adapter format Zio memakai data terkontrol. Riwayat asli Zio hanya diaudit dalam tugas ini.

## Usulan aktivasi terpisah dan biaya

1. Tetapkan penyedia dengan izin pengambilan, penyimpanan, tampilan dan analisis turunan, hak penggunaan hosted, daftar efek, kalender, satuan volume, revisi penyesuaian dan kuota yang sesuai. Harga kontrak feed belum tersedia. Simpan referensi dan kredensial asli hanya di sisi server. [Kontrak ekspor atau HTTPS B5](market-data.md)
2. Pilih satu host dengan disk POSIX persisten yang mendukung SQLite WAL dan file lock. Importer dan web harus mengakses volume yang sama. Siapkan direktori privat dan backup konsisten memakai API backup SQLite, lalu uji restore. Dua scan dan arsip historis di UAT memakai 17.399.808 byte untuk file SQLite setelah checkpoint. Ukur lagi untuk feed, retensi, WAL dan backup sebenarnya. Penyimpanan Render Free sementara. Pada Render, disk persisten terikat ke satu instance. Cron service terpisah tidak bisa memasang disk web yang sama. [Disk Render](https://render.com/docs/disks)
3. Setelah persetujuan, bangun web dengan `sh backend/render-build.sh`, jalankan `sh backend/start.sh` dan gunakan `/healthz`. Pertahankan konfigurasi B4, role database TLS, dan setelan pembayaran yang sudah disetujui. Isi database dahulu sebelum mengikat API. Pada mesin yang memiliki volume, jalankan perintah berikut dari `backend`. Manifest berisi kontrak B5 dengan feed dan kalender. `DESCHART_B5_DATA_APPROVAL` harus cocok dengan kontrak. Untuk HTTPS ganti `--directory "$IDX_EXPORT"` dengan `--https` dan sediakan `DESCHART_B3_FEED_URL` serta `DESCHART_B3_FEED_TOKEN`.

   ```sh
   .venv/bin/python -m tools.idx_market --db "$IDX_DB" feed --manifest "$IDX_MANIFEST" --directory "$IDX_EXPORT"
   .venv/bin/python -m tools.idx_market --db "$IDX_DB" report > "$IDX_DB.coverage.csv"
   .venv/bin/python -m tools.idx_market --db "$IDX_DB" scan --owner-settings
   ```

4. Set `DESCHART_IDX_DATABASE` pada backend dan `VITE_DESCHART_IDX=1` saat build frontend, bersama B4 aktif di kedua sisi. Backend memerlukan akses ke setelan RSI yang sudah ada. Untuk refresh otomatis di host yang mendukung cron, jadwalkan perintah feed di akun layanan pemilik volume, misalnya `15 10,11 * * 1-5` pada scheduler UTC (17.15 dan 18.15 WIB). Gunakan exit status nonnol untuk menandai perolehan parsial dan ambil laporan. Pemindaian dapat dijalankan sesudah refresh sukses atau melalui UI. Pada Render, jalankan importer pada instance pemilik disk dan setujui mekanisme pemicu di instance itu sebelum menjadwalkannya.
5. Cocokkan hasil feed dengan bukti asli provider, target sesi BEI, angka turnover dan alasan tiap ticker. Uji member/Owner, chart, paginasi, reload dan recovery di staging. Untuk rollback fitur, nonaktifkan flag frontend dan lepas binding database pasar setelah backup. Belum ada merge, deploy, perubahan skema produksi, atau aktivasi scheduler pada tugas ini.

**Biaya layanan baru selama pengerjaan US$0.** Tidak ada pembelian feed, disk atau compute. Contoh anggaran Render satu bulan penuh adalah compute US$7 ditambah disk 2 GB × US$0,25 = **US$7,50/bulan**, sebelum lisensi, pajak, backup eksternal, perubahan plan workspace dan kelebihan trafik. Jika compute berbayar sudah ada dengan kapasitas cukup, biaya tambahan disk 2 GB saja adalah US$0,50/bulan. Kapasitas dan total tagihan produksi belum dapat ditetapkan sebelum penawaran feed serta pilihan hosting disetujui. [Tarif Render](https://render.com/pricing) · [Paket compute](https://render.com/articles/set-up-self-hosted-github-actions-runners-on-render)
