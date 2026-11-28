import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { freshnessLabels, idxRequest, marketReason, type MarketProfile } from '../../services/idx';
import { sessionTimestamp } from '../../services/b3';
import { StockChartPanel } from './StockChartPanel';
import { GlassPanel } from '../../components/glass/GlassPrimitives';

export function MarketStock({ scan, ticker }: { scan: string; ticker: string }) {
  const [profile, setProfile] = useState<MarketProfile>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    idxRequest<MarketProfile>(`/${encodeURIComponent(scan)}/stocks/${encodeURIComponent(ticker)}`, {signal: controller.signal})
      .then(data => { if (!controller.signal.aborted) setProfile(data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [ticker, scan]);
  const candles = useMemo(() => profile?.series.map(bar => ({...bar, timestamp: sessionTimestamp(bar.date)})) ?? [], [profile]);
  const markers = useMemo(() => [], []);
  return <div className="space-y-4">
    <Link className="text-sm underline" to={`/screener?tab=market&scan=${encodeURIComponent(scan)}`}>Kembali ke hasil pasar</Link>
    <GlassPanel className="space-y-2 p-4"><h1 className="text-xl font-bold">Profil teknikal {ticker}</h1>
      {error && <p role="alert">{error}</p>}
      {profile && <>
        <p>{profile.job.historical ? 'Uji historis privat' : 'Feed berlisensi'} · {profile.job.source}</p>
        <p>{freshnessLabels[profile.freshness]} · {candles.length} candle · Sesi terakhir {profile.last_session ?? 'tidak tersedia'} · Target pemindaian {profile.job.expected}</p>
        {profile.reason && <p>{marketReason(profile.reason)}{profile.rejected > 0 && ` · ${profile.rejected} baris ditolak`}</p>}
        {candles.length > 0 && <p>Indikator kosong selama riwayat sesi berurutan belum cukup atau rentang Stochastic datar.</p>}
      </>}
    </GlassPanel>
    {profile && <StockChartPanel ticker={ticker} candles={candles} activeTradeScenario={null} showTradeOverlays={false}
      backend={{ mode: 'technical', rsiPeriod: profile.job.period, markers }} />}
  </div>;
}
