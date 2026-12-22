/* 导入课件和资源包：上传、看转换进度。正在导入的放在 pendingImports 里，首页和课程页据此画占位卡片。 */
import { api, ask, pollJob, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { emit } from '../core/state.js';

const pendingImports = new Map(); // key -> {name, job, course}
async function importPackage(file, course) {
  if (!await ask(L(`导入资源包《${file.name}》？\n里面的课件、讲解和题库会加进你的课件库${course ? '（放进当前这门课）' : '（按包里的课程名放好，没有就新建）'}；你已有的同一份课件会跳过。`,
    `Import the package “${file.name}”?\nIts decks, notes and quizzes are added to your library${course ? ' (into this course)' : ' (into a course with the package’s name, created if needed)'}; decks you already have are skipped.`),
  { ok: L('导入', 'Import') })) return;
  const key = 'pk-' + Math.random().toString(36).slice(2);
  pendingImports.set(key, { id: key, name: file.name, job: { message: L('正在导入资源包…', 'Importing the package…') }, course: course || null });
  emit('library');
  try {
    const headers = { 'X-Filename': encodeURIComponent(file.name) };
    if (course) headers['X-Course'] = encodeURIComponent(course);
    const r = await api('package/import', { method: 'POST', body: file, headers });
    pendingImports.delete(key);
    emit('library');
    const parts = [L(`新增 ${r.decks.length} 份课件、${r.quizzes.length} 套题`, `${pl(r.decks.length, 'deck')} and ${pl(r.quizzes.length, 'quiz', 'quizzes')} added`)];
    if (r.skipped.length) parts.push(L(`跳过 ${r.skipped.length} 项（${r.skipped[0].why}…）`, `${r.skipped.length} skipped (${r.skipped[0].why}…)`));
    toast(parts.join(L('；', '; ')), r.course ? { label: L('打开课程', 'Open course'), fn: () => location.hash = `#/course/${encodeURIComponent(r.course)}`, ms: 7000 } : { ms: 7000 });
  } catch (e) {
    pendingImports.get(key).job = { status: 'error', message: e.message };
    emit('library');
  }
}
async function startImport(file, course) {
  if (/\.zip$/i.test(file.name)) return importPackage(file, course);
  if (!/\.(pptx|ppt|pdf|odp|key)$/i.test(file.name)) return toast(L(`不支持的文件：${file.name}`, `Unsupported file: ${file.name}`));
  const key = 'up-' + Math.random().toString(36).slice(2);
  pendingImports.set(key, { id: key, name: file.name, job: { message: L('正在上传…', 'Uploading…') }, course: course || null });
  emit('library');
  try {
    const job = await api('import', { method: 'POST', body: file, headers: { 'X-Filename': encodeURIComponent(file.name) } });
    pendingImports.get(key).job = job;
    pollJob(job.id, async j => {
      const p = pendingImports.get(key); if (!p) return;
      p.job = j;
      if (j.status === 'done') {
        if (course) { try { await api('decks/' + encodeURIComponent(j.result), { method: 'PUT', json: { course } }); } catch {} }
        pendingImports.delete(key);
        emit('library');
        toast(L(`《${file.name}》导入完成`, `“${file.name}” imported`), { label: L('打开', 'Open'), fn: () => location.hash = `#/deck/${encodeURIComponent(j.result)}` });
      } else if (j.status === 'error') emit('library');
    });
  } catch (e) {
    pendingImports.get(key).job = { status: 'error', message: e.message };
    emit('library');
  }
}

export { importPackage, pendingImports, startImport };
