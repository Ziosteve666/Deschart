# DESCHART B7/B8

Basis B6 `013eda60dcf96027d32e099fea87c92d82a98175`. Cabang `feat/deschart-b7-b8-final-integration`.

| Area | Hasil audit B6 | Pekerjaan B7/B8 |
| --- | --- | --- |
| GitHub dan Render | Ref B6 cocok. Render Deschart `deschart-cp1` masih menjalankan B3 dengan auto-deploy OFF. | Verifikasi commit, prasyarat dan rollback sebelum deploy. |
| Supabase | Enam migrasi B1–B4 tercatat. Tabel publik keanggotaan dan riset memakai RLS per akun. | Tambahkan migrasi privat untuk VIP, ledger, audit dan unggah pemilik. |
| Akun dan riset | Supabase Auth, trial 72 jam, penyimpanan riset dan RSI berversi tersedia di B6. | Pertahankan kontrak, tambahkan operasi VIP server, uji ulang. |
| Data IDX | Import CSV operator dan adapter berlisensi tersedia. Lampiran hanya berisi brief. | Tambahkan impor privat dari Headquarter. Uji fixture terlabel dan catat batas verifikasi data asli. |
| Scan dan EOD | Antrean Postgres, recovery, kalender, catch-up, retry dan token mesin tersedia. | Tampilkan status backend dan kontrol jeda saat syarat runtime terpenuhi. |
| Headquarter | Mode B4 hanya membuka pengaturan RSI. | Sambungkan sembilan tab ke operasi server dengan audit. |
| Checkout | Mode B4 memblokir checkout dan katalog memakai modul demo. | Katalog serta voucher persisten, pembayaran Midtrans sandbox, verifikasi status dan aktivasi atomik. |

## Urutan integrasi

1. Uji dan tambahkan skema privat, operasi keanggotaan, harga/voucher, ledger dan adapter Midtrans. Pertahankan masa trial, masa aktif dan riwayat dengan transaksi database.
2. Sambungkan katalog, checkout dan Headquarter ke API B7 dengan token Supabase. Pertahankan komponen dan gaya antarmuka yang sudah ada.
3. Pakai parser CSV B6 dan kontrak B3/B5 untuk impor privat, status scan dan kendali EOD. Biarkan EOD OFF sampai syarat rilis terpenuhi.
4. Jalankan pengujian SQL, backend, frontend dan desktop/mobile. Dorong commit per bagian. Periksa backup, konfigurasi, akses Render dan layanan pihak ketiga sebelum perubahan hosted.

## Kontrak B7

- Midtrans Snap Sandbox adalah adapter pembayaran. Mode awal `DISABLED`. Mode `LIVE` tidak membuka koneksi. Pesanan menyimpan harga, voucher, durasi, mode, mata uang, identitas pengguna, dan ID merchant yang stabil. Hanya status otoritatif Midtrans dengan ID dan nominal yang sama dapat mengaktifkan VIP. Callback bertanda tangan yang berulang atau terlambat diproses dengan kunci transaksi database.
- Durasi VIP memakai bulan kalender WIB. Sisa trial ditambahkan saat mulai VIP. Pembelian, voucher gratis dan pemberian admin memakai fungsi durasi yang sama. Refund penuh memotong sisa kredit transaksi. Status refund parsial masuk antrean tinjau. Rekonsiliasi membaca status provider melalui pesanan pengguna atau tab Pembayaran. Simpan kode dan alasan audit. Aksi admin tidak dapat mengubah admin atau akun pemilik melalui UI atau API B7.
- Katalog VIP dimulai kosong. Operator menetapkan harga keempat pilihan durasi yang didukung (1, 3, 6, 12 bulan) sesuai kebutuhan. Harga minimum aplikasi adalah Rp1.000 setelah diskon. Pemakaian diskon ditahan selama status transaksi aktif. Voucher VIP gratis memakai kuota dan penukaran atomik.
- Impor CSV privat menyimpan satu set aktif per pemilik, sampai 24 ticker, 512 candle per ticker, dan 2 MB per bundle. Impor melewati parser B6, validasi sesi dan gap. Data ini khusus akun pemilik dan tidak memicu EOD. Harga historis final dapat dirender dengan label sesi tertinggal. Mesin sinyal dan Planner tetap memakai pemeriksaan kesegaran, likuiditas, penyesuaian, serta referensi eksekusi. File Yahoo manual umumnya tidak memuat nilai transaksi reguler atau referensi eksekusi. [Ketentuan Yahoo](https://legal.yahoo.com/sg/en/yahoo/terms/otos/index.html)
- Catatan, watchlist dan gambar anotasi tetap di B4. Foto chart berupa PNG tersimpan melalui Supabase RLS, satu per ticker dengan maksimal 20 per akun dan 600.000 karakter base64 per gambar. Pengguna dapat mengganti dan menghapus foto melalui profil.
- UI Auto EOD menampilkan gate backend dan riwayat. Kontrol jeda dan lanjut hanya aktif saat runtime memenuhi syarat. Kesiapan penjadwal eksternal tetap perlu diperiksa melalui operator. Nilai awal di database adalah dijeda.
