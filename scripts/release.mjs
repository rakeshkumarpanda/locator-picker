// Builds the extension, then refreshes the two ready-to-load copies kept in the repository:
//   extension/                      load this folder with "Load unpacked" (works from GitHub's Download ZIP too)
//   download/locator-picker-X.zip   the same files as one zip
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';

execSync('node scripts/build.mjs', { stdio: 'inherit' });
const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));

rmSync('extension', { recursive: true, force: true });
cpSync('dist', 'extension', { recursive: true });
cpSync('scripts/extension-readme.txt', 'extension/README.txt');

mkdirSync('download', { recursive: true });
for (const f of readdirSync('download')) if (f.endsWith('.zip')) rmSync(`download/${f}`);
execSync(`cd dist && zip -qr ../download/locator-picker-${version}.zip .`);
console.log(`extension/ and download/locator-picker-${version}.zip updated`);
