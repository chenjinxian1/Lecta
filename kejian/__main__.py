"""命令行入口（AI 也用这些命令管理课件库，详见 AI_GUIDE.md）。

  python -m kejian                                 启动网页（默认）
  python -m kejian serve --port 8770               指定端口
  python -m kejian serve --host tailscale          让自己的另一台电脑通过 Tailscale 访问
  python -m kejian import 课件.pptx --course econ101   导入课件（可直接放进某门课）
  python -m kejian quiz 题目.pptx|题目.json --course econ101   导入题库（PPT 或 AI 写好的 JSON）
  python -m kejian course list | add 名称 [--code] [--term] | assign 课程ID 课件或题库ID...
  python -m kejian term list | add 名称 | current 学期ID | assign 学期ID 课程ID... | delete 学期ID
  python -m kejian list [--json]                   列出课件库
  python -m kejian manifest                        整个课件库结构（JSON）
  python -m kejian export <课件ID|题库ID|vocab>      导出成 Markdown（给 AI 阅读）
  python -m kejian check                           自检课件库
  python -m kejian generate <课件ID> --pages 1-5 --overwrite

  给 AI 助手（Claude Code / Codex…）用：自己当“AI”，写好 JSON 再存进来
  python -m kejian prompt notes|quiz|words <课件ID…>    打印提示词（写作要求 + 课件文字 + 输出格式）
  python -m kejian save   notes|quiz|words <课件ID…> --file 回复.json
  python -m kejian prompt guide <课件ID> / save guide <课件ID> --file 导读总结.json   课件开头的导读页 + 结尾的总结页
  python -m kejian vocab list | add | collect | where     单词本
  python -m kejian paper add 论文.pdf|2504.15278|链接 [--folder 名称]   论文库：导入论文
  python -m kejian paper list | folders | move | note | figures         论文库：管理
  python -m kejian prompt paper <论文ID> / save paper <论文ID> --file 解读.json   论文总览
  python -m kejian prompt section <论文ID> [--sec 节,节] / save section <论文ID> --file 回复.md   论文分段讲解（不写 --sec 列出各节）
  python -m kejian prompt ask <课件或论文ID> --page 5 --q "问题" / save ask … --file 回答.md   追问（--thread 接着问）
  python -m kejian trash [list | restore <key> | empty]     回收站（网页里删除的东西保留 30 天）
  python -m kejian backup [--list] / restore <备份.zip>     备份 / 恢复讲解、标注、题库、进度、单词本
  python -m kejian doctor                                  检查环境（Python、依赖、PPT 转换、Claude Code）
  python -m kejian config [键 [值]]                        查看 / 修改设置（如 language zh|en）
"""
import argparse
import json
import sys
import time
from pathlib import Path

from . import (__version__, ai, backup, config, dictionary, guide, importer, jobs, library, manifest, manual, package, paper_sections, papers, planner, qa, quiz, sprint,
               server, studio, trash, userdata)


def _bar(done, total, msg):
    width = 28
    fill = int(width * done / total) if total else 0
    sys.stdout.write(f"\r[{'#' * fill}{'.' * (width - fill)}] {msg:<40}")
    sys.stdout.flush()


def _course_arg(ap, cid):
    if not cid:
        return None
    try:
        return userdata.check_course(cid)
    except KeyError:
        ap.error(f"课程 {cid!r} 不存在。先运行：python -m kejian course list / course add 名称")


