import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateCommand, parseReport } from '../src/energy';
import { execFileSync } from 'node:child_process';

test('read a report produced by the bundled command', () => {
  const raw = execFileSync(
    'python',
    [
      'tools/pipelinelens.py',
      'compare',
      'examples/energy/baseline.json',
      'examples/energy/candidate.json',
      '--job',
      'test',
      '--limit',
      '30',
    ],
    { encoding: 'utf8' },
  );
  const report = parseReport(raw);
  assert.equal(report.deltaPct, 20);
  assert.equal(report.verdict, 'pass');
  assert.throws(() => parseReport(raw.replace('"pass"', '"regression"')));
  assert.throws(() => parseReport('{}'));
});
test('a generated energy command accepts relative paths, never shell substitutions', () => {
  assert.equal(
    gateCommand('test', 10, 'data/a.json', 'b.json'),
    'python .github/scripts/pipelinelens.py compare data/a.json b.json --job test --limit 10 --out energy-report.json',
  );
  for (const path of [
    '../data.json',
    '/a.json',
    'a;pwd.json',
    '$(pwd).json',
    '--limit.json',
    'a b.json',
  ])
    assert.throws(() => gateCommand('build', 10, path, 'b.json'));
  assert.throws(() => gateCommand('build', -1, 'a.json', 'b.json'));
});
