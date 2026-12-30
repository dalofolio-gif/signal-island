// 시그널 아일랜드 2036 — 메인 학생용 실시간 게임 클라이언트
import {
  supabase,
  syncServerClock,
  getSyncedNowMs,
  getRoomCodeFromUrl,
  ensureRoom,
  fetchAllRoomState,
  subscribeRoomRealtime,
  escapeHtml
} from './supabase-client.js';
import {
  MASKS,
  MAP_NODES,
  TACTICAL_PINGS,
  getNode,
  getNightEvent,
  getArchetype
} from './game-data.js';
import {
  getActivePlayers,
  getSecondsRemaining,
  checkAutoPilot,
  startIslandGame,
  postSystemMsg
} from './autopilot.js';
import { IslandBoardCanvas } from './board-canvas.js';
import { sound } from './sound.js';
import { downloadIslandPass } from './card-export.js';

// ===================== STATE =====================
let roomCode = getRoomCodeFromUrl();
let myPlayerId = null;
let state = { room: null, players: [], votes: [], actions: [], messages: [] };
let maskIdx = Math.floor(Math.random() * MASKS.length);
let roleVisible = false;
let endingMapPeek = false;
let activeTab = 'chat';
let busyAction = false;
let lastOverlayKey = '';
let lastConsoleKey = '';
let lastMsgCount = 0;

let boardCanvas = null;
let unsub = null;
let heartbeatTimer = null;
let tickTimer = null;

// ===================== DOM =====================
const $joinScreen = document.getElementById('join-screen');
const $appShell = document.getElementById('app-shell');
const $joinForm = document.getElementById('join-form');
const $realNameInput = document.getElementById('real-name-input');
const $roomCodeInput = document.getElementById('room-code-input');
const $maskEmoji = document.getElementById('mask-emoji');
const $maskName = document.getElementById('mask-name');
const $rerollMaskBtn = document.getElementById('reroll-mask-btn');

const $dayPill = document.getElementById('day-pill');
const $phasePill = document.getElementById('phase-pill');
const $beaconPct = document.getElementById('beacon-pct');
const $beaconBar = document.getElementById('beacon-bar');
const $fogPct = document.getElementById('fog-pct');
const $fogBar = document.getElementById('fog-bar');
const $rolePeekBtn = document.getElementById('role-peek-btn');
const $muteBtn = document.getElementById('mute-btn');
const $timerBox = document.getElementById('timer-box');

const $hudAp = document.getElementById('hud-ap');
const $hudWood = document.getElementById('hud-wood');
const $hudGold = document.getElementById('hud-gold');
const $hudSoul = document.getElementById('hud-soul');
const $hudKairos = document.getElementById('hud-kairos');

const $boardOverlay = document.getElementById('board-overlay');
const $actionConsole = document.getElementById('action-console');

const $tabChat = document.getElementById('tab-chat');
const $tabClues = document.getElementById('tab-clues');
const $clueCount = document.getElementById('clue-count');
const $chatMessages = document.getElementById('chat-messages');
const $clueList = document.getElementById('clue-list');
const $pingBar = document.getElementById('ping-bar');
const $chatForm = document.getElementById('chat-form');
const $chatInput = document.getElementById('chat-input');
const $toast = document.getElementById('toast');

// ===================== HELPERS =====================
let toastT = null;
function showToast(msg) {
  $toast.textContent = msg;
  $toast.classList.remove('hidden');
  if (toastT) clearTimeout(toastT);
  toastT = setTimeout(() => $toast.classList.add('hidden'), 2600);
}

