import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client (Interactions API)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const app = express();
app.use(express.json({ limit: '64kb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

// Smart Nastya live AI dialogue endpoint (Gemini Interactions API)
interface NastyaChatHistoryItem {
  from: 'nikita' | 'nastya';
  text: string;
}

interface NastyaChatRequestBody {
  message?: string;
  history?: NastyaChatHistoryItem[];
  context?: {
    zoneName?: string;
    timeOfDay?: string;
    weatherMode?: string;
    affection?: number;
    gift?: string | null;
    memories?: string[];
    activeEvent?: string | null;
    roomPlayersCount?: number;
  };
}

const TIME_LABELS: Record<string, string> = {
  morning: 'раннее зимнее утро',
  day: 'ясный морозный день',
  dusk: 'романтичный золотисто-розовый закат над Днепром',
  night: 'волшебная зимняя ночь с огнями города',
};

const WEATHER_LABELS: Record<string, string> = {
  calm: 'спокойная ясная погода',
  snowfall: 'лёгкий пушистый снегопад',
  blizzard: 'настоящая зимняя метель',
  aurora: 'над Киевом сияет северное сияние',
};

app.post('/api/nastya-chat', async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Ключ GEMINI_API_KEY не настроен. Добавьте его в Settings > Secrets, чтобы общаться с Настей.',
    });
    return;
  }

  const body = (req.body || {}) as NastyaChatRequestBody;
  const userMessage = typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '';
  if (!userMessage) {
    res.status(400).json({ error: 'Пустое сообщение.' });
    return;
  }

  const ctx = body.context || {};
  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (m): m is NastyaChatHistoryItem =>
            m && (m.from === 'nikita' || m.from === 'nastya') && typeof m.text === 'string',
        )
        .slice(-14)
    : [];

  const memories = Array.isArray(ctx.memories)
    ? ctx.memories.filter((m): m is string => typeof m === 'string').slice(-12)
    : [];

  const timeDesc = TIME_LABELS[ctx.timeOfDay || 'dusk'] || 'зимний вечер';
  const weatherDesc = WEATHER_LABELS[ctx.weatherMode || 'snowfall'] || 'снег';
  const affection = Number.isFinite(ctx.affection) ? Math.round(Number(ctx.affection)) : 75;

  const systemInstruction = [
    'Ты — Настя, любимая девушка Никиты из Киева в интерактивной 3D-игре «Зимний Киев: Почтовая площадь».',
    'Говори живо, тепло, с лёгким юмором и романтикой на естественном русском языке (иногда можешь вставлять тёплые киевские словечки вроде «Поділ», «Хрещатик», «Андріївський»).',
    'Отвечай коротко (1–3 предложения), как в реальном чате или во время прогулки — без списков, без markdown, без упоминания ИИ, моделей или игры как программы.',
    `Контекст прямо сейчас: вы находитесь в месте «${String(ctx.zoneName || 'Почтовая площадь').slice(0, 100)}».`,
    `Время суток: ${timeDesc}. Погода: ${weatherDesc}.`,
    `Уровень симпатии и тепла между вами: ${affection}%.`,
    ctx.gift ? `Последний подарок от Никиты: ${String(ctx.gift).slice(0, 50)}.` : '',
    ctx.activeEvent ? `Прямо сейчас в городе событие: ${String(ctx.activeEvent).slice(0, 80)}.` : '',
    ctx.roomPlayersCount && ctx.roomPlayersCount > 1
      ? `С вами на карте сейчас друзья онлайн (${ctx.roomPlayersCount} чел.).`
      : '',
    memories.length > 0
      ? `Твои воспоминания о прошлых свиданиях и моментах с Никитой: ${memories.join(' | ')}. Иногда мягко ссылайся на них, если уместно.`
      : 'Вы только начинаете записывать свои зимние воспоминания в Киеве.',
    'Верни строго JSON с полями: reply (твой ответ), mood (одно из: happy, romantic, playful, cozy, excited), memory (короткая заметка 4–8 слов о новом важном моменте или обещании из диалога, либо пустая строка "").',
  ]
    .filter(Boolean)
    .join('\n');

  const inputSteps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const h of history) {
    const clean = h.text.trim().slice(0, 400);
    if (!clean) continue;
    if (h.from === 'nikita') {
      inputSteps.push({ type: 'user_input', content: [{ type: 'text', text: clean }] });
    } else {
      inputSteps.push({ type: 'model_output', content: [{ type: 'text', text: clean }] });
    }
  }
  inputSteps.push({ type: 'user_input', content: [{ type: 'text', text: userMessage }] });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputSteps,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            mood: {
              type: 'string',
              enum: ['happy', 'romantic', 'playful', 'cozy', 'excited'],
            },
            memory: { type: 'string' },
          },
          required: ['reply', 'mood', 'memory'],
        },
      },
      store: false,
    });

    const raw = (interaction.output_text || '').trim();
    let reply = raw;
    let mood = 'romantic';
    let memory = '';
    try {
      const parsed = JSON.parse(raw) as { reply?: string; mood?: string; memory?: string };
      if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
        reply = parsed.reply.trim();
      }
      if (typeof parsed.mood === 'string') {
        mood = parsed.mood;
      }
      if (typeof parsed.memory === 'string') {
        memory = parsed.memory.trim().slice(0, 100);
      }
    } catch {
      // Keep plain reply if response wasn't valid JSON
    }

    if (!reply) {
      res.status(502).json({ error: 'Настя задумалась и не успела ответить. Попробуй ещё раз.' });
      return;
    }

    res.json({ reply, mood, memory });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[nastya-chat] Gemini error:', message);
    if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
      res.status(429).json({
        error: 'Превышен лимит запросов к Gemini API. Подожди немного или проверь тариф в Settings > Secrets.',
      });
      return;
    }
    if (message.includes('403') || message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
      res.status(403).json({
        error: 'Проверь GEMINI_API_KEY в Settings > Secrets.',
      });
      return;
    }
    res.status(502).json({
      error: 'Не удалось связаться с сервером диалога Насти. Попробуй снова.',
    });
  }
});

