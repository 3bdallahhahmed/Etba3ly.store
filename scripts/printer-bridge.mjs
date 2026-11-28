// scripts/printer-bridge.mjs
// Dorm LAN-to-Supabase telemetry bridge for Elegoo Centauri Carbon printers.
// Runs on a dorm PC/laptop on the same Wi-Fi as the printers so mobile/HTTPS
// dashboards (e.g. Vercel) receive live telemetry without Mixed Content warnings.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_POLL_INTERVAL_MS,
  parsePrinterTarget,
  fetchPrinterLiveStatus
} from '../src/utils/printerLiveStatus.js';
import {
  DEVICE_TELEMETRY_SETUP_SQL,
  isMissingTelemetryTableError,
  deviceConfigToRow,
  fetchCloudDeviceTelemetry,
  upsertCloudDeviceTelemetry,
  subscribeCloudDeviceTelemetry
} from '../src/utils/printerCloudSync.js';

const DEFAULT_STAGING_SUPABASE_URL = 'https://gfswtgvsbvmuxywewxij.supabase.co';
const DEFAULT_STAGING_SUPABASE_ANON_KEY = 'sb_publishable_ORiX5qWkvIQLrG17DIuvIQ_hgFm971W';

const FALLBACK_POLL_MS = 10 * 1000;
const HEARTBEAT_INTERVAL_MS = 60 * 1000;

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);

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
    } else {
      const commentIdx = value.indexOf(' #');
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trim();
      }
    }

    result[key] = value;
  }

  return result;
}

function loadLocalEnv() {
  const cwd = process.cwd();
  const baseEnv = parseEnvFile(path.resolve(cwd, '.env'));
  const localEnv = parseEnvFile(path.resolve(cwd, '.env.local'));
  const merged = { ...baseEnv, ...localEnv };

  Object.entries(merged).forEach(([key, val]) => {
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  });
}

function promptText(label) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: Boolean(process.stdin.isTTY)
    });
    rl.question(label, (answer) => {
      rl.close();
      resolve(String(answer || '').trim());
    });
  });
}

function promptHiddenPassword(label) {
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
      terminal: true
    });

    rl.question(label, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(String(answer || ''));
    });

    muted = true;
  });
}

async function resolveAdminCredentials() {
  let email = String(process.env.ETBA3LY_ADMIN_EMAIL || '').trim();
  let password = String(process.env.ETBA3LY_ADMIN_PASSWORD || '');

  if (!email || !password) {
    if (!process.stdin.isTTY) {
      throw new Error(
        'Missing ETBA3LY_ADMIN_EMAIL or ETBA3LY_ADMIN_PASSWORD in environment/.env.local for non-interactive mode.'
      );
    }
    if (!email) {
      email = await promptText('Admin Email: ');
    }
    if (!password) {
      password = await promptHiddenPassword('Admin Password: ');
    }
  }

  if (!email || !password) {
    throw new Error('Admin email and password are required to authenticate the dorm bridge.');
  }

  return { email, password };
}

function logPrefix() {
  return `[bridge ${new Date().toLocaleTimeString()}]`;
}

