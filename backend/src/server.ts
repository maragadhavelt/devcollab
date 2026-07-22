/**
 * KisanDrone backend — Express REST + ws WebSocket on a single HTTP port.
 *
 * Boot order:
 *   1. Open DB (schema + idempotent seed run here — P0 fix #1).
 *   2. Hydrate in-memory world state from DB.
 *   3. Build Express app with REST endpoints + /healthz.
 *   4. Attach WebSocket server on the same HTTP server at /ws/live.
 *   5. Start the simulation tick loop.
 *   6. Install process-level guards (P2 fix #13).
 *   7. Start listening.
 */
import cors from 'cors';
import express from 'express';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import type { AddZoneMessage, ClientMessage } from '@kisandrone/shared';
import { MADURAI_BOUNDS, REST_ENDPOINTS, WS_PATH } from '@kisandrone/shared';
import { openDatabase } from './db/index.js';
import { addZone, getZones, hydrateFromDb, snapshot } from './state/store.js';
import { Broadcaster } from './state/broadcaster.js';
import { requestTestConflict, startTickLoop } from './state/tick.js';

const PORT = Number(process.env.PORT ?? 4000);
const DB_PATH = process.env.DB_PATH ?? './kisandrone.sqlite';

function bootstrap(): void {
  // 1. DB + idempotent seed.
  const db = openDatabase(DB_PATH);
  console.log(`[boot] database ready at ${DB_PATH}`);

  // 2. Hydrate in-memory state from DB.
  hydrateFromDb();

  // 3. Express app.
  const app = express();
  app.use(cors());
  app.use(express.json());

  // REST read endpoints.
  app.get(REST_ENDPOINTS.drones, (_req, res) => res.json(snapshot().drones));
  app.get(REST_ENDPOINTS.zones, (_req, res) => res.json(getZones()));
  app.get(REST_ENDPOINTS.missions, (_req, res) => res.json(snapshot().missions));
  app.get(REST_ENDPOINTS.agentLog, (req, res) => {
    const limitRaw = typeof req.query.limit === 'string' ? req.query.limit : '50';
    const limit = Math.min(200, Math.max(1, Number(limitRaw) || 50));
    res.json(snapshot().recentDecisions.slice(0, limit));
  });

  // Healthcheck / keep-alive ping target.
  app.get(REST_ENDPOINTS.healthz, (_req, res) => {
    res.json({
      status: 'ok',
      uptime_s: Math.round(process.uptime()),
      ts: Date.now(),
      bounds: MADURAI_BOUNDS,
    });
  });

  // 4. HTTP server + WebSocket on the same port.
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith(WS_PATH)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  const broadcaster = new Broadcaster(wss, handleClientMessage);

  // 5. Tick loop.
  const tickHandle = startTickLoop(broadcaster);
  const heartbeatHandle = setInterval(() => broadcaster.sweep(), 30_000);

  // 6. Process guards — never die on an unhandled promise.
  process.on('uncaughtException', (err) => {
    console.error('[guard] uncaughtException', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[guard] unhandledRejection', reason);
  });
  process.on('SIGTERM', () => {
    console.log('[boot] SIGTERM — shutting down');
    clearInterval(tickHandle);
    clearInterval(heartbeatHandle);
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });

  // 7. Listen.
  server.listen(PORT, () => {
    console.log(`[boot] KisanDrone backend listening on :${PORT}`);
    console.log(`[boot] REST:  http://localhost:${PORT}${REST_ENDPOINTS.drones}`);
    console.log(`[boot] WS:    ws://localhost:${PORT}${WS_PATH}`);
  });
}

function handleClientMessage(msg: ClientMessage): void {
  switch (msg.type) {
    case 'request_snapshot':
      // Snapshots are auto-sent on connect; this is a no-op for now.
      break;
    case 'trigger_test_conflict':
      requestTestConflict();
      break;
    case 'add_zone': {
      const addMsg = msg as AddZoneMessage;
      if (addMsg.coordinates.length < 3) {
        console.warn('[client] add_zone rejected — need ≥3 points');
        return;
      }
      const closed =
        addMsg.coordinates[0].lat === addMsg.coordinates.at(-1)!.lat &&
        addMsg.coordinates[0].lng === addMsg.coordinates.at(-1)!.lng
          ? addMsg.coordinates
          : [...addMsg.coordinates, addMsg.coordinates[0]];
      addZone({
        id: `zone-runtime-${Date.now()}`,
        name: addMsg.name || 'Operator-drawn zone',
        nameTa: 'ஆபரேட்டர் வரைந்த பகுதி',
        type: 'no_fly',
        polygon: { coordinates: closed },
        active: true,
      });
      break;
    }
    default: {
      const _exhaustive: never = msg;
      console.warn('[client] unhandled message', _exhaustive);
    }
  }
}

bootstrap();
