/* 网页版 AI 的“打开 ChatGPT / Claude / Kimi …”链接：四个向导共用，记住上次用的是哪个 */
import { store } from '../core/util.js';

const CHATS = [['ChatGPT', 'https://chatgpt.com/'], ['Claude', 'https://claude.ai/new'], ['Kimi', 'https://kimi.com/'],
  ['DeepSeek', 'https://chat.deepseek.com/'], ['豆包 Doubao', 'https://www.doubao.com/chat/'], ['通义 Qwen', 'https://tongyi.aliyun.com/']];

const lastChat = () => store.get('web.chat', 'ChatGPT');

const chatLinks = (current = lastChat()) => CHATS.map(([n, u]) =>
  `<a href="${u}" target="_blank" rel="noopener" data-chat="${n}" class="${n === current ? 'on' : ''}">${n}</a>`).join('');

/* 点链接时记住选择并高亮；onPick(name) 让调用方更新自己的提示文字 */
function wireChats(root, onPick) {
  root.querySelectorAll('[data-chat]').forEach(a => a.onclick = () => {
    store.set('web.chat', a.dataset.chat);
    root.querySelectorAll('[data-chat]').forEach(x => x.classList.toggle('on', x === a));
    onPick?.(a.dataset.chat);
  });
}

export { CHATS, lastChat, chatLinks, wireChats };
