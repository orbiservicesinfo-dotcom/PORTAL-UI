#!/usr/bin/env node
/**
 * One-command local seed clearing helper for ORBI Node Control.
 *
 * Note: Browser seed data lives in the operator's browser localStorage.
 * This script prints the exact one-line browser command and cleans any local
 * preview seed artifacts if created in `.orbi-local/`.
 */
import fs from 'node:fs';
import path from 'node:path';

const LOCAL_SEED_KEYS = [
  'orbi_banking_control_store_v2',
  'orbi_portal_compliance_workflows_v1',
  'orbi_login_announcements_v1',
];

const clearedFlag = 'orbi_seed_cleared_v1';
const localDir = path.resolve(process.cwd(), '.orbi-local');

if (fs.existsSync(localDir)) {
  fs.rmSync(localDir, { recursive: true, force: true });
  console.log(`Removed local preview directory: ${localDir}`);
}

const oneLiner = `window.ORBI_CLEAR_SEED_DATA()`;
const fallbackSnippet = `${LOCAL_SEED_KEYS.map((k) => `localStorage.removeItem('${k}')`).join(';')};localStorage.setItem('${clearedFlag}','1');location.reload();`;

console.log('\nORBI Local Seed Data — One-Command Clear');
console.log('----------------------------------------');
console.log('1) In the running portal UI: open Infrastructure → System Health → Clear All Seed Data');
console.log('2) In the browser DevTools Console:');
console.log(`   ${oneLiner}`);
console.log('3) Raw localStorage fallback (if page JS is unavailable):');
console.log(`   ${fallbackSnippet}`);
console.log('\nTo restore browser seed data later:');
console.log('   window.ORBI_RESTORE_SEED_DATA()\n');
