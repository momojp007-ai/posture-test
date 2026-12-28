// 앱 본체: 측정·기록·거북s 탭
import { $, esc, fmtDate, flash } from './util.js';
import { KEY, korNum, store, SIDE_NAME, MODE_NAME, pickSide, normalize, save, S, person, curProfile } from './store.js';
import { ready } from './score.js';
import { startSession } from './capture.js';
import { renderCompany } from './company.js';

function setTab(name) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.tab === name);
  for (const t of ['measure', 'records', 'turtles']) $('tab-' + t).classList.toggle('hidden', t !== name);
  resetPending(); renderAll();
}
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });
document.querySelector('.ctx').addEventListener('click', e => { const b = e.target.closest('button[data-go]'); if (b) setTab(b.dataset.go); });
const scoreCol = s => s >= 80 ? 'var(--acc)' : s >= 50 ? 'var(--warn)' : 'var(--bad)';
export function renderAll() {
  const P = person(store.cur.personId), L = curProfile(false);
  // 측정 탭
  renderCompany();
  $('ctxWho').textContent = P.name;
  const hist = L?.history || [], last = hist[hist.length - 1];
  if (!ready(L)) {
    $('statCard').innerHTML = `<p class="sub">${esc(P.name)} · ${MODE_NAME[store.cur.camMode]} · ${SIDE_NAME[store.cur.side]}</p>
      <h3>${L?.ideal ? '바른 자세를 다시 찍어주세요' : L?.natural ? '바른 자세만 찍으면 돼요' : '기준 촬영이 필요해요'}</h3>
      <p class="sub">${L?.ideal ? '두 기준 자세가 거의 똑같이 찍혀서 점수를 낼 수 없어요. ' : ''}① 평소 자세 ② 내가 할 수 있는 가장 바른 자세를 한 번씩 찍어두면, 그 사이에서 매번 점수를 매겨요.</p>`;
  } else if (!last) {
    $('statCard').innerHTML = `<p class="sub">${esc(P.name)} · ${MODE_NAME[store.cur.camMode]} · ${SIDE_NAME[store.cur.side]}</p><h3>기준 촬영 완료</h3><p class="sub">이제 하루 한 번, 편한 시간에 지금 자세를 확인하세요. 자연 자세가 0점, 바른 자세가 100점이에요.</p>`;
  } else {
    const s = last.score;
    $('statCard').innerHTML = `<p class="sub">최근 점수 · ${fmtDate(last.t)}</p>
      <div style="display:flex;align-items:flex-end;gap:10px"><div class="bigscore" style="color:${scoreCol(s)}">${isNaN(s) ? '–' : Math.round(s)}</div><div class="sub" style="padding-bottom:6px">/ 100점</div></div>
      <p class="sub">${s >= 80 ? '바른 자세에 거의 도달했어요' : s >= 50 ? '절반 넘게 왔어요' : '자연 자세 쪽에 가까워요'} · 측정 ${hist.length}회</p>`;
  }
  for (const b of $('camSeg').children) b.setAttribute('aria-selected', b.dataset.cam === store.cur.camMode);
  for (const b of $('sideSeg').children) b.setAttribute('aria-selected', b.dataset.side === store.cur.side);
  $('acts').innerHTML = ready(L)
    ? `<button class="pri" data-act="check">지금 자세 확인</button><div class="two"><button class="ghost" data-act="rebase">기준 다시 찍기</button><button class="ghost" data-act="ideal">바른 자세만 다시</button></div>`
    : L?.natural
      ? `<button class="pri" data-act="ideal">바른 자세 찍기</button><button class="ghost" data-act="rebase">처음부터 다시</button>`
      : `<button class="pri" data-act="rebase">기준 촬영 시작</button>`;
  renderRecords(P, L);
  // 거북s 탭
  $('turtleList').innerHTML = store.people.map(p => {
    const mine = store.profiles.filter(x => x.personId === p.id);
    const nm = mine.reduce((a, x) => a + (x.history || []).length, 0);
    return `<button class="pick ${p.id === P.id ? 'on' : ''}" data-pid="${esc(p.id)}"><b>${esc(p.name)}</b><small>${mine.some(ready) ? '✓ 기준' : '기준 없음'} · 측정 ${nm}회</small></button>`;
  }).join('');
  // 설정 시트
  $('setVoice').checked = S.voice; $('setSep').value = S.sepMax; $('setRoll').value = S.rollTol; $('setPitch').value = S.pitchTol; $('setDist').value = S.distTol;
  $('vSep').textContent = S.sepMax; $('vRoll').textContent = '±' + S.rollTol + '°'; $('vPitch').textContent = '±' + S.pitchTol + '°'; $('vDist').textContent = '±' + Math.round(S.distTol * 100) + '%';
  const hasBase = store.profiles.some(x => x.natural);
  const kb = Math.round((localStorage.getItem(KEY) || '').length / 1024);
  const stale = hasBase && (!store.lastBackup || Date.now() - store.lastBackup > 7 * 864e5);
  $('backupInfo').innerHTML = `사진과 기록은 이 폰의 브라우저에만 있어요. 브라우저 데이터를 지우거나 폰을 바꾸면 사라지니 가끔 백업 파일로 저장해두세요. 거북가족 모두의 기록이 한 파일에 담겨요.<br>
    <span style="color:${stale ? 'var(--warn)' : 'var(--sub)'}">마지막 백업: ${store.lastBackup ? fmtDate(store.lastBackup) : '아직 없음'}</span> · 사용 중 약 ${kb}KB`;
}
function renderRecords(P, L) {
  $('recTitle').textContent = `${P.name} · ${MODE_NAME[store.cur.camMode]} · ${SIDE_NAME[store.cur.side]}`;
  const hist = (L?.history || []).filter(h => !isNaN(h.score));
  if (!hist.length) { $('recCard').innerHTML = `<div style="flex:1;display:grid;place-items:center;text-align:center"><p class="sub">${ready(L) ? '아직 측정 기록이 없어요.<br>측정 탭에서 지금 자세를 확인해보세요.' : '기준 사진이 아직 없어요.<br>측정 탭에서 기준부터 찍어주세요.'}</p></div>`; return; }
  const recent = hist.slice(-10), sc = hist.map(h => h.score), last7 = sc.slice(-7);
  const avg = last7.reduce((a, b) => a + b, 0) / last7.length;
  $('recCard').innerHTML = `<div class="stats"><div><b>${Math.round(avg)}</b><span class="sub">최근 평균</span></div><div><b>${Math.round(Math.max(...sc))}</b><span class="sub">최고</span></div><div><b>${hist.length}</b><span class="sub">측정 횟수</span></div></div>
    <div class="chart">${recent.map(h => `<div class="col"><span>${Math.round(h.score)}</span><i style="height:${Math.max(3, Math.min(100, h.score))}%;background:${scoreCol(h.score)}"></i></div>`).join('')}</div>
    <p class="sub" style="text-align:center">최근 ${recent.length}회 · ${fmtDate(recent[0].t)} ~ ${fmtDate(recent[recent.length - 1].t)}</p>`;
}

