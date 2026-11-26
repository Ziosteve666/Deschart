# DESCHART B1

| Checkpoint | Work and files | Evidence | Blocker / downstream risk |
|---|---|---|---|
| CP1 | Audited deployment baseline 75b520f, main ec1b9e0, Opus archive 7385d8c and Zio-Quant 9d7ae84. | Remote refs and source inspected. Express serves explicit SPA routes, /healthz and static dist. React services bind to local demo stores. Protect src/, public/, index.html, package files, Vite, server.mjs and active render.yaml. | Render read-only probe denied by egress. Service identity/plan are founder-supplied. |

The donor batch downloader uses yfinance with daily bars and auto_adjust=False, including a second attempt for missing symbols. The UI can also use compressed daily GitHub snapshots. Ticker.history is a separate planner download. Provider throttling, split treatment per symbol and suspension cannot be inferred from empty bars. No commercial redistribution entitlement is established. Opus D6 is path-dependent: all three calculation paths accept supplied frames. The actual universe loader reads daftar_saham.txt and the stochastic runner has an ISAT fallback. market_view.atr_pct uses a pandas true-range calculation. The legacy calendar covers 2026–27. Source review supports the ADX/finality fail-open, latest-bar green test, provisional RSI swings, bullish-first return and warning-only planner risks. Audit profitability claims and new thresholds require future evidence.

Donor UI/transport uses Streamlit, plotly and yfinance. Required in-memory calculations use pandas, numpy and ta. scipy is declared upstream but not imported by the extracted paths. Backend HTTP and database dependencies are separately pinned in backend/uv.lock including transitive requirements.
