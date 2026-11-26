# DESCHART B2

## CP0 – PARTIAL

B1 remote cf88fa6, deployment branch 75b520f, donor 9d7ae84 and audit 7385d8c matched. Main was ec1b9e0. Created B2 from B1. Authenticated Singapore project Deschart (izitqnzbdjoncrzkjccu) ran PostgreSQL 17.12. Before migration, neither the private schema nor writer existed and migration history was empty. Hosted postgres has CREATEROLE and database CREATE without superuser. Applied the original 20261126000100 SQL unchanged, renamed its file to the hosted ledger version 20261126111943, then added 20261126112041 for a dedicated NOINHERIT login with explicit SET membership. This login has no password provisioned by the migration. Do not replay the original SQL on an already migrated DB. Older developer databases that recorded 20261126000100 should reconcile their ledger after verifying identical SQL before migration push.

Verified nine columns, six constraints, two indexes, RLS and writer-only SELECT/INSERT policies. Ran verify_hosted.sql as the migration operator inside a transaction. The scoped role inserted and read a receipt, writer UPDATE and both client roles' INSERT and UPDATE failed. After rollback, zero receipts and no temporary membership remained. The first diagnostic used a table-name privilege lookup as the NOINHERIT login and correctly hit a schema permission error. The revised check directly asserts lack of schema usage. The application entry point already uses SET LOCAL ROLE. No server DSN was supplied for a network login from the application. Provision a credential for deschart_backend through a secret manager and use verified TLS with tools.record_snapshot before promoting the runtime.

Read-only Render inventory confirmed deschart-cp1, Singapore, free, one instance, Node, auto-deploy off and npm start. Hosted health-check path was empty. The blueprint specifies /healthz. B1 build.sh compiles React then syncs the pinned Python 3.12 environment with uv. start.sh runs one Uvicorn process on PORT. Node/Bun, Python and uv must be available at build time. B1 recorded a successful combined local build. No B2 hosted build or deployment.

## CP1 – PASS

| B1 location | Verified behavior | B2 decision |
|---|---|---|
| stochastic._process_core and _is_candle_final | Latest change controls historical crosses, an ADX failure earns trend credit, and finality exceptions imply final. H-2 and weighted scores appear in output. | Tie-to-strict crossing, dated gates and separate EOD/preview results. |
| rsi.calculate_rsi, extract_swings, detect_rsi_patterns_and_score | EWM seed and RSI10, partial right windows, bullish-first return, broad exception returning None. | Wilder seed, independent directional events with final confirmation date and explicit error states. |
| trade_planner._detect_swings, _evaluate_plan, generate_trade_plan | Developing highs enter level selection and risk warnings coexist with favorable grades. Tick stepping can change band within the proposed session. | Confirmed levels, fixed session price band, net risk veto and independent scenarios. |
| indicators.atr_pct and input_frame.daily_frame | Legacy ATR uses first-value EWM seed. Frame strips source finality and acquisition time. | B2 consumes the B1 Snapshot directly, with versioned math. |
| Snapshot, FileProvider, /api/version, test_legacy | Structural validation, limited calendar, operator data, immutable digest and internal-only legacy math. | Preserve B1 HTTP/DB shapes, donor golden and legacy modules. Require acquisition at/before evaluation, known price basis and calendar coverage. |

Reviewed archived Opus report in full against the migrated paths. Numeric trend, gap, liquidity, stop and reward thresholds are policy assumptions. PSAR, MFI, score grades and donor fallback data are unnecessary for the corrected contracts. Data licensing, market-wide performance and profitability remain unverified.

## CP2 – PASS

Added b2/common.py, indicators.py and stochastic.py. Four parameterized pytest cases passed for mirrored H-0/H-1 crosses and H-2 exclusion, opposite-color following session, undefined ADX, source finality, partial volume, short/stale/illiquid inputs and acquisition-time replay. Default 10/5/5 SMA, 35/70 zones, median prior 20-session turnover Rp1 billion, minimum 55 final bars and ADX14 threshold 20 are configurable. Confirmed age is relative to the last final session. Signal date, latest evaluation session, ADX, trend and reasons are separate fields. Missing ADX yields UNKNOWN. There is no B2 confidence score.

## CP3 – PASS

Added rsi.py and five RSI tests. All nine CP2/CP3 tests passed. RSI14 seeds the first 14 close-to-close gains/losses with arithmetic means, then smooths at 1/14. First value needs 15 closes. A flat seed gives 50, one-sided movement gives 0 or 100. EMA10 of valid RSI uses an arithmetic seed. Strict price pivots default to 2 left/2 right. For each T2 and pattern, use the nearest eligible T1 (5–25 sessions), matching price/RSI line checks, 3% price move and 4 oscillator points. Opposite and hidden patterns are independent. B2 identifies geometric divergence without legacy absolute RSI zones, crater veto, MFI or hidden-trend score. Trend is disclosed as context. These rule choices need empirical testing.

A qualifying final RSI/EMA crossing from T2 through T2+5 can confirm only after the right window is final, while RSI remains on the trigger side and liquidity passes. A final close beyond T2 invalidates. The first terminal state persists. Active events expire after five additional sessions. Output retains pivot dates, right-window closure, earliest confirmed detection and state date. Tests replayed successive snapshots, including a provisional second right bar, provisional trigger after a completed pivot, confirmation, coexistence, expiry and invalidation after price recovered. Injected math failure returned CALCULATION_ERROR.
