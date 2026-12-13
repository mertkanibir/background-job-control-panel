import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  Clock3,
  Database,
  Keyboard,
  Layers3,
  Play,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { request } from './api';
import type { JobDetail, JobStatus, JobType, Snapshot } from './types';
import { time, typeLabels } from './types';
import { HelpDialog } from './components/HelpDialog';
import { WorkerPool } from './components/WorkerPool';
import { Metrics } from './components/Metrics';
import { JobTable, MobileSort, Processors, type JobSort } from './components/JobTable';
import { JobInspector } from './components/JobInspector';
import { EnqueueDialog } from './components/EnqueueDialog';

type View = 'jobs' | 'dead' | 'activity';
const filters: { value: 'all' | JobStatus; label: string }[] = [
  { value: 'all', label: 'All jobs' },
  { value: 'running', label: 'Running' },
  { value: 'queued', label: 'Queued' },
  { value: 'retrying', label: 'Retrying' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('jobs');
  const [filter, setFilter] = useState<'all' | JobStatus>('all');
  const [sort, setSort] = useState<JobSort>({ key: 'createdAt', descending: true });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [detailError, setDetailError] = useState<{ id: string; message: string } | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const failedDetail = useRef<string | null>(null);
  const [creating, setCreating] = useState<JobType | null>(null);
  const [help, setHelp] = useState<'keyboard' | 'metrics' | null>(null);
  const [busy, setBusy] = useState(false);
  const activeFetch = useRef<AbortController | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const refresh = useCallback(async () => {
    activeFetch.current?.abort();
    const controller = new AbortController();
    activeFetch.current = controller;
    try {
      setSnapshot(await request<Snapshot>('/snapshot', undefined, controller.signal));
    } catch (cause) {
      if ((cause as Error).name !== 'AbortError') setError((cause as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const stream = new EventSource('/api/events');
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    stream.onopen = () => setConnected(true);
    stream.onerror = () => setConnected(false);
    stream.addEventListener('update', () => {
      // Coalesce bursts without starving progress updates during sustained work.
      if (scheduled) return;
      scheduled = setTimeout(() => {
        scheduled = undefined;
        void refresh();
      }, 80);
    });
    return () => {
      stream.close();
      clearTimeout(scheduled);
      activeFetch.current?.abort();
    };
  }, [refresh]);
  // Avoid reloading potentially large inputs and results when only other jobs change.
  const summary = selected ? snapshot?.jobs.find((job) => job.id === selected) : null;
  const detailVersion = summary
    ? [
        summary.status,
        summary.attempts,
        summary.progress,
        summary.maxAttempts,
        summary.availableAt,
      ].join('/')
    : snapshot?.now;
  useEffect(() => {
    if (!selected) {
      failedDetail.current = null;
      setDetail(null);
      setDetailError(null);
      return;
    }
    // A failed record stays in its terminal error state until the operator retries.
    // Queue snapshots must not silently restart that failed request.
    if (failedDetail.current === selected) return;
    failedDetail.current = null;
    setDetailError(null);
    const controller = new AbortController();
    request<JobDetail>(`/jobs/${selected}`, undefined, controller.signal)
      .then((job) => {
        setDetail(job);
        setDetailError(null);
      })
      .catch((cause) => {
        if (cause.name !== 'AbortError') {
          failedDetail.current = selected;
          setDetailError({ id: selected, message: cause.message });
        }
      });
    return () => controller.abort();
  }, [selected, detailVersion, detailRetry]);
  const retryDetail = () => {
    failedDetail.current = null;
    setDetail(null);
    setDetailError(null);
    setDetailRetry((attempt) => attempt + 1);
  };
  const mutate = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError('');
    try {
      await request(path, body);
      await refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const closeInspector = useCallback(() => {
    const row = document.querySelector<HTMLButtonElement>(`[data-job-id="${selected}"]`);
    setSelected(null);
    requestAnimationFrame(() => row?.focus());
  }, [selected]);
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.isComposing ||
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        document.querySelector('dialog[open]')
      )
        return;
      if (event.key === '/' && view !== 'activity') {
        event.preventDefault();
        searchInput.current?.focus();
      } else if (event.key === 'Escape' && selected) {
        closeInspector();
      } else if (event.key === '?') {
        setHelp('keyboard');
      } else if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setCreating('text-analysis');
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [view, selected, closeInspector]);
  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() => {
      const inspector = document.querySelector<HTMLElement>('.inspector');
      inspector?.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 1059px)').matches) {
        inspector?.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  const counts = snapshot?.counts;
  const jobs = useMemo(
    () =>
      (snapshot?.jobs ?? []).filter(
        (job) =>
          (view === 'dead' ? job.status === 'dead' : filter === 'all' || job.status === filter) &&
          `${job.name} ${job.id} ${job.type} ${typeLabels[job.type]}`
            .toLowerCase()
            .includes(search.toLowerCase()),
      ),
    [snapshot, view, filter, search],
  );
  const changeView = (next: View) => {
    setView(next);
    setSelected(null);
    setFilter('all');
    setSearch('');
  };
  const runDemo = async () => {
    setBusy(true);
    setError('');
    try {
      await request('/demo', {});
      changeView('jobs');
      await refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const title = view === 'dead' ? 'Dead letters' : view === 'activity' ? 'Activity' : 'Job queue';
  const selectFilter = (status: JobStatus | 'all') => {
    setFilter(status);
    setSelected(null);
  };
  const filterBy = (status: JobStatus | 'all') => {
    changeView('jobs');
    setFilter(status);
    if (window.matchMedia('(max-width: 740px)').matches) {
      requestAnimationFrame(() =>
        document.querySelector('.queue-card')?.scrollIntoView({ block: 'start' }),
      );
    }
  };
  const inspect = (id: string) => {
    changeView('jobs');
    setSelected(id);
  };
  return (
    <div className="app-shell">
      <a className="skip-link" href="#queue-workspace">
        Skip to workspace
      </a>
      <header className="masthead">
        <div className="sidebar container">
          <a className="brand" href="/" aria-label="Relay home">
            <img src="/relay-mark.svg" alt="" width="33" height="32" />
            Relay
          </a>
          <nav aria-label="Main navigation">
            <button
              onClick={() => changeView('jobs')}
              aria-current={view === 'jobs' ? 'page' : undefined}
            >
              <Layers3 size={16} /> Job queue
            </button>
            <button
              onClick={() => changeView('dead')}
              aria-current={view === 'dead' ? 'page' : undefined}
            >
              <ShieldAlert size={16} /> Dead letters
              {counts?.dead ? <span className="nav-alert">{counts.dead}</span> : null}
            </button>
            <button
              onClick={() => changeView('activity')}
              aria-current={view === 'activity' ? 'page' : undefined}
            >
              <Activity size={16} /> Activity
            </button>
          </nav>
          <div className="connection" role="status">
            <span className={connected ? 'green-dot' : 'offline-dot'} />
            {connected ? 'Live updates' : 'Reconnecting…'}
          </div>
          <button
            className="icon-button keys"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            onClick={() => setHelp('keyboard')}
          >
            <Keyboard size={19} />
          </button>
        </div>
      </header>
      <main id="queue-workspace" className="container" tabIndex={-1}>
        <div className="view-content" key={view}>
          <div className="page-heading">
            <h1>{title}</h1>
            {snapshot?.settings.paused && <span className="paused-indicator">Queue paused</span>}
            <div className="heading-actions">
              <button
                className="button"
                title="Enqueue six jobs with retry and dead-letter examples"
                onClick={() => void runDemo()}
                disabled={busy || !snapshot}
              >
                <Play size={14} />
                Run demo batch
              </button>
              <button className="button primary" onClick={() => setCreating('text-analysis')}>
                <Plus size={17} />
                Enqueue job
              </button>
            </div>
          </div>
          {error ? (
            <div className="page-error" role="alert">
              <ShieldAlert size={16} />
              <span>{error}</span>
              <button
                className="icon-button"
                onClick={() => setError('')}
                aria-label="Dismiss error"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}
          <div className="overview">
            <WorkerPool
              snapshot={snapshot}
              busy={busy}
              configure={(settings) => void mutate('/settings', settings)}
              inspect={inspect}
              filterBy={filterBy}
            />
            <Metrics snapshot={snapshot} onExplain={() => setHelp('metrics')} />
          </div>
          {view === 'activity' ? (
            <section className="panel activity-card" aria-label="Recent activity">
              <div className="panel-bar">
                <h2>
                  <Activity size={17} />
                  Recent activity
                </h2>
                <span>Latest 8 events</span>
              </div>
              {snapshot?.recent.length ? (
                snapshot.recent.map((event) => (
                  <button
                    className={`activity-entry event-${event.kind}`}
                    key={event.id}
                    onClick={() => inspect(event.job_id)}
                  >
                    <span className="activity-indicator">
                      <Activity size={17} />
                    </span>
                    <span className="event-content">
                      <strong>{event.name}</strong>
                      <small>{event.message}</small>
                    </span>
                    <span className="event-kind">{event.kind.replaceAll('_', ' ')}</span>
                    <time className="mono">{time(event.at)}</time>
                    <ArrowUpRight size={16} />
                  </button>
                ))
              ) : (
                <div className="empty-state">
                  <Activity size={26} />
                  <h3>No activity</h3>
                  <p>Enqueue a job to start recording events.</p>
                </div>
              )}
            </section>
          ) : view === 'jobs' && snapshot?.metrics.total === 0 && !selected ? (
            <Processors create={setCreating} />
          ) : (
            <div className={`work-grid ${selected ? 'with-inspector' : ''}`}>
              <section className="panel queue-card" aria-label="Job queue">
                <div className="queue-toolbar">
                  {view !== 'dead' ? (
                    <div className="filter-tabs" role="group" aria-label="Job status filter">
                      {filters.map((item) => (
                        <button
                          aria-pressed={filter === item.value}
                          onClick={() => selectFilter(item.value)}
                          key={item.value}
                        >
                          {item.label}
                          {item.value === 'all' && <span>{snapshot?.jobs.length ?? 0}</span>}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="muted">
                      {counts?.dead ?? 0} {(counts?.dead ?? 0) === 1 ? 'job' : 'jobs'} with no
                      retries left
                    </span>
                  )}
                  <div className="queue-tools">
                    {view === 'jobs' && (
                      <label className="mobile-filter">
                        <select
                          aria-label="Job status"
                          value={filter}
                          onChange={(event) => selectFilter(event.target.value as typeof filter)}
                        >
                          {filters.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                              {item.value === 'all' ? ` (${snapshot?.jobs.length ?? 0})` : ''}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={14} />
                      </label>
                    )}
                    <div className="search-field">
                      <Search size={15} />
                      <input
                        ref={searchInput}
                        aria-label="Search jobs"
                        title="Press / to search"
                        placeholder="Search jobs"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            setSearch('');
                            event.currentTarget.blur();
                          }
                        }}
                      />
                      {search ? (
                        <button
                          aria-label="Clear search"
                          onClick={() => {
                            setSearch('');
                            searchInput.current?.focus();
                          }}
                        >
                          <X size={14} />
                        </button>
                      ) : (
                        <kbd>/</kbd>
                      )}
                    </div>
                    <MobileSort sort={sort} onSort={setSort} />
                  </div>
                </div>
                {!snapshot ? (
                  <div className="empty-state">
                    <Clock3 size={26} />
                    <h3>Connecting…</h3>
                  </div>
                ) : (
                  <JobTable
                    jobs={jobs}
                    sort={sort}
                    onSort={setSort}
                    selected={selected}
                    onSelect={setSelected}
                    now={snapshot.now}
                    emptyMessage={
                      view === 'dead' && !search ? 'No dead letters' : 'No matching jobs'
                    }
                    onReset={() => {
                      setSearch('');
                      setFilter('all');
                    }}
                  />
                )}
                {snapshot?.truncated && (
                  <p className="table-footer">
                    Showing the latest 500 jobs. Metrics include all jobs.
                  </p>
                )}
              </section>
              {selected && (
                <JobInspector
                  key={selected}
                  job={detail?.id === selected ? detail : null}
                  loading={detail?.id !== selected && detailError?.id !== selected}
                  error={detailError?.id === selected ? detailError.message : ''}
                  onRetryLoad={retryDetail}
                  busy={busy}
                  onAction={(id, action) => void mutate(`/jobs/${id}/${action}`)}
                  onClose={closeInspector}
                />
              )}
            </div>
          )}
          <footer className="main-footer">
            <span>
              <Database size={13} />
              Local SQLite
            </span>
            <span>Relay v1.0.0</span>
          </footer>
        </div>
      </main>
      {creating && (
        <EnqueueDialog
          initialType={creating}
          onClose={() => setCreating(null)}
          onCreated={(job) => {
            inspect(job.id);
            void refresh();
          }}
        />
      )}
      {help && <HelpDialog kind={help} snapshot={snapshot} onClose={() => setHelp(null)} />}
    </div>
  );
}
