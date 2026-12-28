// 촬영: 기울기 센서, 카메라, 위치 안내, 사진 찍기
import { $, esc, deg, median, std, flash, show } from './util.js';
import { store, SIDE_NAME, save, askPersist, S, pname } from './store.js';
import { usable, scoreOf } from './score.js';
import { say, beep } from './sound.js';
import { landmarker, loadModel, analyze } from './pose.js';
import { drawStick, drawPlus } from './draw.js';
import { showResult } from './result.js';
import { renderAll } from './home.js';

// ---------- 기울기 센서 ----------
let grav = null, gravSeen = false;
let motionOn = false;
function startMotion() {   // 권한 창을 기다리느라 음성·카메라 허용이 막히지 않게 기다리지 않음
  grav = null; gravSeen = false; motionOn = true;
  const on = () => { if (motionOn) addEventListener('devicemotion', onMotion); };
  try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().then(r => { if (r === 'granted') on(); }).catch(() => {}); else on(); } catch (e) {}
}
function stopMotion() { motionOn = false; removeEventListener('devicemotion', onMotion); }
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  const v = [a.x, a.y, a.z];
  grav = grav ? grav.map((g, i) => g * 0.85 + v[i] * 0.15) : v; gravSeen = true;
}
// 좌우(화면 안에서 돌아감)와 앞뒤(뒤로 젖혀짐)를 나눠서 비교. 같은 폰끼리 비교하므로 부호 규칙과 무관
function rp(g) { const n = Math.hypot(...g); return { roll: deg(Math.asin(Math.max(-1, Math.min(1, g[0] / n)))), pitch: deg(Math.asin(Math.max(-1, Math.min(1, g[2] / n)))) }; }
function tiltState(L) {
  if (!gravSeen || !grav || !L.grav) return null;
  const c = rp(grav), b = rp(L.grav);
  const dR = Math.abs(c.roll - b.roll), dP = Math.abs(c.pitch - b.pitch);
  const H = sess?.helper, rT = H ? Math.max(4, S.rollTol) : S.rollTol, pT = H ? Math.max(18, S.pitchTol) : S.pitchTol;   // 손에 들면 앞뒤 기울기는 넉넉하게
  return { dR, dP, rT, pT, ok: dR < rT && dP < pT, excess: Math.max(dR / rT, dP / pT) };
}
// 주차 센서처럼: 기준에 가까울수록 삐 소리가 빨라지고, 맞으면 높은 '딩'
let lastTick = 0, tiltWasOk = true;
function tiltSound(t, now) {
  if (!t) return;
  if (t.ok) { if (!tiltWasOk) { beep(1568, 220); say(sess?.helper ? '폰 각도 좋아요. 그대로 들고 계세요.' : '폰 각도 좋아요. 이제 옆으로 앉아주세요.', true); } tiltWasOk = true; return; }
  tiltWasOk = false;
  const gap = 120 + Math.min(1, (t.excess - 1) / 3) * 700;
  if (now - lastTick > gap) { beep(660, 60); lastTick = now; }
}
// ---------- 촬영 세션 ----------
const MODES = {
  natural: { title: '1/2 · 평소 자연스러운 자세', hint: '의자를 돌려 옆모습이 카메라를 향하게 앉고, 평소처럼 편하게 계세요. 정면의 한 지점을 보세요.', hold: 600, voiceStart: '의자를 돌려 옆으로 앉아주세요. 평소처럼 편하게 계시면 됩니다.' },
  ideal: { title: '2/2 · 내가 할 수 있는 가장 바른 자세', hint: '같은 자리에서 턱을 당기고 어깨를 펴서 가장 바른 자세를 만드세요. 준비되면 그대로 멈추세요.', hold: 1200, voiceStart: '이제 가장 바른 자세를 만들어 주세요. 준비되면 그대로 멈춰 계세요.' },
  check: { title: '지금 자세 확인', hint: '의자를 돌려 옆으로 앉으세요. 자세를 고치지 말고 그대로 계세요.', hold: 400, voiceStart: '의자를 돌려 옆으로 앉아주세요. 자세는 고치지 말고 그대로 계세요.' },
};
// 폰 들고 찍기용 안내 문구 (셀카 카메라)
Object.assign(MODES.natural, { hintH: '폰을 세로로 들고 옆모습이 머리부터 어깨까지 보이게 비춰주세요. 자세는 평소처럼 편하게요.', voiceH: '폰을 들고 옆모습을 비춰주세요. 자세는 평소처럼 편하게 계시면 됩니다.' });
Object.assign(MODES.ideal, { hintH: '폰은 그대로 두고, 턱을 당기고 어깨를 펴서 가장 바른 자세를 만드세요.', voiceH: '폰은 그대로 두고, 가장 바른 자세를 만들어 주세요.' });
Object.assign(MODES.check, { hintH: '폰을 들고 옆모습을 비춰주세요. 멈춰 있지 않아도 돼요. 맞는 순간을 골라 찍어요.', voiceH: '폰을 들고 옆모습을 비춰주세요. 자세는 고치지 말고 그대로 계세요.' });
const voiceOf = (mode, helper) => helper ? MODES[mode].voiceH : MODES[mode].voiceStart;
let sess = null, stream = null, raf = 0, wake = null;
const video = $('video'), ov = $('overlay'), octx = ov.getContext('2d');

