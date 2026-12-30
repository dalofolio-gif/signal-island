// 시그널 아일랜드 2036 — 10개 섬 거점 보드 지도, 역할, 밤 폭풍 딜레마, 철학자 유형 데이터

export const MASKS = [
  { name: '질문하는 올빼미', emoji: '🦉', color: '#fbbf24' },
  { name: '느린 거북이', emoji: '🐢', color: '#34d399' },
  { name: '봉화지기', emoji: '🔥', color: '#f97316' },
  { name: '새벽 항해사', emoji: '🧭', color: '#60a5fa' },
  { name: '조용한 등대', emoji: '🌙', color: '#a78bfa' },
  { name: '사막의 여우', emoji: '🦊', color: '#fb7185' },
  { name: '파도 고양이', emoji: '🌊', color: '#38bdf8' },
  { name: '작은 씨앗', emoji: '🌱', color: '#4ade80' },
  { name: '낡은 노트', emoji: '📖', color: '#f59e0b' },
  { name: '별빛 산책자', emoji: '✨', color: '#e879f9' },
  { name: '바람 여행자', emoji: '🕊️', color: '#2dd4bf' },
  { name: '빗속 피아니스트', emoji: '🎹', color: '#f472b6' }
];

// 10개 거점 보드판 (정규화 좌표 0~1)
export const MAP_NODES = [
  {
    id: 'beacon',
    name: '중앙 봉화대',
    emoji: '🔥',
    unit: '『파리 대왕』 · 연대',
    region: '중앙 정상',
    x: 0.50,
    y: 0.50,
    color: '#f97316',
    neighbors: ['forest', 'highway', 'bridge', 'plaza', 'greenhouse', 'cliff'],
    actionLabel: '🪵 장작 1개 투입 (봉화 +14%, ⭐+1)',
    actionDesc: '가진 장작을 봉화에 넣어 섬의 불씨를 살립니다. 5일 동안 꺼지지 않아야 전원 구조됩니다!',
    somaLabel: '🫧 몰래 재 뿌리기 (봉화 -16%, 안개 +16%, 💰+15)',
    quote: '“봉화가 꺼지면 구조선은 그냥 지나가 버린다.” — 골딩 『파리 대왕』'
  },
  {
    id: 'forest',
    name: '느린 숲길',
    emoji: '🌲',
    unit: 'I. 자아론 · 김득신·이지',
    region: '북서 숲',
    x: 0.25,
    y: 0.23,
    color: '#34d399',
    neighbors: ['beacon', 'lighthouse', 'highway'],
    actionLabel: '🪵 차분히 장작 채집 (🪵+2, ⭐+1)',
    actionDesc: '남들 속도에 휩쓸리지 않고 묵묵히 장작과 나만의 시간을 모읍니다.',
    quote: '“앞의 개가 짖는다고 따라 짖지 않는 어른이 되어라.” — 이지'
  },
  {
    id: 'lighthouse',
    name: '질문의 등대',
    emoji: '🔭',
    unit: 'I. 자아론 · 탈레스·소크라테스',
    region: '서쪽 해안',
    x: 0.12,
    y: 0.46,
    color: '#fbbf24',
    neighbors: ['forest', 'bridge', 'hill'],
    actionLabel: '🔍 소마 흔적 스캔 (추리 단서 획득, ⭐+1)',
    actionDesc: '섬을 비추어 숨겨진 소마 요원이나 결백한 시민에 대한 진짜 단서 1개를 밝혀냅니다.',
    quote: '“되묻지 않는 삶은 살 가치가 없다.” — 소크라테스'
  },
  {
    id: 'highway',
    name: '안정 고속도로',
    emoji: '🛣️',
    unit: 'I. 자아론 · 플라톤 풀밭',
    region: '북동 도로',
    x: 0.74,
    y: 0.22,
    color: '#60a5fa',
    neighbors: ['beacon', 'forest', 'mine', 'plaza'],
    actionLabel: '💰 빠른 스펙 쌓기 (💰+30, 💜마음 -12)',
    actionDesc: '남들이 부러워하는 골드가 빠르게 쌓이지만, 영혼의 여유가 조금씩 닳습니다.',
    quote: '“나쁜 풀밭에서 풀을 뜯으면 어느새 영혼에 스며든다.” — 플라톤'
  },
  {
    id: 'mine',
    name: '욕망의 광산',
    emoji: '💎',
    unit: 'II. 인간론 · 라캉·홉스',
    region: '동쪽 절벽',
    x: 0.88,
    y: 0.46,
    color: '#38bdf8',
    neighbors: ['highway', 'plaza', 'greenhouse'],
    actionLabel: '⛏️ 보물 채굴 (💰+25, 🪵+1, 💜마음 -15)',
    actionDesc: '골드와 장작을 동시에 챙기지만 과도한 욕망으로 마음 게이지가 크게 줄어듭니다.',
    quote: '“모든 욕망은 타인의 욕망에서 비롯된다.” — 라캉'
  },
  {
    id: 'bridge',
    name: '연대의 다리',
    emoji: '🤝',
    unit: 'III. 세계론 · 루소·하버마스',
    region: '서쪽 협곡',
    x: 0.28,
    y: 0.50,
    color: '#2dd4bf',
    neighbors: ['beacon', 'lighthouse', 'hill'],
    isCoop: true,
    actionLabel: '🤝 함께 건너기 (2인 이상 모여야 발동! 전원 🪵+3, 💜+15, ⭐+2)',
    actionDesc: '혼자서는 절대 못 건너는 다리! 친구 1명 이상과 같은 칸에 모이면 폭발적인 협동 보상을 얻습니다.',
    quote: '“일반 의지로 손을 잡을 때 비로소 시민적 자유가 태어난다.” — 루소'
  },
  {
    id: 'plaza',
    name: '터번의 광장',
    emoji: '👑',
    unit: 'IV. 가치론 · 간디·칸트',
    region: '동쪽 광장',
    x: 0.71,
    y: 0.50,
    color: '#facc15',
    neighbors: ['beacon', 'highway', 'mine', 'greenhouse'],
    isGift: true,
    actionLabel: '🎁 친구에게 마음·장작 선물하기 (나 ⭐+2)',
    actionDesc: '번아웃 직전이거나 장작이 필요한 친구에게 따뜻한 선물(💜+25 또는 🪵+1)을 보냅니다.',
    quote: '“남을 낮춰 본다고 내가 높아지지 않는다. 터번을 다시 두르라.” — 간디'
  },
  {
    id: 'hill',
    name: '세이모어의 언덕',
    emoji: '🎨',
    unit: 'IV. 가치론 · 아름다움',
    region: '남서 언덕',
    x: 0.23,
    y: 0.77,
    color: '#f472b6',
    neighbors: ['lighthouse', 'bridge', 'cliff'],
    actionLabel: '🎹 피아노 화음 연주 (💜마음 +22, ⭐카이로스 +2)',
    actionDesc: '당장 돈은 안 되지만, 지친 영혼을 숨 쉬게 하는 음악과 아름다움으로 마음을 회복합니다.',
    quote: '“아름다움은 좋은 삶에 대한 선망을 일깨운다.” — 피아니스트 세이모어'
  },
  {
    id: 'cliff',
    name: '한계 상황 절벽',
    emoji: '🦅',
    unit: 'II. 인간론 · 사르트르·야스퍼스',
    region: '남쪽 절벽',
    x: 0.50,
    y: 0.84,
    color: '#f59e0b',
    neighbors: ['beacon', 'hill', 'greenhouse'],
    actionLabel: '🎲 실존의 도약! (70% 대성공 🪵+3·⭐+2 / 30% 💜-15·🪵+1)',
    actionDesc: '실패할 자유를 안고 몸을 던지는 모험! 큰 보상을 얻거나 실패의 대가를 직접 감당합니다.',
    quote: '“인간은 스스로 미래를 기획하고 몸을 던지는 존재다.” — 사르트르'
  },
  {
    id: 'greenhouse',
    name: '소마 온실',
    emoji: '🫧',
    unit: 'II. 인간론 · 헉슬리·스피노자',
    region: '남동 해변',
    x: 0.76,
    y: 0.77,
    color: '#a78bfa',
    neighbors: ['beacon', 'mine', 'plaza', 'cliff'],
    actionLabel: '🫧 달콤한 안식 (💜마음 +30, 단 소마 안개 +6%)',
    actionDesc: '고통 없이 즉시 마음이 회복되지만, 섬 전체에 달콤한 소마 안개가 조금씩 퍼집니다.',
    somaLabel: '🫧 소마 안개 대량 확산 (안개 +18%, 봉화 -10%)',
    quote: '“수동적 쾌락에만 안주하는 욕망은 자기 긍정의 힘을 줄인다.” — 스피노자'
  }
];

