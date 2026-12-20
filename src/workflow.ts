import { isMap, isScalar, isSeq, parseDocument, type YAMLMap } from 'yaml';
import type { Workflow, Job } from './model';

export function parse(source: string) {
  if (source.length > 1000000) throw Error('Workflows over 1 MB are not supported.');
  const document = parseDocument(source, { version: '1.2', prettyErrors: true, logLevel: 'error' });
  if (document.errors.length) throw Error(document.errors[0].message);
  const root = document.contents;
  if (!isMap(root)) throw Error('Open a GitHub Actions workflow with a jobs mapping.');
  const jobs = root.get('jobs', true);
  if (!isMap(jobs)) throw Error('Expected a jobs mapping at the top level.');
  if (jobs.items.length > 500) throw Error('Workflows with over 500 jobs are not supported.');
  return { root, jobs };
}

function text(node: unknown) {
  return isScalar(node) && node.value != null ? String(node.value) : '';
}

function field(map: YAMLMap, key: string) {
  return text(map.get(key, true));
}

function values(node: unknown) {
  if (isSeq(node)) return node.items.map(text);
  if (isMap(node)) return node.items.map((pair) => text(pair.key));
  return text(node) ? [text(node)] : [];
}

export function readWorkflow(source: string): Workflow {
  const { root, jobs } = parse(source);
  return {
    title: field(root, 'name'),
    triggers: values(root.get('on', true)),
    jobs: jobs.items.map(({ key, value }): Job => {
      if (!isScalar(key) || !isMap(value))
        throw Error('Each job must have an ID and a mapping. Job aliases are not supported.');
      const id = text(key);
      const steps = value.get('steps', true);
      const needs = value.get('needs', true);
      if (needs && !isSeq(needs) && !isScalar(needs)) throw Error(`Unsupported needs value on ${id}.`);
      return {
        id,
        offset: key.range![0],
        name: field(value, 'name') || id,
        runner: values(value.get('runs-on', true)).join(', ') || field(value, 'uses') || 'No runner',
        needs: values(needs),
        condition: field(value, 'if') || undefined,
        matrix: value.hasIn(['strategy', 'matrix']),
        steps: isSeq(steps)
          ? steps.items.map((item, i) => {
              if (!isMap(item))
                return { title: `Step ${i + 1}`, detail: 'Unsupported step', offset: key.range![0] };
              const detail = field(item, 'uses') || field(item, 'run');
              return {
                title: field(item, 'name') || detail.split('\n')[0] || `Step ${i + 1}`,
                detail,
                offset: item.range![0],
              };
            })
          : [],
      };
    }),
  };
}