def _kind(item_id: str) -> str:
    try:
        d = library.deck_dir(item_id)
        return "paper" if library._read(d / "deck.json", {}).get("type") == "paper" else "deck"
    except KeyError:
        pass
    try:
        quiz.quiz_path(item_id)
        return "quiz"
    except KeyError:
        return ""


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(prog="kejian", description="Lecta 课读：导入课件、AI 生成讲解、划词查词、刷题、背单词")
    ap.add_argument("--version", action="version", version=__version__)
    sub = ap.add_subparsers(dest="cmd")

    s = sub.add_parser("serve", help="启动网页（默认命令）")
    s.add_argument("--port", type=int, default=8770)
    s.add_argument("--no-browser", action="store_true")
    s.add_argument("--host", default="127.0.0.1",
                   help="默认只本机；tailscale = 本机 + 自己的 Tailscale 设备；0.0.0.0 = 所有网卡（慎用，没有登录保护）")

    i = sub.add_parser("import", help="导入 .pptx / .ppt / .pdf 课件")
    i.add_argument("file")
    i.add_argument("--title")
    i.add_argument("--course", help="放进哪门课（课程 ID）")

    g = sub.add_parser("generate", help="为课件生成讲解")
    g.add_argument("deck", help="课件 ID（见 list）")
    g.add_argument("--pages", default="missing", help="例如 1-5,8；默认只生成还没有讲解的页")
    g.add_argument("--overwrite", action="store_true", help="覆盖已有讲解")

    ls = sub.add_parser("list", help="列出课程、课件和题库")
    ls.add_argument("--json", action="store_true", help="输出 JSON（同 manifest）")

    q = sub.add_parser("quiz", help="导入题库：选择题 PPT（备注写 Answer: X）或按 AI_GUIDE.md 格式写的 JSON")
    q.add_argument("file")
    q.add_argument("--title")
    q.add_argument("--course", help="放进哪门课（课程 ID）")
    q.add_argument("--check", action="store_true", help="只校验 JSON，不导入")

    c = sub.add_parser("course", help="管理课程")
    csub = c.add_subparsers(dest="ccmd")
    csub.add_parser("list", help="列出课程")
    ca = csub.add_parser("add", help="新建课程")
    ca.add_argument("name")
    ca.add_argument("--code", default="", help="课程代码，例如 ECON101")
    ca.add_argument("--id", default="", help="自定义课程 ID（默认由代码或名称生成）")
    ca.add_argument("--color", default="")
    ca.add_argument("--desc", default="")
    ca.add_argument("--term", help="放进哪个学期（学期 ID）")
    cs = csub.add_parser("assign", help="把课件 / 题库放进某门课（课程 ID 写 none 表示移出）")
    cs.add_argument("course")
    cs.add_argument("items", nargs="+", help="课件 ID 或题库 ID")
    cp = csub.add_parser("planner", help="给课程上传课程计划（PDF / docx / xlsx / txt）；不给文件就显示已有的")
    cp.add_argument("course")
    cp.add_argument("file", nargs="?")
    cp.add_argument("--reset", action="store_true", help="撤销按课程计划的排序和改名")
    cg = csub.add_parser("generate", help="为整门课所有课件生成讲解（默认只补还没有讲解的页）")
    cg.add_argument("course")
    cg.add_argument("--overwrite", action="store_true", help="已有讲解也重写")

    t = sub.add_parser("term", help="管理学期（放课程的文件夹）")
    tsub = t.add_subparsers(dest="tcmd")
    tsub.add_parser("list", help="列出学期和里面的课程")
    ta = tsub.add_parser("add", help="新建学期")
    ta.add_argument("name")
    ta.add_argument("--current", action="store_true", help="设为当前学期")
    tc = tsub.add_parser("current", help="设为当前学期")
    tc.add_argument("term")
    tr = tsub.add_parser("rename", help="改名")
    tr.add_argument("term")
    tr.add_argument("name")
    ts = tsub.add_parser("assign", help="把课程放进学期（学期 ID 写 none 表示移出）")
    ts.add_argument("term")
    ts.add_argument("courses", nargs="+")
    td = tsub.add_parser("delete", help="删除学期文件夹（课程保留）")
    td.add_argument("term")

    sub.add_parser("manifest", help="输出整个课件库结构（JSON，给 AI 读）")
    ex = sub.add_parser("export", help="导出成 Markdown：课件 ID / 题库 ID / vocab")
    ex.add_argument("item")
    ex.add_argument("--out", help="写入文件（默认打印）")
    ex.add_argument("--share", action="store_true",
                    help="题库导出成可以发给同学的 .lecta-quiz.json（题目、答案、解析、对应课件页的讲解），对方用 `quiz 文件` 导入")
    sub.add_parser("check", help="自检课件库（坏引用、题库格式错误）")

    pr = sub.add_parser("prompt", help="打印给 AI 的提示词：notes 讲解 / quiz 出题 / words 提取生词 / paper 论文总览 / section 论文分段讲解 / ask 追问")
    pr.add_argument("kind", choices=["notes", "quiz", "words", "paper", "section", "ask", "planner", "guide"])
    pr.add_argument("ids", nargs="+", help="课件 ID（quiz 可以给多份课件）；paper 是论文 ID；ask 是课件或论文 ID；planner 是课程 ID")
    pr.add_argument("--pages", default="", help="页码范围，如 1-8；notes 默认 missing（还没有讲解的页）")
    pr.add_argument("--count", type=int, default=0, help="题数 / 生词数")
    pr.add_argument("--focus", default="", help="出题侧重点，如“计算题”“容易混淆的概念”")
    pr.add_argument("--type", choices=studio.QUIZ_TYPES, default="choice", help="quiz：choice 选择题（默认）/ essay 大题（带采分点和参考答案）")
    pr.add_argument("--out", help="写入文件（默认打印）")
    _ask_args(pr)

    sv = sub.add_parser("save", help="把 AI 写好的回复（JSON）存进课件库")
    sv.add_argument("kind", choices=["notes", "quiz", "words", "paper", "section", "ask", "planner", "guide"])
    sv.add_argument("ids", nargs="+", help="课件 ID（和 prompt 时一样）")
    sv.add_argument("--file", required=True, help="回复文件；- 表示从标准输入读；ask 是回答的 Markdown")
    _ask_args(sv)
    sv.add_argument("--course", help="quiz：放进哪门课（默认跟课件同一门课）")
    sv.add_argument("--title", help="quiz：题库名称")
    sv.add_argument("--keep", action="store_true", help="notes：已有讲解的页不覆盖")

    vb = sub.add_parser("vocab", help="单词本：list / add / collect / where")
    vsub = vb.add_subparsers(dest="vcmd")
    vl = vsub.add_parser("list", help="列出单词")
    vl.add_argument("--course")
    vl.add_argument("--due", action="store_true", help="只看到期该复习的")
    vl.add_argument("--json", action="store_true")
    va = vsub.add_parser("add", help="加入一个词（已存在就合并出处、补全释义）")
    va.add_argument("word")
    va.add_argument("--m", default="", help="中文释义")
    va.add_argument("--d", default="", help="英文释义")
    va.add_argument("--note", default="")
    va.add_argument("--course")
    va.add_argument("--deck", help="出处课件 ID")
    va.add_argument("--page", type=int)
    va.add_argument("--quiz", help="出处题库 ID")
    va.add_argument("--n", type=int, help="题号")
    va.add_argument("--ctx", default="", help="原句")
    vc = vsub.add_parser("collect", help="把课件讲解 / 题目里的关键术语收进单词本（不用 AI）")
    vc.add_argument("item", help="课件 ID 或题库 ID")
    vw = vsub.add_parser("where", help="这个词出现在哪些课件页、哪些题里")
    vw.add_argument("word")
    vw.add_argument("--course")

    pp = sub.add_parser("paper", help="论文库：add / list / folders / move / note / figures")
    psub = pp.add_subparsers(dest="pcmd")
    pa = psub.add_parser("add", help="导入论文：PDF 文件、arXiv 编号或论文 PDF 链接")
    pa.add_argument("source")
    pa.add_argument("--folder", help="放进哪个文件夹（名称或 ID，不存在会新建）")
    pl = psub.add_parser("list", help="列出论文")
    pl.add_argument("--json", action="store_true")
    pf = psub.add_parser("folders", help="列出文件夹；加名称则新建")
    pf.add_argument("name", nargs="?")
    pm = psub.add_parser("move", help="把论文放进文件夹（none 表示移出）")
    pm.add_argument("paper")
    pm.add_argument("folder")
    pn = psub.add_parser("note", help="查看 / 修改论文备注")
    pn.add_argument("paper")
    pn.add_argument("text", nargs="?")
    pg = psub.add_parser("figures", help="重新识别论文里的图和表")
    pg.add_argument("paper")

    pk = sub.add_parser("pack", help="把一门课（或几份课件 / 题库）打包成 .zip 发给同学")
    pk.add_argument("course", nargs="?", help="课程 ID（整门课）")
    pk.add_argument("--decks", nargs="*", default=[], help="另外加上的课件 ID")
    pk.add_argument("--quizzes", nargs="*", default=[], help="另外加上的题库 ID")
    pk.add_argument("--out", help="输出文件，默认是“课程名.lecta.zip”")
    pk.add_argument("--marks", action="store_true", help="带上我的标注")
    pk.add_argument("--pdf", action="store_true", help="带上原始 PDF")
    pk.add_argument("--no-qa", action="store_true", help="不带追问记录")
    up = sub.add_parser("unpack", help="导入别人打包的 .lecta.zip（课件、讲解、题库）")
    up.add_argument("file")
    up.add_argument("--course", help="导入到哪门课（默认按包里的课程名，没有就新建）")
    tr = sub.add_parser("trash", help="回收站：网页里删除的课件、论文、题库在这里放 30 天")
    tr.add_argument("action", nargs="?", default="list", choices=("list", "restore", "empty"))
    tr.add_argument("key", nargs="?", help="restore 时：条目的 key（list 里第一列）")
    bk = sub.add_parser("backup", help="备份讲解、标注、题库、进度、单词本（不含课件图片）；服务器运行时每天自动备份")
    bk.add_argument("--list", action="store_true", help="列出已有的备份")
    rs = sub.add_parser("restore", help="用备份包恢复（会先自动备份当前状态）")
    rs.add_argument("file", help="备份包：library/_backups/lecta-YYYY-MM-DD.zip")
    dc = sub.add_parser("dict", help="做离线词典：手机没网时查词用。需要开源词典 ECDICT 的 ecdict.csv")
    dc.add_argument("file", nargs="?", help="ecdict.csv；不写则显示现在的离线词典有多少词")
    sp = sub.add_parser("sprint", help="考前冲刺：save 保存 AI 写好的冲刺（JSON）/ list 列出")
    spsub = sp.add_subparsers(dest="sprint_cmd", required=True)
    sps = spsub.add_parser("save", help="保存冲刺 JSON（格式见 kejian/sprint.py 开头）")
    sps.add_argument("--file", required=True)
    spsub.add_parser("list", help="列出冲刺")
    sub.add_parser("doctor", help="检查运行环境")
    cf = sub.add_parser("config", help="查看 / 修改设置（API Key 不在这里显示）")
    cf.add_argument("key", nargs="?")
    cf.add_argument("value", nargs="?")

    a = ap.parse_args(argv)
    cmd = a.cmd or "serve"

    if cmd == "serve":
        server.serve(port=getattr(a, "port", 8770), open_browser=not getattr(a, "no_browser", False),
                     host=getattr(a, "host", "127.0.0.1"))
    elif cmd == "import":
        course = _course_arg(ap, a.course)
        p = Path(a.file)
        if not p.is_file():
            ap.error(f"找不到文件：{p}")
        try:
            deck_id = importer.import_file(p, title=a.title, progress=_bar)
        except importer.ImportError_ as e:
            print(f"\n导入失败：{e}")
            return 1
        if course:
            library.set_course(deck_id, course)
        print(f"\n已导入：{deck_id}" + (f"（课程 {course}）" if course else ""))
    elif cmd == "list":
        m = manifest.manifest()
        if a.json:
            print(json.dumps(m, ensure_ascii=False, indent=2))
            return 0
        groups = [(f"{c['name']}  [{c['id']}]", c["decks"], c["quizzes"]) for c in m["courses"]]
        groups.append(("未分类", m["unassigned"]["decks"], m["unassigned"]["quizzes"]))
        for title, decks, quizzes in groups:
            if not decks and not quizzes and title == "未分类":
                continue
            print(f"\n■ {title}")
            for d in sorted(decks, key=lambda d: (d.get("order") is None, d.get("order") or 0)):
                tag = "  [示例]" if d["example"] else ""
                print(f"  课件 {d['id']:<46} 讲解 {d['noted']:>3}/{d['pages']:<3} {d['title']}{tag}")
            for z in quizzes:
                st = z["stats"]
                print(f"  题库 {z['id']:<46} {z['count']} 题，对 {st['right']} 错 {st['wrong']}  {z['title']}")
        v = m["vocab"]
        print(f"\n单词本：{v['total']} 个，待复习 {v['due']}")
    elif cmd == "manifest":
        print(json.dumps(manifest.manifest(), ensure_ascii=False, indent=2))
    elif cmd == "pack":
        try:
            info = package.plan(a.course, a.decks, a.quizzes)
            out = Path(a.out) if a.out else Path(package.default_name(info))
            man = package.build(out, **info, marks=a.marks, pdf=a.pdf, qa=not a.no_qa)
        except (package.PackageError, KeyError) as e:
            print(f"打包失败：{e}", file=sys.stderr)
            return 1
        print(f"已打包：{out}（{out.stat().st_size / 1e6:.1f} MB）")
        print(f"  {len(man['decks'])} 份课件，{len(man['quizzes'])} 套题")
        print("  课件通常有版权：只发给同一门课的同学，不要公开发布。")
    elif cmd == "unpack":
        try:
            r = package.install(Path(a.file), _course_arg(ap, a.course) if a.course else None)
        except (package.PackageError, FileNotFoundError, KeyError) as e:
            print(f"导入失败：{e}", file=sys.stderr)
            return 1
        print(f"已导入到课程：{r['course'] or '（未分类）'}")
        print(f"  新课件 {len(r['decks'])} 份：{', '.join(r['decks']) or '无'}")
        print(f"  新题库 {len(r['quizzes'])} 套：{', '.join(r['quizzes']) or '无'}")
        for x in r["skipped"]:
            print(f"  跳过 {x.get('title') or x['id']}：{x['why']}")
    elif cmd == "export":
        if a.item == "vocab":
            text = manifest.export_vocab()
        else:
            kind = _kind(a.item)
            if not kind:
                ap.error(f"找不到课件、论文或题库：{a.item}")
            if a.share and kind != "quiz":
                ap.error("--share 只用于题库")
            text = (json.dumps(quiz.export_package(a.item), ensure_ascii=False, indent=1) if a.share else
                    {"deck": manifest.export_deck, "paper": papers.export_paper, "quiz": quiz.export_markdown}[kind](a.item))
        if a.out:
            Path(a.out).write_text(text, encoding="utf-8")
            print(f"已写入 {a.out}")
        else:
            print(text)
    elif cmd == "check":
        problems = manifest.check()
        for p in problems:
            print("  ✗ " + p)
        print("课件库没有发现问题 ✓" if not problems else f"共 {len(problems)} 个问题")
        return 1 if problems else 0
    elif cmd == "course":
        if a.ccmd == "add":
            try:
                cobj = userdata.add_course(a.name, a.code, a.color, a.desc, a.id, a.term)
            except ValueError as e:
                ap.error(str(e))
            except KeyError:
                ap.error(f"学期 {a.term!r} 不存在。先运行：python -m kejian term list")
            print(f"已新建课程：{cobj['id']}  {cobj['name']}")
        elif a.ccmd == "assign":
            course = None if a.course.lower() == "none" else _course_arg(ap, a.course)
            for item in a.items:
                kind = _kind(item)
                if kind == "deck":
                    library.set_course(item, course)
                elif kind == "quiz":
                    quiz.set_course(item, course)
                else:
                    print(f"  ✗ 找不到 {item}")
                    continue
                print(f"  {'课件' if kind == 'deck' else '题库'} {item} → {course or '未分类'}")
        elif a.ccmd == "planner":
            cid = _course_arg(ap, a.course)
            if a.reset:
                print(f"已恢复 {planner.reset(cid)['count']} 份课件的原名和顺序")
                return 0
            if a.file:
                p = Path(a.file)
                if not p.is_file():
                    ap.error(f"找不到文件：{p}")
                try:
                    inf = planner.save(cid, planner.extract_text(p), p.name)
                except planner.PlannerError as e:
                    print(f"读取失败：{e}")
                    return 1
                print(f"已保存课程计划：{inf['name']}（{inf['chars']:,} 字）。下一步：python -m kejian prompt planner {cid}")
            else:
                inf = planner.info(cid)
                print(f"{inf['name']}（{inf['chars']:,} 字）\n{inf['preview']}" if inf else "这门课还没有课程计划")
        elif a.ccmd == "generate":
            cid = _course_arg(ap, a.course)
            s = config.load_settings()
            print(f"引擎：{ai.engine_of(s)}  模型：{s.get('model') or s.get('cli_model') or '-'}")
            try:
                job = jobs.start_course_generate(cid, overwrite=a.overwrite)
            except ValueError as e:
                print(e)
                return 1
            while job["status"] == "running":
                _bar(job["done"], job["total"] or 1, job["message"])
                time.sleep(0.5)
            _bar(job["done"], job["total"] or 1, job["message"])
            print()
            for e in job["errors"]:
                print(f"  《{e['title']}》第 {e['page']} 页失败：{e['error']}")
        else:
            for cobj in userdata.list_courses():
                print(f"{cobj['id']:<20} {cobj.get('code', ''):<10} {cobj['name']}")
    elif cmd == "term":
        try:
            if a.tcmd == "add":
                t = userdata.add_term(a.name, a.current or None)
                print(f"已新建学期：{t['id']}  {t['name']}" + ("（当前学期）" if t["current"] else ""))
            elif a.tcmd == "current":
                print(f"当前学期：{userdata.update_term(a.term, {'current': True})['name']}")
            elif a.tcmd == "rename":
                print(f"已改名：{userdata.update_term(a.term, {'name': a.name})['name']}")
            elif a.tcmd == "delete":
                userdata.delete_term(a.term)
                print("已删除学期；里面的课程保留，变成“未归学期”")
            elif a.tcmd == "assign":
                term = None if a.term.lower() == "none" else userdata.check_term(a.term)
                for cid in a.courses:
                    print(f"  {userdata.update_course(cid, {'term': term})['name']} → {term or '未归学期'}")
            else:
                courses = userdata.list_courses()
                for t in [*userdata.list_terms(), {"id": None, "name": "未归学期"}]:
                    mine = [c for c in courses if c.get("term") == t["id"]]
                    if t["id"] or mine:
                        print(f"{t['name']}" + (f"  [{t['id']}]" if t["id"] else "") + ("  ← 当前学期" if t.get("current") else ""))
                        for c in mine:
                            print(f"    {c['id']:<20} {c['name']}")
        except KeyError as e:
            ap.error(f"找不到：{e.args[0]}（学期用 python -m kejian term list 查看，课程用 course list）")
        except ValueError as e:
            ap.error(str(e))
    elif cmd == "quiz":
        course = _course_arg(ap, a.course)
        p = Path(a.file)
        if not p.is_file():
            ap.error(f"找不到文件：{p}")
        try:
            obj = json.loads(p.read_text(encoding="utf-8-sig")) if p.suffix.lower() == ".json" else None
            if quiz.is_package(obj) and not a.check:
                r = quiz.import_package(obj, title=a.title, course=course)
                print(f"已导入同学分享的题库：{r['id']}（{r['count']} 题）" + (f"，课程 {course}" if course else ""))
                for x in r["linked"]:
                    print(f"  Ch.{x['chapter']} 对上了课件 {x['deck']}（{x['name']}）")
                for x in r["unlinked"]:
                    print(f"  Ch.{x['chapter']} 没找到课件《{x['name']}》：先导入这份课件，题目里的“看课件”才能用")
                if r["notes_filled"]:
                    print(f"  给你的课件补上了 {r['notes_filled']} 页讲解")
                return 0
            if p.suffix.lower() == ".json":
                if a.check:
                    _, errs = quiz.validate(json.loads(p.read_text(encoding="utf-8")))
                    print("格式正确 ✓" if not errs else "\n".join("  ✗ " + e for e in errs))
                    return 1 if errs else 0
                qid = quiz.import_json(p, title=a.title, course=course)
            else:
                qid = quiz.import_pptx(p, title=a.title, course=course)
        except (ValueError, OSError) as e:
            print(f"导入失败：{e}")
            return 1
        print(f"已导入题库：{qid}（{len(quiz.get_quiz(qid)['questions'])} 题）" + (f"，课程 {course}" if course else ""))
    elif cmd == "prompt":
        return _prompt(ap, a)
    elif cmd == "save":
        return _save(ap, a)
    elif cmd == "vocab":
        return _vocab(ap, a)
    elif cmd == "paper":
        return _paper(ap, a)
    elif cmd == "trash":
        return _trash(ap, a)
    elif cmd == "backup":
        if a.list:
            for b in backup.list_backups():
                print(f"{b['name']:<44} {b['size'] / 1024:>8.0f} KB  {time.strftime('%Y-%m-%d %H:%M', time.localtime(b['time']))}")
            print(f"（保存在 {backup.root()}，保留最近 {backup.KEEP} 份）")
            return 0
        b = backup.create()
        print(f"已备份 {b['files']} 个文件 → {b['path']}")
    elif cmd == "restore":
        r = backup.restore(a.file)
        print(f"已恢复 {r['restored']} 个文件。恢复前的状态另存为 {r['safety']}")
    elif cmd == "dict":
        if not a.file:
            print(f"离线词典有 {len(dictionary.mini())} 个词")
            return 0
        r = dictionary.build_mini(a.file)
        print(f"离线词典做好了：{r['words']} 个词，{r['bytes'] / 1e6:.1f} MB。手机下次同步时会带上")
    elif cmd == "sprint":
        if a.sprint_cmd == "list":
            for x in sprint.list_sprints():
                print(f"{x['id']:<32} 考试 {x['exam']}  {x['days']} 天计划  {x['families']} 个概念族  {x['signals']} 道信号词题  {x['stems']} 道长题干  {x['title']}")
            return 0
        try:
            sid, warn = sprint.save(json.loads(Path(a.file).read_text(encoding="utf-8")))
        except (ValueError, OSError) as e:
            print(f"没有保存：{e}")
            return 1
        for w in warn:
            print("  注意：" + w)
        print(f"已保存冲刺：{sid}（网页里打开 #/sprint/{sid}）")
    elif cmd == "doctor":
        return _doctor()
    elif cmd == "config":
        return _config(ap, a)
    elif cmd == "generate":
        deck = library.get_deck(a.deck)
        pages = server._parse_pages(a.pages, len(deck["pages"]))
        s = config.load_settings()
        print(f"引擎：{ai.engine_of(s)}  模型：{s.get('model') or '-'}")
        job = jobs.start_generate(a.deck, pages, overwrite=a.overwrite)
        while job["status"] == "running":
            _bar(job["done"], job["total"] or 1, job["message"])
            time.sleep(0.5)
        _bar(job["done"], job["total"] or 1, job["message"])
        print()
        for e in job["errors"]:
            print(f"  第 {e['page']} 页失败：{e['error']}")
    return 0