// 준비 중 오류: 아직 이 촬영 화면이면 카메라를 끄고 이유를 남김 (이미 취소했으면 아무것도 안 함)
function camError(alive, text) { if (!alive()) return; stopCam(); $('checks').innerHTML = ''; $('msg').textContent = text; }
export async function startSession(L, mode, target = null) {
  // 사용자 클릭 안에서 권한 요청 (iOS)
  startMotion();
  if (S.voice && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); speechSynthesis.speak(u); }
  beep(1, 1);
  show('cam'); flash(''); $('camInfo').textContent = ''; $('checks').innerHTML = ''; $('prog').style.width = '0';
  const me = sess = { L, target, mode, helper: store.cur.camMode === 'helper', okSince: 0, samples: [], capturing: false, cap: [], t0: 0, done: false };
  const alive = () => sess === me;   // 준비 중에 취소·화면 이탈하면 이후 단계를 모두 멈춤
  setModeText();
  $('msg').textContent = '카메라와 모델을 준비하고 있어요…';
  try {
    if (!stream) {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: me.helper ? 960 : 720 } }, audio: false });
      if (!alive()) { s.getTracks().forEach(t => t.stop()); return; }   // 기다리는 사이 취소됐으면 바로 끔
      stream = s;
      for (const t of s.getVideoTracks()) t.addEventListener('ended', () => abortCam('카메라 연결이 끊겼어요. 다른 앱이 카메라를 쓰고 있지 않은지 확인하고 다시 시도해주세요.'));
    }
    if (me.helper) try { const tr = stream.getVideoTracks()[0], z = tr.getCapabilities?.().zoom; if (z) await tr.applyConstraints({ advanced: [{ zoom: z.min }] }); } catch (e) {}   // 팔이 짧아도 들어오게 가장 넓게
    if (!alive()) return;
    video.srcObject = stream; await video.play();
  } catch (e) { camError(alive, '카메라를 열 수 없어요. 카메라 권한을 허용했는지, 다른 앱이 쓰고 있지 않은지 확인해주세요.'); return; }
  try { await loadModel(); } catch (e) { console.error(e); camError(alive, '자세 인식 모델을 불러오지 못했어요. 인터넷 연결을 확인해주세요.'); return; }
  if (!alive()) return;
  try { wake = await navigator.wakeLock?.request('screen'); } catch (e) {}
  if (!alive()) { try { wake?.release(); } catch (e) {} wake = null; return; }
  say(voiceOf(mode, me.helper), true);
  setTimeout(() => { if (sess === me && !gravSeen) $('camInfo').textContent = '기울기 센서 없음: 기울기 확인을 건너뛰어요'; }, 1500);
  cancelAnimationFrame(raf); loop();
}
function setModeText() { const M = MODES[sess.mode]; $('camTitle').textContent = `${pname(sess.L)} · ${M.title}`; $('camHint').textContent = sess.helper ? M.hintH : M.hint; }

