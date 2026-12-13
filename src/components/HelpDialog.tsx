import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Snapshot } from '../types';

interface HelpProps {
  kind: 'keyboard' | 'metrics';
  snapshot: Snapshot | null;
  onClose: () => void;
}

const shortcuts = [
  ['Search jobs', '/'],
  ['Enqueue a new job', 'N'],
  ['Switch inspector tabs', '← / →'],
  ['First or last inspector tab', 'Home / End'],
  ['Close inspector or dialog', 'Esc'],
  ['Show keyboard shortcuts', '?'],
];

export function HelpDialog({ kind, snapshot, onClose }: HelpProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const counts = snapshot?.counts;
  return (
    <dialog ref={dialog} className="help-dialog" onCancel={onClose} aria-labelledby="help-title">
      <div className="dialog-head">
        <h2 id="help-title">{kind === 'keyboard' ? 'Keyboard shortcuts' : 'Queue metrics'}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close dialog">
          <X size={18} />
        </button>
      </div>
      {kind === 'keyboard' ? (
        <dl className="shortcut-list">
          {shortcuts.map(([label, key]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="metric-explanation">
          <p>
            These figures include all jobs stored in this local database, even when the list is
            filtered.
          </p>
          <dl>
            <dt>Success rate</dt>
            <dd>
              Completed jobs divided by completed jobs plus dead letters. The meter includes every
              job.
            </dd>
            <dt>Other jobs</dt>
            <dd>
              {counts?.queued ?? 0} queued · {counts?.running ?? 0} running ·{' '}
              {counts?.retrying ?? 0} retrying · {counts?.cancelled ?? 0} cancelled
            </dd>
            <dt>Mean duration</dt>
            <dd>
              Average time from claim to completion for successful attempts, including worker
              startup.
            </dd>
            <dt>Retry attempts</dt>
            <dd>
              Attempts after the first, including manual retries and restarts. The queue has
              recorded {snapshot?.metrics.failedAttempts ?? 0} failed attempts.
            </dd>
          </dl>
        </div>
      )}
    </dialog>
  );
}
