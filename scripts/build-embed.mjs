// Builds the script shop websites add to show their ChairQueue data (prices, special dates,
// notice, live wait): src/embed/chairqueue.ts -> public/embed/chairqueue.js. Runs before every
// site build; the built file is kept in the repo too, so the automatic shop republish (which
// runs astro build on its own) always has it.
import { build } from 'rolldown';
await build({
  input: 'src/embed/chairqueue.ts',
  output: { file: 'public/embed/chairqueue.js', format: 'iife', minify: true, banner: '/*! ChairQueue website script. Built from src/embed/chairqueue.ts by scripts/build-embed.mjs: do not edit by hand. */' },
  logLevel: 'warn',
});
console.log('Built public/embed/chairqueue.js');