function stopCam() {
  cancelAnimationFrame(raf); sess = null; stopMotion();
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  try { video.pause(); video.srcObject = null; } catch (e) {}
  try { wake?.release(); } catch (e) {} wake = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
$('btnCancel').addEventListener('click', () => { const kept = sess?.target; stopCam(); renderAll(); show('home'); if (kept) flash('기준 촬영을 취소했어요. 이전 기준은 그대로예요.'); });
// 화면을 벗어나거나(홈 버튼, 전화, 다른 앱) 카메라가 끊기면 카메라와 분석을 확실히 끔 (짐소리 P0 수명주기)
function abortCam(reason) {
  const kept = sess?.target, camOpen = !$('cam').classList.contains('hidden');
  stopCam();
  if (camOpen) { renderAll(); show('home'); flash(reason + (kept ? ' 이전 기준은 그대로예요.' : '')); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) abortCam('화면을 벗어나서 카메라를 껐어요. 돌아오셨으면 다시 측정해주세요.'); });
addEventListener('pagehide', () => stopCam());

function evaluate(a) {
  const L = sess.L, checks = [], H = sess.helper;
  const add = (key, label, ok, fix) => checks.push({ key, label, ok, fix });
  add('vis', '귀·어깨 보임', a.visOk, '귀와 어깨가 잘 보이게 해주세요. 머리카락이나 옷이 가리지 않게요.');
  add('frame', '화면 안', a.inFrame, H ? '머리부터 어깨까지 화면 안에 들어오게 비춰주세요.' : '머리와 어깨가 화면 안에 들어오게 위치를 맞춰주세요.');
  const sepOk = a.sep < (H ? Math.max(1.1, S.sepMax) : S.sepMax), now = performance.now();
  // 기준을 찍은 뒤에는 '기준 때와 같은 방향을 보는지'만 비교 (화면 좌우가 뒤집히는 폰에서도 맞음)
  const want = L.natural?.face || (L.side === 'L' ? -1 : 1);
  let same = !L.side || a.face === want;
  if (!same && sess.mode === 'natural' && sess.wrongSince && now - sess.wrongSince > 6000) sess.trust = true;   // 처음 기준 때 6초 넘게 다르게 읽히면 사용자가 고른 쪽을 믿음
  if (sess.trust && sess.mode === 'natural') same = true;
  if (same || !sepOk) sess.wrongSince = 0; else if (!sess.wrongSince) sess.wrongSince = now;
  const wrong = !!sess.wrongSince && now - sess.wrongSince > 1000;   // 잠깐 잘못 읽은 것은 반대쪽이라고 말하지 않음
  const sideMatch = same, seen = L.side === 'L' ? 'R' : 'L';
  add('side', '정확한 측면', sepOk && sideMatch,
    sepOk && !wrong ? '좋아요. 그대로 계세요.' : wrong ? H ? `${SIDE_NAME[seen]} 옆모습이 보여요. 폰을 ${SIDE_NAME[L.side]}으로 옮겨 들어주세요.` : `${SIDE_NAME[seen]} 옆모습이 보여요. ${SIDE_NAME[L.side]} 어깨가 폰을 향하게 돌아앉아 주세요.` : H ? (a.camDir < 0 ? '폰이 얼굴 앞쪽에 있어요. 등 쪽으로 조금 옮겨주세요.' : '폰이 등 쪽에 있어요. 얼굴 앞쪽으로 조금 옮겨주세요.')
      : (a.camDir < 0 ? '몸 앞쪽이 보여요. 의자를 폰 반대쪽으로 조금 더 돌려주세요.' : '등이 보여요. 의자를 폰 쪽으로 조금 돌려주세요.'));
  if (L.headN) {
    const r = a.headN / L.headN;
    add('dist', '거리', Math.abs(r - 1) < (H ? Math.max(0.4, S.distTol) : S.distTol), H ? (r > 1 ? '폰을 조금 더 멀리 들어주세요.' : '폰을 조금 더 가까이 들어주세요.') : r > 1 ? '카메라에서 조금 멀어져 주세요.' : '카메라에 조금 가까이 와주세요.');
  } else {
    add('dist', '거리', a.headN > 0.035 && a.headN < (H ? 0.3 : 0.2), H ? (a.headN >= 0.3 ? '폰을 조금 더 멀리 들어주세요.' : '폰을 조금 더 가까이 들어주세요.') : a.headN >= 0.2 ? '카메라에서 조금 멀어져 주세요.' : '카메라에 조금 가까이 와주세요.');
  }
  return checks;
}

