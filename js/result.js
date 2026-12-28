// 결과 화면: 요약·비교·세부, 거북이 장면
import { $, esc, hasBatchim, fmtDate, flash, show } from './util.js';
import { save, pname } from './store.js';
import { METRICS, c01 } from './score.js';
import { drawStick } from './draw.js';
import { startSession } from './capture.js';
import { exportBackup } from './settings.js';
import { renderAll } from './home.js';

// ---------- 결과: 요약 / 비교 / 세부를 옆으로 넘김 ----------
const slides = $('slides');
function goSlide(i, smooth) { slides.scrollTo({ left: i * slides.clientWidth, behavior: smooth ? 'smooth' : 'auto' }); markSlide(i); }
function markSlide(i) { for (const b of $('resSeg').children) b.setAttribute('aria-selected', +b.dataset.i === i); }
$('resSeg').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) goSlide(+b.dataset.i, true); });
slides.addEventListener('scroll', () => markSlide(Math.round(slides.scrollLeft / Math.max(1, slides.clientWidth))), { passive: true });
$('btnResClose').addEventListener('click', () => { renderAll(); show('home'); });
export const imgCache = new Map();   // 최근에 쓴 8장만 기억
function loadImg(src) {
  const p = imgCache.get(src) || new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  imgCache.delete(src); imgCache.set(src, p);
  if (imgCache.size > 8) imgCache.delete(imgCache.keys().next().value);
  return p;
}
let showPhotos = true, lastCmp = null;
// 기록의 어깨점을 캔버스 기준점에 맞추고, 머리 크기로 배율을 맞춰 사진을 그림 (막대 그림과 같은 기준)
function drawPhoto(ctx, img, rec, alpha, cx, cy, scale) {
  if (!img || !rec.raw || !rec.headN) return;
  const tw = img.naturalWidth, th = img.naturalHeight;
  const k = scale / (rec.headN * th), f = rec.f || Math.sign(rec.pts.sh.x) || 1;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, cy); ctx.scale(k * f, k);
  ctx.drawImage(img, -rec.raw.sh.x * tw, -rec.raw.sh.y * th, tw, th);
  ctx.restore();
}
async function drawCompare(L, m) {
  lastCmp = [L, m];
  const c = $('cmp'), ctx = c.getContext('2d'), S0 = c.width;
  const scale = S0 * 0.08, cx = S0 * 0.45, cy = S0 * 0.32;
  // 이번 측정(기준 촬영 직후엔 처음 자연 자세)을 75%, 바른 자세를 25%로 겹침
  const cur = m || L.natural, ideal = L.ideal;
  const hasPhoto = !!(cur?.thumb || ideal?.thumb);
  $('btnPhoto').classList.toggle('hidden', !hasPhoto);
  const [ci, ii] = showPhotos && hasPhoto ? await Promise.all([cur?.thumb ? loadImg(cur.thumb) : null, ideal?.thumb ? loadImg(ideal.thumb) : null]) : [null, null];
  if (lastCmp[0] !== L || lastCmp[1] !== m) return;
  ctx.clearRect(0, 0, S0, S0);
  if (ci) drawPhoto(ctx, ci, cur, 0.75, cx, cy, scale);
  if (ii) drawPhoto(ctx, ii, ideal, 0.25, cx, cy, scale);
  if (ci || ii) { ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(0, 0, S0, S0); ctx.restore(); }
  const norm = (rec) => { const sh = rec.pts.sh, k = scale / rec.headLen; const t = p => p && ({ x: cx + (p.x - sh.x) * k, y: cy + (p.y - sh.y) * k }); return { ear: t(rec.pts.ear), sh: t(sh), hip: rec.trunk != null ? t(rec.pts.hip) : null }; };
  ctx.save(); ctx.strokeStyle = ci || ii ? 'rgba(255,255,255,.9)' : '#8a948f'; ctx.setLineDash([8, 10]); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, 20); ctx.lineTo(cx, S0 - 20); ctx.stroke(); ctx.restore();
  if (L.natural) drawStick(ctx, norm(L.natural), '#b4bbbf', S0, S0, [14, 10], 7);
  if (L.ideal) drawStick(ctx, norm(L.ideal), '#4a8a83', S0, S0, null, 9);
  if (m) drawStick(ctx, norm(m), '#d08a45', S0, S0, null, 7);
  ctx.save(); ctx.font = '600 28px "Pretendard Variable", sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(S0 - 214, S0 - 64, 194, 46); ctx.fillStyle = '#4b5357'; ctx.fillText('얼굴 방향 →', S0 - 198, S0 - 30); ctx.restore();
  $('photoNote').textContent = ci || ii ? `사진 겹침: ${m ? "이번 측정" : "처음 자연 자세"} 75% · 바른 자세 25%` : '';
}
$('btnPhoto').addEventListener('click', () => { showPhotos = !showPhotos; $('btnPhoto').textContent = showPhotos ? '사진 끄기' : '사진 켜기'; if (lastCmp) drawCompare(...lastCmp); });

