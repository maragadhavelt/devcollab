/**
 * Live data hook — single WebSocket connection to the backend.
 *
 * Resilience (Phase 7):
 *   • Exponential backoff reconnect (1s → 2s → 4s → … capped at 10s).
 *   • On every reconnect, the server sends a fresh full snapshot — we
 *     reset our store to that snapshot rather than assuming delta continuity.
 *   • Connection state is surfaced so the UI can show a visible
 *     "Reconnecting…" indicator instead of a silent freeze.
 */
import { useEffect, useReducer, useRef } from 'react';
import type {
  AgentDecision,
  ClientMessage,
  ConnectionState,
  Drone,
  Mission,
  ServerMessage,
  SnapshotMessage,
  Zone,
} from '@kisandrone/shared';
import { MADURAI_BOUNDS, WS_PATH } from '@kisandrone/shared';

interface LiveState {
  connection: ConnectionState;
  drones: Record<string, Drone>;
  missions: Record<string, Mission>;
  zones: Record<string, Zone>;
  decisions: AgentDecision[]; // newest first
  bounds: typeof MADURAI_BOUNDS;
  serverTime: number;
}

type Action =
  | { type: 'connection'; state: ConnectionState }
  | { type: 'snapshot'; msg: SnapshotMessage }
  | { type: 'drone_update'; drone: Drone }
  | { type: 'mission_update'; mission: Mission }
  | { type: 'zone_update'; zone: Zone }
  | { type: 'agent_decision'; decision: AgentDecision }
  | { type: 'heartbeat'; serverTime: number };

const initialState: LiveState = {
  connection: 'connecting',
  drones: {},
  missions: {},
  zones: {},
  decisions: [],
  bounds: MADURAI_BOUNDS,
  serverTime: 0,
};

const MAX_DECISIONS = 50;

function reducer(state: LiveState, action: Action): LiveState {
  switch (action.type) {
    case 'connection':
      return { ...state, connection: action.state };
    case 'snapshot':
      return {
        ...state,
        drones: Object.fromEntries(action.msg.drones.map((d) => [d.id, d])),
        missions: Object.fromEntries(action.msg.missions.map((m) => [m.id, m])),
        zones: Object.fromEntries(action.msg.zones.map((z) => [z.id, z])),
        decisions: action.msg.recentDecisions,
        bounds: action.msg.bounds,
        serverTime: action.msg.serverTime,
        connection: 'connected',
      };
    case 'drone_update':
      return {
        ...state,
        drones: { ...state.drones, [action.drone.id]: action.drone },
      };
    case 'mission_update':
      return {
        ...state,
        missions: { ...state.missions, [action.mission.id]: action.mission },
      };
    case 'zone_update':
      return {
        ...state,
        zones: { ...state.zones, [action.zone.id]: action.zone },
      };
    case 'agent_decision':
      return {
        ...state,
        decisions: [action.decision, ...state.decisions].slice(0, MAX_DECISIONS),
      };
    case 'heartbeat':
      return { ...state, serverTime: action.serverTime };
    default:
      return state;
  }
}

/** Resolve the WebSocket URL for the current environment. */
function resolveWsUrl(): string {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (base) {
    // Production: e.g. https://kisandrone.onrender.com → wss://…/ws/live
    return base.replace(/^http/, 'ws').replace(/\/$/, '') + WS_PATH;
  }
  if (typeof window !== 'undefined') {
    // Dev: relative URL → Vite proxy forwards to localhost:4000.
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${WS_PATH}`;
  }
  return `ws://localhost:4000${WS_PATH}`;
}

export interface LiveApi {
  state: LiveState;
  send: (msg: ClientMessage) => void;
}

export function useLiveData(): LiveApi {
  const [state, dispatch] = useReducer(reducer, initialState);
  const wsRef = useRef<WebSocket | null>(null);
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<number | null>(null);

  useEffect(() => {
    let closedByUser = false;

    const connect = () => {
      const ws = new WebSocket(resolveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        backoffRef.current = 1000;
        // Server auto-sends snapshot on connect; no action needed.
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as ServerMessage | ServerMessage[];
          const messages = Array.isArray(data) ? data : [data];
          for (const msg of messages) {
            switch (msg.type) {
              case 'snapshot':
                dispatch({ type: 'snapshot', msg });
                break;
              case 'drone_update':
                dispatch({ type: 'drone_update', drone: msg.drone });
                break;
              case 'mission_update':
                dispatch({ type: 'mission_update', mission: msg.mission });
                break;
              case 'zone_update':
                dispatch({ type: 'zone_update', zone: msg.zone });
                break;
              case 'agent_decision':
                dispatch({ type: 'agent_decision', decision: msg.decision });
                break;
              case 'heartbeat':
                dispatch({ type: 'heartbeat', serverTime: msg.serverTime });
                break;
            }
          }
        } catch (e) {
          console.error('[ws] parse error', e);
        }
      };

      ws.onclose = () => {
        wsRef.current = null;
        if (closedByUser) return;
        dispatch({ type: 'connection', state: 'reconnecting' });
        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, 10_000);
        reconnectTimer.current = window.setTimeout(connect, delay);
      };

      ws.onerror = (e) => {
        console.error('[ws] error', e);
        ws.close();
      };
    };

    dispatch({ type: 'connection', state: 'connecting' });
    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer.current) window.clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, []);

  const send = (msg: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  return { state, send };
}
