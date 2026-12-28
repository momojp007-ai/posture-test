// 자세 인식 모델과, 귀·어깨·골반 점에서 각도를 계산하는 곳
import { deg } from './util.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
export let landmarker = null;
export async function loadModel() {
  if (landmarker) return landmarker;
  const { FilesetResolver, PoseLandmarker } = await import(MP + '/vision_bundle.mjs');
  const fs = await FilesetResolver.forVisionTasks(MP + '/wasm');
  const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.6, minTrackingConfidence: 0.6 });
  try { landmarker = await PoseLandmarker.createFromOptions(fs, opts('GPU')); }
  catch (e) { landmarker = await PoseLandmarker.createFromOptions(fs, opts('CPU')); }
  return landmarker;
}
// ---------- 측정 계산 (픽셀 좌표, y는 아래로) ----------
const IDX = { L: { ear: 7, sh: 11, hip: 23, eye: 2 }, R: { ear: 8, sh: 12, hip: 24, eye: 5 } };
export function analyze(lm, W, H) {
  const P = i => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 1, nx: lm[i].x, ny: lm[i].y });
  const visSum = s => lm[IDX[s].ear].visibility + lm[IDX[s].sh].visibility;
  // 어느 쪽 옆모습인지는 얼굴이 향한 방향으로 판단: 카메라 원본(좌우 안 뒤집힘)에서 화면 왼쪽을 보면 왼쪽 옆모습.
  // 모델의 왼/오른 귀·어깨 신뢰도는 옆모습에서 비슷해서 순간순간 뒤바뀌므로 쪽 판단에 쓰지 않음
  const faceX = lm[0].x - (lm[7].x + lm[8].x) / 2, side = faceX < 0 ? 'L' : 'R', other = side === 'L' ? 'R' : 'L';
  const idx = visSum(other) - visSum(side) > 0.5 ? other : side;   // 모델이 좌우 이름을 바꿔 붙였을 때만 반대 점을 씀
  const I = IDX[idx];
  const ear = P(I.ear), sh = P(I.sh), hip = P(I.hip), nose = P(0);
  const shL = P(11), shR = P(12);
  const headLen = Math.hypot(ear.x - nose.x, ear.y - nose.y);
  const f = Math.sign(nose.x - ear.x) || 1;          // 얼굴이 향한 방향 (+1: 화면 오른쪽)
  const out = { side, f, ear, sh, hip, nose, headLen, headN: headLen / H };
  out.visOk = ear.v > 0.6 && sh.v > 0.6 && nose.v > 0.5;
  out.hipOk = hip.v > 0.5 && hip.ny < 0.98;
  out.sep = Math.abs(shL.x - shR.x) / Math.max(headLen, 1);      // 0에 가까울수록 정확한 측면
  // 카메라가 내 몸의 앞쪽(-1)에 치우쳤는지 등 쪽(+1)에 치우쳤는지: 가까운 어깨가 먼 어깨보다 뒤에 보이면 카메라가 앞쪽에 있는 것
  const far = idx === 'L' ? shR : shL;
  const face = faceX < 0 ? -1 : 1;   // 뒤에서 보일 때도 안 뒤집히게 두 귀 가운데를 기준으로
  out.face = face;
  out.camDir = Math.sign((sh.x - far.x) * face) || -1;
  out.inFrame = [ear, sh, nose].every(p => p.nx > 0.03 && p.nx < 0.97 && p.ny > 0.03 && p.ny < 0.97);
  // 목 각도: 어깨→귀 선과 수평선 사이 각. 90°=귀가 어깨 바로 위, 작을수록 거북목
  out.neck = deg(Math.atan2(sh.y - ear.y, (ear.x - sh.x) * f));
  // 머리 전방 거리: 귀가 어깨보다 앞에 있는 정도 (머리 크기 단위)
  out.headFwd = (ear.x - sh.x) * f / Math.max(headLen, 1);
  // 상체 기울기: 골반→어깨 선이 수직에서 앞으로 기운 각. 클수록 상체가 앞으로 기움. 어깨가 말린 정도를 직접 재는 값은 아님
  out.trunk = out.hipOk ? deg(Math.atan2((sh.x - hip.x) * f, hip.y - sh.y)) : null;
  return out;
}
