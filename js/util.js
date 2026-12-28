// 여러 파일이 함께 쓰는 작은 도구

export const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const deg = r => r * 180 / Math.PI;
export const median = a => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
export const std = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
export const hasBatchim = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c < 11172 && c % 28 !== 0; };
export function fmtDate(t) { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
let flashTimer = 0;
export function flash(text) {
  const f = $('flash'); if (!f) return; f.textContent = text; f.classList.toggle('hidden', !text);
  clearTimeout(flashTimer); if (text) flashTimer = setTimeout(() => f.classList.add('hidden'), 7000);
}
export function show(id) { for (const s of ['home', 'cam', 'result']) $(s).classList.toggle('hidden', s !== id); }
