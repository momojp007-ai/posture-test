// 시작점
import { initCompany } from './company.js';
import { renderAll } from './home.js';
import './settings.js';

renderAll();
initCompany();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW 등록 실패', e));
