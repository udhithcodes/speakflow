import fs from 'node:fs';
import path from 'node:path';

const APPROVED_HEX = new Set([
  '#4A3028', // Dark Espresso
  '#967060', // Dusty Mocha
  '#A9D8FF', // Sky Blue
  '#F3FAFF', // Ice White
  '#426B8F', // Steel Blue
]);

const FORBIDDEN_OLD_HEX = new Set([
  // Palette 1 (Slate / Cream)
  '#668C9D',
  '#80A5B0',
  '#A5C1C4',
  '#C5D5D0',
  '#E0DDD0',
  '#F0E9D9',
  // Palette 2 (Generic defaults)
  '#FFFFFF',
  '#FFF',
  '#E5E5E5',
  '#FCA311',
  '#14213D',
  '#000000',
  '#000',
  // Palette 3 (Dark Pine / Gold)
  '#0B0F0D',
  '#1F2A1F',
  '#3E5A3F',
  '#8CA98C',
  '#D9C7A3',
  '#B08D57',
  // Palette 4 (Deep Night / Royal Plum / Blush Pink)
  '#00030E',
  '#0B0E1A',
  '#2C1B2F',
  '#5E3A5C',
  '#B47A9A',
  '#F3E9EC',
]);

const FORBIDDEN_TAILWIND_COLORS =
  /\b(?:bg|text|border|ring|from|via|to|fill|stroke|outline|accent)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|secondary|soft-teal|muted-sage|warm-neutral|cream|obsidian|dark-pine|forest|sage|sand|gold|deep-night|midnight|royal-plum|soft-mauve|blush-pink|ivory)(?:-[a-z0-9]+)?(?:\/\d{1,3})?\b/g;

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
    const upper = hex.toUpperCase();
    if (FORBIDDEN_OLD_HEX.has(upper) || !APPROVED_HEX.has(upper)) {
      violations.push(`${file}: unapproved or legacy hex colour ${hex}`);
    }
  }
  const tw = content.match(FORBIDDEN_TAILWIND_COLORS) || [];
  for (const cls of tw) {
    // Allow our exact approved custom tokens 'sky-blue', 'steel-blue', and 'ice-white'
    if (
      /-(?:sky-blue|steel-blue|ice-white)(?:\/\d{1,3})?$/.test(cls)
    ) {
      continue;
    }
    violations.push(`${file}: forbidden legacy or default Tailwind colour class '${cls}'`);
  }
}

if (violations.length > 0) {
  console.error('Colour policy violations detected:\n' + violations.join('\n'));
  process.exit(1);
}
console.log(`Strict SpeakFlow 5-colour policy check passed across ${targets.length} files.`);
