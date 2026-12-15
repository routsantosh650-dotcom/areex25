#!/usr/bin/env node
/*
 * Areex Cloud - admin setup
 * Creates the ONLY admin login: email + strong password + 2FA (authenticator app) + secret page address.
 * Everything is saved into .env (a backup of the old .env is made first). Nothing secret goes into code.
 *
 * Run on the VPS, in the project folder:   node scripts/admin-setup.cjs
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENV_PATH = path.join(process.cwd(), '.env');
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RESERVED = ['plans', 'showcase', 'features', 'network', 'founder', 'reviews', 'faq', 'legal', 'contact', 'api', 'assets', 'img', 'login', 'admin'];

function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += ALPHA[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHA[(value << (5 - bits)) & 31];
  return out;
}

// ---- input: typed passwords are hidden; piped input also works (for testing) ----
const interactive = Boolean(process.stdin.isTTY);
let pipedLines = null;
async function loadPiped() {
  if (pipedLines) return;
  pipedLines = await new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => resolve(data.split(/\r?\n/)));
  });
}
async function ask(question, { hidden = false, def = '' } = {}) {
  if (!interactive) {
    await loadPiped();
    process.stdout.write(question + (hidden ? '(hidden)' : '') + '\n');
    return (pipedLines.shift() ?? '').trim() || def;
  }
  if (!hidden) {
    const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((res) => rl.question(question, (a) => { rl.close(); res(a.trim() || def); }));
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    const s = process.stdin;
    s.setRawMode(true); s.resume(); s.setEncoding('utf8');
    let buf = '';
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          s.setRawMode(false); s.pause(); s.removeListener('data', onData);
          process.stdout.write('\n');
          return resolve(buf);
        }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(1); }
        if (c === '\u007f' || c === '\b') buf = buf.slice(0, -1); else buf += c;
      }
    };
    s.on('data', onData);
  });
}

function setEnvValue(lines, key, value) {
  const line = `${key}="${value}"`;
  const i = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
  if (i >= 0) lines[i] = line; else lines.push(line);
}

(async () => {
  console.log('\n=== Areex Cloud admin setup ===\n');

  const email = (await ask('Admin email [areexcloud@gmail.com]: ', { def: 'areexcloud@gmail.com' })).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('That does not look like an email address.'); process.exit(1); }

  let adminPath = (await ask('Secret admin page address [/rtx5060]: ', { def: '/rtx5060' })).toLowerCase();
  if (!adminPath.startsWith('/')) adminPath = '/' + adminPath;
  adminPath = adminPath.replace(/\/+$/, '');
  if (!/^\/[a-z0-9_-]{4,60}$/.test(adminPath) || RESERVED.includes(adminPath.slice(1))) {
    console.error('The address must be one word like /rtx5060 (letters, numbers, - or _, at least 4 characters) and not a normal page name.');
    process.exit(1);
  }
  const extra = (await ask('Add a random ending so it is much harder to guess? RECOMMENDED (y/N): ', { def: 'n' })).toLowerCase();
  if (extra.startsWith('y')) adminPath += '-' + crypto.randomBytes(5).toString('hex');

  const pw1 = await ask('New admin password (14+ characters): ', { hidden: true });
  const pw2 = await ask('Type it again: ', { hidden: true });
  if (pw1 !== pw2) { console.error('The two passwords are different. Nothing was changed.'); process.exit(1); }
  if (pw1.length < 14) { console.error('Too short. Use at least 14 characters (a few random words with numbers is fine).'); process.exit(1); }
  if (/areex|piyush|santosh|password|12345|qwerty/i.test(pw1)) { console.error('Do not use names or common words in the password. Nothing was changed.'); process.exit(1); }

  const rotate = (await ask('Also log out every customer/session by making a new SESSION_SECRET? (y/N): ', { def: 'n' })).toLowerCase().startsWith('y');

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw1, salt, 64).toString('hex');
  const totp = base32(crypto.randomBytes(20));

  let lines = [];
  if (fs.existsSync(ENV_PATH)) {
    const backup = `${ENV_PATH}.backup-${Date.now()}`;
    fs.copyFileSync(ENV_PATH, backup);
    fs.chmodSync(backup, 0o600);
    lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
    console.log(`\nBacked up your old .env to ${path.basename(backup)}`);
  }
  // remove the older admin settings
  lines = lines.filter((l) => !/^\s*ADMIN_HASH_(SANTOSH|PIYUSH)\s*=/.test(l));
  setEnvValue(lines, 'ADMIN_EMAIL', email);
  setEnvValue(lines, 'ADMIN_HASH', `${salt}:${hash}`);
  setEnvValue(lines, 'ADMIN_TOTP_SECRET', totp);
  setEnvValue(lines, 'ADMIN_PATH', adminPath);
  if (rotate) setEnvValue(lines, 'SESSION_SECRET', crypto.randomBytes(32).toString('hex'));
  fs.writeFileSync(ENV_PATH, lines.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
  fs.chmodSync(ENV_PATH, 0o600); // only the owner can read .env

  const label = encodeURIComponent(`Areex Cloud:${email}`);
  console.log('\n----------------------------------------------------------------');
  console.log('DONE. Saved to .env: ADMIN_EMAIL, ADMIN_HASH, ADMIN_TOTP_SECRET, ADMIN_PATH' + (rotate ? ', SESSION_SECRET' : ''));
  console.log('\nSTEP 1 - Add 2FA to your phone (Google Authenticator / Authy / Microsoft Authenticator):');
  console.log('   Add account -> "Enter a setup key"');
  console.log(`   Account name : Areex Cloud (${email})`);
  console.log(`   Key          : ${totp.replace(/(.{4})/g, '$1 ').trim()}`);
  console.log('   Type of key  : Time based');
  console.log(`   (or open this link on the phone: otpauth://totp/${label}?secret=${totp}&issuer=Areex%20Cloud )`);
  console.log('\nSTEP 2 - Restart the site:   pm2 restart areex --update-env');
  console.log(`\nSTEP 3 - Your secret admin page:   https://areexcloud.site${adminPath}`);
  console.log('   Log in there with your email, your new password and the 6-digit code from the app.');
  console.log('\nSave the 2FA key above somewhere safe (a password manager). If you lose your phone and the key,');
  console.log('run this script again to make a new one.');
  console.log('----------------------------------------------------------------\n');
  console.log('Tip: now run   history -c   so this session is not kept in the command history.\n');
})();
