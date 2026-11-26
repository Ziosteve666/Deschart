import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { services } from '../services';
import {
  buildDemoScanResultsForScenario,
  persistLastCompletedScanMeta,
} from '../services/demo/demoServices';
import {
  buildAutoEodFixture,
  DEMO_DATA_TIMESTAMP,
  DEMO_RSI_DIVERGENCE_MATCHES,
  DEMO_SNAPSHOT_ID,
  DEMO_STOCHASTIC_MATCHES,
  DEMO_TICKER_UNIVERSE,
  DEMO_UNIVERSE_VERSION,
} from '../services/demo/seedData';
import type {
  AutoEodDemoState,
  AutoEodScheduleStatus,
  RsiDivergenceMatch,
  ScanDemoScenario,
  ScanMode,
  ScanPhase,
  ScanProgressState,
  StochasticScreenerMatch,
} from '../types/domain';

const ACTIVE_SCAN_SESSION_KEY = 'deschart_v3_active_scan';

const ACTIVE_PHASES: ScanPhase[] = [
  'PREPARING',
  'FETCHING',
  'VALIDATING',
  'CALCULATING',
];

interface ScanContextValue {
  scanState: ScanProgressState;
  isScanning: boolean;
  selectedMode: ScanMode;
  selectedScenario: ScanDemoScenario;
  setSelectedMode: (mode: ScanMode) => void;
  setSelectedScenario: (scenario: ScanDemoScenario) => void;
  startDemoScan: () => void;
  cancelDemoScan: () => void;
  dismissInterruptedNotice: () => void;
  stochasticResults: StochasticScreenerMatch[];
  rsiResults: RsiDivergenceMatch[];
  hasCompletedAnyScan: boolean;
  autoEodStatus: AutoEodScheduleStatus;
  setAutoEodDemoState: (state: AutoEodDemoState) => void;
  toggleAutoEodEnabled: () => void;
}

const ScanContext = createContext<ScanContextValue | null>(null);

function createInitialScanState(): {
  scanState: ScanProgressState;
  interrupted: boolean;
} {
  let interrupted = false;
  try {
    const marker = window.sessionStorage.getItem(ACTIVE_SCAN_SESSION_KEY);
    if (marker === 'running') {
      interrupted = true;
      window.sessionStorage.removeItem(ACTIVE_SCAN_SESSION_KEY);
    }
  } catch {
    // ignore
  }

  return {
    interrupted,
    scanState: {
      jobId: DEMO_SNAPSHOT_ID,
      mode: 'FINAL_EOD',
      scenario: 'NORMAL_COMPLETION',
      phase: 'IDLE',
      universeVersion: DEMO_UNIVERSE_VERSION,
      universeCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      processedCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      successCount: DEMO_TICKER_UNIVERSE.totalEligibleCount,
      failedCount: 0,
      skippedCount: 0,
      matchesFound:
        DEMO_STOCHASTIC_MATCHES.length + DEMO_RSI_DIVERGENCE_MATCHES.length,
      progressPct: 0,
      startedAt: null,
      completedAt: DEMO_DATA_TIMESTAMP,
      dataTimestamp: DEMO_DATA_TIMESTAMP,
      lastScanDate: '26 Nov 2026',
      errorMessage: null,
      interruptedMessage: interrupted
        ? 'Simulasi Manual Scan sebelumnya terhenti karena halaman dimuat ulang. Hasil selesai terakhir tetap ditampilkan secara lokal.'
        : null,
      isDemo: true,
    },
  };
}

