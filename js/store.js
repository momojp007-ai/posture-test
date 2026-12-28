// 저장: 거북(사람)마다 기준 사진과 기록. 예전 형식 읽기도 여기서
import { flash } from './util.js';

export const KEY = 'posture-check-test-v1';
const KNUM = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
export function korNum(n) {   // 1→일, 2→이, 10→십, 11→십일, 23→이십삼
  if (n < 10) return KNUM[n];
  const t = Math.floor(n / 10), o = n % 10;
  return (t > 1 ? KNUM[t] : '') + '십' + KNUM[o];
}
// 장소 구분은 화면에서 없앴지만, 예전 기록이 장소 이름으로 저장돼 있어 cur.place 하나로 계속 찾는다 (지우면 예전 기록이 안 보임)
const DEFAULT_PLACE = '거실';
const DEFAULT_SETTINGS = { voice: true, sepMax: 0.9, rollTol: 3, pitchTol: 10, distTol: 0.15 };
// 예전 형식(장소 목록)을 새 형식으로 옮김: 기존 기록은 모두 '거북일'의 것으로
export function migrate(s) {
  if (!s || typeof s !== 'object') return null;
  if (Array.isArray(s.profiles)) return s;
  if (Array.isArray(s.locations)) {
    const pid = 'P1';
    const out = { ...s, people: [{ id: pid, name: '거북일' }], profiles: s.locations.map(L => ({ ...L, personId: pid, place: L.name })),
      cur: { personId: pid, place: s.locations[0]?.name || DEFAULT_PLACE, camMode: 'self' } };
    delete out.locations;
    return out;
  }
  return null;
}
export let store = { people: [], profiles: [], cur: {}, settings: { ...DEFAULT_SETTINGS } };
try {
  const raw = localStorage.getItem(KEY), s = JSON.parse(raw);
  if (s && Array.isArray(s.locations) && !localStorage.getItem(KEY + '-old')) { try { localStorage.setItem(KEY + '-old', raw); } catch (e) {} }   // 옮기기 전 원본 보관
  const m = migrate(s);
  if (m) store = { ...store, ...m, settings: { ...store.settings, ...m.settings } };
} catch (e) {}
// 찍는 방식마다 기준·기록을 따로 둠: 'self' 거치대로 찍기, 'helper' 폰 들고 찍기 (둘 다 셀카 카메라)
export const SIDE_NAME = { L: '왼쪽', R: '오른쪽' };   // 찍는 옆모습마다도 기준·기록을 따로 둠
export const MODE_NAME = { self: '거치대로 찍기', helper: '폰 들고 찍기' };
const camOf = x => x.mode || (x.cam === 'helper' ? 'helper' : 'self');   // 예전 기록은 기준을 찍은 방식으로 봄
// 고른 쪽에 기준이 없고 반대쪽에만 있으면 그쪽을 골라 줌 (처음 열 때, 사람·방식을 바꿀 때)
export function pickSide() {
  const c = store.cur, mine = store.profiles.filter(x => x.personId === c.personId && x.place === c.place && x.mode === c.camMode && x.natural);
  if (!c.side || (mine.length && !mine.some(x => x.side === c.side))) c.side = mine[0]?.side || c.side || 'L';
}
export function normalize() {
  store.people = store.people || []; store.profiles = store.profiles || []; store.cur = store.cur || {};
  if (!store.people.length) store.people.push({ id: 'P1', name: '거북일' });
  if (!store.people.some(p => p.id === store.cur.personId)) store.cur.personId = store.people[0].id;
  if (!store.cur.place) store.cur.place = store.placeList?.[0] || DEFAULT_PLACE;
  if (!store.cur.camMode) store.cur.camMode = 'self';
  for (const x of store.profiles) x.history = (Array.isArray(x.history) ? x.history : []).filter(h => h && typeof h.score === 'number' && !isNaN(h.score)).map(h => ({ ...h, score: Math.max(0, Math.min(100, h.score)) }));   // 점수를 못 낸 기록은 버리고, 예전의 -50~150점은 0~100점으로
  for (const x of store.profiles) { if (!x.mode) x.mode = camOf(x); if (!x.sideOk) { const f = x.natural?.face || x.natural?.f; if (x.natural && f) x.natural.face = f; x.side = f ? (f < 0 ? 'L' : 'R') : x.side || 'L'; x.sideOk = 1; } }   // 예전에 잘못 읽은 쪽을 얼굴 방향으로 바로잡음
  pickSide();   // 나누기 전 기록에 방식 표시
}
normalize();
// 다른 파일에서는 store를 직접 바꿔 끼울 수 없어서 이 함수로 (백업 불러오기)
export function setStore(next) { store = next; }
export const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(store)); return true; }
  catch (e) { console.warn('저장 실패', e); flash('저장 공간이 부족해서 마지막 기록을 저장하지 못했어요. 톱니바퀴 → 백업에서 백업한 뒤 쓰지 않는 거북이 기록을 지워주세요.'); return false; }
};
let persistAsked = false;
export function askPersist() { if (persistAsked) return; persistAsked = true; try { navigator.storage?.persist?.(); } catch (e) {} }
export const S = store.settings;
export const person = id => store.people.find(p => p.id === id);
function profileOf(pid, place, create, mode = store.cur.camMode, side = store.cur.side) {
  let L = store.profiles.find(x => x.personId === pid && x.place === place && camOf(x) === mode && x.side === side);
  if (!L && create) { L = { id: 'F' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), personId: pid, place, mode, side, sideOk: 1, history: [] }; store.profiles.push(L); }
  return L || null;
}
export const curProfile = create => profileOf(store.cur.personId, store.cur.place, create);
export const pname = L => `${person(L.personId)?.name || '거북'}`;
