// 시그널 아일랜드 2036 — 60fps 인터랙티브 2D Canvas 섬 보드판 렌더러
import { MAP_NODES, getNode } from './game-data.js';

export class IslandBoardCanvas {
  constructor(canvas, { onNodeClick }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onNodeClick = onNodeClick;

    this.state = null;
    this.myPlayerId = null;
    this.hoverNodeId = null;
    this.selectedNodeId = null;

    // Smooth pawn positions: playerId -> { x, y }
    this.pawnPos = new Map();
    // Fire embers & floating reward texts
    this.embers = [];
    this.floaters = [];
    this.rafId = null;
    this.time = 0;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.bindEvents();
    this.resize();
    this.startLoop();
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.canvas.parentElement);
    }

    this.canvas.addEventListener('mousemove', (e) => {
      const hit = this.hitTest(e);
      this.hoverNodeId = hit ? hit.id : null;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.hoverNodeId = null;
    });

    this.canvas.addEventListener('click', (e) => {
      const hit = this.hitTest(e);
      if (hit && this.onNodeClick) {
        this.onNodeClick(hit.id);
      }
    });
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(rect.width * dpr);
    const targetH = Math.floor(rect.height * dpr);
    this.dpr = dpr;
    this.width = rect.width;
    this.height = rect.height;
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setState(state, myPlayerId) {
    this.state = state;
    this.myPlayerId = myPlayerId;
  }

  spawnFloatingText(nodeId, text, color = '#fbbf24') {
    const node = getNode(nodeId);
    if (!node || !this.width) return;
    this.floaters.push({
      x: node.x * this.width,
      y: node.y * this.height - 26,
      text,
      color,
      life: 1.0
    });
  }

  hitTest(e) {
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const radius = Math.max(26, Math.min(34, this.width * 0.042));
    for (const node of MAP_NODES) {
      const nx = node.x * this.width;
      const ny = node.y * this.height;
      if (Math.hypot(mx - nx, my - ny) <= radius + 6) {
        return node;
      }
    }
    return null;
  }

  startLoop() {
    const step = () => {
      this.time += 0.016;
      this.draw();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  draw() {
    this.resize();
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.width || 600;
    const H = this.height || 440;
    const room = this.state?.room;
    const players = this.state?.players || [];
    const me = players.find(p => p.id === this.myPlayerId);
    const phase = room?.phase || 'lobby';
    const beacon = room?.beacon ?? 75;
    const fog = room?.soma_fog ?? 0;

    const isNight = ['night_event', 'night_vote', 'day_summary'].includes(phase);
    const isEnding = phase === 'ending';

    // 1. Animated Ocean Background
    const ocean = ctx.createLinearGradient(0, 0, 0, H);
    if (isNight) {
      ocean.addColorStop(0, '#070d1f');
      ocean.addColorStop(1, '#111d3a');
    } else if (isEnding) {
      ocean.addColorStop(0, '#172554');
      ocean.addColorStop(0.55, '#1e3a5f');
      ocean.addColorStop(1, '#451a03');
    } else {
      ocean.addColorStop(0, '#0b2545');
      ocean.addColorStop(1, '#134074');
    }
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, W, H);

    // Subtle ocean wave ripples
    ctx.strokeStyle = isNight ? 'rgba(148,163,184,0.08)' : 'rgba(125,211,252,0.12)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      const wy = ((i + 0.5) / 9) * H;
      ctx.beginPath();
      for (let wx = 0; wx <= W; wx += 24) {
        const dy = Math.sin(wx * 0.02 + this.time * 1.4 + i) * 3.5;
        if (wx === 0) ctx.moveTo(wx, wy + dy);
        else ctx.lineTo(wx, wy + dy);
      }
      ctx.stroke();
    }

    // 2. Organic Island Silhouette (Shore + Grass Highland)
    ctx.save();
    ctx.translate(W * 0.5, H * 0.51);
    const rx = W * 0.43;
    const ry = H * 0.41;

    // Shallow water aura
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.07, ry * 1.08, 0, 0, Math.PI * 2);
    ctx.fillStyle = isNight ? 'rgba(56,189,248,0.06)' : 'rgba(56,189,248,0.14)';
    ctx.fill();

    // Sand beach ring
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.12) {
      const wobble = 1 + 0.055 * Math.sin(a * 3 + 0.4) + 0.03 * Math.cos(a * 5);
      const px = Math.cos(a) * rx * wobble;
      const py = Math.sin(a) * ry * wobble;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = isNight ? '#3b352c' : '#9c8359';
    ctx.fill();

    // Inner lush island terrain
    ctx.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.12) {
      const wobble = 0.93 + 0.05 * Math.sin(a * 3 + 0.4) + 0.025 * Math.cos(a * 5);
      const px = Math.cos(a) * rx * wobble;
      const py = Math.sin(a) * ry * wobble;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const landGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, rx);
    if (isNight) {
      landGrad.addColorStop(0, '#1e293b');
      landGrad.addColorStop(1, '#0f1d2e');
    } else {
      landGrad.addColorStop(0, '#2a4d3f');
      landGrad.addColorStop(0.65, '#1d3c34');
      landGrad.addColorStop(1, '#18302c');
    }
    ctx.fillStyle = landGrad;
    ctx.fill();

    // Central Beacon Warm Firelight Glow
    if (beacon > 0) {
      const fireRadius = (80 + beacon * 1.9) * (0.95 + 0.05 * Math.sin(this.time * 7));
      const glow = ctx.createRadialGradient(0, -H * 0.01, 4, 0, -H * 0.01, fireRadius);
      glow.addColorStop(0, `rgba(251, 146, 60, ${0.22 + beacon * 0.0028})`);
      glow.addColorStop(0.5, `rgba(245, 158, 11, ${0.08 + beacon * 0.0012})`);
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -H * 0.01, fireRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Paths / Roads between Nodes
    const myNode = me ? getNode(me.node_id) : null;
    const canMove = phase === 'day' && me && me.ap > 0;
    const drawnEdges = new Set();

    for (const node of MAP_NODES) {
      for (const nbId of node.neighbors) {
        const edgeKey = [node.id, nbId].sort().join('--');
        if (drawnEdges.has(edgeKey)) continue;
        drawnEdges.add(edgeKey);
        const nb = getNode(nbId);

        const isReachableEdge = canMove && myNode &&
          ((myNode.id === node.id && myNode.neighbors.includes(nb.id)) ||
           (myNode.id === nb.id && myNode.neighbors.includes(node.id)));

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(node.x * W, node.y * H);
        ctx.lineTo(nb.x * W, nb.y * H);

        if (isReachableEdge) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = 3.5;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = -this.time * 24;
        } else {
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
          ctx.lineWidth = 2;
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4. Ending Path Constellation Replay (My 5-Day Footprints!)
    if (isEnding && me && Array.isArray(me.path_history) && me.path_history.length > 1) {
      ctx.save();
      ctx.beginPath();
      me.path_history.forEach((nid, idx) => {
        const n = getNode(nid);
        const px = n.x * W;
        const py = n.y * H;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4.5;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Landmark Nodes
    const nodeRadius = Math.max(22, Math.min(28, W * 0.036));
    const bridgeCount = players.filter(p => p.node_id === 'bridge').length;

    for (const node of MAP_NODES) {
      const nx = node.x * W;
      const ny = node.y * H;
      const isMine = me && me.node_id === node.id;
      const isReachable = canMove && myNode && myNode.neighbors.includes(node.id);
      const isHover = this.hoverNodeId === node.id;

      // Special pulsing ring for reachable nodes or Bridge needing a partner
      if (isReachable) {
        const pr = nodeRadius + 6 + Math.sin(this.time * 5) * 3;
        ctx.beginPath();
        ctx.arc(nx, ny, pr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (node.id === 'bridge' && bridgeCount === 1 && phase === 'day') {
        const pr = nodeRadius + 8 + Math.sin(this.time * 6) * 4;
        ctx.beginPath();
        ctx.arc(nx, ny, pr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.9)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Node circle
      ctx.beginPath();
      ctx.arc(nx, ny, isHover ? nodeRadius + 3 : nodeRadius, 0, Math.PI * 2);
      ctx.fillStyle = isMine ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.86)';
      ctx.fill();
      ctx.lineWidth = isMine ? 3.5 : isHover ? 3 : 2;
      ctx.strokeStyle = isMine ? '#fbbf24' : node.color;
      ctx.stroke();

      // Node Emoji
      ctx.font = `${Math.round(nodeRadius * 0.95)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.emoji, nx, ny + 1);

      // Node Title Pill below
      const label = node.name;
      ctx.font = '700 11.5px "Pretendard", "Apple SD Gothic Neo", sans-serif';
      const tw = ctx.measureText(label).width + 14;
      const ly = ny + nodeRadius + 13;

      ctx.fillStyle = isMine ? 'rgba(251, 191, 36, 0.92)' : 'rgba(11, 18, 36, 0.84)';
      this.roundRect(ctx, nx - tw / 2, ly - 10, tw, 20, 10);
      ctx.fill();
      ctx.fillStyle = isMine ? '#0f172a' : '#f1f5f9';
      ctx.fillText(label, nx, ly);

      // Hover move hint
      if (isHover && isReachable) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = '800 11px "Pretendard", sans-serif';
        ctx.fillText('▶ 클릭해 이동 (1 AP)', nx, ny - nodeRadius - 12);
      } else if (node.id === 'bridge' && bridgeCount === 1 && phase === 'day') {
        ctx.fillStyle = '#5eead4';
        ctx.font = '800 10.5px "Pretendard", sans-serif';
        ctx.fillText('🤝 1명 합류 대기!', nx, ny - nodeRadius - 12);
      }
    }

    // 6. Central Beacon Fire Embers
    if (beacon > 0) {
      if (Math.random() < 0.25 + beacon * 0.005) {
        const bNode = getNode('beacon');
        this.embers.push({
          x: bNode.x * W + (Math.random() - 0.5) * 18,
          y: bNode.y * H - 6,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -0.9 - Math.random() * 1.4,
          size: 2 + Math.random() * 3.2,
          life: 1.0
        });
      }
      for (let i = this.embers.length - 1; i >= 0; i--) {
        const em = this.embers[i];
        em.x += em.vx;
        em.y += em.vy;
        em.life -= 0.022;
        if (em.life <= 0) {
          this.embers.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.size * em.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, ${Math.round(120 + em.life * 120)}, 36, ${em.life})`;
        ctx.fill();
      }
    }

    // 7. Animated Player Pawns (clustered cleanly around their nodes)
    const byNode = new Map();
    for (const p of players) {
      if (!byNode.has(p.node_id)) byNode.set(p.node_id, []);
      byNode.get(p.node_id).push(p);
    }

    for (const [nid, list] of byNode.entries()) {
      const node = getNode(nid);
      const baseX = node.x * W;
      const baseY = node.y * H;

      list.forEach((p, idx) => {
        const angle = (idx / Math.max(1, list.length)) * Math.PI * 2 - Math.PI / 2;
        const spread = list.length === 1 ? nodeRadius + 6 : nodeRadius + 11;
        const targetX = baseX + Math.cos(angle) * spread;
        const targetY = baseY + Math.sin(angle) * (spread * 0.85) - 6;

        let cur = this.pawnPos.get(p.id);
        if (!cur) {
          cur = { x: targetX, y: targetY };
          this.pawnPos.set(p.id, cur);
        } else {
          cur.x += (targetX - cur.x) * 0.16;
          cur.y += (targetY - cur.y) * 0.16;
        }

        const isMe = p.id === this.myPlayerId;
        const pr = isMe ? 15 : 13;

        if (isMe) {
          ctx.beginPath();
          ctx.arc(cur.x, cur.y, pr + 4 + Math.sin(this.time * 5) * 1.8, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.9)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(cur.x, cur.y, pr, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = p.color || '#fbbf24';
        ctx.stroke();

        ctx.font = `${isMe ? 15 : 13}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.mask_emoji || '🦉', cur.x, cur.y + 1);
      });
    }

    // 8. Soma Purple Fog Mist (scales with soma_fog 0..100%)
    if (fog > 0) {
      const alpha = Math.min(0.48, fog * 0.0045);
      const mist = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.18, W * 0.5, H * 0.5, W * 0.65);
      mist.addColorStop(0, 'rgba(139, 92, 246, 0)');
      mist.addColorStop(1, `rgba(124, 58, 237, ${alpha})`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, W, H);
    }

    // 9. Floating Reward Popups
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y -= 0.7;
      f.life -= 0.014;
      if (f.life <= 0) {
        this.floaters.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = '800 14px "Pretendard", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
