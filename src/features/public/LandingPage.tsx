import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Layers, SlidersHorizontal } from 'lucide-react';
import { DemoBadge, GlassPanel } from '../../components/glass/GlassPrimitives';
import { PublicHeader } from '../../components/layout/PublicHeader';
import { useAuth } from '../../context/AuthContext';

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
        {/* Hero + Product Preview */}
        <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#617287]">
              <span>Riset Saham BEI</span>
              <span aria-hidden="true">·</span>
              <span>Simple insights. Clear decisions.</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-[#223042] sm:text-5xl sm:leading-[1.12] [text-wrap:balance]">
              Temukan saham lebih mudah. Pahami risiko sebelum mengambil keputusan.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#617287] sm:text-lg">
              DESCHART membantu kamu menyaring saham BEI, menganalisis kondisi teknikal, memantau corporate action, dan menyusun skenario trading dengan lebih jelas.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={isAuthenticated ? '/home' : '/login'}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4A7296] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#355674] whitespace-nowrap shrink-0"
              >
                <span>{isAuthenticated ? 'Masuk ke Workspace' : 'Masuk'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center rounded-xl border border-white/75 bg-white/65 px-6 py-3 text-sm font-semibold text-[#223042] transition-colors hover:bg-white/90 whitespace-nowrap shrink-0"
              >
                Buat Akun
              </Link>
            </div>
          </div>

          {/* Single Polished Product Preview */}
          <div className="lg:col-span-6">
            <GlassPanel strong className="p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-[#C8D8E8]/60 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-lg font-bold text-[#223042]">
                      BBCA
                    </span>
                    <DemoBadge label="DATA DEMO" />
                  </div>
                  <p className="mt-0.5 text-xs text-[#617287]">
                    Bank Central Asia Tbk · Keuangan
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-mono text-lg font-semibold text-[#223042]">
                    Rp 10.250
                  </p>
                  <p className="font-mono text-xs font-medium text-[#13856E]">
                    +1,74% · EOD
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/60 p-3.5">
                  <p className="text-xs font-medium text-[#617287]">
                    Sinyal Terdeteksi
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#13856E]">
                    Stochastic Golden Cross (H-0)
                  </p>
                  <p className="mt-1 text-xs text-[#617287]">
                    %K 34,2 memotong %D 28,6 · Di atas MA50
                  </p>
                </div>

                <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/60 p-3.5">
                  <p className="text-xs font-medium text-[#617287]">
                    Skenario BOW (Demo)
                  </p>
                  <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums text-[#223042]">
                    <div className="flex justify-between">
                      <span className="text-[#617287]">Entry</span>
                      <span>Rp 9.950 – 10.150</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#C85D68]">Stop Loss</span>
                      <span className="text-[#C85D68]">Rp 9.675</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#13856E]">TP1 / R:R</span>
                      <span className="text-[#13856E]">Rp 10.600 · 1:1.46</span>
                    </div>
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-[#617287]">
                Pratinjau antarmuka riset. Angka dan sinyal di atas adalah simulasi demo untuk pengujian alur kerja.
              </p>
            </GlassPanel>
          </div>
        </section>

        {/* Three Concise Benefit Highlights */}
        <section
          aria-label="Fitur utama"
          className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-3"
        >
          <GlassPanel className="p-6">
            <SlidersHorizontal
              className="h-5 w-5 text-[#4A7296]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-semibold text-[#223042]">
              Screener Saham
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#617287]">
              Saring emiten BEI dengan screener Stochastic, RSI Divergence, serta pemindaian manual yang terstruktur.
            </p>
          </GlassPanel>

          <GlassPanel className="p-6">
            <Layers className="h-5 w-5 text-[#4A7296]" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-[#223042]">
              Trade Planner
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#617287]">
              Tinjau skenario Buy on Weakness (BOW) dan Buy on Breakout (BOB) lengkap dengan batas risiko dan invalidasi.
            </p>
          </GlassPanel>

          <GlassPanel className="p-6">
            <CalendarClock
              className="h-5 w-5 text-[#4A7296]"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-base font-semibold text-[#223042]">
              Corporate Actions
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#617287]">
              Pantau dividen resmi, Dividend Watch musiman, RUPS, dan kalender aksi korporasi dalam satu tampilan.
            </p>
          </GlassPanel>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 sm:px-6">
        <div className="border-t border-[#C8D8E8]/70 pt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-[#617287]">
          <p className="font-semibold text-[#355674]">
            deschart. · Simple insights. Clear decisions.
          </p>
          <p className="max-w-2xl leading-relaxed">
            Disclaimer Risiko: DESCHART adalah alat riset dan analisis, bukan perusahaan efek atau penasihat investasi berizin. Seluruh skenario bukan jaminan hasil; keputusan transaksi sepenuhnya menjadi tanggung jawab pengguna melalui sekuritas masing-masing.
          </p>
        </div>
      </footer>
    </div>
  );
}
