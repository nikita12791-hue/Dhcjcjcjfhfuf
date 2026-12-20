import React, { useState } from 'react';
import {
  X,
  MessageCircle,
  Camera,
  CarFront,
  Package,
  MapPin,
  Send,
  Sun,
  Sunset,
  Moon,
  Sunrise,
  CloudSnow,
  Heart,
} from 'lucide-react';
import type { SceneHudState, TimeOfDay, WeatherMode, LocationId } from '../types/scene';

interface SmartphoneModalProps {
  open: boolean;
  onClose: () => void;
  hud: SceneHudState;
  timeOfDay: TimeOfDay;
  onSetTimeOfDay: (mode: TimeOfDay) => void;
  onToggleAutoTimeCycle: () => void;
  onSetWeatherMode: (mode: WeatherMode) => void;
  onSendPhoneMessage: (text: string) => void;
  onInviteNastyaDate: () => void;
  onCallTaxi: (dest: LocationId) => void;
  onOpenCityMap: () => void;
  onOpenMetroMap: () => void;
  onTakeSnapshot: () => void;
  onNastyaAiReply?: (text: string) => void;
}

type PhoneTab = 'chat' | 'photos' | 'taxi' | 'delivery' | 'city';

interface AiChatMessage {
  id: string;
  from: 'nikita' | 'nastya';
  text: string;
  time: string;
  mood?: string;
}

const MEMORIES_STORAGE_KEY = 'kyiv_nastya_memories_v1';

