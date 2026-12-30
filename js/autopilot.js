// 시그널 아일랜드 2036 — 교사 없는 5일 자율 진행(Auto-Pilot) 엔진
import { supabase, getSyncedNowMs } from './supabase-client.js';
import { PHASE_DURATIONS, MAX_DAYS, ACTIVE_PLAYER_WINDOW_SEC } from './config.js';
import { getNightEvent } from './game-data.js';

let transitionInFlight = false;

export function getActivePlayers(players = []) {
  const nowMs = getSyncedNowMs();
  const windowMs = ACTIVE_PLAYER_WINDOW_SEC * 1000;
  const active = players.filter(p => nowMs - new Date(p.last_seen || p.created_at).getTime() <= windowMs);
  return active.length > 0 ? active : players;
}

export function getSecondsRemaining(room) {
  if (!room || !room.phase_ends_at) return null;
  return Math.max(0, Math.ceil((new Date(room.phase_ends_at).getTime() - getSyncedNowMs()) / 1000));
}

function futureIso(sec) {
  return new Date(getSyncedNowMs() + sec * 1000).toISOString();
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export async function postSystemMsg(roomCode, day, content, msgType = 'system') {
  await supabase.from('si_messages').insert({
    room_code: roomCode,
    day,
    player_id: null,
    sender_mask: msgType === 'clue' ? '질문의 등대 단서' : '시그널 아일랜드',
    sender_emoji: msgType === 'clue' ? '🔭' : '🔥',
    msg_type: msgType,
    content
  });
}

export async function atomicUpdateRoom(room, patch, sysMsg = null) {
  if (transitionInFlight) return false;
  transitionInFlight = true;
  try {
    const { data, error } = await supabase
      .from('si_rooms')
      .update({
        ...patch,
        version: (room.version || 1) + 1,
        updated_at: new Date(getSyncedNowMs()).toISOString()
      })
      .eq('room_code', room.room_code)
      .eq('version', room.version || 1)
      .select('*')
      .maybeSingle();

    if (error || !data) return false;
    if (sysMsg) await postSystemMsg(room.room_code, data.day, sysMsg);
    return true;
  } finally {
    transitionInFlight = false;
  }
}

// 게임 출항 + 비밀 역할 배정 (4명 이상: 소마 요원 1명, 7명 이상: 2명)
export async function startIslandGame(room, players) {
  if (!room || room.phase !== 'lobby') return false;
  const active = getActivePlayers(players);
  if (active.length === 0) return false;

  const somaCount = active.length >= 7 ? 2 : active.length >= 4 ? 1 : 0;
  const shuffled = [...active].sort(() => Math.random() - 0.5);
  const somaIds = new Set(shuffled.slice(0, somaCount).map(p => p.id));

  const ok = await atomicUpdateRoom(
    room,
    {
      phase: 'role_reveal',
      day: 1,
      beacon: 75,
      soma_fog: 0,
      clue_log: [],
      outcome: null,
      last_summary: null,
      phase_ends_at: futureIso(PHASE_DURATIONS.role_reveal)
    },
    somaCount > 0
      ? `🏝️ 시그널 아일랜드 생존 항해가 시작됩니다! 우리 가운데 숨어든 소마 요원은 총 ${somaCount}명. 5일 동안 봉화를 지켜 구조선을 부르세요!`
      : `🏝️ 시그널 아일랜드 항해가 시작됩니다! 5일 동안 폭풍 속에서 중앙 봉화불을 지켜 구조선을 부르세요!`
  );

  if (ok) {
    // Assign roles & reset player stats cleanly
    await Promise.all(
      players.map(p =>
        supabase.from('si_players').update({
          role: somaIds.has(p.id) ? 'soma' : 'citizen',
          node_id: 'beacon',
          ap: 3,
          wood: 1,
          gold: 10,
          soul: 70,
          kairos: 0,
          beacon_contributed: 0,
          sabotage_count: 0,
          gifts_given: 0,
          bridge_coops: 0,
          detox_until_day: 0,
          path_history: ['beacon'],
          ready_key: ''
        }).eq('id', p.id)
      )
    );
  }
  return ok;
}

// 매 초 & 상태 변화 시 자동 호출되는 5일 자율 진행 상태 머신
export async function checkAutoPilot(state) {
  const { room, players, votes } = state;
  if (!room || transitionInFlight) return false;
  const active = getActivePlayers(players);
  if (active.length === 0) return false;

  const secs = getSecondsRemaining(room);
  const timeUp = secs !== null && secs <= 0;

  // 0. Instant defeat check during active play if beacon hit 0 or fog hit 100
  if (['day', 'night_event', 'night_vote', 'day_summary'].includes(room.phase)) {
    if (room.beacon <= 0 || room.soma_fog >= 100) {
      return atomicUpdateRoom(
        room,
        { phase: 'ending', outcome: 'soma_win', phase_ends_at: null },
        room.beacon <= 0
          ? '🌑 중앙 봉화가 완전히 꺼지고 말았습니다... 구조선은 어둠 속을 지나쳐 갔습니다. 이제 모두의 정체와 항로가 공개됩니다!'
          : '🫧 섬 전체가 달콤한 소마 안개에 잠겼습니다... 이제 모두의 정체와 항로가 공개됩니다!'
      );
    }
  }

  // 1. LOBBY -> ROLE_REVEAL
  if (room.phase === 'lobby') {
    if (active.length >= 2 && active.every(p => p.ready_key === 'lobby')) {
      return startIslandGame(room, players);
    }
    return false;
  }

  // 2. ROLE_REVEAL -> DAY 1
  if (room.phase === 'role_reveal') {
    const allReady = active.every(p => p.ready_key === 'role_reveal');
    if (allReady || timeUp) {
      return atomicUpdateRoom(
        room,
        { phase: 'day', day: 1, phase_ends_at: futureIso(PHASE_DURATIONS.day) },
        '☀️ 1일차 낮이 밝았습니다! 지도의 인접 노드를 클릭해 이동(1 AP)하고 행동하세요. (행동력 3 AP)'
      );
    }
    return false;
  }

  // 3. DAY -> NIGHT_EVENT (Days 1-4) or ENDING (Day 5)
  if (room.phase === 'day') {
    const dayKey = `day-${room.day}`;
    const allDone = active.every(p => p.ap <= 0 || p.ready_key === dayKey);
    if (!allDone && !timeUp) return false;

    // Storm naturally drains beacon at dusk
    const stormDrain = [18, 22, 25, 28, 30][room.day - 1] || 24;
    const nextBeacon = clamp(room.beacon - stormDrain, 0, 100);

    // Day 5 final sunset -> Ending!
    if (room.day >= MAX_DAYS || nextBeacon <= 0) {
      const outcome = nextBeacon > 0 && room.soma_fog < 100 ? 'citizens_win' : 'soma_win';
      return atomicUpdateRoom(
        room,
        {
          phase: 'ending',
          beacon: nextBeacon,
          outcome,
          phase_ends_at: null
        },
        outcome === 'citizens_win'
          ? `🚢 5일차 밤, 활활 타오르는 봉화(잔여 ${nextBeacon}%)를 보고 구조선이 도착했습니다! 깨어 있는 시민들의 승리!`
          : `🌑 마지막 폭풍(${stormDrain}%)을 견디지 못하고 봉화가 꺼졌습니다... 이제 숨겨진 정체와 5일간의 항로가 공개됩니다!`
      );
    }

    const ev = getNightEvent(room.day);
    return atomicUpdateRoom(
      room,
      {
        phase: 'night_event',
        beacon: nextBeacon,
        current_event: ev,
        phase_ends_at: futureIso(PHASE_DURATIONS.night_event)
      },
      `🌙 ${room.day}일차 밤 폭풍으로 봉화가 -${stormDrain}% 약해졌습니다(현재 ${nextBeacon}%). 밤의 철학 딜레마에 투표하세요!`
    );
  }

  // 4. NIGHT_EVENT -> NIGHT_VOTE (if soma exists) or DAY_SUMMARY
  if (room.phase === 'night_event') {
    const dayVotes = votes.filter(v => v.day === room.day && v.vote_type === 'event');
    const voterIds = new Set(dayVotes.map(v => v.player_id));
    const allVoted = active.every(p => voterIds.has(p.id));
    if (!allVoted && !timeUp) return false;

    const ev = room.current_event || getNightEvent(room.day);
    const countA = dayVotes.filter(v => v.choice === 'A').length;
    const countB = dayVotes.filter(v => v.choice === 'B').length;
    const chosen = countA > countB ? ev.optionA : ev.optionB;

    const nextBeacon = clamp(room.beacon + (chosen.beaconDelta || 0), 0, 100);
    const nextFog = clamp(room.soma_fog + (chosen.fogDelta || 0), 0, 100);
    const hasSoma = players.some(p => p.role === 'soma');

    const summary = {
      day: room.day,
      eventTitle: ev.title,
      eventChosen: chosen.label,
      eventEffect: chosen.effect,
      countA,
      countB,
      detoxResult: null
    };

    const nextPhase = hasSoma ? 'night_vote' : 'day_summary';
    const nextDur = hasSoma ? PHASE_DURATIONS.night_vote : PHASE_DURATIONS.day_summary;

    const ok = await atomicUpdateRoom(
      room,
      {
        phase: nextPhase,
        beacon: nextBeacon,
        soma_fog: nextFog,
        last_summary: summary,
        phase_ends_at: futureIso(nextDur)
      },
      `⚡ 밤의 결정: [${chosen.label}] 채택 (${chosen.effect})`
    );

    if (ok) {
      // Apply global player resource delta from the event
      await Promise.all(
        players.map(p =>
          supabase.from('si_players').update({
            gold: Math.max(0, (p.gold || 0) + (chosen.goldDelta || 0)),
            soul: clamp((p.soul || 70) + (chosen.soulDelta || 0), 0, 100),
            kairos: Math.max(0, (p.kairos || 0) + (chosen.kairosDelta || 0))
          }).eq('id', p.id)
        )
      );
    }
    return ok;
  }

  // 5. NIGHT_VOTE -> DAY_SUMMARY
  if (room.phase === 'night_vote') {
    const suspectVotes = votes.filter(v => v.day === room.day && v.vote_type === 'suspect');
    const voterIds = new Set(suspectVotes.map(v => v.player_id));
    const allVoted = active.every(p => voterIds.has(p.id));
    if (!allVoted && !timeUp) return false;

    // Tally suspect votes
    const tally = {};
    for (const v of suspectVotes) {
      tally[v.choice] = (tally[v.choice] || 0) + 1;
    }
    const entries = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    const topChoice = entries.length > 0 ? entries[0][0] : 'SKIP';
    const topCount = entries.length > 0 ? entries[0][1] : 0;

    let nextBeacon = room.beacon;
    let nextFog = room.soma_fog;
    let detoxResult = { status: 'skipped', message: '아무도 해독실로 보내지 않고 밤을 넘겼습니다.' };
    let targetId = null;

    if (topChoice !== 'SKIP' && topCount >= 2) {
      const suspect = players.find(p => p.id === topChoice);
      if (suspect) {
        targetId = suspect.id;
        if (suspect.role === 'soma') {
          nextBeacon = clamp(nextBeacon + 18, 0, 100);
          nextFog = clamp(nextFog - 20, 0, 100);
          detoxResult = {
            status: 'caught',
            mask: `${suspect.mask_emoji} ${suspect.mask_name}`,
            message: `🎉 적발 성공! [${suspect.mask_emoji} ${suspect.mask_name}]은(는) 진짜 소마 요원이었습니다! 내일 해독실에 격리되며 봉화 +18%, 안개 -20%!`
          };
        } else {
          nextBeacon = clamp(nextBeacon - 6, 0, 100);
          detoxResult = {
            status: 'innocent',
            mask: `${suspect.mask_emoji} ${suspect.mask_name}`,
            message: `⚠️ 다수의 횡포(밀 《자유론》)! [${suspect.mask_emoji} ${suspect.mask_name}]은(는) 결백한 시민이었습니다. 신뢰가 흔들려 봉화 -6%!`
          };
        }
      }
    }

    const updatedSummary = {
      ...(room.last_summary || { day: room.day }),
      detoxResult
    };

    const ok = await atomicUpdateRoom(
      room,
      {
        phase: 'day_summary',
        beacon: nextBeacon,
        soma_fog: nextFog,
        last_summary: updatedSummary,
        phase_ends_at: futureIso(PHASE_DURATIONS.day_summary)
      },
      `🔍 밤의 추리 결과: ${detoxResult.message}`
    );

    if (ok && targetId) {
      await supabase
        .from('si_players')
        .update({ detox_until_day: room.day + 1 })
        .eq('id', targetId);
    }
    return ok;
  }

  // 6. DAY_SUMMARY -> NEXT DAY (day + 1)
  if (room.phase === 'day_summary') {
    const sumKey = `summary-${room.day}`;
    const allReady = active.every(p => p.ready_key === sumKey);
    if (!allReady && !timeUp) return false;

    const nextDay = room.day + 1;
    const ok = await atomicUpdateRoom(
      room,
      {
        phase: 'day',
        day: nextDay,
        phase_ends_at: futureIso(PHASE_DURATIONS.day)
      },
      `☀️ ${nextDay}일차 아침이 밝았습니다! (구조선 도착까지 ${MAX_DAYS - nextDay + 1}일 남음)`
    );

    if (ok) {
      // Refresh AP (burned out soul <= 0 or detoxed gets 2 AP instead of 3 AP)
      await Promise.all(
        players.map(p => {
          const penalized = (p.soul || 0) <= 0 || (p.detox_until_day || 0) >= nextDay;
          return supabase.from('si_players').update({
            ap: penalized ? 2 : 3,
            ready_key: ''
          }).eq('id', p.id);
        })
      );
    }
    return ok;
  }

  return false;
}
