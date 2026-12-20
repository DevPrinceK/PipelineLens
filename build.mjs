import { build, context } from 'esbuild';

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

for (const target of targets) {
  const options = {
    ...target,
    bundle: true,
    target: 'es2022',
    minify: production,
    sourcemap: !production,
    legalComments: 'inline',
    logLevel: 'info',
  };
  if (watch) await (await context(options)).watch();
  else await build(options);
}
