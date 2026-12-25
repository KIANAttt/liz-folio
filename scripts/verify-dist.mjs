import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const ASTRO_DIR = path.join(DIST_DIR, '_astro');

const REQUIRED_FILES = [
  'index.html',
  '404.html',
  'rss.xml',
  'sitemap-index.xml',
  'robots.txt',
  'favicon.svg',
  'og-default.png',
  'search-index.json',
];

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.xml',
  '.txt',
  '.json',
  '.js',
  '.mjs',
  '.css',
  '.svg',
  '.webmanifest',
]);

const LEGACY_DOMAIN_RE = /\b(?:archive035\.dev|field07\.dev|liz07\.dev)\b/i;
const CANONICAL_LINK_RE = /<link\b[^>]*\srel\s*=\s*["']?\s*canonical(?=[\s"'/>])/i;
const EMPTY_BLUR_RE = /blur\(\s*\)/;
const WEBKIT_BACKDROP_RE = /-webkit-backdrop-filter\s*:/;
const STANDARD_BACKDROP_RE = /(?<![a-zA-Z0-9_-])backdrop-filter\s*:/;

const failures = [];
const passed = [];

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function rel(filePath) {
  return path.relative(ROOT, filePath);
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('✖ dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

// 1 & 2. Inspect CSS bundles in dist/_astro/
const astroFiles = walkFiles(ASTRO_DIR);
const cssFiles = astroFiles.filter((f) => f.endsWith('.css'));
const jsFiles = astroFiles.filter((f) => f.endsWith('.js'));

if (cssFiles.length === 0) {
  failures.push('No CSS bundles found in dist/_astro/.');
} else {
  let emptyBlurHits = 0;
  let webkitBackdropFiles = 0;
  let standardBackdropFiles = 0;

  for (const file of cssFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (EMPTY_BLUR_RE.test(content)) {
      emptyBlurHits++;
      failures.push(`LightningCSS regression: empty \`blur()\` found in ${rel(file)}`);
    }

    const hasWebkit = WEBKIT_BACKDROP_RE.test(content);
    const hasStandard = STANDARD_BACKDROP_RE.test(content);
    if (hasWebkit) webkitBackdropFiles++;
    if (hasStandard) standardBackdropFiles++;
    if (hasWebkit && !hasStandard) {
      failures.push(
        `Missing standard \`backdrop-filter:\` alongside \`-webkit-backdrop-filter:\` in ${rel(file)}`
      );
    }
  }

  if (emptyBlurHits === 0) {
    passed.push(`CSS blur() check clean across ${cssFiles.length} bundle(s)`);
  }

  if (standardBackdropFiles === 0) {
    failures.push('No standard `backdrop-filter:` declarations found in dist/_astro/*.css');
  } else if (webkitBackdropFiles > 0 && standardBackdropFiles > 0) {
    passed.push(
      `CSS backdrop-filter paired cleanly (${standardBackdropFiles} standard / ${webkitBackdropFiles} webkit bundle(s))`
    );
  }
}

// 3. Syntax-check every compiled JS bundle via node --check
if (jsFiles.length === 0) {
  failures.push('No JS bundles found in dist/_astro/.');
} else {
  let jsErrorCount = 0;
  for (const file of jsFiles) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      jsErrorCount++;
      const stderr = err?.stderr ? String(err.stderr).trim() : String(err);
      failures.push(`JS syntax error in ${rel(file)}: ${stderr}`);
    }
  }
  if (jsErrorCount === 0) {
    passed.push(`JS syntax check passed across ${jsFiles.length} bundle(s)`);
  }
}

// 4. Required static & SEO artifacts exist and are non-empty
let missingRequired = 0;
for (const file of REQUIRED_FILES) {
  const full = path.join(DIST_DIR, file);
  if (!fs.existsSync(full)) {
    missingRequired++;
    failures.push(`Missing required dist file: dist/${file}`);
    continue;
  }
  const stat = fs.statSync(full);
  if (!stat.isFile() || stat.size === 0) {
    missingRequired++;
    failures.push(`Required dist file is empty: dist/${file}`);
    continue;
  }
  if (file === '404.html') {
    if (CANONICAL_LINK_RE.test(fs.readFileSync(full, 'utf8'))) {
      failures.push('dist/404.html must not contain a canonical link');
    } else {
      passed.push('dist/404.html has no canonical link');
    }
  }
  if (file === 'search-index.json') {
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (!Array.isArray(parsed) || parsed.length === 0) {
        missingRequired++;
        failures.push('dist/search-index.json must be a non-empty JSON array');
      }
    } catch (err) {
      missingRequired++;
      failures.push(`dist/search-index.json is invalid JSON: ${String(err)}`);
    }
  }
}
if (missingRequired === 0) {
  passed.push(`All ${REQUIRED_FILES.length} required static/SEO artifacts present & non-empty`);
}

// 5. Legacy domain sweep across dist/ text files
const allDistFiles = walkFiles(DIST_DIR);
let legacyHits = 0;
let scannedTextFiles = 0;
for (const file of allDistFiles) {
  const ext = path.extname(file).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext)) continue;
  scannedTextFiles++;
  const content = fs.readFileSync(file, 'utf8');
  const match = content.match(LEGACY_DOMAIN_RE);
  if (match) {
    legacyHits++;
    failures.push(`Legacy domain "${match[0]}" found in ${rel(file)}`);
  }
}
if (legacyHits === 0) {
  passed.push(`Zero legacy domain references across ${scannedTextFiles} dist text file(s)`);
}

if (failures.length > 0) {
  console.error('\n✖ dist verification failed:\n');
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  console.error('');
  process.exit(1);
}

console.log('\n✓ dist verification passed:\n');
for (const msg of passed) {
  console.log(`  \u001b[32m✓\u001b[0m ${msg}`);
}
console.log('');
