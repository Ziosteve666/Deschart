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