export const NODE_MAP = new Map(MAP_NODES.map(n => [n.id, n]));

export const NIGHT_EVENTS = [
  {
    day: 1,
    unit: 'I. 자아론 · 이지 ‘따라 짖는 개’',
    title: '해변에 떠밀려 온 ‘자동 정답 기계’',
    desc: '버튼만 누르면 누구나 쉽게 보상을 얻는 기계가 발견되었습니다. 하지만 기계에 의존하면 스스로 생각하는 힘이 무뎌집니다.',
    optionA: {
      id: 'A',
      label: '🤖 기계를 켠다',
      effect: '전원 💰+20, 단 봉화 -6% & 안개 +6%',
      beaconDelta: -6,
      fogDelta: 6,
      goldDelta: 20,
      soulDelta: 0,
      kairosDelta: 0
    },
    optionB: {
      id: 'B',
      label: '🔭 부수고 스스로 묻는다',
      effect: '전원 ⭐카이로스 +1, 봉화 +6%',
      beaconDelta: 6,
      fogDelta: -4,
      goldDelta: 0,
      soulDelta: 0,
      kairosDelta: 1
    }
  },
  {
    day: 2,
    unit: 'II. 인간론 · 헉슬리 ‘소마’',
    title: '달콤한 소마 보급상자의 유혹',
    desc: '차가운 밤바람 속에 모든 피로와 불안을 잊게 해주는 소마 상자가 도착했습니다. 마실 것인가, 봉화에 태울 것인가?',
    optionA: {
      id: 'A',
      label: '🫧 나누어 마신다',
      effect: '전원 💜마음 +25, 단 봉화 -12% & 안개 +10%',
      beaconDelta: -12,
      fogDelta: 10,
      goldDelta: 0,
      soulDelta: 25,
      kairosDelta: 0
    },
    optionB: {
      id: 'B',
      label: '🔥 상자를 봉화에 태운다',
      effect: '봉화 +14%, 전원 💜마음 -6 & ⭐+1',
      beaconDelta: 14,
      fogDelta: -8,
      goldDelta: 0,
      soulDelta: -6,
      kairosDelta: 1
    }
  },
  {
    day: 3,
    unit: 'III. 세계론 · 『파리 대왕』 · 루소',
    title: '거대한 태풍 전야: 공동 창고 vs 개인 오두막',
    desc: '강풍이 봉화를 위협합니다. 개인 자원을 덜어 방풍벽을 세울 것인가, 각자 자기 오두막만 보강할 것인가?',
    optionA: {
      id: 'A',
      label: '🔥 모두의 방풍벽을 세운다',
      effect: '봉화 +18%, 전원 💰-10 & ⭐+2',
      beaconDelta: 18,
      fogDelta: -6,
      goldDelta: -10,
      soulDelta: 5,
      kairosDelta: 2
    },
    optionB: {
      id: 'B',
      label: '🛡️ 각자 오두막을 지킨다',
      effect: '전원 💰+18, 단 봉화 -15%',
      beaconDelta: -15,
      fogDelta: 6,
      goldDelta: 18,
      soulDelta: -5,
      kairosDelta: 0
    }
  },
  {
    day: 4,
    unit: 'IV. 가치론 · 간디 ‘발라순다람의 터번’ · 칸트',
    title: '최후의 밤: 소수 1명을 희생시킬 것인가?',
    desc: '“가장 점수가 낮은 1명의 자원을 몰수해 봉화에 넣으면 나머지가 편하게 구조된다!”라는 제안이 올라왔습니다.',
    optionA: {
      id: 'A',
      label: '👑 거절한다 — 존엄엔 가격표가 없다',
      effect: '전원 ⭐카이로스 +2 & 💜+10, 봉화 +6%',
      beaconDelta: 6,
      fogDelta: -8,
      goldDelta: 0,
      soulDelta: 10,
      kairosDelta: 2
    },
    optionB: {
      id: 'B',
      label: '⚖️ 다수의 생존을 위해 승인한다',
      effect: '봉화 +16%, 단 전원 💜마음 -22 & 안개 +10%',
      beaconDelta: 16,
      fogDelta: 10,
      goldDelta: 0,
      soulDelta: -22,
      kairosDelta: 0
    }
  }
];

