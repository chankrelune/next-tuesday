import { buildSync } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { auditBoundaries } from './boundaries.mjs';
import { readPack } from './validate.mjs';
import { confinePath } from '../src/safe-path.mjs';

const read = (name) => readFileSync(new URL('./ui/' + name, import.meta.url), 'utf8');
const hash = (text) => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";
const compress = (data) => gzipSync(JSON.stringify(data), { level: 8 }).toString('base64');

function bundle() {
  const result = buildSync({
    absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
    entryPoints: ['report/ui/start.js'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    minify: true,
    legalComments: 'inline',
    metafile: true,
  });
  if (Object.keys(result.metafile.outputs).length !== 1 || result.outputFiles.length !== 1)
    throw new Error('Standalone build failed');
  const meta = Object.values(result.metafile.outputs)[0];
  if (meta.imports.length || meta.exports.length)
    throw new Error('Report must contain a complete local script');
  return result.outputFiles[0].text;
}
function notices() {
  return ['@js-temporal/polyfill', 'jsbi'].map((name) => {
    const folder = new URL('../node_modules/' + name + '/', import.meta.url);
    const pkg = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'));
    const text = readFileSync(new URL('LICENSE', folder), 'utf8');
    return { name: name + ' ' + pkg.version + ' · ' + pkg.license, text };
  });
}

// Local and self-contained. All user or agent strings arrive as data, not as markup.
export function render(pack, lang = 'en') {
  const css = read('paper.css').replaceAll('\r\n', '\n');
  const boot = bundle();
  const script =
    "(async()=>{\n'use strict';\n" +
    boot +
    "\n})().catch(()=>{document.getElementById('loading').hidden=false;document.getElementById('fail').hidden=false;});";
  if (!['zh', 'en'].includes(lang) || /<\/script/i.test(script) || /<\/style/i.test(css))
    throw new Error('Invalid template');
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    'script-src ' + hash(script),
    'style-src ' + hash(css),
    'img-src data:',
  ].join('; ');
  const title = lang === 'zh' ? 'Next Tuesday · 日历回归早报' : 'Next Tuesday · Morning report';
  return [
    '<!doctype html><html lang="' + (lang === 'zh' ? 'zh-CN' : 'en') + '"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="' + policy + '">',
    '<meta name="referrer" content="no-referrer">',
    '<title>' + title + '</title><style>' + css + '</style></head>',
    '<body><div id="loading"><strong>Next Tuesday</strong><p>Reading the run log…　正在读取离线记录…</p>',
    '<p id="fail" hidden>Use a current browser with gzip support. 请用支持 gzip 解压的新版浏览器打开。</p>',
    '<noscript>Allow local JavaScript to open this report. 请允许本地脚本运行。</noscript></div>',
    '<div id="app"></div><div id="live" class="sr" role="status" aria-live="polite"></div>',
    '<script type="application/octet-stream" id="data">' +
      compress({ ...pack, audit: auditBoundaries(pack), notices: notices() }) +
      '</script>',
    '<script>' + script + '</script></body></html>',
  ].join('\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { from: { type: 'string' }, to: { type: 'string' }, lang: { type: 'string' } },
  });
  if (!values.from || !values.to) throw new Error('Use --from runs/NAME --to report.html [--lang zh]');
  const html = render(await readPack(confinePath(values.from)), values.lang);
  writeFileSync(confinePath(values.to), html, { flag: 'wx' });
  process.stdout.write('Wrote ' + Buffer.byteLength(html) + ' bytes\n');
}
