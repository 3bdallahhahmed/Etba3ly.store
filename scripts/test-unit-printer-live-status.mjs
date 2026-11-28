import assert from 'node:assert';
import {
  DEFAULT_POLL_INTERVAL_MS,
  parsePrinterTarget,
  createSdcpStatusRequest,
  parseSdcpStatusPayload,
  parseMoonrakerStatusPayload,
  fetchPrinterLiveStatus,
  loadDeviceLiveConfigs,
  saveDeviceLiveConfigs
} from '../src/utils/printerLiveStatus.js';
import {
  DEVICE_TELEMETRY_SETUP_SQL,
  isMissingTelemetryTableError,
  isBridgeOnline,
  rowToDeviceConfig,
  deviceConfigToRow,
  fetchCloudDeviceTelemetry,
  upsertCloudDeviceTelemetry,
  clearCloudDeviceTelemetry,
  subscribeCloudDeviceTelemetry
} from '../src/utils/printerCloudSync.js';

console.log('Running Printer Live Status Unit Tests...\n');

// 1. Poll interval constant is 20 minutes
assert.strictEqual(DEFAULT_POLL_INTERVAL_MS, 20 * 60 * 1000);

// 2. IP / Host target parsing & validation
{
  const validIp = parsePrinterTarget('192.168.1.105');
  assert.strictEqual(validIp.valid, true);
  assert.strictEqual(validIp.host, '192.168.1.105');
  assert.strictEqual(validIp.port, null);
  assert.strictEqual(validIp.cleanDisplay, '192.168.1.105');

  const urlInput = parsePrinterTarget('  http://192.168.1.105/#/home  ');
  assert.strictEqual(urlInput.valid, true);
  assert.strictEqual(urlInput.host, '192.168.1.105');
  assert.strictEqual(urlInput.cleanDisplay, '192.168.1.105');

  const portInput = parsePrinterTarget('192.168.1.105:7125');
  assert.strictEqual(portInput.valid, true);
  assert.strictEqual(portInput.host, '192.168.1.105');
  assert.strictEqual(portInput.port, 7125);
  assert.strictEqual(portInput.cleanDisplay, '192.168.1.105:7125');

  const mdns = parsePrinterTarget('centauri-carbon.local');
  assert.strictEqual(mdns.valid, true);
  assert.strictEqual(mdns.host, 'centauri-carbon.local');

  assert.strictEqual(parsePrinterTarget('').valid, false);
  assert.strictEqual(parsePrinterTarget('   ').valid, false);
  assert.strictEqual(parsePrinterTarget('192.168.1.999').valid, false);
  assert.strictEqual(parsePrinterTarget('192.168.1').valid, false);
  assert.strictEqual(parsePrinterTarget('192.168.1.50 bad').valid, false);
  console.log('[PASS] parsePrinterTarget validates IPs, URLs, ports, and invalid inputs');
}

// 3. SDCP request frame builder
{
  const req = createSdcpStatusRequest('abc123');
  assert.strictEqual(req.Topic, 'sdcp/request/abc123');
  assert.strictEqual(req.Data.Cmd, 0);
  assert.strictEqual(req.Data.MainboardID, 'abc123');
  assert.strictEqual(req.Id.length, 32);
  console.log('[PASS] createSdcpStatusRequest creates compliant SDCP Cmd 0 payload');
}