def _decks(ap, ids):
    for i in ids:
        if _kind(i) != "deck":
            ap.error(f"找不到课件：{i}（用 python -m kejian list 查看课件 ID）")
    return ids


def _emit(text, out):
    if out:
        Path(out).write_text(text, encoding="utf-8")
        print(f"已写入 {out}（{len(text):,} 字符）")
    else:
        print(text)


def _pages(ns):
    return ", ".join(map(str, ns)) or "-"


def _paper_id(ap, pid):
    if _kind(pid) != "paper":
        ap.error(f"找不到论文：{pid}（用 python -m kejian paper list 查看论文 ID）")
    return pid


def _folder_arg(name):
    """文件夹名称或 ID；不存在就新建。"""
    if not name or name.lower() == "none":
        return None
    for f in papers.list_folders():
        if name in (f["id"], f["name"]):
            return f["id"]
    return papers.add_folder(name)["id"]


def _paper(ap, a):
    if a.pcmd == "add":
        folder = _folder_arg(a.folder)
        src = Path(a.source)
        try:
            if src.is_file():
                pid = papers.import_paper(src, src.name, folder=folder, progress=_bar)
            else:
                aid = papers.arxiv_id(a.source)
                old = papers.find_by_arxiv(aid) if aid else None
                if old:
                    print(f"这篇论文已经在论文库里：{old}")
                    return 0
                tmp, name, meta = papers.download(a.source, _bar)
                try:
                    pid = papers.import_paper(tmp, name, folder=folder, meta=meta, progress=_bar)
                finally:
                    tmp.unlink(missing_ok=True)
        except (importer.ImportError_, ValueError) as e:
            print(f"\n导入失败：{e}")
            return 1
        p = papers.get_paper(pid)
        print(f"\n已导入论文：{pid}\n  {p['title']}\n  {len(p['figs_list'])} 个图表，文件夹：{folder or '未归档'}")
    elif a.pcmd == "folders":
        if a.name:
            f = papers.add_folder(a.name)
            print(f"文件夹：{f['id']}  {f['name']}")
        else:
            for f in papers.list_folders():
                print(f"{f['id']:<24} {f['name']}")
    elif a.pcmd == "move":
        papers.update_paper(_paper_id(ap, a.paper), {"folder": _folder_arg(a.folder)})
        print("已移动")
    elif a.pcmd == "note":
        pid = _paper_id(ap, a.paper)
        if a.text is None:
            print(papers.get_paper(pid).get("note") or "（没有备注）")
        else:
            papers.update_paper(pid, {"note": a.text})
            print("备注已保存")
    elif a.pcmd == "figures":
        figs = papers.extract_figures(_paper_id(ap, a.paper))
        for f in figs:
            print(f"  {f['kind']:<6} {f['id']:<3} 第 {f['page']} 页  {f['img']}  {f['caption'][:60]}")
    else:
        ps = papers.list_papers()
        if getattr(a, "json", False):
            print(json.dumps({"folders": papers.list_folders(), "papers": ps}, ensure_ascii=False, indent=2))
            return 0
        names = {f["id"]: f["name"] for f in papers.list_folders()}
        for p in ps:
            brief = "已解读" if p["brief"] else "未解读"
            print(f"{p['id']:<36} [{names.get(p['folder'], '未归档')}] {brief}  {p['title'][:70]}")
        if not ps:
            print("论文库是空的。导入：python -m kejian paper add 2504.15278")
    return 0


