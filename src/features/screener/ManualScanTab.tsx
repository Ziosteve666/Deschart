import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Play,
  RefreshCw,
  Square,
} from 'lucide-react';
import {
  DemoBadge,
  FinalityTag,
  GlassPanel,
  RiskDisclaimerBox,
} from '../../components/glass/GlassPrimitives';
import { useScan } from '../../context/ScanContext';
import { cn, formatDateTimeWib } from '../../lib/formatters';
import type {
  AutoEodDemoState,
  ScanDemoScenario,
  ScanMode,
  ScanPhase,
} from '../../types/domain';

const PHASE_LABELS: Record<ScanPhase, string> = {
  IDLE: 'Siap Memulai Simulasi',
  PREPARING: 'PREPARING · Menyiapkan daftar emiten BEI',
  FETCHING: 'FETCHING · Mengambil data harga demo',
  VALIDATING: 'VALIDATING · Memeriksa kelengkapan candle',
  CALCULATING: 'CALCULATING · Menjalankan simulasi screener',
  COMPLETED: 'COMPLETED · Simulasi scan selesai',
  PARTIAL_COMPLETION: 'PARTIAL_COMPLETION · Selesai dengan sebagian kegagalan',
  FAILED: 'FAILED · Simulasi scan gagal',
  CANCELLED: 'CANCELLED · Simulasi scan dibatalkan',
};

