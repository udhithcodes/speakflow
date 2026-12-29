import fs from 'node:fs';
import path from 'node:path';

const APPROVED_HEX = new Set([
  '#668C9D',
  '#80A5B0',
  '#A5C1C4',
  '#C5D5D0',
  '#E0DDD0',
  '#F0E9D9',
]);

const FORBIDDEN_TAILWIND_COLORS =
  /\b(?:bg|text|border|ring|from|via|to|fill|stroke)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?\b/g;

const HEX_REGEX = /#(?:[0-9a-fA-F]{3,8})\b/g;

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (/\.(tsx?|jsx?|css|html)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const targets = [
  ...walk(path.resolve('src')),
  path.resolve('index.html'),
];

const violations = [];
for (const file of targets) {
  const content = fs.readFileSync(file, 'utf8');
  const hexes = content.match(HEX_REGEX) || [];
  for (const hex of hexes) {
    if (!APPROVED_HEX.has(hex.toUpperCase())) {
      violations.push(`${file}: unapproved hex colour ${hex}`);
    }
  }
  const tw = content.match(FORBIDDEN_TAILWIND_COLORS) || [];
  for (const cls of tw) {
    // Allow our exact custom token 'soft-teal' only
    if (cls.endsWith('soft-teal')) continue;
    violations.push(`${file}: forbidden default Tailwind colour class '${cls}'`);
  }
}

if (violations.length > 0) {
  console.error('Colour policy violations detected:\n' + violations.join('\n'));
  process.exit(1);
}
console.log(`Strict 6-colour policy check passed across ${targets.length} files.`);
