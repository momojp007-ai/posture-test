// 캔버스에 선과 + 그리기

export function drawStick(ctx, pts, color, W, H, dash, lw) {
  ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.setLineDash(dash || []); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(pts.ear.x, pts.ear.y); ctx.lineTo(pts.sh.x, pts.sh.y); if (pts.hip) ctx.lineTo(pts.hip.x, pts.hip.y); ctx.stroke();
  for (const p of [pts.ear, pts.sh, pts.hip]) if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, lw * 1.6, 0, 7); ctx.fill(); }
  ctx.restore();
}
// 귀 위치 + 표시: 어두운 테두리를 둘러 밝은 배경에서도 보이게
export function drawPlus(ctx, x, y, r, color, lw) {
  ctx.save(); ctx.lineCap = 'round'; ctx.setLineDash([]);
  for (const [c, w] of [['rgba(0,0,0,.55)', lw + 3], [color, lw]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  }
  ctx.restore();
}