def _ask_args(p):
    g = p.add_argument_group("ask（追问）")
    g.add_argument("--page", type=int, help="ask：在第几页提问")
    g.add_argument("--q", default="", help="ask：问题（只给 --quote 不给问题，就是让 AI 解释这段）")
    g.add_argument("--quote", default="", help="ask：选中的原文")
    g.add_argument("--sec", default="", help="section：讲哪几节，逗号分隔（不写就列出各节）；ask：问的是论文的哪一节")
    g.add_argument("--thread", help="ask：接着哪段对话问（对话 ID，见 export）；页码和引用沿用那段对话的")


def _ask_target(ap, a):
    item = a.ids[0]
    kind = _kind(item)
    if kind not in ("deck", "paper"):
        ap.error(f"找不到课件或论文：{item}")
    if a.sec and kind == "paper" and not a.page:
        try:
            a.page = paper_sections.find(item, a.sec)["page"]
        except KeyError:
            ap.error(f"这篇论文没有这一节：{a.sec}（python -m kejian prompt section {item} 列出各节）")
    if not a.thread and not a.page:
        ap.error("ask 需要 --page，或者论文的 --sec（或用 --thread 接着一段对话问）")
    return kind, item


def _prompt(ap, a):
    if a.kind == "planner":
        try:
            _emit(planner.build_prompt(_course_arg(ap, a.ids[0]), config.load_settings().get("language", "zh")), a.out)
        except planner.PlannerError as e:
            print(e)
            return 1
        return 0
    if a.kind == "ask":
        kind, item = _ask_target(ap, a)
        try:
            _emit(qa.build_prompt(kind, item, a.page, a.q, a.quote, a.thread, sec=a.sec), a.out)
        except (ValueError, KeyError) as e:
            print(f"出错了：{e}")
            return 1
        return 0
    if a.kind == "section":
        pid = _paper_id(ap, a.ids[0])
        sids = [x.strip() for x in a.sec.split(",") if x.strip()]
        if not sids:
            done = paper_sections.explained(pid)
            for s in paper_sections.paper_split.sections(pid):
                print(f"  {'✓' if s['id'] in done else '·'} {s['id']:<28} p{s['page']:<4} {(s['num'] + ' ' + s['title']).strip()}")
            print("用 --sec 选要讲的小节（逗号分隔，一次 1–3 节比较合适）。✓ 是已经有讲解的。")
            return 0
        try:
            text = paper_sections.prompt(pid, sids)
        except KeyError as e:
            print(e.args[0])
            return 1
        figs = [p for x in sids for p in paper_sections.images(pid, x)]
        if figs:
            text += "\n\n(If you can read images, look at these figures before writing: " + ", ".join(Path(str(p)).as_posix() for p in figs) + ")"
        _emit(text, a.out)
        return 0
    if a.kind == "paper":
        pid = _paper_id(ap, a.ids[0])
        d = papers.paper_dir(pid)
        text = papers.brief_prompt(pid)
        text += (f"\n\n(The PDF is {(d / 'source.pdf').as_posix()}; cropped figures and tables are in {(d / 'figs').as_posix()}/ "
                 f"(figure-N.png, table-N.png); page images are {d.as_posix()}/pages/NNN.jpg. If you can read images, look at the "
                 f"framework figure and the method figures before writing.)")
        _emit(text, a.out)
        return 0
    ids = _decks(ap, a.ids)
    lang = config.load_settings().get("language", "zh")
    if a.kind == "guide":
        text = guide.build_prompt(ids[0], lang)
        text += f"\n\n（页面图片在 {library.deck_dir(ids[0]).as_posix()}/pages/NNN.jpg。）"
        _emit(text, a.out)
        return 0
    if a.kind == "notes":
        deck = library.get_deck(ids[0])
        pages = server._parse_pages(a.pages or "missing", len(deck["pages"]))
        if not pages:
            print("这份课件每一页都已经有讲解了（要重写就加 --pages all）")
            return 0
        text = manual.build_prompt(deck, pages, lang)
        text += f"\n\n（页面图片在 {library.deck_dir(ids[0]).as_posix()}/pages/NNN.jpg，能看图就对照图片写，图表页更准。）"
    elif a.kind == "quiz":
        text = studio.quiz_prompt(ids, studio.quiz_count(a.count, a.type), a.focus, lang, a.type)
    else:
        total = len(library.get_deck(ids[0])["pages"])
        text = studio.words_prompt(ids[0], a.count or 20, server._parse_pages(a.pages, total) if a.pages else None, lang)
    _emit(text, a.out)
    return 0


