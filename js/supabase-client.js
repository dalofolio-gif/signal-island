// 시그널 아일랜드 2036 — Supabase Realtime + Fallback Client
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DEFAULT_ROOM_CODE } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  realtime: { params: { eventsPerSecond: 12 } }
});

let serverOffsetMs = 0;

export async function syncServerClock() {
  try {
    const t0 = Date.now();
    const { data, error } = await supabase.rpc('ark_server_now');
    const t1 = Date.now();
    if (!error && data) {
      serverOffsetMs = new Date(data).getTime() - (t0 + t1) / 2;
    }
  } catch (_) {}
}

export function getSyncedNowMs() {
  return Date.now() + serverOffsetMs;
}

export function getRoomCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('room') || DEFAULT_ROOM_CODE).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return raw.length >= 3 && raw.length <= 32 ? raw : DEFAULT_ROOM_CODE;
}

export async function ensureRoom(roomCode) {
  const { data, error } = await supabase
    .from('si_rooms')
    .select('*')
    .eq('room_code', roomCode)
    .maybeSingle();

  if (error) throw error;
  if (data) return data;

  const { data: created, error: createErr } = await supabase
    .from('si_rooms')
    .insert({
      room_code: roomCode,
      phase: 'lobby',
      day: 1,
      version: 1,
      beacon: 75,
      soma_fog: 0,
      clue_log: []
    })
    .select('*')
    .single();

  if (createErr) {
    const { data: retry } = await supabase
      .from('si_rooms')
      .select('*')
      .eq('room_code', roomCode)
      .maybeSingle();
    if (retry) return retry;
    throw createErr;
  }
  return created;
}

export async function fetchAllRoomState(roomCode) {
  const [roomRes, playersRes, votesRes, actionsRes, msgsRes] = await Promise.all([
    supabase.from('si_rooms').select('*').eq('room_code', roomCode).maybeSingle(),
    supabase.from('si_players').select('*').eq('room_code', roomCode).order('created_at', { ascending: true }),
    supabase.from('si_votes').select('*').eq('room_code', roomCode),
    supabase.from('si_actions').select('*').eq('room_code', roomCode).order('created_at', { ascending: false }).limit(80),
    supabase.from('si_messages').select('*').eq('room_code', roomCode).order('created_at', { ascending: false }).limit(120)
  ]);

  if (roomRes.error) throw roomRes.error;
  return {
    room: roomRes.data,
    players: playersRes.data || [],
    votes: votesRes.data || [],
    actions: actionsRes.data || [],
    messages: (msgsRes.data || []).reverse()
  };
}

export function subscribeRoomRealtime(roomCode, onChange) {
  let debounceTimer = null;
  const trigger = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => onChange(), 90);
  };

  const tables = ['si_rooms', 'si_players', 'si_votes', 'si_actions', 'si_messages'];
  let channel = supabase.channel(`si-${roomCode}-${Math.random().toString(36).slice(2, 7)}`);
  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `room_code=eq.${roomCode}` },
      trigger
    );
  }
  channel.subscribe();

  const pollInterval = setInterval(() => onChange(), 3500);
  return () => {
    clearInterval(pollInterval);
    if (debounceTimer) clearTimeout(debounceTimer);
    supabase.removeChannel(channel);
  };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
