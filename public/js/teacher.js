// 시그널 아일랜드 2036 — 교사 사후 리포트 스크립트
import {
  supabase,
  syncServerClock,
  getRoomCodeFromUrl,
  ensureRoom,
  fetchAllRoomState,
  subscribeRoomRealtime,
  escapeHtml
} from './supabase-client.js';
import { getArchetype } from './game-data.js';

let roomCode = getRoomCodeFromUrl();
let state = { room: null, players: [], votes: [], actions: [], messages: [] };
let unsub = null;

const $roomInput = document.getElementById('room-input');
const $toast = document.getElementById('toast');

function showToast(msg) {
  $toast.textContent = msg;
  $toast.classList.remove('hidden');
  setTimeout(() => $toast.classList.add('hidden'), 2600);
}

async function loadRoom(code) {
  roomCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'ISLAND26';
  $roomInput.value = roomCode;
  await ensureRoom(roomCode);
  await refresh();
  if (unsub) unsub();
  unsub = subscribeRoomRealtime(roomCode, () => refresh());
}

async function refresh() {
  state = await fetchAllRoomState(roomCode);
  render();
}

function render() {
  const { room, players, messages } = state;
  if (!room) return;

  const phaseMap = {
    lobby: '상륙 대기',
    role_reveal: '역할 확인',
    day: `DAY ${room.day} 낮`,
    night_event: `DAY ${room.day} 밤 딜레마`,
    night_vote: `DAY ${room.day} 밤 추리`,
    day_summary: `DAY ${room.day} 정산`,
    ending: room.outcome === 'citizens_win' ? '🚢 시민 승리' : '🫧 소마 엔딩'
  };

  document.getElementById('t-phase').textContent = phaseMap[room.phase] || room.phase;
  document.getElementById('t-gauges').textContent = `🔥 ${room.beacon}% / 🫧 ${room.soma_fog}%`;
  document.getElementById('t-players').textContent = `${players.length}명`;
  const studentChats = messages.filter(m => m.player_id).length;
  document.getElementById('t-chat-cnt').textContent = `${studentChats}건 / ${(room.clue_log || []).length}건`;

  const tbody = document.getElementById('t-body');
  if (players.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">아직 상륙한 학생이 없습니다.</td></tr>`;
  } else {
    tbody.innerHTML = players.map(p => {
      const arch = getArchetype(p);
      const roleTxt = p.role === 'soma' ? '🫧 소마 요원' : '🔦 시민';
      const coopTxt = `다리 ${(p.bridge_coops || 0)} · 선물 ${(p.gifts_given || 0)}`;
      return `
        <tr>
          <td><strong>${escapeHtml(p.real_name)}</strong></td>
          <td>${p.mask_emoji} ${escapeHtml(p.mask_name)}</td>
          <td style="color:${p.role === 'soma' ? '#ddd6fe' : '#fde68a'};font-weight:700;">${roleTxt}</td>
          <td style="font-size:12px;color:#cbd5e1;">
            🔥투입 ${p.beacon_contributed || 0} · 💰${p.gold} · 💜${p.soul} · ⭐${p.kairos} · 🤝${coopTxt}
          </td>
          <td style="font-size:12.5px;"><strong>${escapeHtml(arch.title)}</strong></td>
          <td style="max-width:300px;">${p.declaration ? `“${escapeHtml(p.declaration)}”` : '<span style="color:#64748b;">작성 전</span>'}</td>
        </tr>
      `;
    }).join('');
  }

  const byId = new Map(players.map(p => [p.id, p]));
  const logBox = document.getElementById('t-logs');
  if (messages.length === 0) {
    logBox.innerHTML = `<div style="color:#94a3b8;font-size:13px;">기록된 대화가 없습니다.</div>`;
  } else {
    logBox.innerHTML = messages.map(m => {
      const p = m.player_id ? byId.get(m.player_id) : null;
      const who = p ? `${p.real_name} [${m.sender_emoji} ${m.sender_mask}]` : `${m.sender_emoji} ${m.sender_mask}`;
      const tm = new Date(m.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      return `<div class="log-row"><span style="color:#94a3b8;font-size:11.5px;">[${tm}]</span> <strong>${escapeHtml(who)}:</strong> ${escapeHtml(m.content)}</div>`;
    }).join('');
  }
}

document.getElementById('load-btn').addEventListener('click', () => loadRoom($roomInput.value));

document.getElementById('copy-btn').addEventListener('click', async () => {
  const base = window.location.href.replace(/teacher\.html.*$/, '');
  const url = `${base}?room=${encodeURIComponent(roomCode)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast(`🔗 학생 링크 복사 완료: ${url}`);
  } catch {
    prompt('학생들에게 아래 링크를 공유하세요:', url);
  }
});

document.getElementById('reset-btn').addEventListener('click', async () => {
  if (!confirm(`항해실 [${roomCode}]의 모든 기록을 삭제하고 처음(로비)으로 초기화할까요?`)) return;
  await supabase.from('si_rooms').delete().eq('room_code', roomCode);
  await ensureRoom(roomCode);
  showToast(`🔄 [${roomCode}] 초기화 완료!`);
  await refresh();
});

document.getElementById('csv-btn').addEventListener('click', () => {
  const { players, messages } = state;
  const rows = [['실명', '가면', '역할', '봉화투입', '방해횟수', '골드', '마음', '카이로스', '다리협동', '선물', '채팅수', '철학자유형', '스무살선언']];
  for (const p of players) {
    const arch = getArchetype(p);
    const chats = messages.filter(m => m.player_id === p.id).length;
    rows.push([
      p.real_name, p.mask_name, p.role === 'soma' ? '소마요원' : '시민',
      p.beacon_contributed || 0, p.sabotage_count || 0, p.gold || 0, p.soul || 0, p.kairos || 0,
      p.bridge_coops || 0, p.gifts_given || 0, chats, arch.title, p.declaration || ''
    ]);
  }
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `시그널아일랜드_리포트_${roomCode}.csv`;
  link.click();
  showToast('📥 CSV 리포트를 저장했습니다!');
});

(async () => {
  await syncServerClock();
  await loadRoom(roomCode);
})();