function loop() {
  raf = requestAnimationFrame(loop);
  if (!sess || sess.done || video.readyState < 2) return;
  const W = video.videoWidth, H = video.videoHeight;
  if (ov.width !== W) { ov.width = W; ov.height = H; }
  const now = performance.now();
  // 폰 각도를 먼저 맞춤 (사람이 앉기 전에도 동작)
  const t = tiltState(sess.L);
  if (!sess.helper) tiltSound(t, now);
  if (t && !t.ok && !sess.capturing && !sess.helper) {
    octx.clearRect(0, 0, W, H); drawGhost(W, H);
    $('checks').innerHTML = `<span class="${t.dR < S.rollTol ? 'ok' : 'no'}">좌우 기울기 차이 ${t.dR.toFixed(1)}° / ${S.rollTol}°</span><span class="${t.dP < S.pitchTol ? 'ok' : 'no'}">앞뒤 기울기 차이 ${t.dP.toFixed(1)}° / ${S.pitchTol}°</span>`;
    $('msg').textContent = t.dR >= S.rollTol ? '폰이 옆으로 기울었어요. 폰 아랫면이 책상에 평평하게 닿게 세워주세요' : '폰을 기대는 각도를 천천히 바꿔보세요. 삐 소리가 빨라지면 맞아가는 거예요';
    say('폰 각도를 맞춰주세요. 소리가 빨라지는 쪽으로 천천히 움직이세요.');
    sess.okSince = 0; sess.samples = []; return;
  }
  let res; try { res = landmarker.detectForVideo(video, now); } catch (e) { return; }
  octx.clearRect(0, 0, W, H);
  drawGhost(W, H);
  const lm = res.landmarks && res.landmarks[0];
  if (!lm) { renderChecks([]); $('msg').textContent = '사람이 보이지 않아요'; say(sess.helper ? '상체가 화면에 보이게 비춰주세요.' : '카메라에 상체가 보이게 앉아주세요.'); sess.okSince = 0; return; }
  const a = analyze(lm, W, H);
  drawLive(a);
  const checks = evaluate(a);
  if (t) checks.unshift({ label: t.ok ? '폰 각도 OK' : '폰 각도', ok: t.ok, fix: t.dR >= t.rT ? '폰이 옆으로 기울었어요. 똑바로 세워 들어주세요.' : '폰이 앞이나 뒤로 많이 기울었어요. 조금 더 세워 들어주세요.' });
  renderChecks(checks);
  const bad = checks.find(c => !c.ok);

  if (sess.helper) { collectHand(a, bad, now); return; }
  if (sess.capturing) { captureFrame(a, !bad, now); return; }

  if (bad) { sess.okSince = 0; sess.samples = []; $('msg').textContent = bad.fix; say(bad.fix); return; }
  // 귀를 흰 +(바른 자세 때 귀 자리)에 맞추도록 앞/뒤 안내
  const eg = seatGuide(a, now);
  if (eg) { sess.okSince = 0; sess.samples = []; $('msg').textContent = eg; say(eg); return; }
  // 정지 확인
  sess.samples.push({ t: now, neck: a.neck, x: a.ear.nx, y: a.ear.ny });
  sess.samples = sess.samples.filter(s => now - s.t < 600);
  const still = sess.samples.length > 5 && std(sess.samples.map(s => s.neck)) < 1.5 && std(sess.samples.map(s => s.x)) < 0.008 && std(sess.samples.map(s => s.y)) < 0.008;
  if (!still) { sess.okSince = 0; $('msg').textContent = '좋아요. 그대로 멈춰 계세요'; say('좋아요. 그대로 멈춰 계세요.'); return; }
  if (!sess.okSince) sess.okSince = now;
  if (now - sess.okSince >= MODES[sess.mode].hold) {
    sess.capturing = true; sess.cap = []; sess.t0 = now; beep(880); say('촬영합니다. 움직이지 마세요.', true);
  }
}