function fmtV(M, v) { return v == null ? '측정 안 됨' : M.unit === '°' ? v.toFixed(1) + '°' : v.toFixed(2); }
// 촬영은 됐는데 저장이 안 된 경우: 결과는 보여주되 '저장 안 됨'과 다시 저장 버튼을 남김
function saveWarn(ok) {
  const b = $('saveWarn'); b.classList.toggle('hidden', ok);
  if (!ok) $('btnResave').onclick = () => { if (save()) { b.classList.add('hidden'); flash(''); } };
}
export function showResult(L, m, sc, ok = true) {
  saveWarn(ok);
  show('result'); $('resTitle').textContent = pname(L); requestAnimationFrame(() => goSlide(0));
  $('lgCur').classList.toggle('hidden', !m);
  if (!m) {
    const warn = METRICS.filter(M => L.natural[M.k] != null && L.ideal[M.k] != null && Math.abs(L.ideal[M.k] - L.natural[M.k]) < M.minDiff);
    const noHip = L.ideal.trunk == null || L.natural.trunk == null;
    $('resTop').innerHTML = `<h2>기준 촬영 완료</h2><p>${esc(pname(L))}의 평소 자세와 바른 자세를 ${ok ? '저장했어요' : '찍었지만 아직 저장하지 못했어요'}. 이제 하루 한 번, 편한 시간에 <b>지금 자세 확인</b>을 눌러 측정하세요. 자연 자세가 0점, 바른 자세가 100점이에요.</p>
      ${warn.length ? `<p style="color:var(--warn)">${warn.map(w => w.name).join(', ')}은(는) 두 자세의 차이가 너무 작아서 점수 계산에서 빠져요. 바른 자세를 조금 더 확실하게 만들어 다시 찍으면 좋아요.</p>` : ''}
      ${noHip ? `<p class="sub">골반이 화면에 잘 안 보여서 상체 기울기는 측정하지 않아요. 폰을 조금 더 멀리 두면 함께 측정할 수 있어요.</p>` : ''}
      <div style="margin-top:14px;padding:14px 16px;border-radius:14px;background:var(--acc-soft)"><p style="margin:0 0 10px;color:var(--acc-ink)">기준 사진은 이 폰 브라우저에만 있어요. 지금 백업 파일로 저장해두면 브라우저 데이터가 지워져도 다시 불러올 수 있어요.</p><button id="btnResBackup" style="width:100%">지금 백업하기</button></div>`;
    $('btnResBackup').onclick = exportBackup;
  } else {
    const s = sc.score, col = s >= 80 ? 'var(--acc)' : s >= 50 ? 'var(--warn)' : 'var(--bad)';
    const prev = (L.history || []).slice(-2, -1)[0];
    // 설명은 점수 오른쪽 빈 곳에 둬요 (거북이 장면 아래에 두면 잘려서 옮김)
    const desc = isNaN(s) ? '비교할 수 있는 지표가 없어요. 기준을 다시 찍어주세요.'
      : TURTLE_TEXT[turtleOf(s)] + (sc.over.length ? ` ${sc.over[0].name}${hasBatchim(sc.over[0].name) ? '이' : '가'} 바른 자세 기준보다 ${fmtV(sc.over[0], Math.abs(m[sc.over[0].k] - L.ideal[sc.over[0].k]))} 지나쳤어요. 기준만큼이면 충분해요.` : '');
    $('resTop').innerHTML = `<div class="sub">${esc(pname(L))} · ${fmtDate(m.t)}</div>
      <div class="scorerow"><div class="scorebox"><div class="score" style="color:${col}">${isNaN(s) ? '–' : Math.round(s)}</div><div>/ 100점</div><span class="sub">${prev ? `지난번 ${Math.round(prev.score)}점` : '첫 측정'}</span></div>
      <p class="scoretext">${desc}</p></div>`;
  }
  const rows = METRICS.map(M => {
    const p = sc?.parts.find(x => x.k === M.k);
    return `<div class="m"><div class="mh"><span>${M.name}</span><b>${m ? fmtV(M, m[M.k]) : fmtV(M, L.ideal[M.k])}</b></div>
      <span class="sub">자연 ${fmtV(M, L.natural[M.k])} → 바른 ${fmtV(M, L.ideal[M.k])}${p ? ` · 도달 ${Math.round(c01(p.p) * 100)}%${sc.over.some(o => o.k === M.k) ? ` · ${fmtV(M, Math.abs(m[M.k] - L.ideal[M.k]))} 지나침` : ''}` : ''}</span><div class="ref">수직 정렬 참고값 <b>${fmtV(M, M.ref)}</b>${(m || L.ideal)[M.k] != null ? ` · 지금 ${fmtV(M, Math.abs((m || L.ideal)[M.k] - M.ref))} 차이` : ''}</div></div>`;
  }).join('');
  showTurtle(m && !isNaN(sc.score) ? sc.score : null);
  const rec = m || L.ideal, tilted = rec.roll != null && rec.roll > 3;
  $('resMetrics').innerHTML = `<div class="mgrid">${rows}</div>
    ${tilted ? `<p style="color:var(--warn)">폰이 옆으로 ${rec.roll.toFixed(1)}° 기울어진 채 찍혀서 수직 정렬 참고값과의 비교가 부정확해요. 기준 때와 기울기가 다르면 점수도 조금 달라질 수 있어요.</p>` : ''}
    <details><summary>지표 설명 · 수직 정렬 참고값 출처</summary>
    ${m ? `<p class="sub" style="margin-bottom:8px">측정 흔들림: 목 각도 ±${m.neckSpread.toFixed(1)}° (연속 촬영 프레임 간 편차)</p>` : ''}
    ${METRICS.map(M => `<p class="sub" style="margin-bottom:8px"><b>${M.name}</b>: ${M.desc}. 수직 정렬 참고값 ${fmtV(M, M.ref)}는 ${M.refText}.</p>`).join('')}
    <p class="sub">기준값은 옆에서 본 이상적인 정렬, 즉 귓불·어깨(견봉)·골반(대전자)이 한 수직선 위에 오는 자세에서 나왔어요. 이 수직선 정렬은 임상 자세 평가에서 쓰는 표준이지만, 실제로 이 자세를 그대로 유지하는 사람은 거의 없어서 도달 목표라기보다 방향을 알려주는 기준으로 보세요.</p>
    <p class="sub">병원에서 거북목을 판정할 때는 귀와 목 뒤 뼈(제7경추)를 잇는 두개척추각(CVA)을 써요. 흔히 50° 이상을 정상으로, 그보다 작으면 거북목으로 봐요. 이 앱은 카메라로 목뼈를 찾을 수 없어서 어깨점을 대신 쓰기 때문에, 목 각도가 CVA보다 크게 나와요. 그래서 이 앱의 목 각도를 50°와 직접 비교하면 안 돼요.</p></details>`;
  drawCompare(L, m);
  $('btnRetry').onclick = () => startSession(L, m ? 'check' : 'ideal');
  $('btnRetry').textContent = m ? '다시 측정' : '바른 자세 다시';
}
$('btnHome').addEventListener('click', () => { renderAll(); show('home'); });