// 4. SDCP status parsing across Elegoo Centauri Carbon firmware variants
{
  // Idle
  const idle = parseSdcpStatusPayload({
    Topic: 'sdcp/status/CC1',
    Data: {
      Status: {
        CurrentStatus: [0],
        PrintInfo: { Status: 0, Progress: 0, CurrentTicks: 0, TotalTicks: 0 }
      }
    }
  });
  assert.strictEqual(idle.state, 'idle');
  assert.strictEqual(idle.stateLabel, 'Idle');
  assert.strictEqual(idle.percentage, 0);

  // Printing with explicit Progress (e.g. 20% or 80%)
  const printingExplicit = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [1],
      PrintInfo: { Status: 13, Progress: 80, Filename: 'benchy.gcode' }
    }
  });
  assert.strictEqual(printingExplicit.state, 'printing');
  assert.strictEqual(printingExplicit.stateLabel, 'Printing');
  assert.strictEqual(printingExplicit.percentage, 80);

  // Printing WITHOUT Progress field (using CurrentTicks / TotalTicks from CC1 telemetry)
  const printingTicks = parseSdcpStatusPayload({
    Data: {
      Status: {
        CurrentStatus: [1],
        PrintInfo: {
          Status: 13,
          CurrentLayer: 0,
          TotalLayer: 429,
          CurrentTicks: 4160.4,
          TotalTicks: 9193,
          ErrorNumber: 0,
          Filename: 'example_print.gcode'
        }
      }
    }
  });
  assert.strictEqual(printingTicks.state, 'printing');
  assert.strictEqual(printingTicks.percentage, 45);
  assert.strictEqual(printingTicks.remainingSeconds, 5033);

  // Printing using CurrentLayer / TotalLayer fallback
  const printingLayers = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [1],
      PrintInfo: { Status: 13, CurrentLayer: 30, TotalLayer: 150 }
    }
  });
  assert.strictEqual(printingLayers.state, 'printing');
  assert.strictEqual(printingLayers.percentage, 20);
  assert.strictEqual(printingLayers.remainingSeconds, null);

  // CC1 V1.4.49 File Detection (Status: 10) and Power-Loss Recovery (Status: 12)
  const fileDetection = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [0],
      PrintInfo: { Status: 10, Progress: 0, CurrentTicks: 0, TotalTicks: 1200, Filename: 'part.gcode' }
    }
  });
  assert.strictEqual(fileDetection.state, 'printing');
  assert.strictEqual(fileDetection.remainingSeconds, 1200);

  const recovery = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [0],
      PrintInfo: { Status: 12, Progress: 40, CurrentTicks: 400, TotalTicks: 1000, Filename: 'part.gcode' }
    }
  });
  assert.strictEqual(recovery.state, 'printing');
  assert.strictEqual(recovery.percentage, 40);
  assert.strictEqual(recovery.remainingSeconds, 600);

  // Paused
  const paused = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [1],
      PrintInfo: { Status: 6, Progress: 62, CurrentTicks: 500, TotalTicks: 1300 }
    }
  });
  assert.strictEqual(paused.state, 'paused');
  assert.strictEqual(paused.stateLabel, 'Paused');
  assert.strictEqual(paused.percentage, 62);
  assert.strictEqual(paused.remainingSeconds, 800);

  // Stopping early (Status: 4 at 30%) should NOT falsely report Completed 100%
  const stoppingMidway = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [0],
      PrintInfo: { Status: 4, Progress: 30 }
    }
  });
  assert.strictEqual(stoppingMidway.state, 'idle');
  assert.strictEqual(stoppingMidway.percentage, 0);
  assert.strictEqual(stoppingMidway.remainingSeconds, null);

  // CC1 V1.4.49 Stopped / Cancelled (Status: 8) must map to idle even if CurrentStatus != [0]
  const stoppedCc1 = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [8],
      PrintInfo: { Status: 8, Progress: 35, CurrentTicks: 2000, TotalTicks: 15621 }
    }
  });
  assert.strictEqual(stoppedCc1.state, 'idle');
  assert.strictEqual(stoppedCc1.percentage, 0);
  assert.strictEqual(stoppedCc1.remainingSeconds, null);

  // Completed (Status: 4 at 100%)
  const completed = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [0],
      PrintInfo: { Status: 4, Progress: 100 }
    }
  });
  assert.strictEqual(completed.state, 'completed');
  assert.strictEqual(completed.percentage, 100);
  assert.strictEqual(completed.remainingSeconds, 0);

  // CC1 V1.4.49 Completed (Status: 9) maps to completed 100% / 0s even if Progress: 99 and CurrentTicks < TotalTicks (e.g. 160% speed)
  const completedFast = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [0],
      PrintInfo: { Status: 9, Progress: 99, CurrentTicks: 11000, TotalTicks: 15621, PrintSpeedPct: 160 }
    }
  });
  assert.strictEqual(completedFast.state, 'completed');
  assert.strictEqual(completedFast.percentage, 100);
  assert.strictEqual(completedFast.remainingSeconds, 0);

  // Error
  const errState = parseSdcpStatusPayload({
    Status: {
      CurrentStatus: [1],
      PrintInfo: { Status: 13, ErrorNumber: 5, Progress: 55, CurrentTicks: 500, TotalTicks: 1000 }
    }
  });
  assert.strictEqual(errState.state, 'error');
  assert.strictEqual(errState.stateLabel, 'Error');
  assert.strictEqual(errState.remainingSeconds, null);

  // Attributes frame without Status returns null
  assert.strictEqual(parseSdcpStatusPayload({ Topic: 'sdcp/attributes/123', Data: { Attributes: {} } }), null);

  console.log('[PASS] parseSdcpStatusPayload handles Idle, Printing (Progress/Ticks/Layers/Status 10 & 12), Paused, Stopped (8), Completed (4 & 9), Error, and remainingSeconds');
}

