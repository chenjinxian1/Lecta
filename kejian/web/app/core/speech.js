/* 发音（英式） */
import { toast } from './api.js';
import { L } from './i18n.js';
import { $, store } from './util.js';

/* ================================================================ 发音（英式） */
const audio = new Audio();
let gbVoice = null;
const pickVoice = () => { const v = speechSynthesis.getVoices(); gbVoice = v.find(x => x.lang === 'en-GB' && /Google|Natural|Libby|Sonia|Ryan/i.test(x.name)) || v.find(x => x.lang === 'en-GB') || null; };
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(word) {
  const btn = $('#pop .speak');
  btn?.classList.add('playing');
  const done = () => btn?.classList.remove('playing');
  audio.onended = done;
  audio.onerror = () => { done(); tts(word); };
  audio.src = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=1`;
  audio.play().catch(() => { done(); tts(word); });
}
function tts(word) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-GB'; if (gbVoice) u.voice = gbVoice; u.rate = .9;
  speechSynthesis.speak(u);
}
let autoSpeak = store.get('autoSpeak', true);
function setupAutoSpeak() {
  const b = $('#autoSpeak');
  b.setAttribute('aria-pressed', autoSpeak);
  b.onclick = () => { autoSpeak = !autoSpeak; b.setAttribute('aria-pressed', autoSpeak); store.set('autoSpeak', autoSpeak); toast(autoSpeak ? L('已开启自动发音', 'Auto-speak on') : L('已关闭自动发音', 'Auto-speak off')); };
}

export function setAutoSpeak(v) { return (autoSpeak = v); }
export { audio, gbVoice, pickVoice, speak, tts, autoSpeak, setupAutoSpeak };
