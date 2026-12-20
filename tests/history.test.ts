import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readWorkflow } from '../src/workflow';
import { summarise, githubHistory, validRepository } from '../src/history';

const { jobs } = readWorkflow('jobs: {check: {name: Verify, runs-on: linux}}');
const success = {
  name: 'Verify',
  started_at: '2026-06-15T01:01:00Z',
  completed_at: '2026-06-15T01:01:04Z',
  conclusion: 'success',
};
test('aggregates matching completed jobs without counting skipped or ambiguous samples', () => {
  const history = {
    repo: 'a/b',
    runs: 4,
    jobs: [
      [success],
      [{ ...success, conclusion: 'failure', completed_at: '2026-06-15T01:01:07Z' }],
      [success, success],
      [{ ...success, conclusion: 'skipped' }],
    ],
  };
  assert.deepEqual(summarise(jobs, history).get('check'), { samples: 2, failed: 1, medianSeconds: 5.5 });
  assert.equal(summarise([...jobs, { ...jobs[0], id: 'other' }], history).size, 0);
  assert.equal(summarise([{ ...jobs[0], matrix: true }], history).size, 0);
});
test('only reads expected GitHub endpoints and encodes the workflow filename', async () => {
  const requests: string[] = [];
  const history = await githubHistory('dev/example', 'Build package.yml', async (url) => {
    requests.push(String(url));
    return Response.json(
      requests.length === 1 ? { workflow_runs: [{ id: 123 }] } : { jobs: [success], total_count: 1 },
    );
  });
  assert.equal(
    requests[0],
    'https://api.github.com/repos/dev/example/actions/workflows/Build%20package.yml/runs?status=completed&per_page=5',
  );
  assert.match(requests[1], /runs\/123\/jobs/);
  assert.equal(history.runs, 1);
  assert.ok(!validRepository('user/..'));
  assert.ok(!validRepository('https://github.com/user/test'));
  await assert.rejects(
    githubHistory('user/test', 'ci.yml', async () => new Response('', { status: 403 })),
    /403/,
  );
});
