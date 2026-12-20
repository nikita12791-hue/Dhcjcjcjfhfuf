export type MpPlayerMode = 'foot' | 'car' | 'funicular' | 'heli' | 'plane' | 'ship';

export interface MpPlayer {
  id: string;
  name: string;
  outfit: string;
  carPaintId: string;
  carModel: string;
  mode: MpPlayerMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  dancing?: boolean;
  snowballScore: number;
  hitsReceived: number;
}

export type DroneShowShape = 'idle' | 'heart' | 'trident' | 'tree' | 'kyiv';

export interface MpGraffitiEntry {
  id: string;
  byName: string;
  x: number;
  y: number;
  z: number;
  normalX: number;
  normalZ: number;
  color: string;
  text: string;
  ts: number;
}

export interface MpChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  ts: number;
}

export interface MpSnowballEvent {
  id: string;
  ownerId: string;
  ownerName: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface MpSnapshot {
  connected: boolean;
  connecting: boolean;
  roomId: string;
  selfId: string | null;
  playerName: string;
  players: MpPlayer[];
  chat: MpChatMessage[];
  lastNotice: string | null;
}

type Listener = (snap: MpSnapshot) => void;
type SnowballListener = (ev: MpSnowballEvent) => void;
type FireworkListener = (byName: string, x: number, z: number) => void;
type DroneListener = (byName: string, shape: DroneShowShape) => void;
type GraffitiListener = (entry: MpGraffitiEntry) => void;

export class KyivMultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private listeners = new Set<Listener>();
  private snowballListeners = new Set<SnowballListener>();
  private fireworkListeners = new Set<FireworkListener>();
  private droneListeners = new Set<DroneListener>();
  private graffitiListeners = new Set<GraffitiListener>();
  private snap: MpSnapshot;

  constructor() {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const initialRoom = (params?.get('room') || 'KYIV-1').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'KYIV-1';
    const savedName =
      (typeof localStorage !== 'undefined' && localStorage.getItem('kyiv_mp_name')) ||
      `Никита-${Math.floor(10 + Math.random() * 89)}`;
    this.snap = {
      connected: false,
      connecting: false,
      roomId: initialRoom,
      selfId: null,
      playerName: savedName,
      players: [],
      chat: [],
      lastNotice: null,
    };
  }

