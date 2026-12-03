# Preflight CP2 historis di Render

Gunakan layanan `deschart-cp1` (`srv-dc3uaimi0phs738jl5bg`) dan branch `migration/idx-market-wide-technical`. Persetujuan Owner diperlukan sebelum mengubah tier, disk, konfigurasi layanan, atau deployment. Simpan ID deployment aktif beserta branch, build/start command dan konfigurasi sebelum perubahan. Pertahankan auto-deploy mati.

## Penyimpanan dan biaya

Gunakan satu instance web Starter dan disk POSIX 1 GB di `/var/data`. Estimasi tarif publik satu bulan penuh **US$7,25** (Starter US$7 dan disk 1 GB × US$0,25), tanpa pajak, backup eksternal, atau kenaikan workspace. Cocokkan total di Dashboard sebelum pembelian. Data historis dan hasil pemindaian memakai SQLite WAL pada disk yang sama. Proses Uvicorn satu worker menangani web dan pemindaian. Jalankan impor pada instance pemilik disk. [Harga Render](https://render.com/pricing) · [Disk persisten](https://render.com/docs/disks)

Render Free kehilangan data lokal pada restart. Supabase yang sudah ada berpotensi menghindari biaya compute/disk tambahan jika kapasitas mencukupi. Opsi itu memerlukan migrasi mesin penyimpanan, skema privat baru, dan pengujian ulang transaksi, serialisasi penulis, serta batas kapasitas. Pertahankan Supabase untuk B4/B7/B8 dengan role dan DSN TLS yang sudah disetujui. CP2 ini memakai skema SQLite yang ada.

## Aktivasi setelah persetujuan

1. Pastikan akun Owner berstatus `OWNER_ACTIVE`, pengaturan RSI dapat dibaca, dan konfigurasi Auth, URL serta publishable key build/runtime mengarah ke project `izitqnzbdjoncrzkjccu`. Pertahankan setelan pembayaran dan CSV privat. Gunakan `sh backend/render-build.sh`, `sh backend/start.sh`, dan `/healthz`.
2. Deploy SHA CP2 yang disetujui dengan disk terpasang, `VITE_DESCHART_IDX=0`, dan `DESCHART_IDX_DATABASE` belum diset. Pertahankan B4 aktif di build dan runtime. Masuk melalui Render Shell. Buat direktori privat dengan `umask 077` dan `mkdir -p /var/data/idx`. Sediakan checkout sumber di direktori sementara, lalu dari `backend` jalankan `.venv/bin/python -m tools.idx_market --db /var/data/idx/market.sqlite archive "$IDX_REPO"`. Importer membaca SHA `9bb3b26bd28ab46bc2f3e74a7c03805ce053301b` dari checkout. Pastikan impor selesai dan laporan menunjukkan 921 ticker sebelum aktivasi.
3. Set `DESCHART_IDX_DATABASE=/var/data/idx/market.sqlite` saat runtime dan `VITE_DESCHART_IDX=1` saat build. Rebuild dan deploy SHA yang sama. Pastikan `/healthz` memberi `ok` dan `/api/version` memuat SHA yang disetujui.
4. Dari browser desktop dan ponsel, masuk sebagai Owner, buka Screener → Teknikal pasar, lalu klik **Pindai seluruh pasar**. Rekam ID scan, total 921 dan 19 halaman. Verifikasi urutan, filter, unduhan CSV 921 baris data dan candle BBCA, BBRI, BMRI, TLKM, ASII. Cocokkan hasil indikator dengan verifikasi arsip independen. Uji akses scan, grafik dan CSV tanpa token dan dengan akun non-Owner. Jalankan kembali cek login, Headquarter, membership dan CSV lima ticker yang sudah ada.
5. Restart layanan yang sama. Buka kembali URL hasil dengan ID scan yang direkam dan profil saham. Bandingkan hasil, cakupan dan tanggal candle sebelum/sesudah. Catat bukti SHA, HTTP, browser dan restart secara terpisah.

Sumber berasal dari BEI melalui Pholenk/IDX-Dataset. Simpan atribusi dan lisensi ODbL 1.0. Pasal 4.5(c) mengecualikan penggunaan internal organisasi dari ketentuan berbagi serupa. Batasi UAT pada Owner internal, dan periksa hak atas isi dan ketentuan BEI sebelum distribusi. [Lisensi sumber](https://github.com/Pholenk/IDX-Dataset/blob/9bb3b26bd28ab46bc2f3e74a7c03805ce053301b/licenses/DATA-LICENSE)

## Backup dan rollback

Buat backup konsisten lewat `sqlite3.Connection.backup()` dari file aktif ke file baru di direktori privat. Jalankan `PRAGMA integrity_check` pada salinan, uji akses coverage dan scan dengan salinan tersebut, lalu simpan backup terenkripsi di lokasi privat yang disetujui di luar disk. Gunakan API backup agar transaksi yang sudah masuk WAL ikut tersalin.

Jika aktivasi gagal, simpan backup dan rollback ke deployment yang dicatat sebelum preflight. Pulihkan pengaturan Source, build/start dan environment sebelumnya, termasuk pelepasan binding IDX. Untuk restore SQLite, hentikan penulis, pulihkan backup terverifikasi ke path baru di disk yang sama, dan arahkan binding ke path tersebut. Cek health, SHA, login Owner dan scan sebelum mengakhiri pemulihan.