// 5. Moonraker fallback payload parsing
{
  const mrPrint = parseMoonrakerStatusPayload({
    result: {
      status: {
        print_stats: { state: 'printing', filename: 'part.gcode' },
        display_status: { progress: 0.724 }
      }
    }
  });
  assert.strictEqual(mrPrint.state, 'printing');
  assert.strictEqual(mrPrint.percentage, 72);

  const mrIdle = parseMoonrakerStatusPayload({
    result: {
      status: {
        print_stats: { state: 'standby' },
        virtual_sdcard: { progress: 0.9 }
      }
    }
  });
  assert.strictEqual(mrIdle.state, 'idle');
  assert.strictEqual(mrIdle.percentage, 0);
  console.log('[PASS] parseMoonrakerStatusPayload maps Moonraker states and percentages');
}

// 6. fetchPrinterLiveStatus SDCP WebSocket handshake & Mixed Content handling
{
  class MockSdcpWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.sent = [];
      this.closed = false;
      setTimeout(() => {
        if (this.onopen) this.onopen();
      }, 5);
    }
    send(msg) {
      const frame = JSON.parse(msg);
      this.sent.push(frame);
      if (!frame.Data.MainboardID) {
        // First reply: attributes announcing MainboardID
        setTimeout(() => {
          if (this.onmessage) {
            this.onmessage({
              data: JSON.stringify({
                MainboardID: 'MB999',
                Data: { Attributes: { Name: 'Centauri Carbon' } }
              })
            });
          }
        }, 5);
      } else {
        // Second reply: status frame
        setTimeout(() => {
          if (this.onmessage) {
            this.onmessage({
              data: JSON.stringify({
                MainboardID: 'MB999',
                Data: {
                  Status: {
                    CurrentStatus: [1],
                    PrintInfo: { Status: 13, Progress: 20 }
                  }
                }
              })
            });
          }
        }, 5);
      }
    }
    close() {
      this.closed = true;
      this.readyState = 3;
    }
  }

  const sdcpRes = await fetchPrinterLiveStatus('192.168.1.50', {
    WebSocketImpl: MockSdcpWebSocket,
    timeoutMs: 500
  });
  assert.strictEqual(sdcpRes.ok, true);
  assert.strictEqual(sdcpRes.protocol, 'sdcp');
  assert.strictEqual(sdcpRes.state, 'printing');
  assert.strictEqual(sdcpRes.percentage, 20);

  class MockMixedContentWebSocket {
    constructor() {
      const err = new Error('An insecure WebSocket connection may not be initiated from a page loaded over HTTPS.');
      err.name = 'SecurityError';
      throw err;
    }
  }

  const mixedRes = await fetchPrinterLiveStatus('192.168.1.50', {
    WebSocketImpl: MockMixedContentWebSocket
  });
  assert.strictEqual(mixedRes.ok, false);
  assert.strictEqual(mixedRes.state, 'offline');
  assert.strictEqual(mixedRes.code, 'MIXED_CONTENT');
  console.log('[PASS] fetchPrinterLiveStatus executes SDCP handshake and detects HTTPS Mixed Content cleanly');
}

// 7. Storage helpers
{
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v))
  };
  saveDeviceLiveConfigs({ 'CC Abdalla': { ip: '192.168.1.77', autoPoll: true } }, mockStorage);
  const loaded = loadDeviceLiveConfigs(mockStorage);
  assert.strictEqual(loaded['CC Abdalla'].ip, '192.168.1.77');
  assert.strictEqual(loaded['CC Abdalla'].autoPoll, true);
  console.log('[PASS] Device IP configs persist and load cleanly');
}