// ---------- 거북이 장면: 80점 이상 육지에서 엄지척 / 50~79점 바닷가까지 / 50점 미만 바다로 ----------
let turtleState = null;
const TURTLE_TEXT = {
  good: '엄지척! 자세가 좋아서 거북이가 육지에서 응원하고 있어요.',
  mid: '거북이가 바닷가까지 갔어요. 턱을 당기고 어깨를 펴면 돌아올 거예요.',
  bad: '자세가 무너져서 거북이가 바다로 엉금엉금 떠나버렸어요. 다음엔 꼭 붙잡아요.',
};
const turtleOf = score => score >= 80 ? 'good' : score >= 50 ? 'mid' : 'bad';
function showTurtle(score) {
  const card = $('turtleCard');
  card.classList.toggle('hidden', score == null);
  if (score == null) return;
  turtleState = turtleOf(score);
  const text = TURTLE_TEXT[turtleState];
  $('turtleText').textContent = text; card.setAttribute('aria-label', text);
  playTurtle();
}
function playTurtle() {
  const t = $('tt'); t.classList.remove('good', 'mid', 'bad');
  void t.getBoundingClientRect();   // 클래스를 뺐다 넣어 애니메이션을 처음부터 다시 재생
  t.classList.add(turtleState);
}
$('turtleCard').addEventListener('click', playTurtle);
