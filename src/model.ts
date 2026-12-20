export interface Step {
  title: string;
  detail: string;
  offset: number;
}

export interface Job {
  id: string;
  name: string;
  runner: string;
  needs: string[];
  condition?: string;
  matrix: boolean;
  steps: Step[];
  offset: number;
}

export interface Workflow {
  title: string;
  triggers: string[];
  jobs: Job[];
}

export type Snapshot = {
  type: 'snapshot';
  version: number;
  filename: string;
  workflow?: Workflow;
  error?: string;
};

export type Request = { type: 'ready' } | { type: 'reveal'; version: number; offset: number };

// Layer jobs by their deepest resolved parent. Cycles stay visible in a final row.
export function layout(jobs: Job[]) {
  const remaining = new Map(jobs.map((job) => [job.id, job]));
  const points = new Map<string, { x: number; y: number }>();
  let layer = 0;
  while (remaining.size) {
    let row = [...remaining.values()].filter((job) => job.needs.every((id) => !remaining.has(id)));
    if (!row.length) row = [...remaining.values()];
    row.forEach(({ id }, i) => {
      points.set(id, { x: (i - (row.length - 1) / 2) * 248, y: layer * 162 });
      remaining.delete(id);
    });
    layer++;
  }
  return points;
}