export function ScanProvider({ children }: { children: React.ReactNode }) {
  const initialRef = useRef(createInitialScanState());

  const [selectedMode, setSelectedMode] = useState<ScanMode>('FINAL_EOD');
  const [selectedScenario, setSelectedScenario] =
    useState<ScanDemoScenario>('NORMAL_COMPLETION');
  const [scanState, setScanState] = useState<ScanProgressState>(
    initialRef.current.scanState
  );

  const [stochasticResults, setStochasticResults] = useState<
    StochasticScreenerMatch[]
  >(DEMO_STOCHASTIC_MATCHES);
  const [rsiResults, setRsiResults] = useState<RsiDivergenceMatch[]>(
    DEMO_RSI_DIVERGENCE_MATCHES
  );
  const [hasCompletedAnyScan, setHasCompletedAnyScan] = useState<boolean>(true);

  const [autoEodDemoState, setAutoEodDemoState] =
    useState<AutoEodDemoState>('NORMAL');
  const [autoEodEnabled, setAutoEodEnabled] = useState<boolean>(true);

  const timersRef = useRef<number[]>([]);
  const isScanningRef = useRef(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const isScanning = ACTIVE_PHASES.includes(scanState.phase);
  isScanningRef.current = isScanning;

  const startDemoScan = useCallback(() => {
    // Duplicate job protection
    if (isScanningRef.current) return;
    isScanningRef.current = true;
    clearTimers();

    const mode = selectedMode;
    const scenario = selectedScenario;
    const total = DEMO_TICKER_UNIVERSE.totalEligibleCount;
    const jobId = `demo-scan-${Date.now()}`;
    const startedAt = new Date().toISOString();

    try {
      window.sessionStorage.setItem(ACTIVE_SCAN_SESSION_KEY, 'running');
    } catch {
      // ignore
    }

    void services.scan.startScan(mode, scenario);

    setScanState({
      jobId,
      mode,
      scenario,
      phase: 'PREPARING',
      universeVersion: DEMO_UNIVERSE_VERSION,
      universeCount: total,
      processedCount: 0,
      successCount: 0,
      failedCount: 0,
      skippedCount: 0,
      matchesFound: 0,
      progressPct: 10,
      startedAt,
      completedAt: null,
      dataTimestamp: DEMO_DATA_TIMESTAMP,
      lastScanDate: '26 Nov 2026',
      errorMessage: null,
      interruptedMessage: null,
      isDemo: true,
    });

    const t1 = window.setTimeout(() => {
      setScanState((prev) => ({
        ...prev,
        phase: 'FETCHING',
        processedCount: Math.round(total * 0.42),
        successCount: Math.round(total * 0.42),
        progressPct: 38,
      }));
    }, 420);

    const t2 = window.setTimeout(() => {
      if (scenario === 'PROVIDER_ERROR') {
        try {
          window.sessionStorage.removeItem(ACTIVE_SCAN_SESSION_KEY);
        } catch {
          // ignore
        }
        isScanningRef.current = false;
        setScanState((prev) => ({
          ...prev,
          phase: 'FAILED',
          processedCount: Math.round(total * 0.45),
          successCount: Math.round(total * 0.3),
          failedCount: Math.round(total * 0.15),
          progressPct: 45,
          completedAt: new Date().toISOString(),
          errorMessage:
            'Simulasi Gagal: Penyedia data pasar demo mengalami timeout saat mengambil batch OHLCV. Hasil selesai sebelumnya tetap dipertahankan.',
        }));
        return;
      }

      const fetchedOk =
        scenario === 'PARTIAL_COMPLETION' ? total - 4 : total;
      const failed = scenario === 'PARTIAL_COMPLETION' ? 4 : 0;

      setScanState((prev) => ({
        ...prev,
        phase: 'VALIDATING',
        processedCount: total,
        successCount: fetchedOk,
        failedCount: failed,
        progressPct: 68,
      }));
    }, 900);

    if (scenario !== 'PROVIDER_ERROR') {
      const t3 = window.setTimeout(() => {
        setScanState((prev) => ({
          ...prev,
          phase: 'CALCULATING',
          progressPct: 88,
        }));
      }, 1350);

      const t4 = window.setTimeout(() => {
        try {
          window.sessionStorage.removeItem(ACTIVE_SCAN_SESSION_KEY);
        } catch {
          // ignore
        }
        isScanningRef.current = false;

        const nextResults = buildDemoScanResultsForScenario(mode, scenario);
        setStochasticResults(nextResults.stochastic);
        setRsiResults(nextResults.rsiDivergence);
        setHasCompletedAnyScan(true);

        const isPartial = scenario === 'PARTIAL_COMPLETION';
        const finalState: ScanProgressState = {
          jobId,
          mode,
          scenario,
          phase: isPartial ? 'PARTIAL_COMPLETION' : 'COMPLETED',
          universeVersion: DEMO_UNIVERSE_VERSION,
          universeCount: total,
          processedCount: total,
          successCount: isPartial ? total - 4 : total,
          failedCount: isPartial ? 4 : 0,
          skippedCount: scenario === 'NO_MATCHES' ? 2 : 0,
          matchesFound:
            nextResults.stochastic.length + nextResults.rsiDivergence.length,
          progressPct: 100,
          startedAt,
          completedAt: new Date().toISOString(),
          dataTimestamp: DEMO_DATA_TIMESTAMP,
          lastScanDate: '26 Nov 2026',
          errorMessage: null,
          interruptedMessage: null,
          isDemo: true,
        };

        setScanState(finalState);
        persistLastCompletedScanMeta(mode, scenario, jobId, finalState);
      }, 1850);

      timersRef.current.push(t3, t4);
    }

    timersRef.current.push(t1, t2);
  }, [selectedMode, selectedScenario, clearTimers]);

  const cancelDemoScan = useCallback(() => {
    if (!isScanningRef.current) return;
    clearTimers();
    isScanningRef.current = false;
    try {
      window.sessionStorage.removeItem(ACTIVE_SCAN_SESSION_KEY);
    } catch {
      // ignore
    }
    setScanState((prev) => ({
      ...prev,
      phase: 'CANCELLED',
      completedAt: new Date().toISOString(),
      errorMessage: 'Simulasi scan dibatalkan oleh pengguna.',
    }));
  }, [clearTimers]);

  const dismissInterruptedNotice = useCallback(() => {
    setScanState((prev) => ({ ...prev, interruptedMessage: null }));
  }, []);

  const autoEodStatus = buildAutoEodFixture(autoEodDemoState, autoEodEnabled);

  const toggleAutoEodEnabled = useCallback(() => {
    setAutoEodEnabled((v) => !v);
  }, []);

  return (
    <ScanContext.Provider
      value={{
        scanState,
        isScanning,
        selectedMode,
        selectedScenario,
        setSelectedMode,
        setSelectedScenario,
        startDemoScan,
        cancelDemoScan,
        dismissInterruptedNotice,
        stochasticResults,
        rsiResults,
        hasCompletedAnyScan,
        autoEodStatus,
        setAutoEodDemoState,
        toggleAutoEodEnabled,
      }}
    >
      {children}
    </ScanContext.Provider>
  );
}

export function useScan(): ScanContextValue {
  const ctx = useContext(ScanContext);
  if (!ctx) {
    throw new Error('useScan must be used inside ScanProvider');
  }
  return ctx;
}