export function ManualScanTab({
  onOpenResults,
}: {
  onOpenResults: (tab: 'stochastic' | 'rsi') => void;
}) {
  const {
    scanState,
    isScanning,
    selectedMode,
    selectedScenario,
    setSelectedMode,
    setSelectedScenario,
    startDemoScan,
    cancelDemoScan,
    dismissInterruptedNotice,
    autoEodStatus,
    setAutoEodDemoState,
    toggleAutoEodEnabled,
  } = useScan();

  return (
    <div className="space-y-5">
      {scanState.interruptedMessage && (
        <RiskDisclaimerBox title="Simulasi Sebelumnya Terhenti" variant="warning">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{scanState.interruptedMessage}</span>
            <button
              type="button"
              onClick={dismissInterruptedNotice}
              className="self-start rounded-lg border border-[#D5A04A]/40 bg-white/75 px-3 py-1 text-xs font-semibold text-[#6D4B12] hover:bg-white"
            >
              Tutup
            </button>
          </div>
        </RiskDisclaimerBox>
      )}

      {/* Manual Scan Card */}
      <GlassPanel strong className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-[#223042]">
                Manual Scan (Simulasi Frontend)
              </h2>
              <DemoBadge label="SIMULASI DEMO" />
              <FinalityTag finality={selectedMode} />
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-[#617287]">
              Simulasi pemindaian daftar saham BEI yang dapat disinkronkan secara dinamis pada backend Python mendatang (tidak mengasumsikan jumlah emiten selalu tetap 900).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isScanning ? (
              <button
                type="button"
                onClick={cancelDemoScan}
                className="inline-flex items-center gap-2 rounded-xl border border-[#C85D68]/40 bg-[#C85D68]/10 px-4 py-2.5 text-sm font-semibold text-[#9B3B45] transition-colors hover:bg-[#C85D68]/20 whitespace-nowrap"
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                <span>Batalkan Scan</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={startDemoScan}
              disabled={isScanning}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4A7296] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#355674] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {scanState.phase === 'FAILED' ? (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isScanning
                  ? 'Scan Sedang Berjalan...'
                  : scanState.phase === 'FAILED'
                    ? 'Coba Lagi Scan'
                    : 'Scan Sekarang'}
              </span>
            </button>
          </div>
        </div>

        {/* Mode Selection */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/60 p-4">
            <p className="text-xs font-semibold text-[#355674]">Mode Pemindaian</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(
                [
                  { id: 'FINAL_EOD', label: 'Final EOD' },
                  { id: 'INTRADAY_PREVIEW', label: 'Intraday Preview' },
                ] as Array<{ id: ScanMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSelectedMode(m.id)}
                  className={cn(
                    'rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap',
                    selectedMode === m.id
                      ? 'bg-[#4A7296] text-white'
                      : 'border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#617287]">
              {selectedMode === 'INTRADAY_PREVIEW'
                ? 'Perhatian: Sinyal Intraday Preview bersifat sementara karena candle harian belum final hingga penutupan bursa.'
                : 'Final EOD memindai candle harian setelah penutupan pasar BEI tervalidasi.'}
            </p>
          </div>

          {/* Demo Scenario Selector (UAT / QA) */}
          <div className="rounded-xl border border-[#C8D8E8]/70 bg-white/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#355674]">
                Kontrol Skenario Simulasi (QA / Demo)
              </p>
              <span className="text-[11px] text-[#617287]">Khusus Prototype</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'NORMAL_COMPLETION', label: 'Selesai Normal' },
                  { id: 'PARTIAL_COMPLETION', label: 'Selesai Parsial' },
                  { id: 'PROVIDER_ERROR', label: 'Error Penyedia Data' },
                  { id: 'NO_MATCHES', label: '0 Saham Cocok' },
                ] as Array<{ id: ScanDemoScenario; label: string }>
              ).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  disabled={isScanning}
                  onClick={() => setSelectedScenario(sc.id)}
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors disabled:opacity-60',
                    selectedScenario === sc.id
                      ? 'bg-[#355674] text-white'
                      : 'border border-[#C8D8E8] bg-white/80 text-[#355674] hover:bg-white'
                  )}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Progress & Metrics */}
        <div className="mt-5 rounded-xl arctic-crisp-surface p-4 sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              {scanState.phase === 'FAILED' ? (
                <AlertTriangle className="h-4 w-4 text-[#C85D68]" aria-hidden="true" />
              ) : scanState.phase === 'COMPLETED' ||
                scanState.phase === 'PARTIAL_COMPLETION' ? (
                <CheckCircle2 className="h-4 w-4 text-[#13856E]" aria-hidden="true" />
              ) : null}
              <span className="text-sm font-semibold text-[#223042]">
                {PHASE_LABELS[scanState.phase]}
              </span>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#355674]">
              {scanState.progressPct}% · Mode: {scanState.mode === 'FINAL_EOD' ? 'FINAL EOD' : 'INTRADAY PREVIEW'}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={scanState.progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progres simulasi scan"
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#DCE9F5]"
          >
            <div
              className={cn(
                'h-full transition-all duration-300',
                scanState.phase === 'FAILED'
                  ? 'bg-[#C85D68]'
                  : scanState.phase === 'PARTIAL_COMPLETION'
                    ? 'bg-[#D5A04A]'
                    : 'bg-[#4A7296]'
              )}
              style={{ width: `${scanState.progressPct}%` }}
            />
          </div>

          {scanState.errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-[#C85D68]/35 bg-[#C85D68]/10 px-3.5 py-2.5 text-xs font-medium text-[#6F262E]"
            >
              {scanState.errorMessage}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Universe Dinamis</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#223042]">
                {scanState.universeCount} emiten
              </p>
            </div>
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Diproses</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#223042]">
                {scanState.processedCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Sukses</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#13856E]">
                {scanState.successCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Gagal</p>
              <p
                className={cn(
                  'mt-0.5 font-mono text-sm font-bold tabular-nums',
                  scanState.failedCount > 0 ? 'text-[#C85D68]' : 'text-[#223042]'
                )}
              >
                {scanState.failedCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Dilewati</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#223042]">
                {scanState.skippedCount}
              </p>
            </div>
            <div className="rounded-lg border border-[#C8D8E8]/60 bg-white/75 p-2.5">
              <p className="text-[11px] text-[#617287]">Kandidat Cocok</p>
              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#4A7296]">
                {scanState.matchesFound}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-[#C8D8E8]/60 pt-3 sm:flex-row sm:items-center sm:justify-between text-xs text-[#617287]">
            <div className="font-mono tabular-nums">
              Tanggal data: {scanState.lastScanDate} · Timestamp:{' '}
              {formatDateTimeWib(scanState.dataTimestamp)} · Versi:{' '}
              {scanState.universeVersion}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenResults('stochastic')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#DCE9F5] px-3 py-1.5 font-semibold text-[#223042] hover:bg-[#C8D8E8] whitespace-nowrap"
              >
                <span>Lihat Hasil Stochastic</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenResults('rsi')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#DCE9F5] px-3 py-1.5 font-semibold text-[#223042] hover:bg-[#C8D8E8] whitespace-nowrap"
              >
                <span>Lihat Hasil RSI Divergence</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </GlassPanel>

      {/* Auto EOD Scan 19:00 WIB Representation */}
      <GlassPanel className="p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#4A7296]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[#223042]">
                Auto EOD Scan — 19:00 WIB
              </h3>
              <DemoBadge label="REPRESENTASI JADWAL BACKEND" />
            </div>
            <p className="mt-1 text-xs text-[#617287]">
              Tampilan status jadwal otomatis backend Python (Asia/Jakarta). Prototype frontend tidak menjalankan cron job sungguhan di browser.
            </p>
          </div>

          <button
            type="button"
            onClick={toggleAutoEodEnabled}
            className={cn(
              'rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
              autoEodStatus.enabled
                ? 'border border-[#13856E]/35 bg-[#13856E]/10 text-[#0F6956]'
                : 'border border-[#C8D8E8] bg-white/75 text-[#617287]'
            )}
          >
            Scheduler: {autoEodStatus.enabled ? 'Aktif (Demo)' : 'Nonaktif (Demo)'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/65 p-3.5">
            <p className="text-[11px] font-medium text-[#617287]">Jadwal Berikutnya</p>
            <p className="mt-1 text-xs font-semibold text-[#223042]">
              {autoEodStatus.nextExpectedScan}
            </p>
          </div>
          <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/65 p-3.5">
            <p className="text-[11px] font-medium text-[#617287]">Scan Berhasil Terakhir</p>
            <p className="mt-1 text-xs font-semibold text-[#223042]">
              {autoEodStatus.lastSuccessfulScan}
            </p>
          </div>
          <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/65 p-3.5">
            <p className="text-[11px] font-medium text-[#617287]">Status Hasil Terakhir</p>
            <p className="mt-1 text-xs font-semibold text-[#355674]">
              {autoEodStatus.lastScanResultLabel}
            </p>
          </div>
          <div className="rounded-xl border border-[#C8D8E8]/65 bg-white/65 p-3.5">
            <p className="text-[11px] font-medium text-[#617287]">Cakupan Universe</p>
            <p className="mt-1 text-xs font-semibold tabular-nums text-[#223042]">
              {autoEodStatus.universeCoverage}
            </p>
          </div>
        </div>

        {autoEodStatus.failureStatus && (
          <div className="mt-3 rounded-xl border border-[#D5A04A]/40 bg-[#D5A04A]/12 px-3.5 py-2.5 text-xs font-medium text-[#6D4B12]">
            {autoEodStatus.failureStatus}
          </div>
        )}

        <p className="mt-3 text-xs leading-relaxed text-[#617287]">
          {autoEodStatus.operationalMessage}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#C8D8E8]/60 pt-3">
          <span className="text-[11px] font-semibold text-[#617287]">
            Uji Status Scheduler (Demo):
          </span>
          {(
            [
              { id: 'NORMAL', label: 'Normal' },
              { id: 'RETRY_DATA_NOT_READY', label: 'Data Belum Siap / Retry' },
              { id: 'MARKET_HOLIDAY', label: 'Hari Libur Bursa' },
              { id: 'PARTIAL', label: 'Parsial' },
            ] as Array<{ id: AutoEodDemoState; label: string }>
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setAutoEodDemoState(st.id)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                autoEodStatus.demoState === st.id
                  ? 'bg-[#355674] text-white'
                  : 'bg-white/70 text-[#355674] hover:bg-white'
              )}
            >
              {st.label}
            </button>
          ))}
        </div>
      </GlassPanel>
    </div>
  );
}
