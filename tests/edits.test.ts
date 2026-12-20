import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apply, propose, showPatch } from '../src/edits';
import { readWorkflow } from '../src/workflow';
import type { Change } from '../src/model';
const original = readFileSync('examples/release.yml', 'utf8');
const update = (s: string, c: Change) => apply(s, propose(s, c));

test('add and remove a dependency without serialising unrelated YAML', () => {
  const source = original.replace('needs: build', 'needs: build  # keep');
  const patch = propose(source, { kind: 'link', job: 'test', parent: 'check' });
  assert.match(showPatch(source, patch).after, /# keep/);
  const edited = apply(source, patch);
  assert.equal(edited, source.replace('needs: build', 'needs: ["build","check"]'));
  const one = update(edited, { kind: 'unlink', job: 'test', parent: 'check' });
  const none = update(one, { kind: 'unlink', job: 'test', parent: 'build' });
  assert.deepEqual(readWorkflow(none).jobs[1].needs, []);
});

test('reject loops, duplicate links and unknown dependencies', () => {
  for (const [job, parent] of [
    ['build', 'build'],
    ['build', 'package'],
    ['test', 'build'],
    ['test', 'z'],
  ])
    assert.throws(() => propose(original, { kind: 'link', job, parent }));
});

test('create from scratch, edit a name and add steps without newline or YAML injection', () => {
  const first = update('on: workflow_dispatch\njobs: {}\n', {
    kind: 'add',
    job: 'demo',
    run: 'echo "ok"',
    runner: 'ubuntu-latest',
  });
  const name = 'Work: test # 1';
  const second = update(first, { kind: 'rename', job: 'demo', name });
  const run = 'echo one\necho two';
  const third = update(second, { kind: 'step', job: 'demo', name: 'Print', run });
  const [job] = readWorkflow(third).jobs;
  assert.equal(job.name, name);
  assert.equal(job.steps[1].detail.trimEnd(), run);
  assert.throws(() => propose(third, { kind: 'add', job: 'demo', runner: 'x', run: 'x' }));
});

test('append to a middle job, preserve CRLF and adjacent comments', () => {
  const source = original.replace('  test:', '  # test job\n  test:').replaceAll('\n', '\r\n');
  const text = update(source, { kind: 'step', job: 'build', name: 'Debug', run: 'pwd' });
  assert.equal(readWorkflow(text).jobs[0].steps.length, 4);
  assert.ok(text.includes('  # test job\r\n  test:'));
  assert.doesNotMatch(text, /(?<!\r)\n/);
});

test('avoid rewriting block lists with comments, and anchored fields', () => {
  for (const value of ['\n      - build # keep', '&dep build']) {
    const source = original.replace('needs: build', 'needs: ' + value);
    assert.throws(() => propose(source, { kind: 'link', job: 'test', parent: 'check' }), /safely/);
  }
});
