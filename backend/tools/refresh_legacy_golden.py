"""Run from backend with the path to a clean, pinned donor checkout."""
import sys, types, json, subprocess
from pathlib import Path
root=Path(sys.argv[1]).resolve()
assert subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()=='9d7ae84c94d1b47e5251eb0beefdd44c1e17b542'
sys.path[:0]=[str(Path.cwd()),str(Path.cwd()/'tests'),str(root)]
# Only replace unused network and Streamlit UI imports. Exercise donor functions from disk.
sys.modules['yfinance']=types.ModuleType('yfinance')
ui=types.ModuleType('data.ihsg_tickers')
ui.get_all_ihsg_tickers=lambda: []
sys.modules[ui.__name__]=ui
import test_legacy as t
from engines import screener_stoch_psar as s, screener_rsi_divergence as r, trade_planner as p
p.now_wib=lambda:t.NOW
gold={}
seen=set()
for seed in (0, 11, 28, 381):
 out=t.outputs(seed,s,r,p)
 hits={k for k,v in zip(['gc','dc','rsi'],[*out[0],out[1]]) if v}
 if seed==0 or hits-seen:
  gold[seed]=out
  seen.update(hits)
 if len(seen)==3: break
assert len(seen)==3,seen
t.GOLDEN.write_text(json.dumps(gold,indent=2,ensure_ascii=False)+'\n')
print('donor seeds:',list(gold),'outputs:',seen)
