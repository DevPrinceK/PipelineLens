export interface Step {
  title: string;
  detail: string;
  offset: number;
}

export interface Job {
  energy?: import('./energy').Report;
  stats?: import('./history').Stats;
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

export type Finding = { id: string; level: 'error' | 'warning' | 'info'; message: string };
export type Snapshot = {
  reportJob?: string;
  history?: { repo: string; runs: number; matched: number };
  findings?: Finding[];
  type: 'snapshot';
  version: number;
  filename: string;
  workflow?: Workflow;
  error?: string;
};

export type Change =
  | { kind: 'link' | 'unlink'; job: string; parent: string }
  | { kind: 'add'; job: string; runner: string; run: string }
  | { kind: 'step'; job: string; run: string; name: string }
  | { kind: 'rename'; job: string; name: string };

export type Preview = {
  type: 'preview';
  version: number;
  token: string;
  before: string;
  after: string;
  line: number;
};
export type Reply = Snapshot | Preview | { type: 'error'; message: string };
export type Request =
  | { type: 'energy'; version: number; action: 'script' | 'load' | 'clear' }
  | { type: 'history'; version: number; clear?: boolean }
  | { type: 'ready' }
  | { type: 'reveal'; version: number; offset: number }
  | { type: 'preview'; version: number; change: Change }
  | { type: 'apply'; version: number; token: string };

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
