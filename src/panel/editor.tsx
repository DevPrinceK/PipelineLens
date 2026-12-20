import { useEffect, useRef, type FormEvent } from 'react';
import type { Job, Preview, Change } from '../model';

type Propose = (change: Change) => void;
function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  return (key: string) => String(data.get(key) ?? '');
}
export function NewJob({ propose, onClose }: { propose: Propose; onClose: () => void }) {
  return (
    <aside>
      <div className="line">
        <h2>New job</h2>
        <button onClick={onClose}>Cancel</button>
      </div>
      <form
        onSubmit={(e) => {
          const field = fields(e);
          propose({ kind: 'add', job: field('id'), runner: field('runner'), run: field('run') });
        }}
      >
        <label>
          Job ID
          <input required name="id" autoFocus />
        </label>
        <label>
          Runner
          <input required name="runner" defaultValue="ubuntu-latest" />
        </label>
        <label>
          First command
          <textarea required name="run" />
        </label>
        <button className="primary">Preview job</button>
      </form>
    </aside>
  );
}
export function JobEditor({ jobs, job, propose }: { jobs: Job[]; job: Job; propose: Propose }) {
  const parents = jobs.filter((j) => j.id !== job.id && !job.needs.includes(j.id));
  return (
    <>
      <h3>Depends on</h3>
      <div className="tags">
        {job.needs.map((id) => (
          <button
            key={id}
            title={`Remove ${id}`}
            onClick={() => propose({ kind: 'unlink', job: job.id, parent: id })}
          >
            {id} ×
          </button>
        ))}
      </div>
      {!!parents.length && (
        <select
          aria-label="Add dependency"
          value=""
          onChange={(e) => propose({ kind: 'link', job: job.id, parent: e.target.value })}
        >
          <option disabled value="">
            Add dependency…
          </option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id}
            </option>
          ))}
        </select>
      )}
      <details>
        <summary>Edit job name</summary>
        <form onSubmit={(e) => propose({ kind: 'rename', job: job.id, name: fields(e)('name') })}>
          <label>
            Display name
            <input name="name" defaultValue={job.name} required />
          </label>
          <button>Preview name</button>
        </form>
      </details>
      {!!job.steps.length && (
        <details>
          <summary>Add shell step</summary>
          <form
            onSubmit={(e) => {
              const field = fields(e);
              propose({ kind: 'step', job: job.id, name: field('name'), run: field('run') });
            }}
          >
            <label>
              Step name
              <input name="name" />
            </label>
            <label>
              Command
              <textarea name="run" required />
            </label>
            <button>Preview step</button>
          </form>
        </details>
      )}
    </>
  );
}
export function Review({
  patch,
  apply,
  cancel,
}: {
  patch: Preview;
  apply: () => void;
  cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="review" onCancel={cancel}>
      <h2>Review YAML · line {patch.line}</h2>
      {patch.before && <pre className="before">{patch.before}</pre>}
      <pre className="after">{patch.after}</pre>
      <div className="line">
        <button onClick={cancel}>Cancel</button>
        <button className="primary" onClick={apply}>
          Apply edit
        </button>
      </div>
    </dialog>
  );
}