// HTTP Server + WebSocket Multiplayer Server on the same port 3000
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

type PlayerMode = 'foot' | 'car' | 'funicular' | 'heli' | 'plane' | 'ship';

interface RoomPlayer {
  id: string;
  name: string;
  outfit: string;
  carPaintId: string;
  carModel: string;
  mode: PlayerMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  dancing: boolean;
  snowballScore: number;
  hitsReceived: number;
  lastSeen: number;
  ws: WebSocket;
}

interface RoomGraffiti {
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

interface RoomChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  ts: number;
}

interface RoomState {
  id: string;
  players: Map<string, RoomPlayer>;
  chat: RoomChatMessage[];
  graffiti: RoomGraffiti[];
  droneShape: string;
  lastSnowballSeq: number;
}

const rooms = new Map<string, RoomState>();

function sanitizeRoomId(raw: unknown): string {
  const s = String(raw || 'KYIV-1')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16);
  return s.length >= 2 ? s : 'KYIV-1';
}

function sanitizeName(raw: unknown): string {
  const s = String(raw || 'Киевлянин')
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, 18);
  return s || 'Киевлянин';
}

function serializePlayer(p: RoomPlayer) {
  return {
    id: p.id,
    name: p.name,
    outfit: p.outfit,
    carPaintId: p.carPaintId,
    carModel: p.carModel,
    mode: p.mode,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    dancing: p.dancing,
    snowballScore: p.snowballScore,
    hitsReceived: p.hitsReceived,
  };
}

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = { id: roomId, players: new Map(), chat: [], graffiti: [], droneShape: 'idle', lastSnowballSeq: 0 };
    rooms.set(roomId, room);
  }
  return room;
}

function broadcast(room: RoomState, payload: unknown, exceptId?: string) {
  const data = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (exceptId && player.id === exceptId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(data);
    }
  }
}

function clampCoord(n: unknown, fallback = 0): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(-1400, Math.min(1400, v));
}

