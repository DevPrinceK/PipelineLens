import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readWorkflow } from '../src/workflow';
import { inspect } from '../src/inspect';
import { layout } from '../src/model';

test('diagnoses cycles without preventing layout of unaffected jobs', () => {
  const flow = readWorkflow(
    'jobs:\n  a: {runs-on: linux, needs: b}\n  b: {runs-on: linux, needs: a}\n  c: {runs-on: linux}',
  );
  assert.equal(layout(flow.jobs).size, 3);
  assert.equal(inspect(flow).filter((i) => i.message.includes('cycle')).length, 2);
});

test('a transitive dependency can be intentional and is only informational', () => {
  const flow = readWorkflow(
    'jobs:\n  a: {runs-on: linux}\n  b: {runs-on: linux, needs: a}\n  c: {runs-on: linux, needs: [a, b]}',
  );
  assert.deepEqual(
    inspect(flow).map((i) => [i.level, i.id]),
    [['info', 'c']],
  );
});

test('reports missing runners, unknown jobs and duplicate references', () => {
  const flow = readWorkflow('jobs:\n  a: {needs: [build, build]}');
  assert.deepEqual(
    inspect(flow).map((i) => i.level),
    ['error', 'warning', 'error'],
  );
});