// 폰 들고 찍기: 손은 계속 흔들리므로 멈춰 있으라고 하지 않고, 조건이 맞는 순간의 화면만 모아 중앙값을 씀
const HAND_N = 16, HAND_MS = 800, IDEAL_PREP = 6000;
function collectHand(a, bad, now) {
  if (!sess.t0) sess.t0 = now;
  if (sess.mode === 'ideal') {   // 안내를 듣고 자세를 바꿀 시간을 충분히 줌
    const left = Math.ceil((IDEAL_PREP - (now - sess.t0)) / 1000);
    if (left > 0) { sess.cap = []; $('msg').textContent = `턱을 당기고 어깨를 펴 주세요. ${left}초 뒤에 찍어요`; return; }
  }
  sess.cap = sess.cap.filter(x => now - x.t < 6000);
  if (bad) {
    if (!sess.badSince) sess.badSince = now;
    if (now - sess.badSince > 700) { $('msg').textContent = bad.fix; say(bad.fix); }   // 잠깐 벗어난 건 말하지 않음
  } else {
    sess.badSince = 0; sess.cap.push({ t: now, a });
    if (sess.cap.length === 8) sess.thumb = snapshot();
    $('msg').textContent = '좋아요. 찍고 있어요';
  }
  $('prog').style.width = Math.min(100, sess.cap.length / HAND_N * 100) + '%';
  if (bad || sess.cap.length < HAND_N || now - sess.cap[0].t < HAND_MS) return;
  if (std(sess.cap.map(x => x.a.neck)) > 5) { sess.cap = sess.cap.slice(-HAND_N / 2); return; }   // 자세가 바뀌는 중이면 조금 더 모음
  const good = sess.cap.map(x => x.a);
  $('prog').style.width = '0'; sess.cap = []; sess.t0 = 0; sess.badSince = 0;
  if (!sess.thumb) sess.thumb = snapshot();
  saveShot(good);
}

const CAP_MS = 1600;
function captureFrame(a, ok, now) {
  const p = Math.min(1, (now - sess.t0) / CAP_MS);
  $('prog').style.width = (p * 100) + '%';
  $('msg').textContent = '촬영 중… 움직이지 마세요';
  sess.cap.push(ok ? a : null);
  if (ok && sess.cap.filter(Boolean).length === 8) sess.thumb = snapshot();
  if (p < 1) return;
  $('prog').style.width = '0';
  const good = sess.cap.filter(Boolean);
  sess.capturing = false;
  if (good.length < 8 || good.length / sess.cap.length < 0.6) {
    sess.okSince = 0; say('움직임이 있어서 다시 찍을게요.', true); $('msg').textContent = '다시 촬영할게요'; return;
  }
  saveShot(good);
}
function saveShot(good) {
  beep(1320, 160);
  showDone();
  const neckArr = good.map(g => g.neck), shArr = good.filter(g => g.trunk != null).map(g => g.trunk);
  const m = {
    neck: median(neckArr), neckSpread: std(neckArr),
    headFwd: median(good.map(g => g.headFwd)),
    trunk: shArr.length >= good.length * 0.6 ? median(shArr) : null,
    side: good[0].side, f: good[0].f, face: Math.sign(good.reduce((x, g) => x + g.face, 0)) || 1, headN: median(good.map(g => g.headN)),
    pts: ['ear', 'sh', 'hip', 'nose'].reduce((o, k) => (o[k] = { x: median(good.map(g => g[k].x * g.f)), y: median(good.map(g => g[k].y)) }, o), {}),
    headLen: median(good.map(g => g.headLen)),
    raw: ['ear', 'sh', 'hip'].reduce((o, k) => (o[k] = { x: median(good.map(g => g[k].nx)), y: median(good.map(g => g[k].ny)) }, o), {}),
    thumb: sess.thumb || null, t: Date.now(), roll: gravSeen && grav ? Math.abs(rp(grav).roll) : null,
  };
  finishCapture(m);
}
// 꼭 필요한 기준 사진만, 낮은 해상도 JPEG로 저장 (짐소리 6장). 측정 기록에는 사진을 남기지 않고 수치만 저장
function snapshot() {
  try {
    const c = document.createElement('canvas'); const s = 480 / video.videoHeight; c.width = Math.round(video.videoWidth * s); c.height = 480; c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.75);
    if (!url.startsWith('data:image/jpeg')) console.warn('JPEG 인코딩 미지원: 다른 형식으로 저장됨');
    return url;
  } catch (e) { return null; }
}