export const TACTICAL_PINGS = [
  { label: '🔥 봉화 위험해요!', text: '🔥 중앙 봉화 불씨가 위험해요! 장작 있으신 분 투입 부탁해요!' },
  { label: '🤝 다리 합류 요청!', text: '🤝 연대의 다리에 왔어요! 딱 1명만 이쪽으로 와주실 분?' },
  { label: '🔭 등대 단서 봐주세요!', text: '🔭 질문의 등대에서 스캔했어요! 채팅창 단서 같이 확인해요!' },
  { label: '💜 마음(번아웃) 도와줘요!', text: '💜 마음 게이지가 간당간당해요... 터번의 광장에서 응원 좀 부탁해요!' },
  { label: '🪵 장작 캐러 갑니다!', text: '🪵 저는 느린 숲길/절벽에서 장작 캐서 봉화로 갈게요!' },
  { label: '🤔 어딘가 수상한데?', text: '🤔 방금 봉화나 안개 수치가 이상하게 변한 것 같지 않아요?' }
];

export function getNode(id) {
  return NODE_MAP.get(id) || MAP_NODES[0];
}

export function getNightEvent(day) {
  return NIGHT_EVENTS.find(e => e.day === day) || NIGHT_EVENTS[0];
}

export function getArchetype(player) {
  if (player.role === 'soma') {
    return {
      title: '🫧 그림자 속 소마 설계자',
      philosopher: '올더스 헉슬리 『멋진 신세계』',
      comment: '달콤한 편안함으로 모두를 잠재우려 했던 시스템 요원. 하지만 깨어 있는 질문 앞에서는 결국 흔들렸습니다.'
    };
  }
  if ((player.beacon_contributed || 0) >= 3) {
    return {
      title: '🔥 꺼지지 않는 봉화지기',
      philosopher: '장자크 루소 · 윌리엄 골딩',
      comment: '눈앞의 사냥보다 모두를 살리는 봉화의 불씨를 먼저 지켰습니다. 당신 덕분에 어른의 사회가 버텨낼 수 있었습니다.'
    };
  }
  if ((player.bridge_coops || 0) + (player.gifts_given || 0) >= 2) {
    return {
      title: '🤝 다리를 놓는 연대의 항해사',
      philosopher: '마하트마 간디 · 위르겐 하버마스',
      comment: '혼자 빨리 가는 대신 손을 내밀어 함께 다리를 건넜습니다. 타인의 존엄을 지키는 힘이 당신의 가장 큰 무기입니다.'
    };
  }
  if ((player.gold || 0) >= 65 && (player.beacon_contributed || 0) <= 1) {
    return {
      title: '💎 황금 고속도로의 개척자',
      philosopher: '자크 라캉 · 토마스 홉스',
      comment: '누구보다 빠르게 골드와 안정을 쌓아 올렸습니다. 이제 스무 살의 문턱에서 “이 욕망은 진짜 내 것인가?”를 한 번쯤 되물어 보세요.'
    };
  }
  if ((player.kairos || 0) >= 5) {
    return {
      title: '⏳ 카이로스를 줍는 사유자',
      philosopher: '아우구스티누스 · 세이모어 · 탈레스',
      comment: '시계바늘과 점수표 너머, 질문과 아름다움으로 자신만의 시간을 채웠습니다. 철학하는 영혼은 언제나 자유롭습니다.'
    };
  }
  return {
    title: '🧭 길을 찾는 스무 살의 탐험가',
    philosopher: '장폴 사르트르 · 카를 야스퍼스',
    comment: '정해진 정답 없이 직접 부딪히며 섬을 누볐습니다. 실존은 본질에 앞서며, 당신의 항로는 지금부터 그려집니다.'
  };
}
