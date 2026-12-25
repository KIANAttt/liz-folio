import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const TARGET_REPO = 'https://github.com/KIANAttt/KIANAttt.github.io.git';
const TARGET_BRANCH = 'main';

function assertDistReady() {
  const required = ['index.html', '.nojekyll'];
  for (const rel of required) {
    const full = path.join(DIST_DIR, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing dist/${rel}. Run \`npm run verify\` before deploying.`);
    }
  }
  if (fs.readdirSync(DIST_DIR).some((name) => name.toLowerCase() === '.git')) {
    throw new Error('Refusing to overwrite the deployment repository with dist/.git');
  }
}

function getSourceShortSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'local';
  }
}

function git(cwd, args) {
  execFileSync('git', args, { cwd, stdio: 'inherit' });
}

function prepareStage(stageDir) {
  try {
    git(ROOT, ['clone', '--depth', '1', '--branch', TARGET_BRANCH, TARGET_REPO, stageDir]);
  } catch (cloneError) {
    // Only exit code 2 confirms a missing ref. Network and auth errors must stop deployment.
    const remote = spawnSync(
      'git',
      ['ls-remote', '--exit-code', '--heads', TARGET_REPO, `refs/heads/${TARGET_BRANCH}`],
      { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] }
    );
    if (remote.status !== 2) throw cloneError;
    git(ROOT, ['init', '-b', TARGET_BRANCH, stageDir]);
    git(stageDir, ['remote', 'add', 'origin', TARGET_REPO]);
  }

  const keepCname = !fs.existsSync(path.join(DIST_DIR, 'CNAME'));
  for (const name of fs.readdirSync(stageDir)) {
    if (name === '.git' || (name === 'CNAME' && keepCname)) continue;
    fs.rmSync(path.join(stageDir, name), { recursive: true, force: true });
  }
  fs.cpSync(DIST_DIR, stageDir, { recursive: true, verbatimSymlinks: true });
}

assertDistReady();
const shortSha = getSourceShortSha();
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'liz07-gh-pages-'));

try {
  prepareStage(stageDir);
  git(stageDir, ['add', '-A']);
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: stageDir, encoding: 'utf8' });
  if (!status.trim()) {
    console.log(`No changes to publish on ${TARGET_BRANCH}. Skipping commit and push.`);
  } else {
    git(stageDir, ['commit', '-m', `deploy: publish Liz Folio (${shortSha})`]);
    git(stageDir, ['push', 'origin', TARGET_BRANCH]);
    console.log(`\n✓ Deployed dist/ (${shortSha}) to ${TARGET_REPO} (${TARGET_BRANCH})\n`);
  }
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