def _save(ap, a):
    text = sys.stdin.read() if a.file == "-" else Path(a.file).read_text(encoding="utf-8-sig")
    if a.kind == "planner":
        cid = _course_arg(ap, a.ids[0])
        try:
            r = planner.parse_reply(cid, text)
            planner.apply(cid, r["items"])
        except planner.PlannerError as e:
            print(f"保存失败：{e}")
            return 1
        for x in r["items"]:
            print(f"  {x['order']:>2}. {x['title']}" + (f"  [{x['week']}]" if x["week"] else "") + (f"  ← {x['old']}" if x["old"] != x["title"] else ""))
        print("已按课程计划排好顺序。撤销：python -m kejian course planner " + cid + " --reset")
        return 0
    if a.kind == "ask":
        kind, item = _ask_target(ap, a)
        try:
            t = qa.add(kind, item, a.page, a.q, text, by="AI assistant", quote=a.quote, thread=a.thread, sec=a.sec)
        except (ValueError, KeyError, PermissionError) as e:
            print(f"保存失败：{e}")
            return 1
        print(f"已保存追问：第 {t['page']} 页，对话 {t['id']}（共 {len(t['turns'])} 轮）。网页里刷新就能看到。")
        return 0
    if a.kind == "section":
        sids = [x.strip() for x in a.sec.split(",") if x.strip()]
        try:
            r = paper_sections.save(_paper_id(ap, a.ids[0]), text, by="AI assistant", only=sids[0] if len(sids) == 1 else None)
        except ValueError as e:
            print(f"保存失败：{e}")
            return 1
        print("已保存这几节的讲解：" + ", ".join(r["saved"]))
        return 0
    if a.kind == "paper":
        try:
            r = papers.save_brief(text, _paper_id(ap, a.ids[0]), by="AI assistant")
        except ValueError as e:
            print(f"保存失败：{e}")
            return 1
        print("已保存论文解读：" + ", ".join(r["saved"]) + (f"\n还缺：{', '.join(r['missing'])}" if r["missing"] else ""))
        return 0
    ids = _decks(ap, a.ids)
    if a.kind == "guide":
        try:
            g = guide.save_reply(ids[0], text, by="AI assistant")
        except ValueError as e:
            print(f"保存失败：{e}")
            return 1
        it, sm = g["intro"], g["summary"]
        pts = sum(len(g["points"]) for x in sm["sections"] for g in x["groups"])
        print(f"已保存导读和总结：{len(it['modules'])} 个板块，{pts} 条知识点，{len(sm['compare'])} 张对比表，{len(sm['exam'])} 条考点。"
              f"打开课件，第 1 页之前是导读，最后一页之后是总结。")
        return 0
    try:
        if a.kind == "notes":
            r = manual.save_reply(ids[0], text, None, overwrite=not a.keep)
            print(f"已保存 {len(r['saved'])} 页讲解：{_pages(r['saved'])}" + (f"；保留原有 {_pages(r['kept'])}" if r["kept"] else ""))
        elif a.kind == "quiz":
            course = _course_arg(ap, a.course) if a.course else None
            r = studio.save_quiz_reply(text, ids, course, a.title)
            print(f"已导入题库：{r['id']}（{r['count']} 题）" + (f"，课程 {r['course']}" if r.get("course") else ""))
        else:
            r = studio.save_words_reply(text, ids[0])
            print(f"单词本：新加 {len(r['added'])} 个，合并 {len(r['merged'])} 个已有的")
            if r["added"]:
                print("  " + ", ".join(r["added"]))
    except ValueError as e:
        print(f"保存失败：{e}")
        return 1
    return 0


