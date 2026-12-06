import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const checks = [];
const add = (name, ok) => { checks.push({ name, ok: Boolean(ok) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const scriptRefs = new Set();
for (const key of ['prebuild', 'check:sociality']) {
  const value = pkg.scripts?.[key] || '';
  for (const segment of value.split('&&')) {
    const match = segment.trim().match(/^node\s+(scripts\/[^\s]+)/);
    if (match) scriptRefs.add(match[1]);
  }
}
const missing = [...scriptRefs].filter((file) => !fs.existsSync(path.join(root, file)));
add('all checker scripts referenced by prebuild/check:sociality exist', missing.length === 0);
if (missing.length) console.error('Missing scripts:', missing.join(', '));
add('project declares Node 22 runtime', pkg.engines?.node === '22.x');
add('Next production build command is defined', pkg.scripts?.build === 'next build');
add('service worker has a versioned cache namespace', /sociality-unified-beta-v\d+-static-v1/.test(fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8')));
add('public wallpaper directory is present', fs.existsSync(path.join(root, 'public/backgrounds')));
add('package scripts are not empty', Object.keys(pkg.scripts || {}).length >= 20);
const failed = checks.filter((item) => !item.ok);
console.log(`SOCIALITY V75 RELEASE INTEGRITY: ${checks.length - failed.length}/${checks.length}`);
if (failed.length) process.exit(1);