function getMe() {
  return state.players.find(p => p.id === myPlayerId) || null;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function storageKey(code) {
  return `si2036_player_${code}`;
}

function updateMaskPreview() {
  const m = MASKS[maskIdx % MASKS.length];
  $maskEmoji.textContent = m.emoji;
  $maskName.textContent = m.name;
}

function formatTimer(sec) {
  if (sec === null || sec === undefined) return '--:--';
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

// ===================== INIT =====================
async function init() {
  $roomCodeInput.value = roomCode;
  updateMaskPreview();
  renderPings();

  $rerollMaskBtn.addEventListener('click', () => {
    maskIdx = (maskIdx + 1) % MASKS.length;
    updateMaskPreview();
  });

  $muteBtn.addEventListener('click', () => {
    sound.muted = !sound.muted;
    $muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  });

  $rolePeekBtn.addEventListener('click', () => {
    roleVisible = !roleVisible;
    renderTopBar();
  });

  $tabChat.addEventListener('click', () => switchTab('chat'));
  $tabClues.addEventListener('click', () => switchTab('clues'));
  $joinForm.addEventListener('submit', handleJoin);
  $chatForm.addEventListener('submit', handleChatSubmit);

  await syncServerClock();

  const savedId = localStorage.getItem(storageKey(roomCode));
  if (savedId) {
    const { data: existing } = await supabase
      .from('si_players')
      .select('*')
      .eq('id', savedId)
      .eq('room_code', roomCode)
      .maybeSingle();
    if (existing) {
      myPlayerId = existing.id;
      await enterGame();
    }
  }
}

function switchTab(tab) {
  activeTab = tab;
  $tabChat.classList.toggle('active', tab === 'chat');
  $tabClues.classList.toggle('active', tab === 'clues');
  $chatMessages.classList.toggle('hidden', tab !== 'chat');
  $clueList.classList.toggle('hidden', tab !== 'clues');
}

async function handleJoin(e) {
  e.preventDefault();
  const realName = $realNameInput.value.trim();
  if (!realName) return;

  roomCode = ($roomCodeInput.value.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')) || 'ISLAND26';
  const btn = document.getElementById('join-submit-btn');
  btn.disabled = true;
  btn.textContent = '섬에 상륙하는 중...';

  try {
    await ensureRoom(roomCode);
    const { data: existingPlayers } = await supabase
      .from('si_players')
      .select('mask_name')
      .eq('room_code', roomCode);
    const used = new Set((existingPlayers || []).map(p => p.mask_name));

    let chosen = MASKS[maskIdx % MASKS.length];
    if (used.has(chosen.name)) {
      const free = MASKS.find(m => !used.has(m.name));
      chosen = free || { ...chosen, name: `${chosen.name} ${Math.floor(Math.random() * 9) + 2}` };
    }

    const { data: player, error } = await supabase
      .from('si_players')
      .insert({
        room_code: roomCode,
        real_name: realName.slice(0, 20),
        mask_name: chosen.name,
        mask_emoji: chosen.emoji,
        color: chosen.color,
        node_id: 'beacon',
        path_history: ['beacon'],
        last_seen: new Date(getSyncedNowMs()).toISOString()
      })
      .select('*')
      .single();

    if (error) throw error;
    myPlayerId = player.id;
    localStorage.setItem(storageKey(roomCode), player.id);

    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url.toString());

    sound.gather();
    await enterGame();
  } catch (err) {
    console.error(err);
    showToast('상륙 중 오류가 발생했어요. 다시 시도해 주세요.');
    btn.disabled = false;
    btn.textContent = '🏝️ 시그널 아일랜드 상륙하기';
  }
}

async function enterGame() {
  $joinScreen.classList.add('hidden');
  $appShell.classList.remove('hidden');

  if (!boardCanvas) {
    boardCanvas = new IslandBoardCanvas(document.getElementById('island-canvas'), {
      onNodeClick: handleBoardNodeClick
    });
  }
  setTimeout(() => boardCanvas.resize(), 60);

  await ensureRoom(roomCode);
  await refreshState();

  if (unsub) unsub();
  unsub = subscribeRoomRealtime(roomCode, () => refreshState());

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  const beat = async () => {
    if (!myPlayerId) return;
    await supabase
      .from('si_players')
      .update({ last_seen: new Date(getSyncedNowMs()).toISOString() })
      .eq('id', myPlayerId);
  };
  beat();
  heartbeatTimer = setInterval(beat, 12000);

  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(async () => {
    renderTimer();
    if (state.room && state.room.phase !== 'ending') {
      const secs = getSecondsRemaining(state.room);
      if (secs !== null && secs <= 0) {
        await checkAutoPilot(state);
      }
    }
  }, 1000);
}

async function refreshState() {
  try {
    const fresh = await fetchAllRoomState(roomCode);
    if (!fresh.room) {
      await ensureRoom(roomCode);
      return;
    }
    const prevPhase = state.room?.phase;
    state = fresh;

    const me = getMe();
    if (!me && myPlayerId) {
      localStorage.removeItem(storageKey(roomCode));
      myPlayerId = null;
      location.reload();
      return;
    }

    if (prevPhase && prevPhase !== state.room.phase) {
      if (state.room.phase === 'ending') sound.victory();
      else if (state.room.phase === 'night_event') sound.alert();
      else if (state.room.phase === 'day') sound.gather();
    }

    if (boardCanvas) boardCanvas.setState(state, myPlayerId);

    renderTopBar();
    renderHud();
    renderChatAndClues();
    renderOverlay();
    renderConsole();

    await checkAutoPilot(state);
  } catch (err) {
    console.error('refreshState error:', err);
  }
}

// ===================== TOP BAR & HUD =====================
function renderTimer() {
  const secs = getSecondsRemaining(state.room);
  $timerBox.textContent = formatTimer(secs);
  $timerBox.classList.toggle('urgent', secs !== null && secs <= 12 && secs > 0);
}

function renderTopBar() {
  const { room } = state;
  const me = getMe();
  if (!room || !me) return;

  $dayPill.textContent = `DAY ${room.day} / 5`;
  const labels = {
    lobby: '🏝️ 상륙 대기',
    role_reveal: '🔒 역할 확인',
    day: '☀️ 낮 행동',
    night_event: '🌙 밤 폭풍',
    night_vote: '🔍 밤 추리',
    day_summary: '📜 밤 정산',
    ending: '🚢 항해 완료'
  };
  $phasePill.textContent = labels[room.phase] || room.phase;

  $beaconPct.textContent = `${room.beacon}%`;
  $beaconBar.style.width = `${room.beacon}%`;
  $fogPct.textContent = `${room.soma_fog}%`;
  $fogBar.style.width = `${room.soma_fog}%`;

  if (room.phase === 'lobby') {
    $rolePeekBtn.textContent = `${me.mask_emoji} ${me.mask_name}`;
  } else if (roleVisible) {
    $rolePeekBtn.textContent = me.role === 'soma' ? '🫧 소마 요원 (숨기기)' : '🔦 깨어 있는 시민 (숨기기)';
  } else {
    $rolePeekBtn.textContent = '🔒 내 역할 보기';
  }
  renderTimer();
}

function renderHud() {
  const me = getMe();
  if (!me) return;
  $hudAp.textContent = `⚡ AP ${me.ap}/3`;
  $hudWood.textContent = `🪵 장작 ${me.wood}`;
  $hudGold.textContent = `💰 골드 ${me.gold}`;
  $hudSoul.textContent = `💜 마음 ${me.soul}`;
  $hudSoul.classList.toggle('low', me.soul <= 20);
  $hudKairos.textContent = `⭐ 카이로스 ${me.kairos}`;
}

// ===================== BOARD CLICK & ACTIONS =====================
async function handleBoardNodeClick(targetNodeId) {
  const { room } = state;
  const me = getMe();
  if (!room || !me || room.phase !== 'day' || busyAction) return;

  if (targetNodeId === me.node_id) {
    showToast(`현재 [${getNode(targetNodeId).name}]에 있습니다. 아래 액션 버튼을 눌러 행동하세요!`);
    return;
  }

  const curNode = getNode(me.node_id);
  if (!curNode.neighbors.includes(targetNodeId)) {
    showToast('선으로 연결된 인접 거점으로만 이동할 수 있어요!');
    return;
  }

  if (me.ap <= 0) {
    showToast('오늘 행동력(AP)을 모두 썼어요! [오늘 행동 마치기]를 누르거나 밤을 기다리세요.');
    return;
  }

  busyAction = true;
  try {
    const nextPath = [...(me.path_history || ['beacon']), targetNodeId];
    const { error } = await supabase
      .from('si_players')
      .update({
        node_id: targetNodeId,
        ap: me.ap - 1,
        path_history: nextPath
      })
      .eq('id', me.id);

    if (!error) {
      sound.move();
      const dest = getNode(targetNodeId);
      boardCanvas?.spawnFloatingText(targetNodeId, `${me.mask_emoji} 도착!`, '#fde68a');
      showToast(`${dest.emoji} ${dest.name}(으)로 이동했습니다 (-1 AP)`);
      await refreshState();
    }
  } finally {
    busyAction = false;
  }
}

async function performNodeAction(mode = 'normal', giftTargetId = null, giftType = 'soul') {
  const { room } = state;
  const me = getMe();
  if (!room || !me || room.phase !== 'day' || busyAction) return;
  if (me.ap <= 0) {
    showToast('남은 행동력(AP)이 없습니다!');
    return;
  }

  const node = getNode(me.node_id);
  const inDetox = (me.detox_until_day || 0) >= room.day;
  busyAction = true;

  try {
    // 1. SOMA SECRET SABOTAGE
    if (mode === 'soma' && me.role === 'soma') {
      if (inDetox) {
        showToast('오늘은 해독실 감시 중이라 비밀 방해를 할 수 없습니다!');
        return;
      }
      const isBeacon = node.id === 'beacon';
      const nextBeacon = clamp(room.beacon - (isBeacon ? 16 : 10), 0, 100);
      const nextFog = clamp(room.soma_fog + (isBeacon ? 16 : 18), 0, 100);

      await Promise.all([
        supabase.from('si_rooms').update({ beacon: nextBeacon, soma_fog: nextFog }).eq('room_code', roomCode),
        supabase.from('si_players').update({
          ap: me.ap - 1,
          gold: me.gold + (isBeacon ? 15 : 10),
          sabotage_count: (me.sabotage_count || 0) + 1
        }).eq('id', me.id),
        supabase.from('si_actions').insert({
          room_code: roomCode,
          day: room.day,
          player_id: me.id,
          node_id: node.id,
          action_type: 'sabotage',
          detail: { region: node.region }
        })
      ]);
      sound.sabotage();
      boardCanvas?.spawnFloatingText(node.id, '🫧 안개 확산...', '#c084fc');
      showToast('🫧 은밀하게 봉화를 약화시키고 소마 안개를 퍼뜨렸습니다.');
      await refreshState();
      return;
    }

    // 2. CENTRAL BEACON: FEED WOOD
    if (node.id === 'beacon') {
      if (me.wood <= 0) {
        showToast('🪵 장작이 없습니다! 숲길·광산·절벽·연대의 다리에서 장작을 구해오세요.');
        return;
      }
      const woodUsed = mode === 'feed_all' ? me.wood : 1;
      const gain = woodUsed * 14;
      const nextBeacon = clamp(room.beacon + gain, 0, 100);
      await Promise.all([
        supabase.from('si_rooms').update({ beacon: nextBeacon }).eq('room_code', roomCode),
        supabase.from('si_players').update({
          ap: me.ap - 1,
          wood: me.wood - woodUsed,
          kairos: me.kairos + woodUsed,
          beacon_contributed: (me.beacon_contributed || 0) + woodUsed
        }).eq('id', me.id),
        supabase.from('si_actions').insert({
          room_code: roomCode, day: room.day, player_id: me.id, node_id: 'beacon',
          action_type: 'feed_beacon', detail: { woodUsed }
        })
      ]);
      sound.fire();
      boardCanvas?.spawnFloatingText('beacon', `🔥 봉화 +${gain}%!`, '#fb923c');
      await postSystemMsg(roomCode, room.day, `🔥 ${me.mask_emoji} ${me.mask_name}님이 봉화에 장작 ${woodUsed}개를 투입했습니다! (봉화 ${nextBeacon}%)`);
      await refreshState();
      return;
    }

    // 3. FOREST: GATHER WOOD
    if (node.id === 'forest') {
      await supabase.from('si_players').update({
        ap: me.ap - 1,
        wood: me.wood + 2,
        kairos: me.kairos + 1
      }).eq('id', me.id);
      sound.gather();
      boardCanvas?.spawnFloatingText('forest', '🪵+2 ⭐+1', '#34d399');
      await refreshState();
      return;
    }

    // 4. LIGHTHOUSE: SCAN CLUE
    if (node.id === 'lighthouse') {
      const clueText = generateLighthouseClue(state, me);
      const nextClues = [...(room.clue_log || []), { day: room.day, finder: `${me.mask_emoji} ${me.mask_name}`, text: clueText }];
      await Promise.all([
        supabase.from('si_rooms').update({ clue_log: nextClues }).eq('room_code', roomCode),
        supabase.from('si_players').update({ ap: me.ap - 1, kairos: me.kairos + 1 }).eq('id', me.id),
        postSystemMsg(roomCode, room.day, `[${me.mask_emoji} ${me.mask_name} 스캔] ${clueText}`, 'clue')
      ]);
      sound.gather();
      boardCanvas?.spawnFloatingText('lighthouse', '🔭 단서 포착!', '#38bdf8');
      showToast('🔭 등대 단서가 무전기와 단서함에 공유되었습니다!');
      await refreshState();
      return;
    }

    // 5. HIGHWAY: FAST GOLD
    if (node.id === 'highway') {
      await supabase.from('si_players').update({
        ap: me.ap - 1,
        gold: me.gold + 30,
        soul: clamp(me.soul - 12, 0, 100)
      }).eq('id', me.id);
      sound.gather();
      boardCanvas?.spawnFloatingText('highway', '💰+30 💜-12', '#60a5fa');
      await refreshState();
      return;
    }

    // 6. MINE: GOLD + WOOD
    if (node.id === 'mine') {
      await supabase.from('si_players').update({
        ap: me.ap - 1,
        gold: me.gold + 25,
        wood: me.wood + 1,
        soul: clamp(me.soul - 15, 0, 100)
      }).eq('id', me.id);
      sound.gather();
      boardCanvas?.spawnFloatingText('mine', '💰+25 🪵+1 💜-15', '#38bdf8');
      await refreshState();
      return;
    }

    // 7. BRIDGE: CO-OP CROSSING (needs >=2 players at bridge!)
    if (node.id === 'bridge') {
      const peers = state.players.filter(p => p.node_id === 'bridge');
      if (peers.length < 2) {
        showToast('🤝 연대의 다리는 2명 이상 모여야 건널 수 있어요! [친구 부르기 핑]을 눌러보세요.');
        return;
      }
      await Promise.all(
        peers.map(p =>
          supabase.from('si_players').update({
            ap: p.id === me.id ? Math.max(0, p.ap - 1) : p.ap,
            wood: p.wood + 3,
            soul: clamp(p.soul + 15, 0, 100),
            kairos: p.kairos + 2,
            bridge_coops: (p.bridge_coops || 0) + 1
          }).eq('id', p.id)
        )
      );
      sound.coop();
      boardCanvas?.spawnFloatingText('bridge', '🤝 연대 성공! 전원 🪵+3', '#2dd4bf');
      const names = peers.map(p => `${p.mask_emoji}${p.mask_name}`).join(', ');
      await postSystemMsg(roomCode, room.day, `🤝 [${names}]님이 연대의 다리를 함께 건넜습니다! 전원 🪵장작+3, 💜마음+15, ⭐카이로스+2!`, 'gift');
      await refreshState();
      return;
    }

    // 8. PLAZA: GIFT TO A TEAMMATE
    if (node.id === 'plaza') {
      const target = state.players.find(p => p.id === giftTargetId);
      if (!target) {
        showToast('선물할 친구를 먼저 선택해 주세요!');
        return;
      }
      if (giftType === 'wood' && me.wood < 1) {
        showToast('선물할 장작이 부족합니다!');
        return;
      }
      await Promise.all([
        supabase.from('si_players').update({
          ap: me.ap - 1,
          wood: giftType === 'wood' ? me.wood - 1 : me.wood,
          kairos: me.kairos + 2,
          gifts_given: (me.gifts_given || 0) + 1
        }).eq('id', me.id),
        supabase.from('si_players').update({
          wood: giftType === 'wood' ? target.wood + 1 : target.wood,
          soul: giftType === 'soul' ? clamp(target.soul + 25, 0, 100) : target.soul
        }).eq('id', target.id)
      ]);
      sound.coop();
      boardCanvas?.spawnFloatingText('plaza', '🎁 존엄의 선물! ⭐+2', '#facc15');
      const giftTxt = giftType === 'wood' ? '🪵 장작 1개' : '💜 마음 치유(+25)';
      await postSystemMsg(roomCode, room.day, `👑 ${me.mask_emoji} ${me.mask_name}님이 ${target.mask_emoji} ${target.mask_name}님에게 ${giftTxt}을 선물했습니다!`, 'gift');
      await refreshState();
      return;
    }

    // 9. HILL: SEYMOUR'S PIANO
    if (node.id === 'hill') {
      await supabase.from('si_players').update({
        ap: me.ap - 1,
        soul: clamp(me.soul + 22, 0, 100),
        kairos: me.kairos + 2
      }).eq('id', me.id);
      sound.piano();
      boardCanvas?.spawnFloatingText('hill', '🎹 💜+22 ⭐+2', '#f472b6');
      await refreshState();
      return;
    }

    // 10. CLIFF: EXISTENTIAL LEAP (70% big win / 30% bruise)
    if (node.id === 'cliff') {
      const success = Math.random() < 0.7;
      if (success) {
        await supabase.from('si_players').update({
          ap: me.ap - 1,
          wood: me.wood + 3,
          kairos: me.kairos + 2
        }).eq('id', me.id);
        sound.coop();
        boardCanvas?.spawnFloatingText('cliff', '🦅 도약 성공! 🪵+3 ⭐+2', '#fbbf24');
        showToast('🦅 한계 상황 돌파 성공! 장작 +3, 카이로스 +2!');
      } else {
        await supabase.from('si_players').update({
          ap: me.ap - 1,
          wood: me.wood + 1,
          soul: clamp(me.soul - 15, 0, 100)
        }).eq('id', me.id);
        sound.alert();
        boardCanvas?.spawnFloatingText('cliff', '💥 넘어짐... 🪵+1 💜-15', '#fb7185');
        showToast('💥 절벽에서 미끄러졌지만 포기하지 않고 장작 1개를 챙겼습니다.');
      }
      await refreshState();
      return;
    }

    // 11. GREENHOUSE: SOMA REST
    if (node.id === 'greenhouse') {
      const nextFog = clamp(room.soma_fog + 6, 0, 100);
      await Promise.all([
        supabase.from('si_rooms').update({ soma_fog: nextFog }).eq('room_code', roomCode),
        supabase.from('si_players').update({
          ap: me.ap - 1,
          soul: clamp(me.soul + 30, 0, 100)
        }).eq('id', me.id)
      ]);
      sound.gather();
      boardCanvas?.spawnFloatingText('greenhouse', '🫧 💜+30 (안개 +6%)', '#a78bfa');
      await refreshState();
    }
  } finally {
    busyAction = false;
  }
}

function generateLighthouseClue(curState, me) {
  const { players, actions, room } = curState;
  const somas = players.filter(p => p.role === 'soma');
  const citizens = players.filter(p => p.role === 'citizen' && p.id !== me.id);
  const recentSabotage = actions.find(a => a.action_type === 'sabotage');

  if (somas.length === 0) {
    return `오늘 섬에 숨어든 소마 요원은 없습니다. 하지만 ${room.day}일차 밤 폭풍에 대비해 봉화를 꼭 지켜야 합니다!`;
  }

  const roll = Math.random();
  if (recentSabotage && roll < 0.45) {
    return `최근 [${recentSabotage.detail?.region || '중앙'}] 부근에서 봉화를 방해한 수상한 소마 파장이 감지되었습니다!`;
  }
  if (roll < 0.72) {
    const targetSoma = somas[Math.floor(Math.random() * somas.length)];
    const somaNode = getNode(targetSoma.node_id);
    const decoy = citizens.length > 0 ? citizens[Math.floor(Math.random() * citizens.length)] : null;
    if (decoy) {
      const pair = [targetSoma, decoy].sort(() => Math.random() - 0.5);
      return `등대 신호 분석: [${pair[0].mask_emoji} ${pair[0].mask_name}] 또는 [${pair[1].mask_emoji} ${pair[1].mask_name}] 중 최소 1명이 소마 요원입니다!`;
    }
    return `등대 신호 분석: 소마 요원이 현재 [${somaNode.region}] 쪽에 머무르고 있습니다!`;
  }
  if (citizens.length > 0) {
    const good = citizens[Math.floor(Math.random() * citizens.length)];
    return `등대 신원 확인: [${good.mask_emoji} ${good.mask_name}]님은 깨어 있는 순수한 시민입니다!`;
  }
  return `섬 어딘가에서 소마 안개가 스며들고 있습니다. 봉화 기여도가 낮은 움직임을 주의하세요!`;
}

// ===================== BOTTOM ACTION CONSOLE =====================
function renderConsole() {
  const { room } = state;
  const me = getMe();
  if (!room || !me) return;

  const node = getNode(me.node_id);
  const bridgePeers = state.players.filter(p => p.node_id === 'bridge');
  const otherPlayers = state.players.filter(p => p.id !== me.id);
  const dayKey = `day-${room.day}`;
  const endedTurn = me.ready_key === dayKey;
  const inDetox = (me.detox_until_day || 0) >= room.day;

  const cKey = [
    room.phase, room.day, me.node_id, me.ap, me.wood, me.role,
    endedTurn, inDetox, bridgePeers.length, otherPlayers.length, endingMapPeek
  ].join('|');

  if (cKey === lastConsoleKey) return;
  lastConsoleKey = cKey;

  if (room.phase === 'ending') {
    $actionConsole.innerHTML = `
      <div class="console-head">
        <div class="node-title-row">
          <strong>🗺️ 나의 5일간 황금 발자국 항로 지도</strong>
          <span>${(me.path_history || []).length}걸음 기록됨</span>
        </div>
        <button type="button" id="toggle-map-peek-btn" class="btn btn-fire btn-sm">
          ${endingMapPeek ? '🎓 결과 카드 다시 보기' : '🗺️ 내 항로 지도 크게 보기'}
        </button>
      </div>
      <div class="console-desc">
        지도 위의 황금빛 선은 당신이 5일간 섬을 누비며 직접 선택해 걸어온 길입니다.
      </div>
    `;
    document.getElementById('toggle-map-peek-btn').addEventListener('click', () => {
      endingMapPeek = !endingMapPeek;
      lastOverlayKey = '';
      lastConsoleKey = '';
      renderOverlay();
      renderConsole();
    });
    return;
  }

  if (room.phase !== 'day') {
    $actionConsole.innerHTML = `
      <div class="console-head">
        <div class="node-title-row">
          <strong>${node.emoji} 현재 위치: ${escapeHtml(node.name)}</strong>
          <span>${escapeHtml(node.unit)}</span>
        </div>
        <span style="font-size:12px;color:#94a3b8;">위 화면의 안내에 따라 진행해 주세요</span>
      </div>
      <div class="console-quote">${escapeHtml(node.quote)}</div>
    `;
    return;
  }

  // DAY PHASE CONSOLE
  let extraActionsHtml = '';
  if (node.id === 'beacon' && me.wood >= 2) {
    extraActionsHtml += `<button type="button" id="act-feed-all" class="btn btn-mint btn-sm" ${me.ap <= 0 ? 'disabled' : ''}>🔥 가진 장작 전부 투입 (${me.wood}개 · 1 AP)</button>`;
  }
  if (node.id === 'bridge' && bridgePeers.length < 2) {
    extraActionsHtml += `<button type="button" id="act-call-bridge" class="btn btn-mint btn-sm">📣 친구 부르기 핑 (무료)</button>`;
  }
  if (node.id === 'plaza' && otherPlayers.length > 0) {
    extraActionsHtml += `
      <select id="gift-target-select" class="input" style="width:auto;padding:6px 10px;font-size:12.5px;">
        ${otherPlayers.map(p => `<option value="${p.id}">${p.mask_emoji} ${escapeHtml(p.mask_name)} (💜${p.soul} 🪵${p.wood})</option>`).join('')}
      </select>
      <button type="button" id="act-gift-wood" class="btn btn-ghost btn-sm" ${me.ap <= 0 || me.wood < 1 ? 'disabled' : ''}>🪵 장작 1개 선물</button>
    `;
  }
  if (me.role === 'soma' && (node.id === 'beacon' || node.id === 'greenhouse')) {
    extraActionsHtml += `
      <button type="button" id="act-soma-btn" class="btn btn-soma btn-sm" ${me.ap <= 0 || inDetox ? 'disabled' : ''}>
        ${escapeHtml(node.somaLabel)}
      </button>
    `;
  }

  const primaryLabel = node.id === 'plaza'
    ? '🎁 선택한 친구에게 마음 +25 선물 (1 AP)'
    : node.id === 'bridge'
      ? `🤝 함께 다리 건너기 (현재 ${bridgePeers.length}명 · 1 AP)`
      : node.actionLabel;

  const primaryDisabled = me.ap <= 0 ||
    (node.id === 'beacon' && me.wood <= 0) ||
    (node.id === 'bridge' && bridgePeers.length < 2) ||
    (node.id === 'plaza' && otherPlayers.length === 0);

  $actionConsole.innerHTML = `
    <div class="console-head">
      <div class="node-title-row">
        <strong>${node.emoji} ${escapeHtml(node.name)}</strong>
        <span>${escapeHtml(node.unit)}</span>
        ${inDetox ? `<span style="background:rgba(251,113,133,0.2);color:#fecdd3;">🧪 해독실 감시 중</span>` : ''}
      </div>
      <div style="font-size:12px;color:#fde68a;font-weight:700;">
        💡 지도 위 노란 점선 거점을 클릭해 이동 (1 AP)
      </div>
    </div>
    <div class="console-desc">${escapeHtml(node.actionDesc)}</div>
    <div class="console-actions">
      <button type="button" id="act-primary-btn" class="btn btn-fire btn-sm" ${primaryDisabled ? 'disabled' : ''}>
        ${escapeHtml(primaryLabel)}
      </button>
      ${extraActionsHtml}
      <button type="button" id="act-end-day-btn" class="btn ${endedTurn ? 'btn-mint' : 'btn-ghost'} btn-sm" style="margin-left:auto;">
        ${endedTurn ? '✅ 밤 대기 중 (취소)' : '🌙 오늘 행동 마치기'}
      </button>
    </div>
    <div class="console-quote">${escapeHtml(node.quote)}</div>
  `;

  document.getElementById('act-primary-btn')?.addEventListener('click', () => {
    const sel = document.getElementById('gift-target-select');
    performNodeAction('normal', sel ? sel.value : null, 'soul');
  });
  document.getElementById('act-feed-all')?.addEventListener('click', () => performNodeAction('feed_all'));
  document.getElementById('act-call-bridge')?.addEventListener('click', () => {
    sendChat('🤝 연대의 다리에 도착했어요! 딱 1명만 이쪽으로 와서 같이 건너요!', 'ping');
    showToast('📣 무전기에 합류 요청을 보냈습니다!');
  });
  document.getElementById('act-gift-wood')?.addEventListener('click', () => {
    const sel = document.getElementById('gift-target-select');
    performNodeAction('normal', sel ? sel.value : null, 'wood');
  });
  document.getElementById('act-soma-btn')?.addEventListener('click', () => performNodeAction('soma'));
  document.getElementById('act-end-day-btn')?.addEventListener('click', async () => {
    const nextVal = endedTurn ? '' : dayKey;
    await supabase.from('si_players').update({ ready_key: nextVal }).eq('id', me.id);
    await refreshState();
  });
}

// ===================== PHASE OVERLAYS =====================
function renderOverlay() {
  const { room, players, votes } = state;
  const me = getMe();
  if (!room || !me) return;

  if (room.phase === 'day' || (room.phase === 'ending' && endingMapPeek)) {
    $boardOverlay.classList.add('hidden');
    lastOverlayKey = '';
    return;
  }

  $boardOverlay.classList.remove('hidden');

  const myEventVote = votes.find(v => v.day === room.day && v.vote_type === 'event' && v.player_id === me.id);
  const mySuspectVote = votes.find(v => v.day === room.day && v.vote_type === 'suspect' && v.player_id === me.id);

  const oKey = [
    room.phase,
    room.day,
    me.ready_key,
    myEventVote?.choice || '',
    mySuspectVote?.choice || '',
    Boolean(me.declaration),
    Boolean(me.revealed_name),
    players.length,
    players.filter(p => p.ready_key === me.ready_key && me.ready_key).length,
    votes.filter(v => v.day === room.day).length
  ].join('|');

  if (oKey === lastOverlayKey) return;
  lastOverlayKey = oKey;

  const active = getActivePlayers(players);

  // 1. LOBBY
  if (room.phase === 'lobby') {
    const readyCnt = active.filter(p => p.ready_key === 'lobby').length;
    const isReady = me.ready_key === 'lobby';
    $boardOverlay.innerHTML = `
      <div class="overlay-card">
        <div class="eyebrow">🏝️ 상륙 대기실 · 방 코드 ${escapeHtml(roomCode)} · 준비 ${readyCnt}/${active.length}</div>
        <div class="overlay-title">동료들이 모두 모이면 5일 생존 항해가 시작됩니다</div>
        <div class="overlay-desc">
          접속한 친구 전원이 <strong>[출항 준비]</strong>를 누르면 자동으로 시작됩니다. (4명 이상부터 숨겨진 <strong>🫧 소마 요원</strong>이 배정됩니다!)
        </div>
        <div class="crew-grid">
          ${players.map(p => `
            <div class="crew-card ${p.ready_key === 'lobby' ? 'ready' : ''}">
              <div style="font-size:24px;">${p.mask_emoji}</div>
              <div style="font-weight:700;margin-top:3px;">${escapeHtml(p.mask_name)}${p.id === me.id ? ' (나)' : ''}</div>
              <div style="font-size:11px;color:${p.ready_key === 'lobby' ? '#6ee7b7' : '#94a3b8'};margin-top:2px;">
                ${p.ready_key === 'lobby' ? '✅ 준비 완료' : '대기 중'}
              </div>
            </div>
          `).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="ov-ready-btn" class="btn ${isReady ? 'btn-mint' : 'btn-fire'}" style="flex:1;">
            ${isReady ? '⏳ 출항 준비 완료됨 (취소)' : '✅ 출항 준비 완료'}
          </button>
          <button type="button" id="ov-start-now-btn" class="btn btn-ghost">⛵ 지금 바로 시작</button>
        </div>
      </div>
    `;
    document.getElementById('ov-ready-btn').addEventListener('click', async () => {
      await supabase.from('si_players').update({ ready_key: isReady ? '' : 'lobby' }).eq('id', me.id);
      await refreshState();
    });
    document.getElementById('ov-start-now-btn').addEventListener('click', async () => {
      await startIslandGame(state.room, state.players);
      await refreshState();
    });
    return;
  }

  // 2. ROLE REVEAL
  if (room.phase === 'role_reveal') {
    const isSoma = me.role === 'soma';
    const isReady = me.ready_key === 'role_reveal';
    const allies = isSoma ? players.filter(p => p.role === 'soma' && p.id !== me.id) : [];

    $boardOverlay.innerHTML = `
      <div class="overlay-card" style="text-align:center;border-color:${isSoma ? '#a78bfa' : '#fbbf24'};">
        <div style="font-size:48px;margin-bottom:8px;">${isSoma ? '🫧' : '🔦'}</div>
        <div class="overlay-title" style="color:${isSoma ? '#ddd6fe' : '#fef3c7'};">
          당신의 비밀 역할: ${isSoma ? '소마 요원 (시스템 설계자)' : '깨어 있는 시민 (철학자)'}
        </div>
        <div class="overlay-desc" style="text-align:left;background:rgba(255,255,255,0.05);padding:12px 14px;border-radius:12px;">
          ${isSoma
            ? `• 겉으로는 평범한 시민처럼 움직이면서, <strong>중앙 봉화대</strong>나 <strong>소마 온실</strong>에서 비밀 방해를 실행하세요.<br/>• 5일이 지나기 전에 <strong>봉화를 0%</strong>로 끄거나 <strong>소마 안개를 100%</strong>로 채우면 승리합니다!${allies.length ? `<br/>• 함께 움직이는 소마 동료: <strong>${allies.map(a => `${a.mask_emoji} ${escapeHtml(a.mask_name)}`).join(', ')}</strong>` : ''}`
            : `• 10개 거점을 누비며 장작을 캐고 <strong>중앙 봉화불을 5일간 유지</strong>하면 구조선이 도착해 승리합니다!<br/>• <strong>🤝 연대의 다리</strong>(2인 협동), <strong>👑 터번의 광장</strong>(선물), <strong>🔭 질문의 등대</strong>(소마 흔적 스캔)를 적극 활용하세요!`}
        </div>
        <button type="button" id="ov-role-ok" class="btn ${isReady ? 'btn-mint' : 'btn-fire'} btn-full">
          ${isReady ? '⏳ 다른 항해사 확인 대기 중...' : '✅ 역할 확인 완료 — 1일차 시작!'}
        </button>
      </div>
    `;
    document.getElementById('ov-role-ok').addEventListener('click', async () => {
      await supabase.from('si_players').update({ ready_key: 'role_reveal' }).eq('id', me.id);
      await refreshState();
    });
    return;
  }

  // 3. NIGHT EVENT (Textbook Dilemma)
  if (room.phase === 'night_event') {
    const ev = room.current_event || getNightEvent(room.day);
    const evVotes = votes.filter(v => v.day === room.day && v.vote_type === 'event');
    $boardOverlay.innerHTML = `
      <div class="overlay-card">
        <div class="eyebrow">🌙 ${room.day}일차 밤 폭풍 딜레마 · ${escapeHtml(ev.unit)} · 투표 ${evVotes.length}/${active.length}</div>
        <div class="overlay-title">${escapeHtml(ev.title)}</div>
        <div class="overlay-desc">${escapeHtml(ev.desc)}</div>
        <div class="choice-grid">
          <button type="button" class="choice-btn ${myEventVote?.choice === 'A' ? 'picked' : ''}" data-ev="A">
            <div style="font-size:15px;font-weight:800;margin-bottom:5px;">${escapeHtml(ev.optionA.label)}</div>
            <div style="font-size:12px;color:#fde68a;">${escapeHtml(ev.optionA.effect)}</div>
          </button>
          <button type="button" class="choice-btn ${myEventVote?.choice === 'B' ? 'picked' : ''}" data-ev="B">
            <div style="font-size:15px;font-weight:800;margin-bottom:5px;">${escapeHtml(ev.optionB.label)}</div>
            <div style="font-size:12px;color:#6ee7b7;">${escapeHtml(ev.optionB.effect)}</div>
          </button>
        </div>
        ${myEventVote ? `<div style="text-align:center;font-size:12.5px;color:#6ee7b7;">✅ 선택 완료! 다른 친구들을 기다리고 있어요.</div>` : ''}
      </div>
    `;
    $boardOverlay.querySelectorAll('[data-ev]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await supabase.from('si_votes').upsert({
          room_code: roomCode, day: room.day, vote_type: 'event', player_id: me.id, choice: btn.dataset.ev
        }, { onConflict: 'room_code,day,vote_type,player_id' });
        sound.move();
        await refreshState();
      });
    });
    return;
  }

  // 4. NIGHT VOTE (Soma Deduction & Detox)
  if (room.phase === 'night_vote') {
    const sVotes = votes.filter(v => v.day === room.day && v.vote_type === 'suspect');
    const latestClue = (room.clue_log || []).slice(-1)[0];
    $boardOverlay.innerHTML = `
      <div class="overlay-card">
        <div class="eyebrow">🔍 ${room.day}일차 밤 추리 · 해독실 투표 ${sVotes.length}/${active.length}</div>
        <div class="overlay-title">🫧 우리 중 소마 요원으로 의심되는 사람은?</div>
        <div class="overlay-desc">
          가장 많은 표(2표 이상)를 받은 1명은 내일 <strong>해독실(행동력 -1, 방해 불가)</strong>에 들어갑니다. <strong>중도 탈락은 없어요!</strong><br/>
          ${latestClue ? `<span style="color:#7dd3fc;">🔭 최근 등대 단서: ${escapeHtml(latestClue.text)}</span>` : '아직 등대 단서가 없다면 무전기로 이야기를 나눠보거나 [의심 없음]을 선택하세요.'}
        </div>
        <div class="suspect-grid">
          ${players.map(p => `
            <button type="button" class="choice-btn ${mySuspectVote?.choice === p.id ? 'picked' : ''}" data-sus="${p.id}" style="padding:10px;text-align:center;">
              <div style="font-size:22px;">${p.mask_emoji}</div>
              <div style="font-size:13px;font-weight:700;margin-top:3px;">${escapeHtml(p.mask_name)}</div>
              <div style="font-size:11px;color:#94a3b8;">🔥기여 ${p.beacon_contributed} · 💰${p.gold}</div>
            </button>
          `).join('')}
          <button type="button" class="choice-btn ${mySuspectVote?.choice === 'SKIP' ? 'picked' : ''}" data-sus="SKIP" style="padding:10px;text-align:center;">
            <div style="font-size:22px;">🕊️</div>
            <div style="font-size:13px;font-weight:700;margin-top:3px;">의심 없음 (건너뛰기)</div>
            <div style="font-size:11px;color:#94a3b8;">억울한 희생 방지</div>
          </button>
        </div>
      </div>
    `;
    $boardOverlay.querySelectorAll('[data-sus]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await supabase.from('si_votes').upsert({
          room_code: roomCode, day: room.day, vote_type: 'suspect', player_id: me.id, choice: btn.dataset.sus
        }, { onConflict: 'room_code,day,vote_type,player_id' });
        sound.move();
        await refreshState();
      });
    });
    return;
  }

  // 5. DAY SUMMARY
  if (room.phase === 'day_summary') {
    const sum = room.last_summary || {};
    const sumKey = `summary-${room.day}`;
    const isReady = me.ready_key === sumKey;
    $boardOverlay.innerHTML = `
      <div class="overlay-card">
        <div class="eyebrow">📜 ${room.day}일차 밤 정산</div>
        <div class="overlay-title">동이 트고 있습니다 (${room.day + 1}일차 준비)</div>
        <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:12px 14px;margin-bottom:10px;font-size:13.5px;line-height:1.55;">
          <div><strong>⚡ 폭풍 결정:</strong> ${escapeHtml(sum.eventChosen || '-')} <span style="color:#fde68a;">(${escapeHtml(sum.eventEffect || '')})</span></div>
          ${sum.detoxResult ? `<div style="margin-top:8px;"><strong>🔍 추리 결과:</strong> ${escapeHtml(sum.detoxResult.message)}</div>` : ''}
        </div>
        <div style="font-size:13px;color:#cbd5e1;margin-bottom:14px;">
          현재 중앙 봉화: <strong style="color:#fdba74;">${room.beacon}%</strong> · 소마 안개: <strong style="color:#c4b5fd;">${room.soma_fog}%</strong>
        </div>
        <button type="button" id="ov-next-day-btn" class="btn ${isReady ? 'btn-mint' : 'btn-fire'} btn-full">
          ${isReady ? '⏳ 다음 아침 대기 중...' : `☀️ ${room.day + 1}일차 아침 맞이하기`}
        </button>
      </div>
    `;
    document.getElementById('ov-next-day-btn').addEventListener('click', async () => {
      await supabase.from('si_players').update({ ready_key: sumKey }).eq('id', me.id);
      await refreshState();
    });
    return;
  }

  // 6. ENDING (Role Reveal + Archetype + Footprint Map Pass!)
  if (room.phase === 'ending') {
    const citizensWin = room.outcome === 'citizens_win';
    const arch = getArchetype(me);
    const somas = players.filter(p => p.role === 'soma');
    const topFire = [...players].sort((a, b) => (b.beacon_contributed || 0) - (a.beacon_contributed || 0))[0];
    const topGold = [...players].sort((a, b) => (b.gold || 0) - (a.gold || 0))[0];

    $boardOverlay.innerHTML = `
      <div class="overlay-card" style="max-width:660px;">
        <div class="eyebrow">${citizensWin ? '🚢 구조선 도착! 깨어 있는 시민 승리!' : '🫧 달콤한 잠의 섬 — 소마 엔딩'}</div>
        <div class="overlay-title">${arch.title}</div>
        <div style="font-size:12px;color:#fde68a;margin-bottom:8px;">연계 철학자: ${escapeHtml(arch.philosopher)}</div>
        <div class="overlay-desc" style="background:rgba(250,247,240,0.95);color:#1e293b;padding:11px 14px;border-radius:12px;font-weight:600;">
          ${escapeHtml(arch.comment)}
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;font-size:12px;">
          <div style="background:rgba(255,255,255,0.06);padding:9px;border-radius:11px;">
            <div style="color:#94a3b8;">🫧 숨겨진 소마 요원</div>
            <strong style="color:#ddd6fe;">${somas.length ? somas.map(s => `${s.mask_emoji} ${escapeHtml(s.mask_name)}`).join(', ') : '없음 (폭풍 모드)'}</strong>
          </div>
          <div style="background:rgba(255,255,255,0.06);padding:9px;border-radius:11px;">
            <div style="color:#94a3b8;">🔥 최고의 봉화지기</div>
            <strong style="color:#fdba74;">${topFire ? `${topFire.mask_emoji} ${escapeHtml(topFire.mask_name)} (${topFire.beacon_contributed}개)` : '-'}</strong>
          </div>
          <div style="background:rgba(255,255,255,0.06);padding:9px;border-radius:11px;">
            <div style="color:#94a3b8;">💰 최다 골드 보유</div>
            <strong style="color:#7dd3fc;">${topGold ? `${topGold.mask_emoji} ${escapeHtml(topGold.mask_name)} (${topGold.gold}G)` : '-'}</strong>
          </div>
        </div>

        ${me.declaration ? `
          <div style="padding:10px 13px;border-radius:12px;background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.38);font-size:13px;margin-bottom:12px;">
            <strong>✍️ 나의 스무 살 한 문장:</strong> “${escapeHtml(me.declaration)}”
          </div>
        ` : `
          <div style="display:flex;gap:7px;margin-bottom:12px;">
            <input id="ending-decl-input" class="input" maxlength="140" placeholder="5일간의 항해를 마치며, 스무 살의 나에게 한 문장 남기기..." />
            <button type="button" id="ending-decl-save" class="btn btn-mint btn-sm" style="flex-shrink:0;">저장</button>
          </div>
        `}

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="ov-download-btn" class="btn btn-fire btn-sm">🖼️ 내 항로 지도 졸업 카드 저장 (PNG)</button>
          <button type="button" id="ov-map-peek-btn" class="btn btn-ghost btn-sm">🗺️ 내 발자국 항로 크게 보기</button>
          <button type="button" id="ov-reveal-btn" class="btn btn-ghost btn-sm">${me.revealed_name ? '🎭 가면 다시 쓰기' : '✨ 실명 공개하기'}</button>
        </div>
      </div>
    `;

    document.getElementById('ending-decl-save')?.addEventListener('click', async () => {
      const val = document.getElementById('ending-decl-input').value.trim();
      if (val.length < 2) return;
      await supabase.from('si_players').update({ declaration: val }).eq('id', me.id);
      showToast('✍️ 스무 살 선언이 기록되었습니다!');
      await refreshState();
    });
    document.getElementById('ov-download-btn').addEventListener('click', () => {
      downloadIslandPass({ room: state.room, player: getMe() });
      showToast('🖼️ 5일 항로 지도가 담긴 졸업 카드를 저장했어요!');
    });
    document.getElementById('ov-map-peek-btn').addEventListener('click', () => {
      endingMapPeek = true;
      lastOverlayKey = '';
      lastConsoleKey = '';
      renderOverlay();
      renderConsole();
    });
    document.getElementById('ov-reveal-btn').addEventListener('click', async () => {
      await supabase.from('si_players').update({ revealed_name: !me.revealed_name }).eq('id', me.id);
      await refreshState();
    });
  }
}