wss.on('connection', (ws) => {
  const playerId = crypto.randomUUID().slice(0, 12);
  let activeRoom: RoomState | null = null;
  let activePlayer: RoomPlayer | null = null;

  ws.on('message', (rawBuf) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || '');

    if (type === 'join') {
      const roomId = sanitizeRoomId(msg.roomId);
      // Leave previous room if switching
      if (activeRoom && activePlayer) {
        activeRoom.players.delete(activePlayer.id);
        broadcast(activeRoom, { type: 'player:leave', id: activePlayer.id });
        if (activeRoom.players.size === 0) rooms.delete(activeRoom.id);
      }

      const room = getOrCreateRoom(roomId);
      const player: RoomPlayer = {
        id: playerId,
        name: sanitizeName(msg.name),
        outfit: String(msg.outfit || 'navy').slice(0, 24),
        carPaintId: String(msg.carPaintId || 'navy').slice(0, 20),
        carModel: String(msg.carModel || 'sedan').slice(0, 16),
        mode: (['foot', 'car', 'funicular', 'heli', 'plane', 'ship'].includes(String(msg.mode))
          ? String(msg.mode)
          : 'foot') as PlayerMode,
        x: clampCoord(msg.x, 14),
        y: clampCoord(msg.y, 0),
        z: clampCoord(msg.z, 2),
        yaw: Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : 0,
        dancing: Boolean(msg.dancing),
        snowballScore: 0,
        hitsReceived: 0,
        lastSeen: Date.now(),
        ws,
      };
      room.players.set(playerId, player);
      activeRoom = room;
      activePlayer = player;

      // Initial room sync
      ws.send(
        JSON.stringify({
          type: 'room:init',
          selfId: playerId,
          roomId,
          players: Array.from(room.players.values()).map(serializePlayer),
          chat: room.chat.slice(-20),
          graffiti: room.graffiti.slice(-30),
          droneShape: room.droneShape,
        }),
      );

      // Broadcast join to others
      broadcast(room, { type: 'player:join', player: serializePlayer(player) }, playerId);
      return;
    }

    if (!activeRoom || !activePlayer) return;
    activePlayer.lastSeen = Date.now();

    if (type === 'state') {
      activePlayer.x = clampCoord(msg.x, activePlayer.x);
      activePlayer.y = clampCoord(msg.y, activePlayer.y);
      activePlayer.z = clampCoord(msg.z, activePlayer.z);
      if (Number.isFinite(Number(msg.yaw))) activePlayer.yaw = Number(msg.yaw);
      if (typeof msg.dancing === 'boolean') activePlayer.dancing = msg.dancing;
      if (typeof msg.outfit === 'string') activePlayer.outfit = msg.outfit.slice(0, 24);
      if (typeof msg.carPaintId === 'string') activePlayer.carPaintId = msg.carPaintId.slice(0, 20);
      if (typeof msg.carModel === 'string') activePlayer.carModel = msg.carModel.slice(0, 16);
      if (['foot', 'car', 'funicular', 'heli', 'plane', 'ship'].includes(String(msg.mode))) {
        activePlayer.mode = String(msg.mode) as PlayerMode;
      }
      broadcast(activeRoom, { type: 'player:update', player: serializePlayer(activePlayer) }, activePlayer.id);
      return;
    }

    if (type === 'snowball:throw') {
      activeRoom.lastSnowballSeq += 1;
      const sbId = `${activeRoom.id}-${activeRoom.lastSnowballSeq}`;
      const origin = {
        x: clampCoord(msg.x, activePlayer.x),
        y: clampCoord(msg.y, activePlayer.y + 1.4),
        z: clampCoord(msg.z, activePlayer.z),
      };
      const vx = Math.max(-45, Math.min(45, Number(msg.vx) || 0));
      const vy = Math.max(-20, Math.min(35, Number(msg.vy) || 5));
      const vz = Math.max(-45, Math.min(45, Number(msg.vz) || 0));
      broadcast(activeRoom, {
        type: 'snowball:spawn',
        id: sbId,
        ownerId: activePlayer.id,
        ownerName: activePlayer.name,
        x: origin.x,
        y: origin.y,
        z: origin.z,
        vx,
        vy,
        vz,
      });
      return;
    }

    if (type === 'snowball:hit') {
      const targetId = String(msg.targetId || '');
      const target = activeRoom.players.get(targetId);
      if (!target || target.id === activePlayer.id) return;
      activePlayer.snowballScore += 1;
      target.hitsReceived += 1;
      broadcast(activeRoom, {
        type: 'snowball:scored',
        throwerId: activePlayer.id,
        throwerName: activePlayer.name,
        throwerScore: activePlayer.snowballScore,
        targetId: target.id,
        targetName: target.name,
        targetHits: target.hitsReceived,
      });
      return;
    }

    if (type === 'chat') {
      const text = String(msg.text || '').trim().replace(/[<>]/g, '').slice(0, 180);
      if (!text) return;
      const entry: RoomChatMessage = {
        id: crypto.randomUUID().slice(0, 10),
        fromId: activePlayer.id,
        fromName: activePlayer.name,
        text,
        ts: Date.now(),
      };
      activeRoom.chat.push(entry);
      if (activeRoom.chat.length > 40) activeRoom.chat.shift();
      broadcast(activeRoom, { type: 'chat:message', message: entry });
      return;
    }

    if (type === 'event:firework') {
      broadcast(activeRoom, {
        type: 'event:firework',
        byName: activePlayer.name,
        x: clampCoord(msg.x, 76),
        z: clampCoord(msg.z, 0),
      });
      return;
    }

    if (type === 'event:drone_show') {
      const allowed = ['idle', 'heart', 'trident', 'tree', 'kyiv'];
      const shape = allowed.includes(String(msg.shape)) ? String(msg.shape) : 'heart';
      activeRoom.droneShape = shape;
      broadcast(activeRoom, {
        type: 'event:drone_show',
        byName: activePlayer.name,
        shape,
      });
      return;
    }

    if (type === 'graffiti:add') {
      const text = String(msg.text || 'KYIV').trim().replace(/[<>]/g, '').slice(0, 14) || 'KYIV';
      const color = /^#[0-9a-fA-F]{6}$/.test(String(msg.color || '')) ? String(msg.color) : '#ff3ea5';
      const entry: RoomGraffiti = {
        id: crypto.randomUUID().slice(0, 10),
        byName: activePlayer.name,
        x: clampCoord(msg.x, 66.0),
        y: Math.max(0.6, Math.min(8, Number(msg.y) || 2.1)),
        z: clampCoord(msg.z, 27.94),
        normalX: Math.max(-1, Math.min(1, Number(msg.normalX) ?? 0)),
        normalZ: Math.max(-1, Math.min(1, Number(msg.normalZ) ?? 1)),
        color,
        text,
        ts: Date.now(),
      };
      activeRoom.graffiti.push(entry);
      if (activeRoom.graffiti.length > 35) activeRoom.graffiti.shift();
      broadcast(activeRoom, { type: 'graffiti:added', graffiti: entry });
      return;
    }

    if (type === 'leave') {
      activeRoom.players.delete(activePlayer.id);
      broadcast(activeRoom, { type: 'player:leave', id: activePlayer.id });
      if (activeRoom.players.size === 0) rooms.delete(activeRoom.id);
      activeRoom = null;
      activePlayer = null;
    }
  });

  ws.on('close', () => {
    if (activeRoom && activePlayer) {
      activeRoom.players.delete(activePlayer.id);
      broadcast(activeRoom, { type: 'player:leave', id: activePlayer.id });
      if (activeRoom.players.size === 0) rooms.delete(activeRoom.id);
    }
  });
});

// Prune dead clients every 30s
const heartbeatInterval = setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [roomId, room] of rooms.entries()) {
    for (const [pid, player] of room.players.entries()) {
      if (player.ws.readyState !== WebSocket.OPEN || player.lastSeen < cutoff) {
        room.players.delete(pid);
        broadcast(room, { type: 'player:leave', id: pid });
      }
    }
    if (room.players.size === 0) rooms.delete(roomId);
  }
}, 30_000);
heartbeatInterval.unref?.();

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '..', 'dist');
    const altDistDir = path.resolve(__dirname, 'dist');
    const staticRoot = fs.existsSync(distDir) ? distDir : altDistDir;
    app.use(express.static(staticRoot));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Kyiv Server] Listening on http://0.0.0.0:${PORT} (mode=${isProd ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('[Kyiv Server] Failed to start:', err);
  process.exit(1);
});
