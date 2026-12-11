// Copies the static web app into www/ so Capacitor can bundle it into the Android app.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
const files = ['index.html', 'styles.css', 'db.js', 'stats.js', 'charts.js', 'config.js', 'gsync.js', 'native.js', 'app.js', 'manifest.webmanifest', 'privacy.html'];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(out, f));
fs.cpSync(path.join(root, 'icons'), path.join(out, 'icons'), { recursive: true });
fs.copyFileSync(path.join(root, 'privacy.html'), path.join(out, 'privacypolicy.html')); // Health Connect looks for this name
console.log(`Copied ${files.length} files + icons to www/`);