  public getSnapshot(): MpSnapshot {
    return this.snap;
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  public onSnowball(fn: SnowballListener): () => void {
    this.snowballListeners.add(fn);
    return () => this.snowballListeners.delete(fn);
  }

  public onFirework(fn: FireworkListener): () => void {
    this.fireworkListeners.add(fn);
    return () => this.fireworkListeners.delete(fn);
  }

  public onDroneShow(fn: DroneListener): () => void {
    this.droneListeners.add(fn);
    return () => this.droneListeners.delete(fn);
  }

  public onGraffiti(fn: GraffitiListener): () => void {
    this.graffitiListeners.add(fn);
    return () => this.graffitiListeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn({ ...this.snap, players: [...this.snap.players], chat: [...this.snap.chat] });
  }

  public connect(roomId?: string, name?: string) {
    if (typeof window === 'undefined') return;
    if (roomId) {
      this.snap.roomId = roomId.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16) || 'KYIV-1';
    }
    if (name && name.trim()) {
      this.snap.playerName = name.trim().slice(0, 18);
      try {
        localStorage.setItem('kyiv_mp_name', this.snap.playerName);
      } catch {
        // ignore storage failure
      }
    }
    this.intentionalClose = false;
    this.cleanupSocket();

    this.snap.connecting = true;
    this.snap.lastNotice = null;
    this.emit();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomId: this.snap.roomId,
          name: this.snap.playerName,
        }),
      );
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = String(msg.type || '');
      if (type === 'room:init') {
        this.snap.connected = true;
        this.snap.connecting = false;
        this.snap.selfId = String(msg.selfId || '');
        this.snap.roomId = String(msg.roomId || this.snap.roomId);
        this.snap.players = Array.isArray(msg.players) ? (msg.players as MpPlayer[]) : [];
        this.snap.chat = Array.isArray(msg.chat) ? (msg.chat as MpChatMessage[]) : [];
        if (Array.isArray(msg.graffiti)) {
          for (const g of msg.graffiti as MpGraffitiEntry[]) {
            for (const fn of this.graffitiListeners) fn(g);
          }
        }
        if (typeof msg.droneShape === 'string' && msg.droneShape !== 'idle') {
          for (const fn of this.droneListeners) fn('Комната', msg.droneShape as DroneShowShape);
        }
        this.snap.lastNotice = `Подключено к комнате ${this.snap.roomId}`;
        this.emit();
      } else if (type === 'player:join') {
        const p = msg.player as MpPlayer;
        if (p && !this.snap.players.some((x) => x.id === p.id)) {
          this.snap.players = [...this.snap.players, p];
          this.snap.lastNotice = `${p.name} зашёл в Киев!`;
          this.emit();
        }
      } else if (type === 'player:update') {
        const p = msg.player as MpPlayer;
        if (p) {
          const idx = this.snap.players.findIndex((x) => x.id === p.id);
          if (idx >= 0) {
            const copy = [...this.snap.players];
            copy[idx] = p;
            this.snap.players = copy;
          } else {
            this.snap.players = [...this.snap.players, p];
          }
          this.emit();
        }
      } else if (type === 'player:leave') {
        const id = String(msg.id || '');
        const leaving = this.snap.players.find((x) => x.id === id);
        if (leaving) {
          this.snap.players = this.snap.players.filter((x) => x.id !== id);
          this.snap.lastNotice = `${leaving.name} вышел из комнаты`;
          this.emit();
        }
      } else if (type === 'snowball:spawn') {
        const sb: MpSnowballEvent = {
          id: String(msg.id || ''),
          ownerId: String(msg.ownerId || ''),
          ownerName: String(msg.ownerName || ''),
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          vx: Number(msg.vx) || 0,
          vy: Number(msg.vy) || 0,
          vz: Number(msg.vz) || 0,
        };
        for (const fn of this.snowballListeners) fn(sb);
      } else if (type === 'snowball:scored') {
        const tId = String(msg.throwerId || '');
        const rId = String(msg.targetId || '');
        this.snap.players = this.snap.players.map((p) => {
          if (p.id === tId) return { ...p, snowballScore: Number(msg.throwerScore) || p.snowballScore };
          if (p.id === rId) return { ...p, hitsReceived: Number(msg.targetHits) || p.hitsReceived };
          return p;
        });
        this.snap.lastNotice = `❄️ ${String(msg.throwerName)} попал снежком в ${String(msg.targetName)}!`;
        this.emit();
      } else if (type === 'chat:message') {
        const entry = msg.message as MpChatMessage;
        if (entry && !this.snap.chat.some((c) => c.id === entry.id)) {
          this.snap.chat = [...this.snap.chat.slice(-39), entry];
          this.emit();
        }
      } else if (type === 'event:firework') {
        const byName = String(msg.byName || 'Друг');
        this.snap.lastNotice = `🎆 ${byName} запустил салют над Днепром!`;
        this.emit();
        for (const fn of this.fireworkListeners) fn(byName, Number(msg.x) || 88, Number(msg.z) || 0);
      } else if (type === 'event:drone_show') {
        const byName = String(msg.byName || 'Друг');
        const shape = (['idle', 'heart', 'trident', 'tree', 'kyiv'].includes(String(msg.shape))
          ? String(msg.shape)
          : 'heart') as DroneShowShape;
        this.snap.lastNotice = `🛸 ${byName} запустил дрон-шоу: ${shape.toUpperCase()}`;
        this.emit();
        for (const fn of this.droneListeners) fn(byName, shape);
      } else if (type === 'graffiti:added') {
        const g = msg.graffiti as MpGraffitiEntry;
        if (g) {
          this.snap.lastNotice = `🎨 ${g.byName} нарисовал граффити «${g.text}»`;
          this.emit();
          for (const fn of this.graffitiListeners) fn(g);
        }
      }
    };

    ws.onclose = () => {
      this.snap.connected = false;
      this.snap.connecting = false;
      this.emit();
      if (!this.intentionalClose) {
        if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.connect(), 3500);
      }
    };

    ws.onerror = () => {
      this.snap.connecting = false;
      this.emit();
    };
  }

  public disconnect() {
    this.intentionalClose = true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave' }));
    }
    this.cleanupSocket();
    this.snap.connected = false;
    this.snap.connecting = false;
    this.snap.players = [];
    this.snap.selfId = null;
    this.emit();
  }

  private cleanupSocket() {
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  public sendState(payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    mode: MpPlayerMode;
    outfit: string;
    carPaintId: string;
    carModel: string;
    dancing?: boolean;
  }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'state', ...payload }));
  }

  public sendSnowball(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return false;
    this.ws.send(JSON.stringify({ type: 'snowball:throw', x, y, z, vx, vy, vz }));
    return true;
  }

  public sendSnowballHit(targetId: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'snowball:hit', targetId }));
  }

  public sendChat(text: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'chat', text }));
  }

  public triggerFirework(x = 88, z = 0) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'event:firework', x, z }));
  }

  public triggerDroneShow(shape: DroneShowShape) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'event:drone_show', shape }));
  }

  public addGraffiti(entry: {
    x: number;
    y: number;
    z: number;
    normalX: number;
    normalZ: number;
    color: string;
    text: string;
  }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.snap.connected) return;
    this.ws.send(JSON.stringify({ type: 'graffiti:add', ...entry }));
  }
}

export const mpClient = new KyivMultiplayerClient();
