# DESCHART · UAT di Render

## Konfigurasi rilis

Terapkan pengaturan ini pada layanan yang sudah ada setelah founder memberi persetujuan deployment. Gunakan pengaturan layanan di Dashboard. `render.yaml` pada repositori mendokumentasikan konfigurasi CP1 untuk pemulihan.

| Pengaturan | Nilai |
| --- | --- |
| Workspace / layanan | Deschart / `deschart-cp1` (`srv-dc3uaimi0phs738jl5bg`) |
| URL | `https://deschart-cp1.onrender.com` |
| Repositori / branch | `Ziosteve666/Deschart` / `feat/deschart-b3-live-integration`. Gunakan SHA yang tercantum dalam persetujuan. |
| Root Directory | Root repositori |
| Runtime / plan | Node / Free, Singapore, satu instance |
| Auto-deploy dan PR preview | Off |
| Build Command | `sh backend/render-build.sh` |
| Start Command | `sh backend/start.sh` |
| Health Check Path | `/healthz` |
| Environment saat build | `NODE_VERSION=24.22.3`, `SKIP_INSTALL_DEPS=true`. Skrip build mengaktifkan flag UI `VITE_DESCHART_B3=1`, memasang Bun 1.4.5, uv 0.13.9, dan CPython 3.12.14. |
| Environment aplikasi | `DESCHART_B3_UAT=1`, `DESCHART_B3_PROVIDER=fixture`, `DESCHART_B3_SCAN_LIMIT=5`, `DESCHART_B3_EOD_ENABLED=0`, `DESCHART_PROVIDER=disabled`. |
| Environment rahasia aplikasi | `DESCHART_B3_DATABASE_URL`, `DESCHART_B3_UAT_PASSWORD`, dan `DESCHART_B3_SCAN_TOKEN`. Gunakan dua kata sandi/token URL-safe acak yang berbeda, masing-masing 24–128 karakter. |
| Sertifikat | Unggah CA PostgreSQL tepercaya melalui **Environment → Secret Files** sebagai `supabase-ca.pem`; DSN menunjuk ke `/etc/secrets/supabase-ca.pem`. |
| Port | Gunakan `PORT` yang ditentukan Render. Satu pekerja FastAPI melayani API dan hasil build React. |

Selama UAT, biarkan `DESCHART_B3_EOD_TOKEN` serta konfigurasi feed komersial unset, dan biarkan variabel GitHub Actions `DESCHART_B3_EOD_ENABLED` unset atau `0`. Gunakan opsi **Save only** untuk menitipkan pengaturan rahasia setelah persetujuan dan sebelum mengubah Source atau memicu deploy. Tinjau penggunaan menit build dan bandwidth di Dashboard sebelum memulai.

## Kredensial PostgreSQL

1. Buka **Supabase → Deschart (`izitqnzbdjoncrzkjccu`) → Connect → Session pooler**. Salin hostname persis dari Dashboard. Gunakan port **5432** dengan user koneksi `deschart_backend.izitqnzbdjoncrzkjccu` dan database `postgres`. Pilihan koneksi langsung menggunakan user `deschart_backend` dan memerlukan jalur IPv6 jika Project IPv4 Add-On tidak aktif.
2. Jika role belum mempunyai kata sandi yang tersimpan, masuk lewat `psql` secara interaktif sebagai administrator PostgreSQL dengan TLS terverifikasi. Jalankan `\password deschart_backend` dan ikuti prompt tanpa echo. Simpan kata sandi acak itu di pengelola rahasia. Role PostgreSQL yang terhubung sebagai administrator telah terverifikasi memiliki hak admin untuk role tersebut.
3. Ambil CA melalui **Supabase → Database Settings → SSL Configuration**. Pakai CA yang memvalidasi sertifikat hostname pooler atau endpoint langsung yang dipilih. Susun DSN dalam pengelola rahasia dengan user dan host di atas, kata sandi role, database `postgres`, `sslmode=verify-full`, serta `sslrootcert` yang menunjuk ke file CA. Encode password bila menggunakan format URI. Masukkan DSN hanya pada pengaturan environment rahasia Render. Gunakan **Session pooler**, karena pemindaian memegang kunci selama satu sesi PostgreSQL.
4. Startup UAT menjalankan tes TLS dan hak role dengan transaksi rollback sebelum `/healthz` tersedia. Tes mandiri dari runtime yang memiliki rahasia yang sama dapat dijalankan dari direktori `backend` dengan `uv run --no-dev python -m tools.verify_b3_login`. Jika gagal, cek pilihan hostname, mode koneksi, CA, dan kata sandi role. Log aplikasi hanya menyebut kategori kegagalan koneksi.

