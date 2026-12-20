import { build, context } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');
const targets = [
  {
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.cjs',
    external: ['vscode'],
    platform: 'node',
  },
  { entryPoints: ['src/panel/index.tsx'], outfile: 'dist/panel.js', platform: 'browser' },
];

const packages = new Set();
for (const target of targets) {
  const options = {
    ...target,
    bundle: true,
    metafile: production,
    target: 'es2022',
    minify: production,
    sourcemap: !production,
    legalComments: 'inline',
    logLevel: 'info',
  };
  if (watch) await (await context(options)).watch();
  else {
    const result = await build(options);
    if (production)
      for (const file of Object.keys(result.metafile.inputs)) {
        const folder = file.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
        if (folder) packages.add(folder);
      }
  }
}

if (production) {
  const notices = [...packages].sort().map((folder) => {
    const pkg = JSON.parse(readFileSync(folder + '/package.json', 'utf8'));
    const license = readdirSync(folder).find((name) => /^licen[cs]e(\.(txt|md))?$/i.test(name));
    if (!license) throw Error('Missing license for ' + pkg.name);
    return pkg.name + ' ' + pkg.version + '\n' + readFileSync(folder + '/' + license, 'utf8').trim();
  });
  writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices.join('\n\n'));
}