// 사진이 다 찍히면 화면 가운데 "촬영 완료"를 잠깐 띄워요 (소리를 꺼도 보이게)
let doneTimer = 0;
function showDone() {
  const t = $('doneToast'); if (!t) return;
  t.classList.remove('hidden'); void t.offsetWidth;
  try { navigator.vibrate?.(60); } catch (e) {}
  clearTimeout(doneTimer); doneTimer = setTimeout(() => t.classList.add('hidden'), 1600);
}
function finishCapture(m) {
  const L = sess.L, mode = sess.mode;
  if (mode === 'natural') {
    L.natural = m; L.cam = sess.helper ? 'helper' : 'self'; L.headN = m.headN; L.grav = gravSeen && grav ? [...grav] : null; const ok = sess.target ? true : save(); askPersist();
    say(ok ? '촬영 완료. 평소 자세를 찍었어요.' : '촬영은 했지만 저장 공간이 부족해서 저장하지 못했어요.', true);
    sess.mode = 'ideal'; sess.okSince = 0; sess.samples = []; setModeText();
    $('msg').textContent = '촬영 완료! 이제 바른 자세를 만들어 주세요';
    sess.done = true;
    const me = sess;   // 그 사이 취소하고 새로 시작한 촬영은 건드리지 않음
    setTimeout(() => { if (sess !== me) return; sess.done = false; say(voiceOf('ideal', sess.helper), true); }, 2200);
    return;
  }
  if (mode === 'ideal' && !usable(L.natural, m)) {   // 평소 자세와 거의 같으면 저장하지 않고 다시
    sess.tries = (sess.tries || 0) + 1; sess.okSince = 0; sess.samples = []; sess.cap = []; sess.t0 = 0; sess.thumb = null;
    if (sess.tries >= 3) {
      const kept = sess.target; stopCam(); say('두 자세의 차이가 작아요. 평소 자세부터 다시 찍어주세요.', true); renderAll(); show('home');
      flash('평소 자세와 바른 자세의 차이가 너무 작아서 점수를 낼 수 없어요. 평소 자세를 찍을 때 자세를 고치지 말고 편하게 앉아 주세요. ' + (kept ? '이전 기준은 그대로예요.' : '‘처음부터 다시’를 눌러주세요.')); return;
    }
    const t = '평소 자세와 거의 같아요. 턱을 더 당기고 어깨를 더 펴 주세요.';
    $('msg').textContent = t; say(t, true); sess.done = true;
    const me = sess; setTimeout(() => { if (sess === me) sess.done = false; }, 3500); return;
  }
  if (mode === 'ideal') {
    const T = sess.target;
    if (T) Object.assign(T, { natural: L.natural, ideal: m, cam: L.cam, headN: L.headN, grav: L.grav }); else L.ideal = m;
    const ok = save(); stopCam();   // 카메라를 끄면 음성도 멈추므로 끈 다음에 말함
    say(ok ? '촬영 완료. 바른 자세 기준을 저장했어요.' : '촬영은 했지만 저장하지 못했어요.', true);
    showResult(T || L, null, null, ok); return;
  }
  const sc = scoreOf(L, m);
  if (isNaN(sc.score)) { stopCam(); say('점수를 낼 수 없어요. 다시 찍어주세요.', true); renderAll(); show('home'); flash('점수를 낼 수 없었어요. 바른 자세를 다시 찍은 뒤 측정해주세요.'); return; }
  L.history = L.history || [];
  L.history.push({ t: m.t, score: sc.score, neck: m.neck, trunk: m.trunk, headFwd: m.headFwd, pts: m.pts, headLen: m.headLen });
  if (L.history.length > 300) L.history = L.history.slice(-300);
  const ok = save(); stopCam();
  say(`촬영 완료. ${Math.round(sc.score)}점입니다.${ok ? '' : ' 기록은 저장하지 못했어요.'} ${sc.score >= 80 ? '바른 자세를 잘 유지하고 있어요.' : sc.score >= 50 ? '조금만 더 신경 써 볼까요.' : '자연 자세 쪽에 가까워요. 턱을 당기고 어깨를 펴 보세요.'}`, true);
  showResult(L, m, sc, ok);
}
function drawGhost(W, H) {
  if (sess.mode === 'check') return;   // 평소 자세를 잴 때 바른 자세 선을 보여주면 거기에 맞추게 되므로 그리지 않음
  const L = sess.L, ref = L.ideal || L.natural; if (!ref?.raw) return;
  const P = k => ({ x: ref.raw[k].x * W, y: ref.raw[k].y * H });
  drawStick(octx, { ear: P('ear'), sh: P('sh'), hip: ref.trunk != null ? P('hip') : null }, 'rgba(255,255,255,.45)', W, H, [10, 10], Math.max(3, W / 300));
  // 기준 때 귀가 있던 자리: 흰 + (여기에 귀를 맞춰요)
  if (sess.helper) return;   // 손에 들 때는 귀 자리를 맞추지 않아도 됨
  const e = P('ear'); drawPlus(octx, e.x, e.y, Math.max(18, W / 22), '#fff', Math.max(4, W / 200));
}
function drawLive(a) {
  const W = ov.width, lw = Math.max(3, W / 250);
  octx.save(); octx.strokeStyle = 'rgba(31,157,107,.8)'; octx.setLineDash([6, 8]); octx.lineWidth = 2;
  octx.beginPath(); octx.moveTo(a.sh.x, 0); octx.lineTo(a.sh.x, ov.height); octx.stroke(); octx.restore();
  drawStick(octx, { ear: a.ear, sh: a.sh, hip: a.hipOk ? a.hip : null }, a.visOk ? '#2fd08f' : '#e0782f', W, ov.height, null, lw);
  // 지금 찾은 귀 위치: 색 + (흰 + 와 겹치면 기준과 같은 자리)
  drawPlus(octx, a.ear.x, a.ear.y, Math.max(12, W / 32), a.visOk ? '#2fd08f' : '#e0782f', Math.max(3, W / 260));
}
// 앉은 자리가 평소 기준 때와 많이 다르면 의자를 옮기라고 안내해요. 측정(check) 때만 써요.
function seatGuide(a, now) {   // 앉은 자리 확인: 귀는 자세에 따라 움직이니 어깨로 봄
  const ref = sess.mode === 'check' && sess.L.natural?.raw?.sh;
  if (!ref || sess.helper) return null;
  const W = ov.width, dx = (a.sh.x - ref.x * W) * a.f;
  if (Math.abs(dx) <= Math.max(0.06 * W, a.headLen)) { sess.seatSince = 0; return null; }
  if (!sess.seatSince) sess.seatSince = now;
  if (now - sess.seatSince > 10000) return null;   // 10초 안에 못 맞추면 그대로 찍음
  return dx > 0 ? '의자를 조금 뒤로 옮겨 주세요. 자세는 그대로 계세요.' : '의자를 조금 앞으로 옮겨 주세요. 자세는 그대로 계세요.';
}
function renderChecks(cs) {
  $('checks').innerHTML = cs.map(c => `<span class="${c.ok ? 'ok' : 'no'}">${c.ok ? '✓' : '✕'} ${esc(c.label)}</span>`).join('');
}
