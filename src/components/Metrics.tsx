import { ChartNoAxesColumn, Clock3, Info, RotateCcw } from 'lucide-react';
import type { Snapshot } from '../types';
import { duration } from '../types';

interface MetricsProps {
  snapshot: Snapshot | null;
  onExplain: () => void;
}

export function Metrics({ snapshot, onExplain }: MetricsProps) {
  const counts = snapshot?.counts;
  const metrics = snapshot?.metrics;
  const rate = metrics?.successRate;
  const other = counts ? counts.cancelled + counts.running + counts.queued + counts.retrying : 0;
  // Each job contributes to exactly one segment, including pending and cancelled work.
  const breakdown = [
    { label: 'Completed', value: counts?.completed ?? 0, color: 'completed' },
    { label: 'Dead', value: counts?.dead ?? 0, color: 'dead' },
    { label: 'Other', value: other, color: 'other' },
  ];
  return (
    <section className="panel metrics" aria-label="Queue metrics">
      <header className="panel-bar">
        <h2>
          <ChartNoAxesColumn size={18} />
          Queue metrics
        </h2>
        <button
          className="metric-help"
          aria-label="All time, how queue metrics are calculated"
          title="How metrics are calculated"
          onClick={onExplain}
        >
          All time <Info size={14} />
        </button>
      </header>
      <div className="metric-body">
        <div className="metric-pair">
          <div>
            <h3>Total jobs</h3>
            <strong>{metrics?.total.toLocaleString() ?? '—'}</strong>
          </div>
          <div className={rate != null ? 'has-rate' : ''}>
            <h3>
              <span className="metric-long">Success rate</span>
              <span className="metric-short">Success</span>
            </h3>
            <strong>
              {rate == null ? (
                '—'
              ) : (
                <>
                  {Number(rate.toFixed(1))}
                  <small>%</small>
                </>
              )}
            </strong>
          </div>
        </div>
        <div className="distribution">
          <div aria-hidden="true" className="meter">
            {breakdown.map(({ color, value }) => (
              <span key={color} className={`segment-${color}`} style={{ flex: value }} />
            ))}
          </div>
          <div className="legend">
            {breakdown.map(({ label, color, value }) => (
              <span key={color}>
                <i className={`segment-${color}`} />
                {label} <b>{value}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="metric-pair minor-metrics">
          <div>
            <h3>
              <Clock3 size={14} />
              <span className="metric-long">Mean duration</span>
              <span className="metric-short">Avg. time</span>
            </h3>
            <b>{duration(metrics?.averageDurationMs ?? null)}</b>
          </div>
          <div>
            <h3>
              <RotateCcw size={14} />
              <span className="metric-long">Retry attempts</span>
              <span className="metric-short">Retries</span>
            </h3>
            <b>{metrics?.retries ?? '—'}</b>
          </div>
        </div>
      </div>
    </section>
  );
}
