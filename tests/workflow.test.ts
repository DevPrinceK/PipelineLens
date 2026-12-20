import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readWorkflow } from '../src/workflow';
import { layout } from '../src/model';

test('maps job and step positions to source offsets', () => {
  const source = readFileSync('examples/release.yml', 'utf8');
  const { jobs, triggers } = readWorkflow(source);
  assert.deepEqual(triggers, ['push', 'pull_request']);
  assert.deepEqual(jobs[3].needs, ['test', 'check']);
  assert.ok(source.slice(jobs[0].offset).startsWith('build:'));
  assert.ok(source.slice(jobs[0].steps[1].offset).startsWith('run: npm ci'));
  const pos = layout(jobs);
  assert.equal(pos.get('check')!.y, pos.get('test')!.y);
  assert.ok(pos.get('build')!.y < pos.get('package')!.y);
});

test('shows parallel jobs, reusable workflows and matrix conditions without evaluating expressions', () => {
  const workflow = readWorkflow(
    'on: [push, workflow_dispatch]\njobs:\n  call:\n    uses: ./.github/workflows/sub.yml\n  test:\n    strategy: {matrix: {version: [18, 20]}}\n    if: ${ { always() } }\n    needs: call\n    runs-on: [self-hosted, linux]\n',
  );
  assert.equal(workflow.jobs[0].runner, './.github/workflows/sub.yml');
  assert.equal(workflow.jobs[1].matrix, true);
  assert.equal(workflow.jobs[1].runner, 'self-hosted, linux');
  assert.deepEqual(workflow.jobs[1].needs, ['call']);
});

test('invalid YAML never becomes a partial graph', () => {
  assert.throws(() => readWorkflow('jobs: ['));
  assert.throws(() => readWorkflow('jobs: {a: {}, a: {}}'));
  assert.throws(() => readWorkflow('on: [push]'));
});
