/* 动效：页面进场、数字滚动、深浅色圆形扩散。参数和规则见 motion.css 开头。
   系统“减少动态效果”或设置里的“减少动画”打开时，这里的动效全部跳过。 */

const calm = () => document.documentElement.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* 数字滚动：统计卡、测验成绩里的整数和百分比从 0 滚到实际值 */
const COUNT_SEL = '.cp-stat > b, .ring .pct, .qs-nums b';
function countUp(root = document) {
  if (calm()) return;
  root.querySelectorAll?.(COUNT_SEL).forEach(el => {
    if (el.dataset.counted) return;
    const m = /^(\d{1,6})(%?)$/.exec(el.textContent.trim());
    if (!m || +m[1] < 2) return;
    el.dataset.counted = '1';
    const to = +m[1], suffix = m[2], t0 = performance.now(), dur = 450;
    const tick = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);   // ease-out cubic
      el.textContent = Math.round(to * e) + suffix;
      if (k < 1) requestAnimationFrame(tick);
    };
    el.textContent = '0' + suffix;
    requestAnimationFrame(tick);
  });
}

/* 路由切换：给 <html> 加 nav-enter，只让这一次渲染出来的页面播放进场动画。
   之后在同一页里的局部刷新（筛选、删除后重画）不会再闪一遍。 */
let navTimer, observer;
function markNav() {
  const r = document.documentElement;
  if (calm()) return r.classList.remove('nav-enter');
  r.classList.remove('nav-enter');
  void r.offsetWidth;                                   // 重新触发动画
  r.classList.add('nav-enter');
  clearTimeout(navTimer);
  navTimer = setTimeout(() => r.classList.remove('nav-enter'), 900);
  if (!observer) {                                      // 页面内容大多是异步取数据后才画出来的：画出来时再数数字
    observer = new MutationObserver(muts => {
      if (!r.classList.contains('nav-enter')) return;
      for (const m of muts) m.addedNodes.forEach(n => n.nodeType === 1 && countUp(n.parentNode || n));
    });
    observer.observe(document.getElementById('app'), { childList: true, subtree: true });
  }
}

/* 深浅色切换：从点击位置画一个圆扩散成新主题（View Transitions API；不支持就直接切） */
function themeSwitch(e, apply) {
  if (calm() || !document.startViewTransition) return apply();
  const x = e?.clientX ?? innerWidth - 40, y = e?.clientY ?? 40;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const t = document.startViewTransition(apply);
  t.ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}

/* 给一个元素重新播放某个一次性动画类（翻页、星标点亮…） */
function replay(el, cls) {
  if (!el || calm()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

export { calm, countUp, markNav, themeSwitch, replay };
