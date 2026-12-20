import { useState } from 'react';
import type { Change, Job } from '../model';
import { gateCommand } from '../energy';

interface Props {
  job: Job;
  propose: (change: Change) => void;
  script: () => void;
}
export function Energy({ job, propose, script }: Props) {
  const [error, setError] = useState('');
  const result = job.energy;
  return (
    <>
      {result && (
        <section className="energy-detail">
          <h3>Imported report · {result.verdict}</h3>
          <strong>
            {result.baselineJ} → {result.candidateJ} J
          </strong>
          <p>
            {result.workload} · {result.hardware} · {result.scope}
          </p>
          <p>
            {result.baselineCount} baseline and {result.candidateCount} candidate runs. Observed change
            range: {result.lowPct.toFixed(1)}% to {result.highPct.toFixed(1)}%. Limit: {result.limitPct}
            %.
          </p>
        </section>
      )}
      {job.steps.length > 0 && (
        <details>
          <summary>Add energy check</summary>
          <p>
            Save the Python tool as <code>.github/scripts/pipelinelens.py</code> in your repository. An
            earlier step must check out the repo and prepare both measurement files.
          </p>
          <button onClick={script}>Open Python tool</button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              try {
                const run = gateCommand(
                  job.id,
                  Number(data.get('limit')),
                  String(data.get('baseline')),
                  String(data.get('candidate')),
                );
                setError('');
                propose({ kind: 'step', job: job.id, name: 'Check energy use', run });
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <label>
              Baseline file
              <input name="baseline" defaultValue="baseline.json" required />
            </label>
            <label>
              Candidate file
              <input name="candidate" defaultValue="candidate.json" required />
            </label>
            <label>
              Allowed increase (%)
              <input type="number" min="0" step="any" required name="limit" defaultValue="10" />
            </label>
            {error && <span role="alert">{error}</span>}
            <button>Preview check</button>
          </form>
        </details>
      )}
    </>
  );
}
