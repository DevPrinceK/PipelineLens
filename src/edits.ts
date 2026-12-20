import { isMap, isScalar, isSeq, stringify, type YAMLMap } from 'yaml';
import type { Change, Job } from './model';
import { parse, readWorkflow } from './workflow';

export interface Patch {
  start: number;
  end: number;
  text: string;
}
export function apply(source: string, p: Patch) {
  return source.slice(0, p.start) + p.text + source.slice(p.end);
}

export function dependsOn(jobs: Job[], from: string, target: string) {
  const pending = [from];
  const seen = new Set<string>();
  const graph = new Map(jobs.map((job) => [job.id, job.needs]));
  while (pending.length) {
    const id = pending.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...(graph.get(id) ?? []));
  }
  return false;
}

function required(value: string) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Enter a non-empty value.');
  return value;
}

export function propose(source: string, change: Change): Patch {
  const { jobs } = parse(source);
  const workflow = readWorkflow(source);
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const unsupported = () =>
    Error('This YAML style cannot be edited safely here. Change it in the source editor.');
  const indentAt = (offset: number) => {
    const indent = source.slice(source.lastIndexOf('\n', offset - 1) + 1, offset);
    if (!/^ *$/.test(indent)) throw unsupported();
    return indent;
  };
  const render = (data: unknown, indent: string) =>
    stringify(data, { lineWidth: 0 })
      .trimEnd()
      .split('\n')
      .map((line) => indent + line)
      .join(eol);

  function append(at: number, text: string): Patch {
    if (source.slice(0, at).trimEnd().endsWith('...')) throw unsupported();
    const prefix = source[at - 1] === '\n' ? '' : eol;
    return {
      start: at,
      end: at,
      text: prefix + text + (at < source.length || source.endsWith('\n') ? eol : ''),
    };
  }

  function setField(map: YAMLMap, key: string, value: string | string[]): Patch {
    if (map.flow || map.anchor || map.has('<<')) throw unsupported();
    const current = map.get(key, true);
    if (!map.has(key)) return append(map.range![2], render({ [key]: value }, indentAt(map.range![0])));
    if (!isScalar(current) && !isSeq(current)) throw unsupported();
    const [start, end] = current.range!;
    const old = source.slice(start, end);
    if (
      current.anchor ||
      current.tag ||
      old.includes('\n') ||
      !old.trim() ||
      (isSeq(current) && (!current.flow || current.items.some((i) => !isScalar(i) || i.anchor || i.tag)))
    )
      throw unsupported();
    return { start, end, text: JSON.stringify(value) };
  }

  function edit(): Patch {
    const id = required(change.job);
    if (change.kind === 'add') {
      if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(id))
        throw Error('Use letters, numbers, _ or - and start with a letter or _.');
      if (workflow.jobs.some((j) => j.id.toLowerCase() === id.toLowerCase()))
        throw Error('This job ID already exists.');
      const data = {
        [id]: { 'runs-on': required(change.runner), steps: [{ run: required(change.run) }] },
      };
      const [start, end, last] = jobs.range!;
      if (jobs.anchor) throw unsupported();
      if (
        !jobs.items.length &&
        source.slice(start, end) === '{}' &&
        source.slice(last - 1, last) === '\n' &&
        !jobs.comment
      )
        return { start, end, text: eol + render(data, '  ') };
      if (jobs.flow) throw unsupported();
      return append(last, render(data, indentAt(start)));
    }
    const map = jobs.get(id, true);
    const job = workflow.jobs.find((j) => j.id === id);
    if (!isMap(map) || !job || map.anchor || jobs.anchor || map.has('<<')) throw unsupported();
    switch (change.kind) {
      case 'rename':
        return setField(map, 'name', required(change.name));
      case 'step': {
        const steps = map.get('steps', true);
        if (!isSeq(steps) || steps.flow || steps.anchor || map.has('uses')) throw unsupported();
        const step = { ...(change.name ? { name: change.name } : {}), run: required(change.run) };
        return append(steps.range![2], render([step], indentAt(steps.range![0])));
      }
      case 'link': {
        if (!jobs.has(change.parent)) throw Error('Unknown parent job.');
        if (job.needs.includes(change.parent)) throw Error('These jobs are already connected.');
        if (dependsOn(workflow.jobs, change.parent, id))
          throw Error('This dependency would create a cycle.');
        return setField(map, 'needs', [...job.needs, change.parent]);
      }
      case 'unlink':
        if (!job.needs.includes(change.parent)) throw Error('That dependency does not exist.');
        return setField(
          map,
          'needs',
          job.needs.filter((parent) => parent !== change.parent),
        );
      default:
        throw unsupported();
    }
  }

  const patch = edit();
  const after = apply(source, patch);
  if (after === source) throw Error('No changes to apply.');
  // Reparse before offering an edit, including insertions at the end of block scalars.
  const result = readWorkflow(after);
  const changed = result.jobs.find((j) => j.id === change.job);
  if (!changed) throw unsupported();
  if (change.kind === 'link' && !changed.needs.includes(change.parent)) throw unsupported();
  if (change.kind === 'step' && changed.steps.at(-1)?.detail.trimEnd() !== change.run.trimEnd())
    throw unsupported();
  return patch;
}

export function showPatch(source: string, p: Patch) {
  const start = source.lastIndexOf('\n', p.start - 1) + 1;
  const end = source.indexOf('\n', p.end);
  const suffix = p.start === p.end ? '' : source.slice(p.end, end === -1 ? source.length : end);
  const prefix = source.slice(start, p.start);
  return {
    line: source.slice(0, start).split('\n').length,
    before: p.start === p.end ? '' : prefix + source.slice(p.start, p.end) + suffix,
    after: (prefix + p.text + suffix).trimEnd(),
  };
}