def _vocab(ap, a):
    if a.vcmd == "add":
        src = []
        if a.deck:
            src.append({"kind": "deck", "id": a.deck, "page": a.page, "ctx": a.ctx})
        if a.quiz:
            src.append({"kind": "quiz", "id": a.quiz, "n": a.n, "ctx": a.ctx})
        course = _course_arg(ap, a.course) if a.course else None
        if not course and a.deck and _kind(a.deck) == "deck":
            course = library.get_deck(a.deck).get("course")
        v = userdata.add_word({"w": a.word, "m": a.m, "d": a.d, "note": a.note, "course": course, "src": src})
        print(f"已加入：{v['w']}  {v.get('m') or ''} {v.get('d') or ''}".rstrip())
    elif a.vcmd == "collect":
        kind = _kind(a.item)
        if not kind:
            ap.error(f"找不到课件或题库：{a.item}")
        try:
            r = studio.collect_from_notes(a.item) if kind == "deck" else studio.collect_from_quiz(a.item)
        except ValueError as e:
            print(e)
            return 1
        print(f"单词本：新加 {len(r['added'])} 个，合并 {len(r['merged'])} 个已有的")
    elif a.vcmd == "where":
        hits = studio.where([a.word], a.course).get(a.word, [])
        if not hits:
            print("课件和题库里都没有找到")
        for h in hits:
            if h["kind"] == "deck":
                print(f"  课件 {h['id']}  第 {_pages(h['pages'])} 页")
            else:
                print(f"  题库 {h['id']}  第 {_pages(h['n'])} 题")
    else:
        words = userdata.load_vocab()
        if a.course:
            words = [v for v in words if v.get("course") == a.course]
        if a.due:
            now = time.time()
            words = [v for v in words if (v.get("srs") or {}).get("due", 0) <= now]
        if a.json:
            print(json.dumps(words, ensure_ascii=False, indent=2))
            return 0
        for v in words:
            s = v.get("srs") or {}
            print(f"{v['w']:<28} L{s.get('level', 0)} 忘{s.get('lapses', 0)}  {v.get('m') or v.get('d') or ''}")
        print(f"共 {len(words)} 个")
    return 0