// ===================== CHAT & CLUES =====================
function renderPings() {
  $pingBar.innerHTML = TACTICAL_PINGS.map((p, i) => `
    <button type="button" class="ping-chip" data-pidx="${i}">${escapeHtml(p.label)}</button>
  `).join('');

  $pingBar.querySelectorAll('.ping-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = TACTICAL_PINGS[Number(btn.dataset.pidx)];
      if (p) sendChat(p.text, 'ping');
    });
  });
}

function renderChatAndClues() {
  const msgs = state.messages || [];
  const playersById = new Map(state.players.map(p => [p.id, p]));
  const isEnding = state.room?.phase === 'ending';

  const nearBottom = $chatMessages.scrollHeight - $chatMessages.scrollTop - $chatMessages.clientHeight < 90;
  $chatMessages.innerHTML = msgs.map(m => {
    const isMine = m.player_id && m.player_id === myPlayerId;
    const p = m.player_id ? playersById.get(m.player_id) : null;
    let who = `${m.sender_emoji || ''} ${m.sender_mask}`;
    if (isEnding && p && p.revealed_name) who += ` (${p.real_name})`;

    const cls = ['system', 'clue', 'gift'].includes(m.msg_type)
      ? `msg ${m.msg_type}`
      : m.msg_type === 'ping'
        ? `msg ping ${isMine ? 'mine' : ''}`
        : isMine
          ? 'msg mine'
          : 'msg';

    return `
      <div class="${cls}">
        ${m.msg_type !== 'system' ? `<div class="msg-who">${escapeHtml(who)}</div>` : ''}
        <div class="msg-bubble">${escapeHtml(m.content)}</div>
      </div>
    `;
  }).join('');

  if (nearBottom || msgs.length !== lastMsgCount) {
    $chatMessages.scrollTop = $chatMessages.scrollHeight;
  }
  lastMsgCount = msgs.length;

  // Clue Log tab
  const clues = state.room?.clue_log || [];
  $clueCount.textContent = clues.length;
  if (clues.length === 0) {
    $clueList.innerHTML = `<div style="text-align:center;padding:28px;color:#94a3b8;font-size:13px;">아직 수집된 단서가 없습니다.<br/>지도 왼쪽 <strong>🔭 질문의 등대</strong>에서 스캔해 보세요!</div>`;
  } else {
    $clueList.innerHTML = clues.slice().reverse().map(c => `
      <div style="background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);border-radius:12px;padding:10px 12px;font-size:12.5px;line-height:1.5;">
        <div style="color:#7dd3fc;font-weight:700;margin-bottom:3px;">DAY ${c.day} · ${escapeHtml(c.finder)}</div>
        <div>${escapeHtml(c.text)}</div>
      </div>
    `).join('');
  }
}

async function handleChatSubmit(e) {
  e.preventDefault();
  const txt = $chatInput.value.trim();
  if (!txt) return;
  $chatInput.value = '';
  await sendChat(txt, 'chat');
}

async function sendChat(text, msgType = 'chat') {
  const me = getMe();
  if (!me || !state.room) return;
  await supabase.from('si_messages').insert({
    room_code: roomCode,
    day: state.room.day || 1,
    player_id: me.id,
    sender_mask: me.mask_name,
    sender_emoji: me.mask_emoji,
    msg_type: msgType,
    content: text.slice(0, 240)
  });
}

init();
