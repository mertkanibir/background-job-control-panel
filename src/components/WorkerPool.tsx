import { ChevronDown, Cpu, Pause, Play } from 'lucide-react';
import type { Snapshot } from '../types';

type Settings = Snapshot['settings'];

interface PoolProps {
  snapshot: Snapshot | null;
  busy: boolean;
  configure: (settings: Partial<Settings>) => void;
  inspect: (id: string) => void;
  filterBy: (status: 'queued' | 'completed') => void;
}

export function WorkerPool({ snapshot, busy, configure, inspect, filterBy }: PoolProps) {
  const running = snapshot?.counts.running ?? 0;
  const capacity = snapshot?.settings.concurrency ?? 3;
  const paused = snapshot?.settings.paused;
  // Slots are logical positions. A worker thread only exists for a single attempt.
  const count = Math.max(capacity, running);
  const height = Math.max(236, count * 46 + 24);
  const pitch = Math.min(60, (height - 24) / count);
  const active = snapshot?.jobs
    .filter((job) => job.status === 'running')
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const slots = Array.from({ length: count }, (_, index) => {
    const offset = (index - (count - 1) / 2) * pitch;
    const bend = Math.min(Math.abs(offset), 42);
    const split = 215;
    const path = `M116,0 H${split} l${bend},${Math.sign(offset) * bend} V${offset} H400`;
    return { index, offset, path, job: active?.[index] };
  });
  const traces = slots.map((slot) => slot.path).join(' ');
  return (
    <section className="panel runtime-panel" aria-label="Queue controls">
      <header className="panel-bar">
        <h2>
          <Cpu size={17} />
          Worker pool
        </h2>
        <span className="active-workers">
          {running > capacity
            ? `${running} busy · ${running - capacity} draining`
            : `${running} / ${capacity} busy`}
        </span>
        <div className="runtime-controls">
          <label>
            Concurrency
            <span className="select-shell">
              <select
                aria-label="Worker concurrency"
                value={capacity}
                disabled={busy || !snapshot}
                onChange={(event) => configure({ concurrency: Number(event.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              <ChevronDown size={13} />
            </span>
          </label>
          <button
            className={`button compact ${paused ? 'resume' : ''}`}
            disabled={busy || !snapshot}
            title={
              paused
                ? 'Allow workers to claim waiting jobs'
                : 'Stop new claims and finish active jobs'
            }
            onClick={() => configure({ paused: !paused })}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            {paused ? 'Resume queue' : 'Pause queue'}
          </button>
        </div>
      </header>
      <div
        className={`topology ${paused ? 'pool-paused' : ''}`}
        style={{ minHeight: count * 46 + 24 }}
      >
        <svg
          aria-hidden="true"
          className="circuits"
          viewBox={`0 ${-height / 2} 800 ${height}`}
          preserveAspectRatio="none"
        >
          {(['input', 'output'] as const).map((side) => (
            <g
              key={side}
              className={`circuit-${side}`}
              transform={side === 'output' ? 'translate(800 0) scale(-1 1)' : undefined}
            >
              <path d={traces} className="trace-halo" />
              <path d={traces} className="trace" />
              {slots.map(({ index, path, offset }) => (
                <g key={index}>
                  {index < running && (
                    <>
                      <path d={path} className="active-trace" />
                      <path
                        d={path}
                        className="packet"
                        style={{ animationDelay: `${index * -0.25}s` }}
                      />
                    </>
                  )}
                  <circle cx="278" cy={offset} r="3" />
                </g>
              ))}
            </g>
          ))}
        </svg>
        <button
          className="device source"
          onClick={() => filterBy('queued')}
          disabled={!snapshot?.metrics.total}
          title="Filter queued jobs"
        >
          <img src="/queue-device.svg" width="200" height="174" alt="" />
          <span>
            Queued <b>{snapshot?.counts.queued ?? '—'}</b>
          </span>
        </button>
        <div
          className="capacity-slots"
          role="group"
          aria-label={`${running} running jobs across ${capacity} configured capacity slots`}
        >
          {slots.map(({ index, offset, job }) => {
            const working = index < running;
            const draining = index >= capacity;
            const state = draining ? 'Draining' : working ? 'Running' : paused ? 'Paused' : 'Idle';
            return (
              <button
                key={index}
                type="button"
                style={{ top: `${50 + (offset / height) * 100}%` }}
                className={`capacity-slot ${working ? 'slot-running' : 'slot-idle'} ${draining ? 'slot-draining' : ''}`}
                data-state={working ? 'running' : 'idle'}
                disabled={!job}
                title={
                  job
                    ? `Inspect ${job.name} · ${job.progress}%`
                    : `Capacity slot ${index + 1} · ${state}`
                }
                aria-description={`Capacity slot ${index + 1}: ${state}${job ? `, ${job.name}, ${job.progress}%` : ''}`}
                onClick={() => job && inspect(job.id)}
              >
                <span className="slot-light" />
                <span className="slot-number">
                  <span>W–</span>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="slot-vents" />
                <span className="slot-state">{state}</span>
                {job && <span className="slot-progress" style={{ width: `${job.progress}%` }} />}
              </button>
            );
          })}
        </div>
        <button
          className="device sink"
          onClick={() => filterBy('completed')}
          disabled={!snapshot?.metrics.total}
          title="Filter completed jobs"
        >
          <img src="/result-disk.svg" width="200" height="174" alt="" />
          <span>
            Completed <b>{snapshot?.counts.completed ?? '—'}</b>
          </span>
        </button>
      </div>
    </section>
  );
}