def _doctor():
    def ok(b):
        return "✓" if b else "✗"
    print(f"{ok(sys.version_info >= (3, 10))} Python {sys.version.split()[0]}（需要 3.10+）")
    try:
        import fitz
        print(f"✓ PyMuPDF {getattr(fitz, 'VersionBind', '')}")
    except ImportError:
        print("✗ PyMuPDF 未安装：pip install -r requirements.txt")
    conv = importer.converter_name()
    print(f"{'✓' if conv else '·'} PPT 转 PDF：{conv or '没有找到 PowerPoint / LibreOffice（PDF 仍可直接导入）'}")
    cli = ai.find_claude_cli()
    print(f"{'✓' if cli else '·'} Claude Code：{cli or '未安装（可选：用 Claude 订阅在网页里一键生成讲解）'}")
    s = config.load_settings()
    print(f"· 学习语言：{s.get('language', 'zh')}    网页里的 AI 方式：{ai.engine_of(s)}")
    print(f"· 课件库：{config.LIBRARY}")
    m = manifest.manifest()
    nd = sum(len(c["decks"]) for c in m["courses"]) + len(m["unassigned"]["decks"])
    print(f"· {len(m['courses'])} 门课程，{nd} 份课件，单词本 {m['vocab']['total']} 个")
    probs = manifest.check()
    print(f"{ok(not probs)} 课件库自检：" + ("没有问题" if not probs else f"{len(probs)} 个问题（python -m kejian check）"))
    return 0


