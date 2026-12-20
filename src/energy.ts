export interface Report {
  schema: 'pipelinelens/1';
  job: string;
  workload: string;
  hardware: string;
  scope: string;
  baselineJ: number;
  candidateJ: number;
  baselineCount: number;
  candidateCount: number;
  deltaPct: number;
  lowPct: number;
  highPct: number;
  limitPct: number;
  verdict: 'pass' | 'regression' | 'inconclusive';
}

export function parseReport(text: string): Report {
  const r = JSON.parse(text);
  const bad = () => Error('Expected a PipelineLens energy report from the compare command.');
  if (
    !r ||
    r.schema !== 'pipelinelens/1' ||
    !['job', 'workload', 'hardware', 'scope'].every((k) => typeof r[k] === 'string' && r[k].trim()) ||
    !['baselineJ', 'candidateJ', 'deltaPct', 'lowPct', 'highPct', 'limitPct'].every((k) =>
      Number.isFinite(r[k]),
    ) ||
    r.limitPct < 0 ||
    r.baselineJ <= 0 ||
    r.candidateJ <= 0 ||
    ![r.baselineCount, r.candidateCount].every((n) => Number.isSafeInteger(n) && n >= 3) ||
    r.lowPct > r.deltaPct ||
    r.deltaPct > r.highPct
  )
    throw bad();
  const expected =
    r.lowPct > r.limitPct ? 'regression' : r.highPct <= r.limitPct ? 'pass' : 'inconclusive';
  if (r.verdict !== expected || Math.abs(100 * (r.candidateJ / r.baselineJ - 1) - r.deltaPct) > 0.00001)
    throw bad();
  return r;
}

export function gateCommand(job: string, limit: number, baseline: string, candidate: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(job) || !Number.isFinite(limit) || limit < 0)
    throw Error('A valid job ID and non-negative limit are required.');
  for (const path of [baseline, candidate]) {
    if (!/^[a-zA-Z0-9_.][a-zA-Z0-9_./-]*\.json$/.test(path) || path.split('/').includes('..'))
      throw Error('Use relative JSON paths without spaces or shell characters.');
  }
  return `python .github/scripts/pipelinelens.py compare ${baseline} ${candidate} --job ${job} --limit ${limit} --out energy-report.json`;
}
