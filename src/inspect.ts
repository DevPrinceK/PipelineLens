import type { Workflow, Finding } from './model';

export function inspect(workflow: Workflow): Finding[] {
  const jobs = new Map(workflow.jobs.map((job) => [job.id, job]));
  const findings: Finding[] = [];
  const paths = new Map<string, Set<string>>();
  // A parent may be shared by many jobs. Walk each parent only once, even for cycles.
  function upstream(start: string) {
    if (paths.has(start)) return paths.get(start)!;
    const seen = new Set<string>();
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push(...(jobs.get(id)?.needs ?? []));
    }
    paths.set(start, seen);
    return seen;
  }
  for (const job of jobs.values()) {
    const report = (message: string, level: Finding['level'] = 'error') =>
      findings.push({ id: job.id, level, message });
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(job.id))
      report(
        'Invalid job ID. Use letters, digits, hyphens or underscores and start with a letter or underscore.',
      );
    if (job.runner === 'No runner') report('Add runs-on or reference a reusable workflow with uses.');
    const unique = new Set(job.needs);
    if (unique.size !== job.needs.length)
      report('This job lists a dependency more than once.', 'warning');
    for (const parent of unique) {
      if (!jobs.has(parent)) report(`Unknown dependency: ${parent}.`);
      else if (upstream(parent).has(job.id)) report(`The dependency on ${parent} creates a cycle.`);
      else {
        const via = job.needs.find((other) => parent !== other && upstream(other).has(parent));
        if (via)
          report(
            `Already waits for ${parent} through ${via}. Keep the direct dependency if this job reads its outputs or status.`,
            'info',
          );
      }
    }
  }
  return findings;
}
