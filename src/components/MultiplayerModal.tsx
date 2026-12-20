import React, { useEffect, useState } from 'react';
import { X, Users, Send, Copy, Check, Snowflake, Sparkles, Wifi, WifiOff, Orbit } from 'lucide-react';
import { mpClient, type DroneShowShape, type MpSnapshot } from '../multiplayer/mpClient';

interface MultiplayerModalProps {
  open: boolean;
  onClose: () => void;
  onThrowSnowball: () => void;
  onTriggerFirework: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  open,
  onClose,
  onThrowSnowball,
  onTriggerFirework,
}) => {
  const [snap, setSnap] = useState<MpSnapshot>(() => mpClient.getSnapshot());
  const [nameInput, setNameInput] = useState(snap.playerName);
  const [roomInput, setRoomInput] = useState(snap.roomId);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => mpClient.subscribe(setSnap), []);

  if (!open) return null;

  const handleCopyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(snap.roomId)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleConnect = () => {
    mpClient.connect(roomInput, nameInput);
  };

  const handleSendChat = () => {
    const txt = chatInput.trim();
    if (!txt) return;
    mpClient.sendChat(txt);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-sky-400" />
            <h2 className="text-sm font-bold">Онлайн с друзьями · Киев</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          {!snap.connected ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Создай комнату или введи код друга — катайтесь кортежем по Крещатику, на фуникулёре и устраивайте снежные баталии вживую!
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">Твой ник</span>
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={18}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                    placeholder="Никита"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-400">Код комнаты</span>
                  <input
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    maxLength={16}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white outline-none focus:border-sky-500"
                    placeholder="KYIV-1"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={snap.connecting}
                onClick={handleConnect}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-60 cursor-pointer"
              >
                <Wifi className="h-4 w-4" />
                {snap.connecting ? 'Подключение...' : 'Войти в Киев Онлайн'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-2">
                <div className="text-xs">
                  <div className="font-bold text-emerald-300">
                    Комната: <span className="font-mono text-white">{snap.roomId}</span>
                  </div>
                  <div className="text-[10px] text-slate-300">
                    Игроков на карте: {snap.players.length}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Скопировано' : 'Ссылка'}
                  </button>
                  <button
                    type="button"
                    onClick={() => mpClient.disconnect()}
                    className="rounded-lg bg-rose-900/60 p-1.5 text-rose-300 hover:bg-rose-800 cursor-pointer"
                    title="Выйти"
                  >
                    <WifiOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {snap.lastNotice && (
                <div className="rounded-lg bg-slate-800/80 px-3 py-1.5 text-[11px] text-amber-200">
                  {snap.lastNotice}
                </div>
              )}

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onThrowSnowball();
                    onClose();
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2 text-xs font-bold text-white hover:bg-sky-500 cursor-pointer"
                >
                  <Snowflake className="h-4 w-4" /> Бросить снежок (B)
                </button>
                <button
                  type="button"
                  onClick={onTriggerFirework}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" /> Общий салют
                </button>
              </div>

              {/* Synchronized Drone Show */}
              <div className="rounded-xl border border-cyan-500/30 bg-slate-950/60 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  <Orbit className="h-3.5 w-3.5" />
                  Общее дрон-шоу над Днепром
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {([
                    { id: 'heart', label: 'Сердце' },
                    { id: 'trident', label: 'Тризуб' },
                    { id: 'tree', label: 'Ёлка' },
                    { id: 'kyiv', label: 'КИЇВ' },
                    { id: 'idle', label: 'Орбита' },
                  ] as { id: DroneShowShape; label: string }[]).map((shape) => (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => mpClient.triggerDroneShow(shape.id)}
                      className="rounded-lg border border-cyan-500/30 bg-slate-900 py-1.5 text-[10px] font-bold text-cyan-100 hover:bg-cyan-600 hover:text-slate-950 transition-colors cursor-pointer"
                    >
                      {shape.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Players & Snowball Scoreboard */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Игроки и счёт снежков
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {snap.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-white">
                        {p.name}
                        {p.id === snap.selfId ? ' (ты)' : ''}
                        <span className="ml-1.5 text-[10px] text-slate-400">
                          {p.mode === 'car' ? '🚗' : p.mode === 'funicular' ? '🚡' : p.mode === 'heli' ? '🚁' : '🚶'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-sky-300">❄️ {p.snowballScore}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Room Chat */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 space-y-2">
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {snap.chat.length === 0 ? (
                    <div className="text-[11px] text-slate-500 text-center py-2">
                      Напиши друзьям — позови на Поштову!
                    </div>
                  ) : (
                    snap.chat.map((m) => (
                      <div key={m.id} className="text-xs">
                        <span className="font-bold text-sky-300">{m.fromName}: </span>
                        <span className="text-slate-100">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                    placeholder="Сообщение друзьям..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={handleSendChat}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-white hover:bg-sky-500 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