async function main() {
  loadLocalEnv();

  const supabaseUrl = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    DEFAULT_STAGING_SUPABASE_URL
  ).trim();
  const supabaseAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    DEFAULT_STAGING_SUPABASE_ANON_KEY
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error(`${logPrefix()} Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.`);
    process.exit(1);
  }

  console.log(`${logPrefix()} Connecting to Supabase: ${supabaseUrl}`);

  let creds;
  try {
    creds = await resolveAdminCredentials();
  } catch (err) {
    console.error(`${logPrefix()} ${err.message}`);
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: true
    }
  });

  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: creds.email,
    password: creds.password
  });

  // Discard password string reference promptly
  creds.password = '';

  if (authError || !authData?.session) {
    console.error(`${logPrefix()} Authentication failed: ${authError?.message || 'No session returned.'}`);
    process.exit(1);
  }

  console.log(`${logPrefix()} Authenticated as ${authData.user?.email || creds.email}`);

  const initialFetch = await fetchCloudDeviceTelemetry(supabase);
  if (!initialFetch.ok) {
    if (initialFetch.setupNeeded) {
      console.error(`${logPrefix()} public.device_telemetry table is missing. Run this SQL in Supabase SQL Editor:\n`);
      console.error(DEVICE_TELEMETRY_SETUP_SQL);
    } else {
      console.error(`${logPrefix()} Failed to read device_telemetry: ${initialFetch.error}`);
    }
    process.exit(1);
  }

  const knownRows = new Map();
  const inFlight = new Set();
  const lastPolledAt = new Map();
  const lastHandledRequestAt = new Map();
  const lastSeenIp = new Map();

  const pollPrinterRow = async (row, reason = 'scheduled') => {
    const printerName = row?.printer_name;
    const rawIp = typeof row?.ip === 'string' ? row.ip.trim() : '';
    if (!printerName || !rawIp) return;

    const parsed = parsePrinterTarget(rawIp);
    if (!parsed.valid) return;

    if (inFlight.has(printerName)) return;
    inFlight.add(printerName);

    const reqAt = row.check_requested_at || null;
    if (reqAt) {
      lastHandledRequestAt.set(printerName, reqAt);
    }
    lastSeenIp.set(printerName, parsed.cleanDisplay);

    try {
      console.log(`${logPrefix()} Checking ${printerName} (${parsed.cleanDisplay}) [${reason}]...`);
      const liveRes = await fetchPrinterLiveStatus(parsed.cleanDisplay);
      lastPolledAt.set(printerName, Date.now());

      // Ensure checked_at is >= check_requested_at even under minor clock skew
      const nowMs = Date.now();
      const reqMs = reqAt ? Date.parse(reqAt) : NaN;
      const checkedAtIso = Number.isFinite(reqMs) && reqMs > nowMs
        ? new Date(reqMs).toISOString()
        : (liveRes.checkedAt || new Date(nowMs).toISOString());

      const payloadRow = deviceConfigToRow(
        printerName,
        {
          ip: parsed.cleanDisplay,
          autoPoll: row.auto_poll !== false,
          lastResult: {
            ...liveRes,
            checkedAt: checkedAtIso
          }
        },
        {
          bridge_heartbeat_at: new Date().toISOString()
        }
      );

      const upsertRes = await upsertCloudDeviceTelemetry(supabase, payloadRow);
      if (!upsertRes.ok) {
        console.error(`${logPrefix()} Failed to push ${printerName}: ${upsertRes.error}`);
        if (isMissingTelemetryTableError(upsertRes.error)) {
          console.error(`${logPrefix()} Run migration 20261128000000_device_telemetry.sql in Supabase.`);
        }
        return;
      }

      if (upsertRes.data) {
        knownRows.set(printerName, upsertRes.data);
      }

      if (liveRes.ok) {
        console.log(
          `${logPrefix()} ${printerName}: ${liveRes.stateLabel} (${liveRes.percentage}%)`
        );
      } else {
        console.log(`${logPrefix()} ${printerName}: ${liveRes.stateLabel} - ${liveRes.error}`);
      }
    } catch (err) {
      console.error(`${logPrefix()} Error polling ${printerName}: ${err?.message || err}`);
    } finally {
      inFlight.delete(printerName);
    }
  };

  const evaluateRowAndPollIfNeeded = (row, source = 'poll') => {
    const printerName = row?.printer_name;
    if (!printerName) return;

    knownRows.set(printerName, row);

    const ip = typeof row.ip === 'string' ? row.ip.trim() : '';
    if (!ip) {
      lastSeenIp.set(printerName, '');
      return;
    }

    const reqAt = row.check_requested_at || null;
    const reqMs = reqAt ? Date.parse(reqAt) : NaN;
    const checkedMs = row.checked_at ? Date.parse(row.checked_at) : NaN;
    const prevHandledReq = lastHandledRequestAt.get(printerName) || null;
    const hasPendingRequest =
      Boolean(reqAt) &&
      reqAt !== prevHandledReq &&
      (!Number.isFinite(checkedMs) || (Number.isFinite(reqMs) && reqMs > checkedMs));

    if (hasPendingRequest) {
      pollPrinterRow(row, `${source}:request`);
      return;
    }

    const prevIp = lastSeenIp.get(printerName);
    if (prevIp !== undefined && prevIp !== ip) {
      pollPrinterRow(row, `${source}:ip_changed`);
      return;
    }

    if (row.auto_poll !== false) {
      const lastLocalPoll = lastPolledAt.get(printerName);
      if (lastLocalPoll === undefined) {
        pollPrinterRow(row, `${source}:startup`);
        return;
      }
      if (Date.now() - lastLocalPoll >= DEFAULT_POLL_INTERVAL_MS) {
        pollPrinterRow(row, 'auto_20m');
      }
    }
  };

  const sendHeartbeats = async () => {
    const nowIso = new Date().toISOString();
    const names = Array.from(knownRows.keys());
    if (names.length === 0) return;

    try {
      const { error } = await supabase
        .from('device_telemetry')
        .update({ bridge_heartbeat_at: nowIso })
        .in('printer_name', names);

      if (error) {
        console.warn(`${logPrefix()} Heartbeat update warning: ${error.message}`);
      }
    } catch (err) {
      console.warn(`${logPrefix()} Heartbeat error: ${err?.message || err}`);
    }
  };

  // Startup heartbeat + initial polls for configured rows
  initialFetch.data.forEach((row) => {
    if (row?.printer_name) knownRows.set(row.printer_name, row);
  });
  await sendHeartbeats();

  for (const row of initialFetch.data) {
    await pollPrinterRow(row, 'startup');
  }

  // Subscribe to Realtime check requests and config changes
  const unsubscribe = subscribeCloudDeviceTelemetry(supabase, ({ eventType, row, printerName }) => {
    if (eventType === 'DELETE') {
      if (printerName) {
        knownRows.delete(printerName);
        lastSeenIp.delete(printerName);
      }
      return;
    }
    if (row) {
      evaluateRowAndPollIfNeeded(row, 'realtime');
    }
  });

  // 10-second fallback poll loop (handles missed Realtime events + 20m auto_poll schedule)
  const fallbackTimer = setInterval(async () => {
    const res = await fetchCloudDeviceTelemetry(supabase);
    if (!res.ok) {
      console.warn(`${logPrefix()} Fallback fetch warning: ${res.error}`);
      return;
    }
    res.data.forEach((row) => evaluateRowAndPollIfNeeded(row, 'fallback'));
  }, FALLBACK_POLL_MS);

  // 60-second heartbeat loop
  const heartbeatTimer = setInterval(sendHeartbeats, HEARTBEAT_INTERVAL_MS);

  console.log(`${logPrefix()} Dorm bridge running. Listening for requests and polling auto-poll printers every 20m.`);

  const shutdown = () => {
    console.log(`\n${logPrefix()} Shutting down...`);
    clearInterval(fallbackTimer);
    clearInterval(heartbeatTimer);
    unsubscribe();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(`[bridge] Fatal error: ${err?.message || err}`);
  process.exit(1);
});