// ---------- 측정 탭 동작 ----------
$('camSeg').addEventListener('click', e => { const b = e.target.closest('button[data-cam]'); if (!b) return; store.cur.camMode = b.dataset.cam; pickSide(); save(); renderAll(); });
$('sideSeg').addEventListener('click', e => { const b = e.target.closest('button[data-side]'); if (!b) return; store.cur.side = b.dataset.side; save(); renderAll(); });
$('acts').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  flash('');
  const L = curProfile(true), act = b.dataset.act;
  if (act === 'check') startSession(L, 'check');
  if (act === 'rebase') {
    // 쓸 수 있는 기준이 있으면 사본에 찍고, 두 장을 다 찍었을 때만 바꿈 (중간에 취소해도 예전 기준이 남음)
    if (ready(L)) startSession({ ...L, natural: null, ideal: null, grav: null, headN: null }, 'natural', L);
    else { L.natural = L.ideal = null; L.grav = null; L.headN = null; save(); startSession(L, 'natural'); }
  }
  if (act === 'ideal') startSession(L, 'ideal');
});

// ---------- 거북s 탭 ----------
let pending = null;   // 한 번 더 누르면 지우는 버튼
function resetPending() { pending = null; $('btnDelTurtle').textContent = '삭제'; $('renameBox').classList.add('hidden'); }
$('turtleList').addEventListener('click', e => { const b = e.target.closest('button[data-pid]'); if (!b) return; store.cur.personId = b.dataset.pid; pickSide(); save(); resetPending(); renderAll(); });
$('btnAddTurtle').addEventListener('click', () => {
  const names = new Set(store.people.map(p => p.name));
  let k = 1; while (names.has('거북' + korNum(k))) k++;
  const p = { id: 'P' + Date.now().toString(36), name: '거북' + korNum(k) };
  store.people.push(p); store.cur.personId = p.id; save(); resetPending(); renderAll();
  flash(`${p.name} 추가! 측정 탭에서 기준을 찍어주세요.`);
});
$('btnRename').addEventListener('click', () => { const box = $('renameBox'); box.classList.toggle('hidden'); $('renameInput').value = person(store.cur.personId).name; if (!box.classList.contains('hidden')) $('renameInput').focus(); });
$('btnRenameOk').addEventListener('click', () => { const v = $('renameInput').value.trim().slice(0, 12); if (v) { person(store.cur.personId).name = v; save(); } resetPending(); renderAll(); });
$('renameInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnRenameOk').click(); });
$('btnDelTurtle').addEventListener('click', e => {
  if (store.people.length < 2) { flash('마지막 거북은 지울 수 없어요. 이름을 바꿔서 쓰세요.'); return; }
  const P = person(store.cur.personId);
  if (pending !== 'turtle') { pending = 'turtle'; e.currentTarget.textContent = '한 번 더 누르면 삭제'; return; }
  store.profiles = store.profiles.filter(x => x.personId !== P.id);
  store.people = store.people.filter(p => p !== P); normalize(); save(); resetPending(); renderAll();
  flash(`${P.name}의 기준과 기록을 지웠어요.`);
});
