// 톱니바퀴: 설정, 촬영 안내, 백업, 건의하기
import { $, fmtDate, flash } from './util.js';
import { migrate, store, normalize, setStore, save, askPersist, S } from './store.js';
import { imgCache } from './result.js';
import { renderAll } from './home.js';

// ---------- 톱니바퀴: 설정 / 촬영 안내 / 백업 ----------
$('btnGear').addEventListener('click', () => { renderAll(); $('sheet').classList.remove('hidden'); });
$('btnSheetClose').addEventListener('click', () => $('sheet').classList.add('hidden'));
// 건의하기: 탭을 누르면 앱 위에 팝업으로 구글 폼을 띄운다 (편집 주소 /edit 를 넣지 말 것)
const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdHfCif0LuH4gjvX6VKAKPUeLYcmmcdGO46isM0STQnJtDC-g/viewform';
$('fbLink').href = FEEDBACK_URL;
let fbLoads = 0;   // 2 이상이면 폼을 보낸 것(폼 안에서 화면이 넘어감)
const fbHide = () => {
  $('fbPop').classList.add('hidden');
  if (fbLoads > 1) { const f = $('fbFrame'), n = f.cloneNode(); n.removeAttribute('src'); f.replaceWith(n); }   // 보낸 뒤엔 다음에 새 폼으로
};
function fbOpen() {
  if (!$('fbFrame').src) { fbLoads = 0; $('fbFrame').onload = () => fbLoads++; $('fbFrame').src = FEEDBACK_URL + '?embedded=true'; // 닫았다 다시 열어도 쓰던 글이 남도록 한 번만 불러옴
  }
  $('fbPop').classList.remove('hidden'); $('fbClose').focus();
  history.pushState({ fb: 1 }, '');                                            // 폰의 뒤로가기로 팝업만 닫기
}
const fbCloseUser = () => { const sent = fbLoads > 1; fbHide(); if (!sent && history.state?.fb) history.back(); };   // 보낸 뒤의 back은 폼 화면을 되돌리므로 쓰지 않음
addEventListener('popstate', fbHide);
$('fbClose').addEventListener('click', fbCloseUser);
$('fbPop').addEventListener('click', e => { if (e.target === $('fbPop')) fbCloseUser(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('fbPop').classList.contains('hidden')) fbCloseUser(); });
$('sheetSeg').addEventListener('click', e => {
  const b = e.target.closest('button[data-sp]'); if (!b) return;
  if (b.dataset.sp === 'feedback') { fbOpen(); return; }   // 보던 탭은 그대로 두고 팝업만
  for (const x of $('sheetSeg').children) x.setAttribute('aria-selected', x === b);
  for (const k of ['set', 'guide', 'backup']) $('sp-' + k).classList.toggle('hidden', k !== b.dataset.sp);
});
for (const [id, k] of [['setSep', 'sepMax'], ['setRoll', 'rollTol'], ['setPitch', 'pitchTol'], ['setDist', 'distTol']])
  $(id).addEventListener('input', e => { S[k] = Number(e.target.value); save(); renderAll(); });
$('setVoice').addEventListener('change', e => { S.voice = e.target.checked; save(); renderSound(); });
const SND_ON = '<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const SND_OFF = '<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function renderSound() { const b = $('btnSound'); b.innerHTML = S.voice ? SND_ON : SND_OFF; b.setAttribute('aria-label', S.voice ? '소리 끄기' : '소리 켜기'); b.style.color = S.voice ? '' : 'var(--bad)'; $('setVoice').checked = S.voice; }
$('btnSound').addEventListener('click', () => {
  S.voice = !S.voice; save(); renderSound();
  if (!S.voice && 'speechSynthesis' in window) speechSynthesis.cancel();
  flash(S.voice ? '소리를 켰어요.' : '소리를 껐어요. 폰 각도 안내는 진동으로 알려요(아이폰은 진동 없이 화면으로만).');
});
renderSound();
// ---------- 백업·복원 ----------
const BACKUP_APP = 'turtle-to-sea';   // 옛 이름이지만 바꾸지 말 것: 예전 백업 파일을 읽는 표시
export async function exportBackup() {
  const d = new Date(), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const body = JSON.stringify({ app: BACKUP_APP, schema: 2, exportedAt: Date.now(), store: { ...store, lastBackup: Date.now() } });
  const name = `돌이켜북목-백업-${ymd}.json`;
  const file = new File([body], name, { type: 'application/json' });
  const done = () => { store.lastBackup = Date.now(); save(); renderAll(); flash(''); };
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: '돌이켜북목 백업' }); done(); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000); done();
}
async function importBackup(f) {
  let d;
  try { d = JSON.parse(await f.text()); } catch (e) { flash('백업 파일을 읽을 수 없어요. 이 앱에서 저장한 .json 파일인지 확인해주세요.'); return; }
  const m = d?.app === BACKUP_APP ? migrate(d.store) : null;   // 예전 백업(장소 목록 형식)도 불러옴
  if (!m) { flash('이 앱의 백업 파일이 아니에요.'); return; }
  const n = m.profiles.length, np = (m.people || []).length || 1;
  if (store.profiles.length && !confirm(`지금 폰에 있는 기록(거북 ${store.people.length}명, 기준 ${store.profiles.length}개)을 지우고, 백업(${fmtDate(d.exportedAt)} 저장, 거북 ${np}명, 기준 ${n}개)으로 바꿀까요?`)) return;
  const prev = JSON.stringify(store), prevS = { ...S };
  if (S.company && m.settings) m.settings = { ...m.settings, company: S.company };   // 지금 폰의 회사 이용권은 백업으로 덮어쓰지 않음
  setStore({ ...store, ...m, settings: { ...store.settings, ...m.settings } });
  Object.assign(S, store.settings); store.settings = S; normalize();
  if (!save()) { setStore(JSON.parse(prev)); Object.assign(S, prevS); store.settings = S; return; }
  imgCache.clear();
  askPersist(); renderAll(); $('sheet').classList.add('hidden'); flash(`백업을 불러왔어요. 거북 ${np}명, 기준 ${n}개.`);
}
$('btnExport').addEventListener('click', exportBackup);
$('btnImport').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); });
