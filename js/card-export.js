// 시그널 아일랜드 2036 — 5일 발자국 항로 지도 졸업 카드 PNG 생성기
import { MAP_NODES, getNode, getArchetype } from './game-data.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  let line = '';
  const lines = [];
  for (const ch of Array.from(text || '')) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
}

export function downloadIslandPass({ room, player }) {
  const W = 1080;
  const H = 1480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#070d1b');
  bg.addColorStop(0.5, '#111e38');
  bg.addColorStop(1, '#1a2744');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Frame
  roundRect(ctx, 44, 44, W - 88, H - 88, 34);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.48)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const arch = getArchetype(player);
  const winTxt = room.outcome === 'citizens_win' ? '🚢 구조선 도착 · 깨어 있는 시민 승리' : '🫧 달콤한 잠의 섬 · 소마 엔딩';

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 24px "Pretendard", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText('✦  SIGNAL ISLAND 2036 · 5일 생존 항로 기록  ✦', W / 2, 122);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Pretendard", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(arch.title, W / 2, 188);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px "Pretendard", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(`${player.mask_emoji} ${player.mask_name} (${player.real_name})  ·  ${winTxt}`, W / 2, 234);

  // Mini Island Map with Golden Footprint Path!
  const mapX = 96;
  const mapY = 276;
  const mapW = W - 192;
  const mapH = 500;
  roundRect(ctx, mapX, mapY, mapW, mapH, 26);
  ctx.fillStyle = '#0c2340';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Island ellipse inside map
  ctx.beginPath();
  ctx.ellipse(mapX + mapW * 0.5, mapY + mapH * 0.51, mapW * 0.43, mapH * 0.41, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1b3a34';
  ctx.fill();
  ctx.strokeStyle = '#9c8359';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Draw map edges
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
  ctx.lineWidth = 2;
  for (const n of MAP_NODES) {
    for (const nbId of n.neighbors) {
      const nb = getNode(nbId);
      ctx.beginPath();
      ctx.moveTo(mapX + n.x * mapW, mapY + n.y * mapH);
      ctx.lineTo(mapX + nb.x * mapW, mapY + nb.y * mapH);
      ctx.stroke();
    }
  }

  // Draw player's 5-day golden trail!
  const path = Array.isArray(player.path_history) ? player.path_history : ['beacon'];
  if (path.length > 1) {
    ctx.save();
    ctx.beginPath();
    path.forEach((nid, i) => {
      const n = getNode(nid);
      const px = mapX + n.x * mapW;
      const py = mapY + n.y * mapH;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();
  }

  // Draw nodes
  for (const n of MAP_NODES) {
    const nx = mapX + n.x * mapW;
    const ny = mapY + n.y * mapH;
    const visited = path.includes(n.id);
    ctx.beginPath();
    ctx.arc(nx, ny, visited ? 22 : 16, 0, Math.PI * 2);
    ctx.fillStyle = visited ? '#0f172a' : 'rgba(15,23,42,0.75)';
    ctx.fill();
    ctx.lineWidth = visited ? 3 : 1.5;
    ctx.strokeStyle = visited ? '#fbbf24' : n.color;
    ctx.stroke();

    ctx.font = `${visited ? 20 : 15}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n.emoji, nx, ny + 1);
  }

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fde68a';
  ctx.font = '700 20px "Pretendard", sans-serif';
  ctx.fillText(`🗺️ 5일간 내가 걸어온 황금 발자국 항로 (총 ${path.length}거점 방문)`, W / 2, mapY + mapH - 18);

  // 4 Stats Row
  const stats = [
    ['🔥 봉화 투입', `${player.beacon_contributed || 0}개`],
    ['💰 골드', `${player.gold || 0}G`],
    ['💜 마음(존엄)', `${player.soul || 0}`],
    ['⭐ 카이로스', `${player.kairos || 0}`]
  ];
  const sw = (W - 192 - 36) / 4;
  stats.forEach(([label, val], i) => {
    const sx = 96 + i * (sw + 12);
    roundRect(ctx, sx, 812, sw, 114, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 20px "Pretendard", sans-serif';
    ctx.fillText(label, sx + sw / 2, 854);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Pretendard", sans-serif';
    ctx.fillText(val, sx + sw / 2, 902);
  });

  // Philosopher Comment Box
  roundRect(ctx, 96, 956, W - 192, 168, 22);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fcd34d';
  ctx.font = '700 21px "Pretendard", sans-serif';
  ctx.fillText(`📖 나의 항로와 맞닿은 철학자 — ${arch.philosopher}`, 130, 1002);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '500 24px "Pretendard", sans-serif';
  wrapText(ctx, arch.comment, 130, 1046, W - 260, 36, 2);

  // Cream Declaration Card
  roundRect(ctx, 96, 1152, W - 192, 190, 24);
  ctx.fillStyle = '#faf7f0';
  ctx.fill();

  ctx.fillStyle = '#92400e';
  ctx.font = '700 21px "Pretendard", sans-serif';
  ctx.fillText('✍️ 스무 살을 맞이하는 나의 한 문장', 130, 1200);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 30px "Pretendard", sans-serif';
  const decl = player.declaration ? `“${player.declaration}”` : '“봉화를 지키고 스스로 묻는 어른으로 항해하겠습니다.”';
  wrapText(ctx, decl, 130, 1252, W - 260, 42, 2);

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '500 20px "Pretendard", sans-serif';
  ctx.fillText(`시그널 아일랜드 2036 · 항해실 ${room.room_code} · ${new Date().toLocaleDateString('ko-KR')}`, W / 2, 1396);

  const link = document.createElement('a');
  const safe = (player.real_name || player.mask_name || '항해사').replace(/[^\w가-힣]/g, '');
  link.download = `시그널아일랜드_항로카드_${safe}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
