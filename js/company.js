// 회사 코드: 기업 기념품(거치대 + 이용권) QR 주소 ?c=코드
import { $, esc, flash } from './util.js';
import { save, S } from './store.js';

// settings.company = { code, since(활성화 시각), endShown, info(회사 정보 사본: 오프라인용) }
const coEnd = c => new Date(`${c?.until}T23:59:59.999`).getTime();   // 종료일 당일까지 사용
const coValid = c => !!(c && c.code && c.message && !isNaN(coEnd(c)));
export function renderCompany() {
  const bar = $('coBar'), c = S.company?.info, on = coValid(c) && Date.now() <= coEnd(c);
  bar.classList.toggle('hidden', !on);
  if (!on) { bar.innerHTML = ''; return; }
  bar.innerHTML = `${c.logo ? `<img src="${esc(c.logo)}" alt="${esc(c.name || '')}">` : ''}<span>${esc(c.message)}</span>`;
  const img = bar.querySelector('img'); if (img) img.onerror = () => img.remove();
}
export async function initCompany() {
  const norm = x => String(x ?? '').trim().toLowerCase();
  const asked = norm(new URLSearchParams(location.search).get('c'));
  if (!asked && !S.company) return;   // 일반 사용자는 아무것도 하지 않음
  let list = null;
  try { const res = await fetch('companies.json', { cache: 'no-cache' }); if (res.ok) list = await res.json(); } catch (e) {}
  if (Array.isArray(list)) {
    const find = code => list.find(x => norm(x?.code) === code && coValid(x));
    const hit = asked && find(asked);
    if (hit && norm(S.company?.code) !== asked) S.company = { code: hit.code, since: Date.now(), endShown: false, info: hit };   // 같은 코드를 다시 찍으면 처음 활성화 날짜 유지
    else if (S.company) S.company.info = find(norm(S.company.code)) || null;   // 문구·종료일이 바뀌면 따라감, 목록에서 빠지면 숨김
    if (S.company) save();
  }
  const co = S.company, c = co?.info;
  renderCompany();
  if (coValid(c) && Date.now() > coEnd(c) && !co.endShown) { co.endShown = true; save(); flash(`${c.name ? c.name + ' ' : ''}이용 기간이 끝났어요. 기록은 이 폰에 그대로 남아 있어요.`); }
}
