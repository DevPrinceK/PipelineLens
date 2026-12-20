import type { Job } from './model';

interface CompletedJob {
  name: string;
  started_at: string | null;
  completed_at: string | null;
  conclusion: string | null;
}
export interface History {
  repo: string;
  runs: number;
  jobs: CompletedJob[][];
}
export interface Stats {
  samples: number;
  failed: number;
  medianSeconds: number;
}
export function validRepository(repo: string) {
  return (
    /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repo) && !/^\.{1,2}$/.test(repo.split('/')[1])
  );
}
export async function githubHistory(repo: string, filename: string, get = fetch): Promise<History> {
  if (!validRepository(repo) || !/^[-a-zA-Z0-9_ .]+\.ya?ml$/.test(filename))
    throw Error('Use owner/repository and a saved .yml or .yaml file.');
  const url = 'https://api.github.com/repos/' + repo + '/actions/';
  async function request(path: string) {
    const response = await get(url + path, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PipelineLens-VSCode' },
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    });
    if (!response.ok)
      throw Error(
        `GitHub returned ${response.status}. Check the public repository, workflow filename and API rate limit.`,
      );
    return response.json();
  }
  const { workflow_runs: runs } = (await request(
    'workflows/' + encodeURIComponent(filename) + '/runs?status=completed&per_page=5',
  )) as { workflow_runs: { id: number }[] };
  if (!runs.length) throw Error('No completed runs found for this workflow.');
  const jobs: CompletedJob[][] = [];
  for (const { id } of runs) {
    if (!Number.isSafeInteger(id)) throw Error('Invalid GitHub run ID.');
    const result = (await request(`runs/${id}/jobs?per_page=100`)) as {
      jobs: CompletedJob[];
      total_count: number;
    };
    if (result.total_count > result.jobs.length)
      throw Error('This run has more than 100 jobs. Refusing to display partial results.');
    jobs.push(
      result.jobs.map(({ name, started_at, completed_at, conclusion }) => ({
        name,
        started_at,
        completed_at,
        conclusion,
      })),
    );
  }
  return { repo, runs: runs.length, jobs };
}

export function summarise(jobs: Job[], history: History) {
  const metrics = new Map<string, Stats>();
  for (const job of jobs) {
    if (job.matrix || jobs.some((other) => other.id !== job.id && other.name === job.name)) continue;
    const seconds: number[] = [];
    let failed = 0;
    for (const run of history.jobs) {
      const matches = run.filter((j) => j.name === job.name);
      if (matches.length !== 1) continue;
      const { conclusion, started_at, completed_at } = matches[0];
      if (
        !started_at ||
        !completed_at ||
        !conclusion ||
        !['failure', 'success', 'timed_out'].includes(conclusion)
      )
        continue;
      const duration = (Date.parse(completed_at) - Date.parse(started_at)) / 1000;
      if (!Number.isFinite(duration) || duration < 0) continue;
      if (conclusion !== 'success') failed++;
      seconds.push(duration);
    }
    if (seconds.length) {
      seconds.sort((a, b) => a - b);
      const mid = Math.floor(seconds.length / 2);
      metrics.set(job.id, {
        samples: seconds.length,
        failed,
        medianSeconds: (seconds[mid] + seconds[Math.floor((seconds.length - 1) / 2)]) / 2,
      });
    }
  }
  return metrics;
}
