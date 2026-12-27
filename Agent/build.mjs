import { build } from 'esbuild'
await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outfile: 'dist/skolaontime.mjs',
  external: ['@napi-rs/keyring'],
  legalComments: 'eof',
  banner: {
    js: "import {createRequire as _import} from 'node:module'; const require=_import(import.meta.url);",
  },
})
