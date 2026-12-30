// 시그널 아일랜드 2036 (Signal Island) — 설정
export const SUPABASE_URL = 'https://ypepdoaijzgopykytgcp.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_an_SWfKi3yh-NzqULIEEdQ_ewAD7_nV';
export const DEFAULT_ROOM_CODE = 'ISLAND26';

export const MAX_DAYS = 5;

// 총 약 24~28분 완결 타이머 (초) — 전원 완료 시 조기 자동 전환
export const PHASE_DURATIONS = {
  role_reveal: 16,   // 비밀 역할 확인 (16초)
  day: 110,          // 낮 행동: 보드 이동·채집·협동·등대 스캔·봉화 투입 (1분 50초)
  night_event: 38,   // 밤 폭풍 교과서 딜레마 선택 (38초)
  night_vote: 55,    // 밤 추리 & 해독실 투표 (55초)
  day_summary: 20    // 밤 결과 정산 & 다음 날 안내 (20초)
};

export const ACTIVE_PLAYER_WINDOW_SEC = 45;