function loadMemories(): string[] {
  try {
    const raw = localStorage.getItem(MEMORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(-10) : [];
  } catch {
    return [];
  }
}

const QUICK_MESSAGES = [
  'Привет, любимая! Где встретимся? ❤️',
  'Поехали кататься на воздушном шаре!',
  'Зайдём в караоке на Подоле? 🎤',
  'Куплю тебе букет роз в Ботсаду! 🌹',
];

const TAXI_DESTINATIONS: Array<{ id: LocationId; label: string }> = [
  { id: 'obolon', label: 'Оболонь / Парк «Наталка»' },
  { id: 'podil_karaoke', label: 'Караоке & Більярд (Поділ)' },
  { id: 'tsum', label: 'ЦУМ на Хрещатику' },
  { id: 'house_chimeras', label: 'Будинок з химерами' },
  { id: 'botanical_garden', label: 'Ботсад ім. Гришко' },
  { id: 'feofania', label: 'Парк «Феофанія»' },
  { id: 'osokorky', label: 'Осокорки (Лівий берег)' },
  { id: 'railway_station', label: 'ЖД Вокзал (Інтерсіті+)' },
  { id: 'globus_mall', label: 'ТЦ «Глобус» (Майдан)' },
  { id: 'outskirts_jk', label: 'ЖК Київські Пагорби' },
  { id: 'rainbow_jk', label: 'ЖК «Веселка» (5 башен)' },
  { id: 'nastya_apt', label: 'Квартира Насти (15 эт. · Фиолетовый)' },
  { id: 'comfort_town', label: 'ЖК «Комфорт Таун» (Кольоровий квартал)' },
  { id: 'respublika_park', label: 'ТРЦ «Respublika Park» (біля Веселки)' },
  { id: 'roller_coaster', label: 'Американські гірки «Kyiv Loop» (петля)' },
  { id: 'night_club', label: 'Нічний клуб «Поділ Beat» (DJ)' },
];

export const SmartphoneModal: React.FC<SmartphoneModalProps> = ({
  open,
  onClose,
  hud,
  timeOfDay,
  onSetTimeOfDay,
  onToggleAutoTimeCycle,
  onSetWeatherMode,
  onSendPhoneMessage,
  onInviteNastyaDate,
  onCallTaxi,
  onOpenCityMap,
  onOpenMetroMap,
  onTakeSnapshot,
  onNastyaAiReply,
}) => {
  const [tab, setTab] = useState<PhoneTab>('chat');
  const [draft, setDraft] = useState('');
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiSending, setAiSending] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [memories, setMemories] = useState<string[]>(() => loadMemories());

  if (!open) return null;

  const formatNow = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const handleSend = async (customText?: string) => {
    const trimmed = (customText ?? draft).trim();
    if (!trimmed || aiSending) return;
    if (!customText) setDraft('');
    setAiError(null);

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      from: 'nikita',
      text: trimmed,
      time: formatNow(),
    };
    const nextHistory = [...aiMessages, userMsg].slice(-18);
    setAiMessages(nextHistory);
    setAiSending(true);

    try {
      const resp = await fetch('/api/nastya-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory.slice(0, -1).map((m) => ({ from: m.from, text: m.text })),
          context: {
            zoneName: hud.zoneName,
            timeOfDay,
            weatherMode: hud.weatherMode,
            affection: hud.nastyaAffection,
            gift: hud.nastyaGift,
            memories,
            activeEvent: hud.activeCityEvent,
            roomPlayersCount: hud.mpPlayersCount,
          },
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        mood?: string;
        memory?: string;
        error?: string;
      };
      if (!resp.ok || !data.reply) {
        setAiError(data.error || 'Не удалось получить ответ от Насти.');
        return;
      }

      const replyMsg: AiChatMessage = {
        id: `a-${Date.now()}`,
        from: 'nastya',
        text: data.reply,
        time: formatNow(),
        mood: data.mood,
      };
      setAiMessages((prev) => [...prev, replyMsg].slice(-24));
      onNastyaAiReply?.(data.reply);

      if (data.memory && data.memory.trim()) {
        const memText = data.memory.trim();
        setMemories((prev) => {
          if (prev.includes(memText)) return prev;
          const updated = [...prev, memText].slice(-10);
          try {
            localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // ignore
          }
          return updated;
        });
      }
    } catch {
      setAiError('Ошибка сети при обращении к серверу диалога.');
    } finally {
      setAiSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="relative flex h-[620px] w-[332px] flex-col overflow-hidden rounded-[36px] border-4 border-slate-700 bg-slate-900 shadow-2xl">
        {/* Status bar */}
        <div className="flex items-center justify-between bg-slate-950 px-5 py-2.5 text-[11px] font-semibold text-slate-300">
          <span>
            {timeOfDay === 'morning'
              ? '08:15'
              : timeOfDay === 'day'
                ? '13:40'
                : timeOfDay === 'dusk'
                  ? '17:25'
                  : '22:10'}
          </span>
          <div className="h-3.5 w-16 rounded-full bg-slate-800" />
          <div className="flex items-center gap-2">
            <span className="text-emerald-400">{hud.money}₴</span>
            <button
              onClick={onClose}
              className="rounded-full bg-slate-800 p-1 text-slate-200 hover:bg-slate-700"
              aria-label="Закрити телефон"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 text-slate-100">
          {tab === 'chat' && (
            <div className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between rounded-2xl bg-slate-800/90 px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                    <Heart className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold">Настя</div>
                    <div className="text-[10px] text-rose-300">
                      {hud.nastyaMood} · {hud.nastyaAffection}%
                    </div>
                  </div>
                </div>
                <button
                  onClick={onInviteNastyaDate}
                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-bold hover:bg-rose-500"
                >
                  Покликати
                </button>
              </div>

              {memories.length > 0 && (
                <div className="flex flex-wrap gap-1 rounded-xl bg-slate-950/70 p-2 border border-rose-500/20">
                  <span className="text-[9px] font-bold uppercase text-rose-300 w-full">
                    Память свиданий ({memories.length})
                  </span>
                  {memories.slice(-3).map((mem) => (
                    <span
                      key={mem}
                      className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[9px] text-rose-100"
                    >
                      {mem}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex-1 space-y-2 overflow-y-auto rounded-2xl bg-slate-950/60 p-2.5">
                {aiMessages.length === 0 && hud.phoneMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs ${
                      msg.from === 'nikita'
                        ? 'ml-auto bg-sky-600 text-white'
                        : 'mr-auto bg-slate-800 text-slate-100'
                    }`}
                  >
                    <div>{msg.text}</div>
                    <div className="mt-0.5 text-[9px] opacity-65">{msg.time}</div>
                  </div>
                ))}
                {aiMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-[88%] rounded-2xl px-3 py-1.5 text-xs ${
                      msg.from === 'nikita'
                        ? 'ml-auto bg-sky-600 text-white'
                        : 'mr-auto bg-slate-800 text-slate-100 border border-rose-500/20'
                    }`}
                  >
                    <div>{msg.text}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9px] opacity-65">
                      <span>{msg.time}</span>
                      {msg.mood && <span className="text-rose-300">{msg.mood}</span>}
                    </div>
                  </div>
                ))}
                {aiSending && (
                  <div className="mr-auto rounded-2xl bg-slate-800 px-3 py-1.5 text-[11px] text-rose-300">
                    Настя печатает...
                  </div>
                )}
                {aiError && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/60 px-2.5 py-1.5 text-[10px] text-amber-200">
                    {aiError}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {QUICK_MESSAGES.map((q) => (
                  <button
                    key={q}
                    disabled={aiSending}
                    onClick={() => handleSend(q)}
                    className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-sky-300 hover:bg-slate-700 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Напиши Насті (живой диалог)..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                />
                <button
                  disabled={aiSending}
                  onClick={() => handleSend()}
                  className="rounded-xl bg-sky-600 px-3 py-1.5 text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {tab === 'photos' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Галерея Києва ({hud.savedPhotos.length})</span>
                <button
                  onClick={onTakeSnapshot}
                  className="flex items-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Camera className="h-3.5 w-3.5" /> Знімок
                </button>
              </div>
              {hud.savedPhotos.length === 0 ? (
                <div className="rounded-2xl bg-slate-800/70 p-4 text-center text-xs text-slate-400">
                  Поки немає знімків. Натисни «Знімок», щоб зберегти кадр із прогулянки!
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {hud.savedPhotos.map((p) => (
                    <div key={p.id} className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800">
                      <img src={p.dataUrl} alt={p.label} className="h-24 w-full object-cover" />
                      <div className="p-1.5">
                        <div className="truncate text-[10px] font-semibold">{p.label}</div>
                        <div className="text-[9px] text-slate-400">{p.timeLabel}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'taxi' && (
            <div className="space-y-2">
              <div className="rounded-2xl bg-amber-500/15 p-2.5 text-[11px] text-amber-200">
                Таксі «Київ-Експрес» доставить тебе до будь-якої нової локації за секунди!
              </div>
              <div className="space-y-1.5">
                {TAXI_DESTINATIONS.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      onCallTaxi(d.id);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-800/80 px-3 py-2 text-left text-xs font-medium hover:border-amber-500/60 hover:bg-slate-700"
                  >
                    <span>{d.label}</span>
                    <span className="text-[10px] font-bold text-amber-400">Виїхати →</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'delivery' && (
            <div className="space-y-2.5">
              <div className="rounded-2xl bg-emerald-500/15 p-3 text-xs text-emerald-200">
                <div className="font-bold">Доставка по Києву</div>
                <div className="mt-1 text-[11px] opacity-90">
                  {hud.deliveryActive
                    ? `Активне замовлення: ${hud.deliveryLabel ?? 'Пакет'} (${hud.deliverySecondsLeft}с)`
                    : 'Замовлення беруться біля пунктів доставки на Подолі, Майдані та Бессарабці.'}
                </div>
              </div>
              <div className="rounded-2xl bg-slate-800/80 p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Баланс Микити:</span>
                  <span className="font-bold text-emerald-400">{hud.money}₴</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Ситість:</span>
                  <span className="font-bold text-amber-300">{Math.round(hud.hungerPct)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Боулінг / Аркада:</span>
                  <span className="font-bold text-sky-300">{hud.bowlingStrikes} / {hud.arcadeScore}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Караоке / Більярд:</span>
                  <span className="font-bold text-pink-300">{hud.karaokeScore} / {hud.billiardScore}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'city' && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-slate-800/80 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Локація зараз
                </div>
                <div className="mt-1 text-sm font-bold text-white">{hud.zoneName}</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      onOpenCityMap();
                      onClose();
                    }}
                    className="rounded-xl bg-sky-600 py-1.5 text-xs font-bold hover:bg-sky-500"
                  >
                    Карта міста
                  </button>
                  <button
                    onClick={() => {
                      onOpenMetroMap();
                      onClose();
                    }}
                    className="rounded-xl bg-emerald-600 py-1.5 text-xs font-bold hover:bg-emerald-500"
                  >
                    Метро (22)
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/80 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300">Час доби</span>
                  <button
                    onClick={onToggleAutoTimeCycle}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                      hud.autoTimeCycle
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    Авто-цикл: {hud.autoTimeCycle ? 'ВКЛ' : 'ВИКЛ'}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([
                    ['morning', 'Ранок', Sunrise],
                    ['day', 'День', Sun],
                    ['dusk', 'Захід', Sunset],
                    ['night', 'Ніч', Moon],
                  ] as const).map(([mode, lbl, Icon]) => (
                    <button
                      key={mode}
                      onClick={() => onSetTimeOfDay(mode)}
                      className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-semibold ${
                        timeOfDay === mode ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-800/80 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                  <CloudSnow className="h-3.5 w-3.5 text-sky-400" /> Погода
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ['calm', 'Ясно'],
                    ['snowfall', 'Снігопад'],
                    ['blizzard', 'Завірюха'],
                    ['aurora', 'Північне сяйво'],
                  ] as const).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      onClick={() => onSetWeatherMode(mode)}
                      className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                        hud.weatherMode === mode
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-900 text-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Dock */}
        <div className="grid grid-cols-5 border-t border-slate-800 bg-slate-950 px-2 py-2">
          {([
            ['chat', 'Чат', MessageCircle],
            ['photos', 'Фото', Camera],
            ['taxi', 'Таксі', CarFront],
            ['delivery', 'Справи', Package],
            ['city', 'Місто', MapPin],
          ] as const).map(([id, lbl, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1 text-[9px] font-semibold ${
                tab === id ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {lbl}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
