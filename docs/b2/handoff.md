# Handoff B2 untuk integrasi B3

B2 menyediakan perhitungan di backend dan teks singkat untuk investor. Situs aktif masih memakai versi sebelumnya.

| Fungsi di backend/app/engines/b2/ | Versi | Hasil |
|---|---|---|
| stochastic.analyze | stochastic.b2.2 | Golden Cross atau Death Cross, tanggal silang, umur sesi, finalitas dan tren |
| rsi.analyze | rsi-divergence.b2.2 | Wilder RSI10, empat jenis divergence, tanggal kedua pivot, tanggal konfirmasi dan perubahan status |
| trade_planner.analyze | trade-planner.b2.2 | Skenario BOW dan BOB terpisah, Support atau Resistance, harga masuk, Stop Loss, target, Risk/Reward kotor dan bersih |
| presentation.present | investor.id.v1 | Kartu dalam Bahasa Indonesia, daftar risiko, pantauan, hasil sementara dan riwayat |

**Masukan.** Gunakan common.MarketSnapshot dengan tanggal sesi BEI, waktu perolehan berzona, basis penyesuaian harga, status final dari sumber, volume saham dan nilai transaksi rupiah harian dari pasar yang sama. Untuk likuiditas, setiap sesi dalam jendela penilaian memerlukan traded_value_idr. B1 tetap menerima format lamanya. Data OHLCV lama tanpa nilai transaksi cukup untuk pembanding matematika. Penilaian ulang pada masa lalu memerlukan salinan data yang memang tersedia saat itu. Kalender yang tersedia mencakup 2026–2027. Jeda sesi menahan hasil sampai penyebabnya diketahui.

**Kontrak.** Ketiga fungsi menerima data satu saham dan waktu penilaian. Hasil b2.v1 membawa identitas saham, identitas isi data, waktu sumber, sesi penilaian, versi mesin, identitas pengaturan, status, alasan dan rincian. Simpan versi mesin, nilai pengaturan beserta identitasnya, waktu penilaian dan data sumber bersama hasil agar perhitungan dapat diulang. Untuk Planner, sertakan juga SessionReference dalam identitas permintaan. Semua alasan dan kode internal harus melewati presentation.present sebelum ditampilkan.

**Screener dan KLineChart.** Gunakan kelompok confirmed untuk kandidat utama, watch untuk pemantauan dan risk_warnings untuk peringatan pelemahan. developing dan developing_risk_warnings perlu label belum terkonfirmasi. Riwayat memuat pola yang kedaluwarsa atau gugur. Tampilkan tanggal persilangan dan tanggal penilaian secara terpisah. Tandai divergence pada detected_at setelah tersedia dua candle kanan yang final. Garis dapat menghubungkan kedua pivot setelah tanggal konfirmasi. Gunakan rsi_period dari hasil agar indikator grafik sama dengan backend.

**Manual Scan dan Auto EOD.** Manual Scan menerima satu saham tanpa prasyarat hasil Screener. Pakai waktu penilaian yang sama untuk ketiga mesin. Auto EOD perlu menunggu finalitas dari penyedia, mencatat kegagalan per saham, dan menyimpan hasil final secara idempoten per saham, sesi, versi aturan, pengaturan dan revisi data. Pisahkan revisi penyedia dari riwayat asli. Pengulangan dengan masukan identik harus mengembalikan hasil identik. Antrean, penjadwalan dan sambungan UI merupakan pekerjaan B3.

**Planner.** Angka memakai harga mentah. Acuan sesi dari penyedia tepercaya mencakup ticker, tanggal, papan, harga sebelumnya dan waktu tersedianya. Untuk papan akselerasi atau pemantauan khusus, sertakan fraksi sesi resmi dalam exchange_tick. Di luar periode aturan yang diperiksa, perlukan fraksi resmi sesi tersebut juga. Sumber tanpa acuan masih dapat menghasilkan level bersyarat. Kelayakannya menunggu verifikasi. Data intraday dapat menampilkan rencana dari sesi final terakhir dengan status menunggu. Biaya awal 0,15% saat beli dan 0,25% saat jual dapat diubah. Pengujian belum mengukur selisih harga eksekusi atau peluang order terisi.

**Pengaturan RSI untuk B4.** Backend membaca DESCHART_RSI_CONFIG dari lingkungan server. Jika belum diatur, periode 10 berlaku. Contoh dokumen yang sah adalah `{"schema_version":"rsi-owner.v1","period":14}`. Periode harus berupa bilangan bulat 2–256. Konfigurasi rusak menahan hasil. B4 dapat memakai kelas rsi.OwnerConfig yang sama setelah server memverifikasi identitas dan wewenang pemilik. Simpan revisi dan waktu mulai berlaku dalam catatan perubahan. B2 tidak membuka rute tulis atau mengubah Headquarter.

**Database dan hosting.** Siapkan kredensial login deschart_backend di penyimpanan rahasia backend dan uji tools.record_snapshot melalui TLS dengan pemeriksaan sertifikat. Pemeriksaan Supabase sudah membuktikan hak akses role dan perlindungan baris. Untuk satu layanan Render Free, uji ketersediaan Node, Python 3.12 dan uv, waktu mulai setelah tidur, memori saat pemindaian banyak saham, serta kegagalan pekerjaan ketika proses berhenti. Simpan riwayat di penyimpanan persisten. Beban pemindaian pasar penuh, lisensi data dan hasil lintas kondisi pasar masih perlu dibuktikan.
