// 음성 안내와 삐 소리
import { S } from './store.js';

let lastSaid = '', lastSaidAt = 0;
export function say(text, force) {
  if (!S.voice || !('speechSynthesis' in window)) return;
  const now = performance.now();
  if (!force && (text === lastSaid ? now - lastSaidAt < 5000 : now - lastSaidAt < 1800)) return;
  lastSaid = text; lastSaidAt = now;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = 1.05;
  speechSynthesis.speak(u);
}
let actx;
export function beep(freq = 880, ms = 120) {
  if (!S.voice) { if (freq > 1) try { navigator.vibrate?.(Math.min(ms, 200)); } catch (e) {} return; }
  try { actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = freq; g.gain.value = 0.15; o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + ms / 1000); } catch (e) {}
}
