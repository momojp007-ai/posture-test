// 점수: 처음 자연 자세 = 0, 바른 자세 = 100. 점수 기준을 바꿀 때는 이 파일만 고친다

// 두 기준의 차이가 너무 작으면 점수를 낼 수 없음: 한 지표라도 최소 차이를 넘어야 쓸 수 있는 기준
const MIN_DIFF = { neck: 3, trunk: 3, headFwd: 0.15 };
export const usable = (n, i) => { const ks = Object.keys(MIN_DIFF).filter(k => n?.[k] != null && i?.[k] != null); return !ks.length || ks.some(k => Math.abs(i[k] - n[k]) >= MIN_DIFF[k]); };
export const ready = L => !!(L && L.natural && L.ideal && usable(L.natural, L.ideal));
export const METRICS = [
  { k: 'neck', name: '목 각도', unit: '°', minDiff: MIN_DIFF.neck, desc: '어깨→귀 선이 수평과 이루는 각. 클수록 머리가 어깨 위에 있어요', ref: 90, refText: '귀가 어깨 바로 위' },
  { k: 'trunk', name: '상체 기울기', unit: '°', minDiff: MIN_DIFF.trunk, desc: '골반→어깨 선이 앞으로 기운 각. 작을수록 상체가 곧게 서 있어요', ref: 0, refText: '어깨가 골반 바로 위' },
  { k: 'headFwd', name: '머리 전방 거리', unit: '', minDiff: MIN_DIFF.headFwd, desc: '귀가 어깨보다 앞선 정도 (머리 크기 단위)', ref: 0, refText: '귀와 어깨가 수직선 위' },
];
export const c01 = x => Math.max(0, Math.min(1, x));
export function scoreOf(L, m) {
  const parts = [];
  for (const M of METRICS) {
    const n = L.natural?.[M.k], i = L.ideal?.[M.k], c = m[M.k];
    if (n == null || i == null || c == null) continue;
    if (Math.abs(i - n) < M.minDiff) continue;
    parts.push({ ...M, p: (c - n) / (i - n) });
  }
  // 목 각도와 머리 전방 거리는 같은 현상이라 하나로 묶어 평균
  const head = parts.filter(p => p.k !== 'trunk'), sh = parts.find(p => p.k === 'trunk');
  const groups = [];
  if (head.length) groups.push(head.reduce((x, p) => x + c01(p.p), 0) / head.length);   // 한 지표가 지나친 것으로 다른 지표의 부족을 메우지 않게 각각 0~100%로 자름
  if (sh) groups.push(c01(sh.p));
  const score = groups.length ? groups.reduce((x, y) => x + y, 0) / groups.length * 100 : NaN;
  return { score, parts, over: parts.filter(p => p.p > 1 && Math.abs(m[p.k] - L.ideal[p.k]) >= p.minDiff) };   // over: 바른 자세 기준을 지나친 지표
}