// 8. printerCloudSync helpers: SQL, missing-table detection, bridge heartbeat, row <-> config mapping
{
  assert.ok(DEVICE_TELEMETRY_SETUP_SQL.includes('CREATE TABLE IF NOT EXISTS public.device_telemetry'));
  assert.ok(DEVICE_TELEMETRY_SETUP_SQL.includes('Admins can manage device telemetry'));
  assert.ok(DEVICE_TELEMETRY_SETUP_SQL.includes('supabase_realtime'));

  // isMissingTelemetryTableError
  assert.strictEqual(
    isMissingTelemetryTableError({
      code: 'PGRST205',
      message: "Could not find the table 'public.device_telemetry' in the schema cache"
    }),
    true
  );
  assert.strictEqual(
    isMissingTelemetryTableError({
      code: '42P01',
      message: 'relation "public.device_telemetry" does not exist'
    }),
    true
  );
  assert.strictEqual(
    isMissingTelemetryTableError({
      status: 404,
      message: 'device_telemetry not found in schema cache'
    }),
    true
  );
  assert.strictEqual(
    isMissingTelemetryTableError({
      code: '42501',
      message: 'new row violates row-level security policy for table "device_telemetry"'
    }),
    false
  );
  assert.strictEqual(isMissingTelemetryTableError({ message: 'Failed to fetch' }), false);
  assert.strictEqual(isMissingTelemetryTableError(null), false);

  // isBridgeOnline
  const baseNow = Date.parse('2026-11-28T18:00:00.000Z');
  assert.strictEqual(isBridgeOnline('2026-11-28T17:59:30.000Z', baseNow), true);
  assert.strictEqual(isBridgeOnline('2026-11-28T17:57:05.000Z', baseNow), true);
  assert.strictEqual(isBridgeOnline('2026-11-28T17:55:00.000Z', baseNow), false);
  assert.strictEqual(isBridgeOnline(null, baseNow), false);
  assert.strictEqual(isBridgeOnline('invalid-timestamp', baseNow), false);

  // rowToDeviceConfig
  assert.strictEqual(rowToDeviceConfig(null), null);

  const clearedCfg = rowToDeviceConfig({
    printer_name: 'CC Abdalla',
    ip: '',
    auto_poll: true,
    state: null,
    state_label: null,
    percentage: null,
    remaining_seconds: null,
    filename: '',
    protocol: null,
    last_error: null,
    error_code: null,
    checked_at: null,
    check_requested_at: null,
    bridge_heartbeat_at: '2026-11-28T17:59:30.000Z',
    updated_at: '2026-11-28T17:59:30.000Z'
  });
  assert.strictEqual(clearedCfg.ip, '');
  assert.strictEqual(clearedCfg.autoPoll, true);
  assert.strictEqual(clearedCfg.lastResult, null);
  assert.strictEqual(clearedCfg.bridgeHeartbeatAt, '2026-11-28T17:59:30.000Z');

  const printingCfg = rowToDeviceConfig({
    printer_name: 'CC Abdalla',
    ip: '172.25.67.35',
    auto_poll: false,
    state: 'printing',
    state_label: 'Printing',
    percentage: 79,
    remaining_seconds: 6056,
    filename: 'hand.gcode',
    protocol: 'sdcp',
    last_error: null,
    error_code: null,
    checked_at: '2026-11-28T17:58:00.000Z',
    check_requested_at: '2026-11-28T17:57:55.000Z',
    bridge_heartbeat_at: '2026-11-28T17:59:30.000Z',
    updated_at: '2026-11-28T17:58:00.000Z'
  });
  assert.strictEqual(printingCfg.ip, '172.25.67.35');
  assert.strictEqual(printingCfg.autoPoll, false);
  assert.strictEqual(printingCfg.lastResult.ok, true);
  assert.strictEqual(printingCfg.lastResult.state, 'printing');
  assert.strictEqual(printingCfg.lastResult.stateLabel, 'Printing');
  assert.strictEqual(printingCfg.lastResult.percentage, 79);
  assert.strictEqual(printingCfg.lastResult.remainingSeconds, 6056);
  assert.strictEqual(printingCfg.lastResult.filename, 'hand.gcode');
  assert.strictEqual(printingCfg.lastResult.protocol, 'sdcp');
  assert.strictEqual(printingCfg.lastResult.checkedAt, '2026-11-28T17:58:00.000Z');
  assert.strictEqual(printingCfg.lastResult.error, null);

  const offlineCfg = rowToDeviceConfig({
    printer_name: 'CC Mazen',
    ip: '172.25.67.40',
    auto_poll: true,
    state: 'offline',
    state_label: 'Offline',
    percentage: null,
    remaining_seconds: null,
    filename: '',
    protocol: null,
    last_error: 'Printer unreachable.',
    error_code: 'UNREACHABLE',
    checked_at: '2026-11-28T17:58:00.000Z'
  });
  assert.strictEqual(offlineCfg.lastResult.ok, false);
  assert.strictEqual(offlineCfg.lastResult.state, 'offline');
  assert.strictEqual(offlineCfg.lastResult.error, 'Printer unreachable.');
  assert.strictEqual(offlineCfg.lastResult.code, 'UNREACHABLE');

  // deviceConfigToRow
  const fullRow = deviceConfigToRow(
    'CC Abdalla',
    {
      ip: '172.25.67.35',
      autoPoll: true,
      lastResult: {
        ok: true,
        protocol: 'sdcp',
        state: 'printing',
        stateLabel: 'Printing',
        percentage: 82.4,
        remainingSeconds: 4100.2,
        filename: 'part.gcode',
        checkedAt: '2026-11-28T17:59:00.000Z',
        error: null,
        code: null
      }
    },
    {
      check_requested_at: '2026-11-28T17:58:58.000Z',
      bridge_heartbeat_at: '2026-11-28T17:59:01.000Z'
    }
  );
  assert.strictEqual(fullRow.printer_name, 'CC Abdalla');
  assert.strictEqual(fullRow.ip, '172.25.67.35');
  assert.strictEqual(fullRow.auto_poll, true);
  assert.strictEqual(fullRow.state, 'printing');
  assert.strictEqual(fullRow.state_label, 'Printing');
  assert.strictEqual(fullRow.percentage, 82);
  assert.strictEqual(fullRow.remaining_seconds, 4100);
  assert.strictEqual(fullRow.filename, 'part.gcode');
  assert.strictEqual(fullRow.protocol, 'sdcp');
  assert.strictEqual(fullRow.last_error, null);
  assert.strictEqual(fullRow.error_code, null);
  assert.strictEqual(fullRow.checked_at, '2026-11-28T17:59:00.000Z');
  assert.strictEqual(fullRow.check_requested_at, '2026-11-28T17:58:58.000Z');
  assert.strictEqual(fullRow.bridge_heartbeat_at, '2026-11-28T17:59:01.000Z');
  assert.ok(typeof fullRow.updated_at === 'string' && fullRow.updated_at.length > 0);

  // Partial request row must not wipe existing telemetry fields
  const requestOnlyRow = deviceConfigToRow(
    'CC Abdalla',
    { ip: '172.25.67.35', autoPoll: false },
    { check_requested_at: '2026-11-28T18:00:00.000Z' }
  );
  assert.strictEqual(requestOnlyRow.auto_poll, false);
  assert.strictEqual(requestOnlyRow.check_requested_at, '2026-11-28T18:00:00.000Z');
  assert.strictEqual('state' in requestOnlyRow, false);
  assert.strictEqual('percentage' in requestOnlyRow, false);

  // Cloud wrapper resilience (never throws)
  const noClientFetch = await fetchCloudDeviceTelemetry(null);
  assert.strictEqual(noClientFetch.ok, false);
  assert.strictEqual(noClientFetch.setupNeeded, false);
  assert.deepStrictEqual(noClientFetch.data, []);

  const missingTableSupabase = {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: null,
          error: { code: 'PGRST205', message: "Could not find the table 'public.device_telemetry' in the schema cache" }
        })
      }),
      upsert: () => ({
        select: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { code: 'PGRST205', message: "Could not find the table 'public.device_telemetry' in the schema cache" }
          })
        })
      })
    })
  };
  const missingFetch = await fetchCloudDeviceTelemetry(missingTableSupabase);
  assert.strictEqual(missingFetch.ok, false);
  assert.strictEqual(missingFetch.setupNeeded, true);

  const missingUpsert = await upsertCloudDeviceTelemetry(missingTableSupabase, { printer_name: 'CC Abdalla', ip: '1.2.3.4' });
  assert.strictEqual(missingUpsert.ok, false);
  assert.strictEqual(missingUpsert.setupNeeded, true);

  let clearedPayload = null;
  const okClearSupabase = {
    from: () => ({
      upsert: (payload) => {
        clearedPayload = payload;
        return {
          select: () => ({
            maybeSingle: async () => ({ data: payload, error: null })
          })
        };
      }
    })
  };
  const clearRes = await clearCloudDeviceTelemetry(okClearSupabase, 'CC Abdalla');
  assert.strictEqual(clearRes.ok, true);
  assert.strictEqual(clearedPayload.printer_name, 'CC Abdalla');
  assert.strictEqual(clearedPayload.ip, '');
  assert.strictEqual(clearedPayload.state, null);
  assert.strictEqual(clearedPayload.percentage, null);

  const noopUnsub = subscribeCloudDeviceTelemetry(null, () => {});
  assert.strictEqual(typeof noopUnsub, 'function');
  noopUnsub();

  console.log('[PASS] printerCloudSync helpers handle mapping, missing-table errors, heartbeats, and safe cloud calls');
}

console.log('\nAll Printer Live Status tests passed!');
