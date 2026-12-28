import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/extension/extension.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  sourcemap: false,
  minify: true,
  logLevel: 'info',
});
