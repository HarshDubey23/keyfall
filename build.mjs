// Puts everything into one index.html. The core and the page script stay readable; only the 3D bundle is minified.
import { buildSync } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const font = (family, file, weight) => `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(new URL('node_modules/' + file, import.meta.url)).toString('base64')}) format("woff2")}`;
const scene = buildSync({ entryPoints: ['src/scene.js'], absWorkingDir: import.meta.dirname, bundle: true, minify: true, write: false, format: 'iife', globalName: 'KeyfallScene', legalComments: 'none', target: 'es2022' }).outputFiles[0].text;
const parts = {
  '/*@@FONTS@@*/': font('Rakkas', '@fontsource/rakkas/files/rakkas-latin-400-normal.woff2', 400) + font('Schibsted Grotesk', '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2', '400 900'),
  '//@@CORE@@': read('src/core.js').trim(), '//@@SCENE@@': scene.trim().replaceAll('</script', '<\\/script'), '//@@UI@@': read('src/ui.js').trim(),
};
let page = read('src/page.html');
for (const [mark, text] of Object.entries(parts)) page = page.replace(mark, () => text);
// The browser runs these exact scripts and styles and refuses any other, so nothing injected can run.
const hashes = tag => [...page.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
page = page.replace('@@SCRIPTS@@', hashes('script')).replace('@@STYLES@@', hashes('style'));
writeFileSync(new URL('index.html', import.meta.url), page);
console.log(`index.html ${(page.length / 1024).toFixed(0)} KB`);
