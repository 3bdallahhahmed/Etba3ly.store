// scripts/setup-bridge.mjs
// One-time interactive setup for the Dorm Printer Bridge (.env.local + optional Windows auto-start).

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { execFileSync, spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import {
  DEVICE_TELEMETRY_SETUP_SQL,
  fetchCloudDeviceTelemetry
} from '../src/utils/printerCloudSync.js';

const TASK_NAME = 'Etba3lyPrinterBridge';

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const line = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function serializeEnvValue(val) {
  const str = String(val ?? '');
  if (/[\s#"']/.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}

function writeLocalEnv(envPath, updates) {
  const existing = parseEnvFile(envPath);
  const merged = { ...existing, ...updates };
  const lines = [
    '# Local Dorm Bridge configuration (git-ignored)',
    ...Object.entries(merged).map(([k, v]) => `${k}=${serializeEnvValue(v)}`)
  ];
  fs.writeFileSync(envPath, `${lines.join('\n')}\n`, 'utf-8');
}

function promptLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: Boolean(process.stdin.isTTY)
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(String(answer || '').trim());
    });
  });
}

function promptHidden(question) {
  return new Promise((resolve) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      }
    });
    const rl = readline.createInterface({
      input: process.stdin,
      output: mutableStdout,
      terminal: Boolean(process.stdin.isTTY)
    });
    rl.question(question, (answer) => {
      muted = false;
      process.stdout.write('\n');
      rl.close();
      resolve(String(answer || '').trim());
    });
    muted = true;
  });
}

function installWindowsAutoStart(cwd) {
  const bridgeScript = path.resolve(cwd, 'scripts', 'printer-bridge.mjs');
  const nodeExe = process.execPath;
  const vbsPath = path.resolve(cwd, '.bridge-autostart.vbs');

  const escapedCmd = `"${nodeExe}" "${bridgeScript}"`.replace(/"/g, '""');
  const escapedCwd = cwd.replace(/"/g, '""');
  const vbsBody = [
    'Set shell = CreateObject("WScript.Shell")',
    `shell.CurrentDirectory = "${escapedCwd}"`,
    `shell.Run "${escapedCmd}", 0, False`
  ].join('\r\n');
  fs.writeFileSync(vbsPath, vbsBody, 'utf-8');

  execFileSync('schtasks', [
    '/Create',
    '/TN', TASK_NAME,
    '/TR', `wscript.exe "${vbsPath}"`,
    '/SC', 'ONLOGON',
    '/RL', 'LIMITED',
    '/F'
  ], { stdio: 'inherit' });

  // Launch immediately in background so the user does not need to reboot
  const child = spawn('wscript.exe', [vbsPath], {
    cwd,
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
}

function uninstallWindowsAutoStart(cwd) {
  const vbsPath = path.resolve(cwd, '.bridge-autostart.vbs');
  if (process.platform === 'win32') {
    try {
      execFileSync('schtasks', ['/Delete', '/TN', TASK_NAME, '/F'], { stdio: 'inherit' });
      console.log(`Removed Windows Scheduled Task "${TASK_NAME}".`);
    } catch {
      console.log(`No scheduled task "${TASK_NAME}" found.`);
    }
  }
  if (fs.existsSync(vbsPath)) {
    fs.unlinkSync(vbsPath);
  }
}

async function main() {
  const cwd = process.cwd();
  if (process.argv.includes('--uninstall')) {
    uninstallWindowsAutoStart(cwd);
    return;
  }

  console.log('=== Etba3ly Dorm Printer Bridge Setup ===\n');

  const baseEnv = parseEnvFile(path.resolve(cwd, '.env'));
  const localEnv = parseEnvFile(path.resolve(cwd, '.env.local'));
  const defaults = { ...baseEnv, ...localEnv };

  const defaultUrl = defaults.VITE_SUPABASE_URL || 'https://gfswtgvsbvmuxywewxij.supabase.co';
  const defaultKey = defaults.VITE_SUPABASE_ANON_KEY || '';
  const defaultEmail = defaults.ETBA3LY_ADMIN_EMAIL || '';

  const urlIn = await promptLine(`Supabase URL [${defaultUrl}]: `);
  const supabaseUrl = urlIn || defaultUrl;

  const keyHint = defaultKey ? ` [${defaultKey.slice(0, 14)}...]` : '';
  const keyIn = await promptLine(`Supabase Anon Key${keyHint}: `);
  const supabaseKey = keyIn || defaultKey;

  if (!supabaseUrl || !supabaseKey) {
    console.error('Supabase URL and Anon Key are required.');
    process.exit(1);
  }

  const emailHint = defaultEmail ? ` [${defaultEmail}]` : '';
  const emailIn = await promptLine(`Admin Email${emailHint}: `);
  const adminEmail = emailIn || defaultEmail;

  const adminPassword = await promptHidden('Admin Password: ');
  if (!adminEmail || !adminPassword) {
    console.error('Admin email and password are required.');
    process.exit(1);
  }

  console.log('\nVerifying Supabase sign-in...');
  const supabase = createClient(supabaseUrl, supabaseKey);
  const { error: authErr } = await supabase.auth.signInWithPassword({
    email: adminEmail,
    password: adminPassword
  });

  if (authErr) {
    console.error(`Sign-in failed: ${authErr.message}`);
    process.exit(1);
  }
  console.log('[OK] Authenticated with Supabase.');

  let cloudRes = await fetchCloudDeviceTelemetry(supabase);
  if (cloudRes.setupNeeded) {
    console.log('\n[ACTION NEEDED] Table public.device_telemetry was not found.');
    console.log('Paste this SQL once in Supabase Dashboard -> SQL Editor -> Run:\n');
    console.log(DEVICE_TELEMETRY_SETUP_SQL);
    await promptLine('\nPress Enter after running the SQL in Supabase...');
    cloudRes = await fetchCloudDeviceTelemetry(supabase);
  }

  if (cloudRes.ok) {
    console.log('[OK] Connected to public.device_telemetry.');
  } else {
    console.warn(`[WARN] Cloud check returned: ${cloudRes.error || 'unknown error'}`);
  }

  const envLocalPath = path.resolve(cwd, '.env.local');
  writeLocalEnv(envLocalPath, {
    VITE_SUPABASE_URL: supabaseUrl,
    VITE_SUPABASE_ANON_KEY: supabaseKey,
    ETBA3LY_ADMIN_EMAIL: adminEmail,
    ETBA3LY_ADMIN_PASSWORD: adminPassword
  });
  console.log('[OK] Saved bridge credentials to .env.local (git-ignored).');

  if (process.platform === 'win32') {
    const autoAns = await promptLine('\nStart the bridge silently in the background on Windows login? (Y/n): ');
    if (!autoAns || autoAns.toLowerCase().startsWith('y')) {
      installWindowsAutoStart(cwd);
      console.log(`[OK] Scheduled Task "${TASK_NAME}" installed and bridge started in background.`);
      console.log('You can remove it anytime with: npm run bridge:uninstall');
    } else {
      console.log('Skipped auto-start. Start manually anytime with: npm run bridge');
    }
  } else {
    console.log('Start the bridge anytime with: npm run bridge');
  }
}

main().catch((err) => {
  console.error('Setup failed:', err?.message || err);
  process.exit(1);
});
