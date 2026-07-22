/**
 * WebSocket connection manager + broadcaster.
 *
 * Tracks connected clients and provides `broadcast()` / `send()`. Every
 * connection is sent a fresh snapshot on connect (no delta continuity
 * assumption — required by the protocol).
 */
import type { RawData, WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import type {
  ClientMessage,
  ServerMessage,
  SnapshotMessage,
} from '@kisandrone/shared';
import { MADURAI_BOUNDS, WS_PATH } from '@kisandrone/shared';
import { snapshot } from './store.js';

export interface ClientMeta {
  id: string;
  alive: boolean;
}

export class Broadcaster {
  private clients = new Map<WebSocket, ClientMeta>();
  private nextClientId = 1;

  constructor(
    private wss: WebSocketServer,
    private onClientMessage: (msg: ClientMessage) => void,
  ) {
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req.url ?? ''));
  }

  private handleConnection(ws: WebSocket, url: string): void {
    if (!url.startsWith(WS_PATH)) {
      ws.close(1008, 'unknown path');
      return;
    }
    const id = `client-${this.nextClientId++}`;
    this.clients.set(ws, { id, alive: true });
    console.log(`[ws] ${id} connected (${this.clients.size} total)`);

    // Always send a fresh full snapshot on connect — no delta continuity.
    ws.send(JSON.stringify(this.buildSnapshot()));

    ws.on('message', (raw) => this.handleMessage(ws, raw));
    ws.on('pong', () => {
      const meta = this.clients.get(ws);
      if (meta) meta.alive = true;
    });
    ws.on('close', () => {
      this.clients.delete(ws);
      console.log(`[ws] ${id} disconnected (${this.clients.size} total)`);
    });
    ws.on('error', (err) => {
      console.error(`[ws] ${id} error`, err);
      this.clients.delete(ws);
    });
  }

  private handleMessage(_ws: WebSocket, raw: RawData): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      console.warn('[ws] invalid JSON from client');
      return;
    }
    try {
      this.onClientMessage(msg);
    } catch (e) {
      console.error('[ws] handler error', e);
    }
  }

  private buildSnapshot(): SnapshotMessage {
    const s = snapshot();
    return {
      type: 'snapshot',
      drones: s.drones,
      zones: s.zones,
      missions: s.missions,
      recentDecisions: s.recentDecisions,
      bounds: { ...MADURAI_BOUNDS },
      serverTime: Date.now(),
    };
  }

  /** Broadcast a single message to all connected clients. */
  broadcastOne(msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ws of this.clients.keys()) {
      this.safeSend(ws, payload);
    }
  }

  /** Broadcast multiple messages (batched per-client) — one JSON.parse cost. */
  broadcast(msgs: ServerMessage[]): void {
    if (msgs.length === 0) return;
    const payload = JSON.stringify(msgs);
    for (const ws of this.clients.keys()) {
      this.safeSend(ws, payload);
    }
  }

  /**
   * Heartbeat ping sweep — call on an interval. Any client that didn't pong
   * since the last sweep is considered dead and terminated.
   */
  sweep(): void {
    for (const [ws, meta] of this.clients) {
      if (!meta.alive) {
        ws.terminate();
        this.clients.delete(ws);
        continue;
      }
      meta.alive = false;
      try {
        ws.ping();
      } catch {
        this.clients.delete(ws);
      }
    }
  }

  private safeSend(ws: WebSocket, payload: string): void {
    if (ws.readyState !== ws.OPEN) return;
    ws.send(payload, (err) => {
      if (err) console.error('[ws] send failed', err);
    });
  }

  get clientCount(): number {
    return this.clients.size;
  }
}