Tiga migrasi B3 sudah tercatat pada project tersebut. Data grafik dan progres pemindaian bertahan di database; gambar dan catatan pengguna tersimpan di browser masing-masing. [Koneksi Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [TLS Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

## Pemeriksaan setelah persetujuan dan deploy

- Pastikan Render menampilkan commit yang disetujui dan `/healthz` mengembalikan HTTP 200. Dari tab privat, pastikan halaman dan `/api/b3/status` meminta autentikasi. Masuk dengan nama pengguna `uat` dan kata sandi UAT. Status sumber harus menunjukkan `fixture`, batas lima kode, dan penyimpanan tersedia.
- Pilih **Demo VIP Aktif**, buka **Manual Scan**, lalu jalankan pemindaian dengan kode Manual Scan. Periksa progres, hasil tiga berhasil, satu dilewati, dan satu belum tersedia. Muat profil dan gambar/catatan tersimpan. Pastikan Auto EOD tampil nonaktif dan rute pemicu menolak permintaan. Sesi Demo VIP dan kredensial UAT terpisah. Akhiri akses dengan menutup jendela privat, atau rotasi kata sandi saat peserta diganti.
- Setelah layanan idle setidaknya 15 menit, catat waktu respons pertama, periksa log startup dan pastikan job lama tetap ada. Catat penggunaan memori bila metrik layanan tersedia. Render memperkirakan sekitar satu menit untuk spin-up Free; ukur di layanan yang sebenarnya sebelum mengklaim kesiapan hosted. [Batas Render Free](https://render.com/docs/free)

## Pemulihan ke CP1

Ambil catatan pengaturan Source dan environment sebelum perubahan. Jika pemeriksaan gagal, pulihkan deployment CP1 `dep-dc3uajei0phs738jl750` pada `75b520f862d8f69b75ee7650f85800646dacf2f3` melalui **Deploys → Rollback** selama masih tersedia. Pulihkan konfigurasi Source untuk deploy berikutnya: branch `chore/deschart-render-single-service-cp1`, runtime Node, auto-deploy off, dan perintah di bawah. Pulihkan nilai environment sebelumnya dan keluarkan akses UAT setelah sesi berakhir. Health Check Path CP1 sebelumnya kosong. Jalankan pemeriksaan halaman awal dan alur login demo setelah pemulihan. Migrasi Supabase tetap tercatat dan data UAT tidak perlu dihapus untuk memulihkan frontend.

```sh
npm exec --yes --package=bun@1.4.5 -- bun install --frozen-lockfile && npm run lint && npm run build
npm start
```

[Dashboard layanan](https://dashboard.render.com/web/srv-dc3uaimi0phs738jl5bg) · [Rollback Render](https://render.com/docs/rollbacks)

## Checklist calon penyedia data

| Bukti dari penyedia | Yang perlu dicek |
| --- | --- |
| Historis EOD | OHLCV saham per sesi BEI, panjang histori dan cara memperbaiki revisi. |
| Nilai transaksi | Rupiah aktual di pasar reguler, definisi volume dalam lembar saham, cakupan dan kelengkapan per sesi. |
| Aksi korporasi | Harga raw untuk Planner, basis split-adjusted untuk indikator bila sesuai, serta kebijakan restatement. |
| Penutupan | Status final dan provisional, waktu publikasi berzona, serta SLA keterlambatan dan koreksi. |
| Cakupan | Daftar emiten, revisi universe, simbol berganti/delisting, kalender sesi dan status suspensi. |
| Aturan perdagangan | Papan, harga acuan sebelumnya, fraksi harga dan perubahan aturan per sesi. |
| Hak penggunaan | Penyimpanan histori, tampilan kepada pengguna, redistribusi, publikasi hasil turunan, serta masa retensi dan penghapusan. |
| Operasional dan biaya | Kuota request, rate limit, retry, volume data, biaya bulanan dan biaya kelebihan kuota tertulis. |

Pemilihan vendor menunggu bukti yang memenuhi checklist. Wilder RSI10 dan koreksi Opus B3 tetap dipakai. [Layanan Data BEI](https://www.idx.co.id/id/produk/layanan-data-bei/)
