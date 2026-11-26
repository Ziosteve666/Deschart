import { Link } from 'react-router-dom';
import { GlassPanel } from '../../components/glass/GlassPrimitives';
import { formatSession, signalGroups, stockPath, type AnalysisCard, type AnalysisView, type SignalGroup } from '../../services/b3';

export function SignalCard({ card, ticker, analysisId }: {
  card: AnalysisCard;
  ticker?: string;
  analysisId?: string | null;
}) {
  return (
    <GlassPanel crisp className="p-4">
      {ticker && <Link className="font-mono text-sm font-bold text-[#355674] underline" to={stockPath(ticker, analysisId)}>{ticker}</Link>}
      <p className="font-semibold text-[#223042]">{card.title} · {card.status}</p>
      <p className="text-sm text-[#355674]">{card.detail}</p>
      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-[#617287]">
        {card.signal_date && <span>{formatSession(card.signal_date)}</span>}
        {card.confirmation_date && <span>Konfirmasi {formatSession(card.confirmation_date)}</span>}
        {card.trend && <span>{card.trend}</span>}
      </div>
    </GlassPanel>
  );
}

export function ProfileSignals({ views }: { views: AnalysisView[] }) {
  return <div className="space-y-4">
    {views.map((view, index) => (
      <section key={index} className="space-y-2">
        <h2 className="font-semibold text-[#223042]">{index === 0 ? 'Stochastic' : 'RSI Divergence'}</h2>
        {view.notice && <p className="text-sm text-[#617287]">{view.notice}</p>}
        {(Object.keys(signalGroups) as SignalGroup[]).map((group) => view[group].length > 0 && (
          <div key={group} className="space-y-2">
            <h3 className="text-sm text-[#355674]">{signalGroups[group]}</h3>
            {view[group].map((card, i) => <SignalCard key={`${card.title}-${card.signal_date}-${i}`} card={card} />)}
          </div>
        ))}
      </section>
    ))}
  </div>;
}
