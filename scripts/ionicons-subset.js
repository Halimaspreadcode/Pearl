#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// Icônes Ionicons (MIT) : sous-ensemble servi par Pear
//
// Pear n'embarque que les icônes qu'il utilise, dans
// public/js/core/ionicons.js (window.ION + window.ion()). Pour en ajouter :
//   1. ajouter le nom à scripts/ionicons.txt (noms de ionic.io/ionicons) ;
//   2. npm i --no-save ionicons@8 && node scripts/ionicons-subset.js
// ══════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = process.argv[2] || path.join(ROOT, 'node_modules/ionicons/dist/svg');
const names = [...new Set(fs.readFileSync(path.join(__dirname, 'ionicons.txt'), 'utf8')
  .split(/\r?\n/).map(s => s.replace(/#.*/, '').trim()).filter(Boolean))].sort();
const out = {};
for (const n of names) {
  const f = path.join(SRC, `${n}.svg`);
  if (!fs.existsSync(f)) { console.error(`Icône inconnue : ${n}`); process.exit(1); }
  out[n] = fs.readFileSync(f, 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
    .replace(/ stroke-width="(\d+)px"/g, ' stroke-width="$1"');
}
const js = `// Généré par scripts/ionicons-subset.js — ne pas modifier à la main.
// Ionicons ${require(path.join(SRC, '../../package.json')).version} (MIT, https://ionic.io/ionicons).
(function () {
  window.ION = ${JSON.stringify(out, null, 0).replace(/","/g, '",\n    "')};
  // ion('home-outline', 'nav-icon', { size: 16 }) → <svg …> prêt à insérer.
  window.ion = function (name, cls, o) {
    const body = window.ION[name];
    if (!body) return '';
    const sz = o && o.size ? \` width="\${o.size}" height="\${o.size}"\` : '';
    return \`<svg class="ion\${cls ? ' ' + cls : ''}"\${sz} viewBox="0 0 512 512" aria-hidden="true" focusable="false">\${body}</svg>\`;
  };
})();
`;
fs.writeFileSync(path.join(ROOT, 'public/js/core/ionicons.js'), js);
console.log(`${names.length} icônes → public/js/core/ionicons.js`);