SAFE_KEYS = ("language", "provider", "model", "base_url", "cli_model", "send_images", "batch", "concurrency", "effort",
             "remote_pin")


def _trash(ap, a):
    if a.action == "list":
        items = trash.list_items()
        if not items:
            print("回收站是空的")
        for m in items:
            when = time.strftime("%m-%d %H:%M", time.localtime(m["deleted"]))
            print(f"{m['key']:<52} {m['kind']:<6} {when}  {m['title']}")
        return 0
    if a.action == "restore":
        if not a.key:
            ap.error("请给出要恢复的条目 key（先运行 trash list）")
        r = trash.restore(a.key)
        print(f"已恢复：{r['title']}（{r['kind']} {r['id']}）")
        return 0
    print(f"已彻底删除 {trash.empty()} 项")
    return 0


def _config(ap, a):
    s = config.load_settings()
    if not a.key:
        for k in SAFE_KEYS:
            print(f"{k:<14} {('（已设置）' if s.get(k) else '（未设置）') if k == 'remote_pin' else repr(s.get(k))}")
        print(f"{'api_key':<14} {'（已设置）' if s.get('api_key') else '（未设置）'}")
        return 0
    if a.key not in SAFE_KEYS:
        ap.error(f"只能改这些设置：{', '.join(SAFE_KEYS)}（API Key 请在网页的 AI 设置里填）")
    if a.value is None:
        print(('（已设置）' if s.get(a.key) else '（未设置）') if a.key == 'remote_pin' else s.get(a.key))
        return 0
    val = a.value
    if a.key == "language" and val not in ("zh", "en"):
        ap.error("language 只能是 zh 或 en")
    if isinstance(config.DEFAULTS.get(a.key), bool):
        val = val.lower() in ("1", "true", "yes", "on")
    elif isinstance(config.DEFAULTS.get(a.key), int):
        val = int(val)
    patch = {a.key: val}
    if a.key == "language":
        patch["lang_chosen"] = True
    config.save_settings(patch)
    print(f"{a.key} = {val!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
