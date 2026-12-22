/* 还没交到电脑上的作答怎么算：规则和 kejian/progress.py 一样。不碰 DOM，可以直接在 node 里测试。 */

// 把一条没交上去的作答套到这题的记录 r 上。draft：大题写到一半，只有文字和勾选；q 是题目，用来判断对错
function applyAnswer(r, { a, text, hit, amend }, draft, q) {
  const again = () => {                                            // 重做：写过的挪到 prev，之后还能对照
    if (r.text || r.hit?.length) r.prev = { text: r.text || '', hit: r.hit || [] };
    for (const k of ['a', 'text', 'hit']) delete r[k];
  };
  const put = () => { if (text != null) r.text = text; if (hit) r.hit = hit; };
  if (draft) { put(); return r; }
  if (a == null) { again(); return r; }
  if (amend && r.a != null) { r.tries--; if (q && r.a !== q.ans) r.wrong--; }      // 刚才点错了，改一下，不算又做一次
  else if (r.a != null && (text != null || hit)) again();
  put(); r.a = a; r.tries++; if (q && a !== q.ans) r.wrong++;
  return r;
}
// 大题的草稿：同一次作答只留最新的一份。中间交过答案的（重做了）要分开留
function mergeDraft(list, item) {
  const same = p => list.findLast(x => x.path === p && x.json.n === item.json.n);
  const old = same(item.path), done = same(item.path.replace(/draft$/, 'answer'));
  if (!old || done?.at > old.at) return { list, item };
  return { list: list.filter(x => x !== old), item: { ...item, json: { ...old.json, ...item.json } } };
}

export { applyAnswer, mergeDraft };
