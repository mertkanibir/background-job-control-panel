import { useMemo } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  FileText,
  Fingerprint,
  SearchX,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { Job, JobType } from '../types';
import { duration, time, typeLabels } from '../types';
import { Status } from './Status';

const icons = { 'text-analysis': FileText, 'csv-summary': Table2, 'hash-chain': Fingerprint };
export function TypeIcon({ type }: { type: JobType }) {
  const Icon = icons[type];
  return (
    <span className={`type-icon type-${type}`}>
      <Icon size={17} />
    </span>
  );
}

const processors: [JobType, string][] = [
  ['text-analysis', 'Count words and estimate reading time.'],
  ['csv-summary', 'Find duplicates and missing values in a CSV.'],
  ['hash-chain', 'Run a cancellable SHA-256 sequence.'],
];

export function Processors({ create }: { create: (type: JobType) => void }) {
  return (
    <section className="panel processors" aria-label="Quick start">
      <header>
        <h2>Start your first job</h2>
        <p>Choose a processor to edit a sample input, or run the demo batch to try six jobs.</p>
      </header>
      <div className="processor-list">
        {processors.map(([type, description]) => (
          <button key={type} onClick={() => create(type)}>
            <TypeIcon type={type} />
            <span>
              <strong>{typeLabels[type]}</strong>
              <small>{description}</small>
            </span>
            <ArrowRight size={17} />
          </button>
        ))}
      </div>
    </section>
  );
}

const columns = [
  ['name', 'Job'],
  ['type', 'Processor'],
  ['status', 'Status'],
  ['attempts', 'Attempts'],
  ['duration', 'Duration'],
  ['createdAt', 'Created'],
] as const;
type SortKey = (typeof columns)[number][0];
export interface JobSort {
  key: SortKey;
  descending: boolean;
}
interface SortProps {
  sort: JobSort;
  onSort: (sort: JobSort) => void;
}

const sortOptions = columns.flatMap(([key, label]) =>
  [true, false].map((descending) => ({
    key,
    descending,
    label:
      key === 'createdAt'
        ? descending
          ? 'Newest first'
          : 'Oldest first'
        : `${label}, ${descending ? 'descending' : 'ascending'}`,
  })),
);

export function MobileSort({ sort, onSort }: SortProps) {
  return (
    <label className="mobile-sort">
      <ArrowUpDown size={16} />
      <select
        aria-label="Sort jobs"
        value={sortOptions.findIndex(
          (option) => option.key === sort.key && option.descending === sort.descending,
        )}
        onChange={(event) => onSort(sortOptions[Number(event.target.value)])}
      >
        {sortOptions.map((option, index) => (
          <option key={option.label} value={index}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const runtime = (job: Job) =>
  job.startedAt && job.finishedAt ? job.finishedAt - job.startedAt : null;

export function JobTable({
  jobs,
  selected,
  onSelect,
  now,
  emptyMessage,
  onReset,
  sort,
  onSort,
}: SortProps & {
  jobs: Job[];
  selected: string | null;
  onSelect: (id: string) => void;
  now: number;
  emptyMessage: string;
  onReset: () => void;
}) {
  const sorted = useMemo(() => {
    const value = (job: Job) => (sort.key === 'duration' ? runtime(job) : job[sort.key]);
    return [...jobs].sort((a, b) => {
      const first = value(a);
      const second = value(b);
      if (first === null || second === null)
        return Number(first === null) - Number(second === null);
      const comparison =
        typeof first === 'number' && typeof second === 'number'
          ? first - second
          : String(first).localeCompare(String(second));
      return sort.descending ? -comparison : comparison;
    });
  }, [jobs, sort]);
  if (!jobs.length)
    return (
      <div className="empty-state">
        {emptyMessage === 'No dead letters' ? <ShieldCheck size={26} /> : <SearchX size={26} />}
        <h3>{emptyMessage}</h3>
        {emptyMessage === 'No matching jobs' ? (
          <button className="button compact" onClick={onReset}>
            Clear filters
          </button>
        ) : (
          <p>Jobs with exhausted retry budgets appear here.</p>
        )}
      </div>
    );
  return (
    <div className="table-scroll">
      <table className="job-table">
        <thead>
          <tr>
            {columns.map(([key, label]) => (
              <th
                key={key}
                scope="col"
                aria-sort={
                  sort.key === key ? (sort.descending ? 'descending' : 'ascending') : 'none'
                }
              >
                <button
                  onClick={() =>
                    onSort({ key, descending: sort.key === key ? !sort.descending : false })
                  }
                >
                  {label}
                  {sort.key !== key ? (
                    <ArrowUpDown size={12} />
                  ) : sort.descending ? (
                    <ArrowDown size={13} />
                  ) : (
                    <ArrowUp size={13} />
                  )}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((job) => (
            <tr key={job.id} className={selected === job.id ? 'selected' : ''}>
              <td>
                <button
                  className="job-select"
                  onClick={() => onSelect(job.id)}
                  data-job-id={job.id}
                  aria-pressed={selected === job.id}
                >
                  <TypeIcon type={job.type} />
                  <span>
                    <strong title={job.name}>
                      <span className="sr-only">Inspect </span>
                      {job.name}
                    </strong>{' '}
                    <small className="mono">{job.id.slice(0, 8)}</small>
                  </span>
                </button>
              </td>
              <td className="processor-cell">{typeLabels[job.type]}</td>
              <td>
                <Status status={job.status} />
                {job.status === 'running' ? (
                  <div className="progress">
                    <span style={{ width: `${job.progress}%` }} />
                    <small>{job.progress}%</small>
                  </div>
                ) : job.status === 'retrying' ||
                  (job.status === 'queued' && job.availableAt > now) ? (
                  <small className="due">Due {time(job.availableAt)}</small>
                ) : null}
              </td>
              <td>
                <span className="mono">
                  {job.attempts}
                  <span className="muted"> / {job.maxAttempts}</span>
                </span>
              </td>
              <td className="mono">{duration(runtime(job))}</td>
              <td className="mono muted">
                <time title={new Date(job.createdAt).toLocaleString()}>{time(job.createdAt)}</time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
