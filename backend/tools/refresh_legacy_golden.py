"""Run from backend with the path to a clean, pinned donor checkout."""
import json
from pathlib import Path
import subprocess
import sys
import types

root = Path(sys.argv[1]).resolve()
commit = subprocess.check_output(["git", "-C", root, "rev-parse", "HEAD"], text=True).strip()
if commit != "9d7ae84c94d1b47e5251eb0beefdd44c1e17b542":
    raise ValueError("Wrong donor revision")
subprocess.run(["git", "-C", root, "diff", "--exit-code", "HEAD"], check=True)
sys.path[:0] = [str(Path.cwd()), str(Path.cwd() / "tests"), str(root)]

# Donor modules import the UI and downloader even on the in-memory path.
sys.modules["yfinance"] = types.ModuleType("yfinance")
universe_module = types.ModuleType("data.ihsg_tickers")
universe_module.get_all_ihsg_tickers = lambda: []
sys.modules[universe_module.__name__] = universe_module

import test_legacy as fixtures
from engines import screener_stoch_psar, screener_rsi_divergence, trade_planner

trade_planner.now_wib = lambda: fixtures.NOW
gold = {
    seed: fixtures.outputs(seed, screener_stoch_psar, screener_rsi_divergence, trade_planner)
    for seed in (0, 11, 28, 381)
}
fixtures.GOLDEN.write_text(json.dumps(gold, indent=2, ensure_ascii=False, allow_nan=False) + "\n")
