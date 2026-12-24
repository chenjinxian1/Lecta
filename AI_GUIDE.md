# AI_GUIDE · 给 AI 助手的说明

这份文件写给帮用户管理「Lecta 课读」的 AI（Claude、ChatGPT、Codex 等）。读完它，你应该能：看懂课件库里有什么、
把新课件和题库放进正确的课程、按用户的学习记录（错题、生词、标注）出题和复习。

> 课件和题库受版权保护，只供用户个人学习：**不要上传到网上、不要提交到 git**（`library/` 已在 .gitignore 里）。

---

## 1. 先看全局

在项目根目录（本文件所在目录）运行：

```bash
python -m kejian list            # 人看的：课程 → 课件 / 题库，单词本数量
python -m kejian manifest        # 机器看的：完整 JSON（课程、课件、题库、做题统计、单词本统计）
python -m kejian check           # 自检：坏引用、题库格式错误
```

网页运行时也有同样的 HTTP 接口：`GET http://127.0.0.1:8770/api/manifest`。

### 学习语言（重要）

manifest 顶层的 `"language"` 是用户选的学习语言（首次打开网页时选，之后可在右上角切换；也存在 `config.local.json`）：

| language | 你写的讲解 / 释义 / 解析用什么语言 | 题库里重点填哪些字段 | 单词释义写进 |
|---|---|---|---|
| `zh` | 简体中文，专业术语保留英文 | `q_zh`、`opts_zh`、`exp_zh`（`exp_en` 可选），术语 `[英文, 中文, 补充]` | `m`（中文释义） |
| `en` | 纯英文，不要出现中文 | `exp_en` 必填；不用写 `*_zh`；术语 `[term, English definition, note]` | `d`（English definition） |

不确定时先运行 `python -m kejian manifest` 看 `language`，再按上表写。网页在英文模式下会隐藏所有含中文的释义和解析。

## 2. 读内容（全部导出为 Markdown）

```bash
python -m kejian export <课件ID>    # 每页：标题、页面文字、演讲者备注、讲解、用户自己的标注（重点页 / 笔记 / 高亮）
python -m kejian export <题库ID>    # 每题：题干、选项、答案、解析、用户作答情况（答对 / 答错 / 累计答错次数）
python -m kejian export vocab       # 单词本：释义、出处、复习等级、忘记次数
python -m kejian export <ID> --out 文件.md
```

需要看图（图表页）时，页面图片在 `library/<课件ID>/pages/NNN.jpg`（三位页码）。

**找用户的薄弱点**：题库导出里“答错”“累计答错 N 次”的题；单词本里 `lapses`（忘记次数）高、`level` 低的词；
课件标注里标了 ★ 的页和高亮。

## 3. 课件库结构

```
library/
  _courses.json                 课程列表，以及学期 terms / current_term
  _planners/<课程ID>.json        课程计划（course planner）的文字 {name, text, at}
  _vocab.json                   单词本
  _vocab_log.json               背单词的每日记录 {"days": {"YYYY-MM-DD": {n 复习次数, new 新学, again 忘了}}}（打卡、热力图用）
  _quizzes/<题库ID>.json         题库
  _progress/<题库ID>.json        做题记录 {"answers": {"题号": {a, tries, wrong, fix, at}}}；fix = 做错之后又做对了几次，满 2 次就离开错题本；大题多 text / hit / prev（见 §5）
  _reading.json                 读到哪了 {"<课件ID>": {page 现在的位置（页码 / intro / summary）, max 到过的最远一页, at}}，各设备共用
  _usage.jsonl                  AI 用量，一行一次请求（字段见 docs/design-usage.md）；_usage.json 是币种、预算和自己填的单价。用户的账本，不要改
  _prices.json                  从官网读到的价格和汇率（程序自己更新，删掉就用自带的 kejian/prices.json）
  _trash/<毫秒>-<deck|paper|quiz>-<ID>/   回收站：meta.json + item/（课件、论文）或 quiz.json + progress.json；30 天后自动清除
  _backups/lecta-YYYY-MM-DD.zip  每天自动备份（讲解、标注、题库、进度、单词本、课程；不含课件图片和 words.json），保留最近 14 份
  _index.json  _recent.json     列表缓存、最近打开（程序自己维护，删掉也没关系）
  <课件ID>/
    deck.json                   每页 title / text / notes（演讲者备注），以及 "course"；按课程计划排过序的还有
                                "order"（课程里的顺序）、"unit"（第几周）、"orig_title"（改名前的标题）
    notes.json                  每页讲解 {"页码": {t 标题, s 一句话结论, p 要点（2–5 条）, x 难点讲解（默认为空，只有难懂的知识点才写一段）, e 例子（只在知识点难时给）, k 术语, tip 考点, add 从追问并进来的补充（见 §6.1，不用你写）}}
    marks.json                  用户标注 {"页码": {star, note, hl:[{text, color, note, rects}]}}
    qa.json                     追问（见 §6.1；论文目录里也有）
    guide.json                  导读页和总结页（见 §4.1）：{v: 2, intro: {title, about, modules:[{en, zh, pages:[a,b], what,
                                items:[{en, zh, does}], why}]}, summary: {tldr, sections:[{en, zh, pages, why, groups:[{h,
                                points:[{term, zh, text, tr, mark}]}]}], compare:[{title, a, b, rows:[[维度, A, B]]}],
                                exam:[{en, zh, page, level: must|often}]}, lang, by, at}
    words.json                  每页单词坐标（划词用，一般不用管）
    pages/NNN.jpg  thumbs/NNN.jpg  source.pdf
```

### 课程 `_courses.json`

```json
{"courses": [{"id": "econ101", "name": "Principles of Microeconomics", "code": "ECON101",
              "color": "#0e5d6f", "desc": "", "created": 1764000000, "term": "2026-2027-1"}],
 "terms": [{"id": "2026-2027-1", "name": "2026/2027 学期一", "created": 1764000000}], "current_term": "2026-2027-1"}
```

`term` 是课程所在的学期，没有就是“未归学期”。用命令改：`python -m kejian term add|list|current|rename|assign|delete`（删除学期不会删课程）。

课件和题库属于哪门课，写在它们自己的 `"course"` 字段里（`deck.json` / 题库 JSON）。没有这个字段就是“未分类”。

### 单词条目（`_vocab.json` 里的 `words` 数组）

```json
{"w": "inferior good", "m": "劣等品", "d": "n. a good whose demand falls as income rises", "uk": "", "note": "e.g. instant noodles", "tags": ["Ch.3"], "course": "econ101",
 "src": [{"kind": "deck", "id": "Lecture-3-Supply-and-Demand-sd438e", "page": 3, "ctx": "Income: normal goods rise with income, inferior goods fall."},
         {"kind": "quiz", "id": "ECON101-Practice-…", "n": 2, "ctx": "Instant noodles are an inferior good."}],
 "added": 1764000000,
 "srs": {"state": "review", "stability": 6.31, "difficulty": 5.2, "due": 1764500000, "reps": 3, "lapses": 1,
         "last": 1764000000, "first": 1763800000, "level": 3}}
```

`m` 是中文释义，`d` 是英文释义（English definition）；两个都可以有，网页按学习语言显示其中一个。

`srs` 由 `kejian/srs.py` 的 FSRS 算法维护（FSRS-5 默认参数，目标记住率 90%），不要手写：
- `state`：`new` 没学过 → `learning` 刚学（1 / 6 / 10 分钟后再见）→ `review` 按天复习；复习时忘了进 `relearning`。
- `stability` 记忆稳定性（天，约等于下次间隔），`difficulty` 难度 1–10，`due` 下次复习时间（秒）。
- `level` 0–7 只是显示用的熟练度（按 stability 分档 0/1/3/7/14/30/60/120 天），≥ 5 算“已掌握”。
- 新词不算“到期”；网页每天从新词里取一定数量（默认 15）穿插进复习。
- 旧版只有 `level/due/reps` 的数据第一次复习时自动换算，不用迁移。
- 接口 `GET /api/vocab` 的每个词带 `next: {again, hard, good, easy}`（各评分的下次间隔，秒）和 `log`（每日记录）。

## 4. 加入新课件

```bash
python -m kejian course list                                   # 看有哪些课程 ID
python -m kejian course add "宏观经济学" --code ECO201 --id eco201   # 没有就新建
python -m kejian import 第3讲.pptx --title "Lecture 3 · Supply and Demand" --course econ101
```

- 支持 .pptx / .ppt / .pdf。PPT 转 PDF 需要本机有 PowerPoint 或 LibreOffice；不行就先另存为 PDF 再导入。
- 导入后得到课件 ID（打印在最后一行）。每页讲解可以由你自己写（见下面 4.1），也可以让用户在网页里点“AI 讲解”。
- 已有课件换课程：`python -m kejian course assign <课程ID> <课件ID> …`（课程 ID 写 `none` 表示移出）。

### 4.1 你自己当 AI：写讲解、出题、挑生词

用户不需要 API Key。三件事都是同一个流程：`prompt` 拿到提示词 → 你按里面的格式写 JSON → `save` 存进课件库。

```bash
# 讲解：每次 8 页左右；--pages missing 是还没有讲解的页
python -m kejian prompt notes <课件ID> --pages 1-8 --out 临时-提示词.md
python -m kejian save   notes <课件ID> --file 临时-讲解.json            # --keep：已有讲解的页不覆盖

# 出题：可以一次给几份课件；题目的 chapter / page 会自动对应到课件页，题库自动放进同一门课
python -m kejian prompt quiz <课件ID> [<课件ID> …] --count 15 --focus "容易混淆的概念" --out 临时-提示词.md
python -m kejian save   quiz <课件ID> [<课件ID> …] --file 临时-题库.json   # 可加 --course / --title
# 期末考大题：prompt 加 --type essay（简答、论述、情景分析，带采分点和参考答案；--count 3 到 8 比较合适），save 不变
python -m kejian prompt quiz <课件ID> --type essay --count 5 --out 临时-提示词.md

# 导读和总结：读完整份课件（每页讲解）后写，显示在第 1 页之前和最后一页之后
python -m kejian prompt guide <课件ID> --out 临时-提示词.md
python -m kejian save   guide <课件ID> --file 临时-导读总结.json

# 生词：带中英释义、页码、原句，进单词本
python -m kejian prompt words <课件ID> --count 25 --out 临时-提示词.md
python -m kejian save   words <课件ID> --file 临时-生词.json
```

- 能看图的话，对照 `library/<课件ID>/pages/NNN.jpg` 写讲解，图表页更准。
- 导读和总结最好在每页讲解写完之后再写（提示词里用的是讲解）。导读不写学习目标，只写这份课件讲什么、分几个板块、每个板块讲什么、包含哪些概念（各自做什么用）、这一板块是做什么的。总结是速查表：每个板块一节，节内分组列知识点；行内颜色标记要少用：`[[术语]]`、`==重点==`、`!!考点!!`、`??易错??`、`` `代码` ``；`mark` 取 `key` / `exam` / `trap`，每组最多两条。中文模式下：专业名词、定义和考点用英文写，并在 `zh` / `tr` 里附中文翻译；其余叙述用中文。英文模式全英文，中文字段留空。
- 写完删掉临时文件。

### 4.2 单词本命令

```bash
python -m kejian vocab collect <课件ID|题库ID>      # 不用 AI：把讲解卡片 / 题目里的关键术语收进单词本
python -m kejian vocab add "opportunity cost" --m "机会成本" --d "n. …" --deck <课件ID> --page 5 --ctx "原句"
python -m kejian vocab where "elasticity" --course econ101   # 这个词出现在哪些课件页、哪些题
python -m kejian vocab list --course econ101 --due           # 到期该复习的词
```

网页会自动把单词本里的词在课件上加下划线，并在单词本里列出它“也出现在”同一门课的哪些页、哪些题。

### 4.3 资源包（整门课打包分享）

```bash
python -m kejian pack <课程ID> --out 课程.zip     # 可加 --decks a,b --quizzes q1 只打包一部分；--marks 带标注；--pdf 带原 PDF；--no-qa 不带追问
python -m kejian unpack 课程.zip --course <课程ID>  # 导入；不给 --course 就按包里的课程信息新建或对上同名课程
```

zip 格式 `lecta-course` v1：`lecta-package.json`（格式、版本、课程信息、课件和题库清单）、`decks/<课件ID>/{deck,notes,words,qa,marks}.json`、
`source.pdf`、`pages|thumbs/NNN.jpg`、`quizzes/<题库ID>.json`（不含作答记录）、`planner.json`。导入只认这些路径，有单文件、总大小、文件数上限；
课件先解到课件库里的临时目录再改名就位，`deck.json` 最后写。ID 冲突会换新 ID（题库章节跟着改），标题和页数都一样的课件 / 题库直接跳过，
包里没带的课件在题库章节里记 `deck_title`，以后导入同名课件会自动关联。网页接口：`GET /api/package?course=&decks=&quizzes=&marks=&pdf=&qa=`，
`POST /api/package/import`（请求体是 zip，`X-Course` 头指定课程）。资源包里有课件内容，只在版权允许的范围内分享。

### 4.4 批量操作接口

- `POST /api/bulk {"action": "move"|"delete", "decks": [...], "quizzes": [...], "course": "<课程ID>"}` → `{done, failed: [{id, error}]}`
- `POST /api/studio/quiz-batch {"decks": [...], "count": 10, "focus": "", "type": "choice"|"essay"}`：每份课件各出一套题（后台任务，需要 Claude Code 或 API Key）
- `POST /api/courses/<课程ID>/generate {"decks": [...]}`：只给选中的课件生成讲解
- `POST /api/vocab/bulk {"action": "delete"|"move"|"reset", "words": [...], "course": ""}`

### 4.5 其它

```bash
python -m kejian doctor               # 检查环境：Python、PyMuPDF、PPT 转 PDF、Claude Code、课件库
python -m kejian config               # 查看设置；python -m kejian config language en 切换学习语言
python -m kejian config remote_pin 1234   # 远程访问口令：用 --host tailscale 从别的设备打开时要输入（本机不用）；设成空字符串就关掉

# 删错了、改坏了
python -m kejian trash                # 回收站里的东西（网页里删除的课件、论文、题库放 30 天）
python -m kejian trash restore <key>  # 恢复一项；trash empty 清空
python -m kejian backup               # 立刻备份一次；backup --list 列出所有备份
python -m kejian restore <zip>        # 用备份恢复（会先把当前状态再备份一份）
```

## 5. 加入题库（推荐：AI 直接写 JSON）

先写一个 JSON 文件，再校验、导入：

```bash
python -m kejian quiz 题库.json --check                     # 只校验，不导入
python -m kejian quiz 题库.json --course econ101             # 导入
```

最小格式（只有 `questions` 是必需的）：

```json
{
  "title": "ECON101 第 3 讲自测 · 20 题",
  "course": "econ101",
  "chapters": {
    "3": {"title": "Supply and Demand", "title_zh": "第 3 讲 · 供给与需求", "deck": "<第3讲的课件ID>"}
  },
  "questions": [
    {
      "n": 1,
      "chapter": "3",
      "q": "Instant noodles are an inferior good. If consumers' incomes rise, the demand curve for instant noodles will:",
      "opts": ["Shift to the right", "Shift to the left", "Stay the same", "Become perfectly elastic"],
      "ans": "B",
      "page": 3,
      "q_zh": "方便面是劣等品。如果消费者收入上升，方便面的需求曲线会：",
      "opts_zh": ["右移", "左移", "不变", "变成完全弹性"],
      "exp_zh": "劣等品的需求随收入上升而下降，所以整条需求曲线左移……",
      "exp_en": "For an inferior good, demand falls as income rises, so the whole curve shifts left …",
      "terms": [["inferior good", "劣等品", "收入越高买得越少"], ["normal good", "正常品", ""]],
      "why": "一句话英文简析（可选）"
    }
  ]
}
```

字段说明：

| 字段 | 必需 | 说明 |
|---|---|---|
| `q` | ✓ | 英文题干 |
| `opts` | ✓ | 2–8 个选项（数组；也接受 `{"A": "...", "B": "..."}`） |
| `ans` | ✓ | 正确选项：字母 `"B"` 或下标 `1`（0 起） |
| `n` |  | 题号，缺省按顺序 1、2、3… |
| `chapter` |  | 章节键，缺省 `"1"`；对应 `chapters` 里的条目 |
| `page` |  | 这题出自课件第几页（配合 `chapters.<章>.deck`，网页里会出现“看课件”按钮直接跳过去） |
| `q_zh` / `opts_zh` |  | 中文题干 / 选项翻译（`opts_zh` 长度要和 `opts` 一致） |
| `exp_zh` / `exp_en` |  | 中英文详细解析：讲清为什么对、干扰项为什么错 |
| `terms` |  | 关键词 `[英文, 中文, 补充]`，网页里点击可以查词发音 |

**排版（网页会按这些标记显示）**：

- 代码写成代码块：题干文字之后换行，用 ```` ```c ```` … ```` ``` ```` 包起来，一条语句一行、正常缩进；不要把代码挤在句子里。语言可写 `c`、`python`、`bash`、`yaml`、`dockerfile`，逐步推演或数值表用 `text`（不着色）。`q` 和 `q_zh` 末尾的代码完全相同时，网页只显示一次。
- 变量名、函数名、短表达式用反引号；选项里只用行内代码，不放代码块。
- 解析用换行分段。`exp_zh` 推荐四个小标题：`【考点】`、`【为什么对】`、`【其他选项】`、`【记忆】`；步骤用 `- ` 开头，错误选项每个一行，写成 `- A：为什么错`。

**填空题**：不写 `opts` / `ans`，改写 `blanks`，题干里每个空写成 `______`（三个以上下划线），和 `blanks` 一一对应：

```json
{"n": 2, "chapter": "1", "page": 61,
 "q": "Mutex stands for ______. Three approaches are ______, ______ and ______.",
 "blanks": ["mutual exclusion", "*", "*", "*"],
 "pool": ["busy-waiting|busy wait", "mutex", "semaphore"],
 "q_zh": "……", "exp_zh": "……"}
```

`"a|b"` 表示两种写法都算对（显示第一种）；`"*"` 表示从 `pool` 里任取一个，顺序不限、不能重复。大小写、空格、连字符、单复数不影响判分。全部填对才算对，学生也可以点“算对”。

**大题**（简答、论述、情景分析）：不写 `opts` / `ans`，改写 `points`（采分点）。和选择题、填空题可以混在一套里：

```json
{"n": 3, "chapter": "1", "marks": 6, "kind": "explain",
 "q": "A shop raises its prices and sells less.\n\nExplain this with the law of demand.", "q_zh": "……",
 "points": [
   {"t": "Law of demand", "zh": "需求定律", "page": 4, "marks": 2,
    "en": "The law of demand says that quantity demanded falls when price rises.",
    "why": "先写定义。注意是 quantity demanded，不是 demand。",
    "keys": ["quantity demanded falls", "inverse relationship"]}],
 "frame": ["先写定义", "再联系题里的商店", "最后写结论"],
 "model": "The law of demand says that … [1] In this case, … [2]",
 "pitfalls": ["把需求量的变化说成需求的变化"],
 "exp_zh": "这题在考什么"}
```

| 字段 | 必需 | 说明 |
|---|---|---|
| `points` | ✓ | 1–12 个采分点，按答题顺序。`t` 是名字（必需），`zh` 中文名，`en` 考试时可以直接写的英文句子，`why` 中文讲解，`page` 这一点在课件第几页，`marks` 几分 |
| `points[].keys` |  | 2–4 个短说法。学生的答案里出现其中一个，网页就先替学生勾上这一点，之后可以改 |
| `marks` / `kind` |  | 整题几分；题型 `explain` `compare` `apply` `discuss` `process` `design` `calculate` `list` |
| `frame` |  | 答题结构，学生要提示时最先给出 |
| `model` |  | 参考答案，句子后面写 `[1]` 表示对应第 1 个采分点 |
| `pitfalls` |  | 容易丢分的地方 |

情景和要回答的问题之间空一行，网页会把最后一段（真正要答的那句）加粗。Lecta 不给大题判分：学生先写，再对照采分点、参考答案和课件原页，自己说“会了”或“还要再练”，要再练的进错题本。这两个答案存成 `ans` 的 0 和 1；写过的内容和勾选在 `_progress` 里是 `text` / `hit`，重做时上一次的挪到 `prev`。写到一半的用 `POST /api/quizzes/<题库ID>/draft {"n", "text", "hit"}` 存，不算做过。

写题时请用 `python -m kejian export <课件ID>` 读课件原文，`page` 填真实页码；`--check` 会检查页码是否超出课件页数、`deck` 是否存在。

另一种方式：选择题 PPT（每页一题，题号写 `Q12`，选项 A–D，演讲者备注写 `Answer: B. …`）可以直接
`python -m kejian quiz 练习.pptx --course econ101`，之后再补中文解析（直接编辑 `library/_quizzes/<题库ID>.json`）。

### 分享给同学：`.lecta-quiz.json`

```bash
python -m kejian export <题库ID> --share --out 题库.lecta-quiz.json   # 导出
python -m kejian quiz 题库.lecta-quiz.json                             # 同学导入
```

文件格式：`{"format": "lecta-quiz", "version": 1, "title", "chapters": {"章": {"title", "deck", "deck_title", "deck_source", "deck_pages", "notes": {"页码": 讲解}}}, "questions": [...]}`。
`questions` 和上面的题库格式一样；`notes` 只放题目用到的、有讲解的页（讲解格式同 `notes.json`）。不含作答记录。
导入时每章按 课件 ID（且标题对得上）→ 同名课件 → 同一个源文件名 去对本机课件；对不上的章节照样能做题，
本机之后导入了同名课件会自动关联。本机课件某页没有讲解时用文件里的补上，已有的不覆盖。
没指定课程时放进对上的课件所在的课程。网页接口：`GET /api/quizzes/<id>/package`；导入还是 `POST /api/quizzes/import`。

## 6. 论文库

论文和课件分开放：网页顶部的「论文」页，按文件夹收藏。每篇论文可以写备注、在论文上高亮 + 批注、贴便签，右边是讲解。论文按小节拆开：左边是这一节的原文，右边是这一节的**分段讲解**；另有一页**全文概览**（研究问题、解决思路、整体框架、框架图精读、实验结论等）。

```bash
python -m kejian paper add 2504.15278 --folder "3D 重建"     # arXiv 编号 / arXiv 链接 / PDF 链接 / 本地 PDF
python -m kejian paper list [--json]
python -m kejian paper folders ["新文件夹"]
python -m kejian paper move <论文ID> <文件夹名或ID|none>
python -m kejian paper note <论文ID> ["备注内容"]
python -m kejian paper figures <论文ID>                       # 重新识别并裁剪图表
python -m kejian prompt section <论文ID>                       # 列出各节和编号，✓ 是已经有讲解的
python -m kejian prompt section <论文ID> --sec abstract,introduction --out 提示词.md   # 分段讲解，一次 1–3 节
python -m kejian save section <论文ID> --file 回复.md          # 每节一个 ```json 代码块
python -m kejian prompt paper <论文ID> --out 提示词.md         # 全文概览（含全文、图表清单、PDF 和图片路径）
python -m kejian save paper <论文ID> --file 回复.md            # 一个 ```json 代码块；再存一次会补上缺的
python -m kejian export <论文ID>                               # 全文 + 备注 + 高亮批注 + 便签 + 解读摘要
```

论文的目录和课件一样（`deck.json`、`marks.json`、`pages/`、`source.pdf` …），另外：

```
library/
  _papers.json                  论文文件夹 {"folders": [{id, name, color, created}]}
  <论文ID>/
    deck.json                   多了 "type": "paper"、"folder"、"note"（论文备注）、
                                "meta" {authors, year, venue, arxiv, url, abstract}、"toc"（PDF 目录）
    figs.json                   自动裁出来的图表 [{kind: "figure"|"table", id: "2", page, caption, rect, img: "figs/figure-2.png"}]
    figs/                       图表图片（rect 是 PDF 坐标，72dpi）
    brief.json                  全文概览（格式见下）
    sections.json               分段讲解 {v: 1, secs: {小节编号: {gist, from, to, blocks, critique, check, terms, ask, by, at}}}（格式见下）
    split.json                  程序拆出来的小节、段落和位置（缓存，删掉会重新生成）。每节的 flow 是重新排版用的正文，
                                格式见 kejian/paper_flow.py 开头
    marks.json                  和课件相同，另有便签 "pins": [{id, x, y, text, color, at}]（x、y 是页面坐标，和 hl 的 rects 一样）
```

`sections.json` 里一节讲解的字段（`python -m kejian prompt section` 的提示词里有完整格式和写法要求）：

| 字段 | 内容 |
|---|---|
| `gist` | 这一节的结论，两三句话 |
| `from`、`to` | 接着前面的什么、留给后面什么，各一句（可空） |
| `blocks` | 一块讲一件事：`{h: 标题, p: [段落号], key: 一句结论, body: [...], deep: [...]}` |
| `blocks[].body` | 按阅读顺序排，公式和图放在用到它的那句话后面。每一项是下面的一种：`{t}` 文字；`{eq, say, where: [{s, d}]}` 公式、它在说什么、每个符号；`{steps: [...]}` 步骤；`{eg}` 带具体数字的例子；`{cmp: {cols, rows}}` 对比表；`{fig: "5" 或 "T1", t}` 图表和看哪里 |
| `blocks[].deep` | 往深处想的问题 `[{k, q, a}]`，`k` 是 `why`（为什么这样）、`whatif`（换掉会怎样）、`doubt`（站得住吗）、`link`（和别的比） |
| `critique` | 批判地读 `[{k, t}]`，`k` 是 `assume`（默认了什么）、`evidence`（证据够不够）、`missing`（没说清的） |
| `check` | 自测 `[{q, a}]`，答案默认收起 |
| `terms`、`ask` | 术语 `[{en, zh, d}]`、可以接着问的问题 |

- 公式一律写 LaTeX：行内 `$\\alpha_i$`，独立公式写进 `eq`（不带 `$`）。JSON 里反斜杠要写两个；只写一个时，保存会尽量补上。网页用 KaTeX 排版，写错的公式会显示 LaTeX 原文。
- 网页的三档：**速读**只显示 `gist`、`h`、`key`；**精读**加上 `body`；**深读**把 `deep` 也展开。所以 `key` 要能单独读懂。
- 区分作者说的和你推断的：推断、补充的背景写明“（推断）”“（补充）”。自己编的示例数字也要写明。
- 旧格式 `blocks: [{h, p, t}]` 加 `formulas`、`figures` 仍然能显示。

`brief.json` 的字段（`python -m kejian prompt paper` 的提示词里有完整格式）：

| 字段 | 内容 |
|---|---|
| `title`、`one_line` | 中文标题、一句话概括 |
| `problem`、`solution` | `{summary, points: [...]}`：研究问题 / 解决思路 |
| `framework` | `{summary, steps: [{name, input, does, output}]}`：从输入到输出的整体框架 |
| `abstract` | 旧格式：摘要翻译。新的概览不再写，网页会把它当作“摘要”一节的讲解 |
| `introduction` | 旧格式 `[{page, text}]`，同上 |
| `method` | 旧格式，同上：`[{section, page, figures: ["5", "T1"], text, formulas: [{tex, meaning}]}]`：方法逐节详解，配图和关键公式 |
| `figure` | 框架图精读 `{id, summary, parts: [{name, explain}], flow, design, details}` |
| `figures` | 其他图表 `[{id, explain}]` |
| `results`、`limitations`、`questions` | 字符串数组 |
| `by`、`at` | 谁写的、什么时候（保存时自动填） |

图用编号字符串 `"2"`，表用 `"T1"`（Table 1）。论文不出现在 `list_decks` / 课程里，`manifest` 里单独列在 `"papers"` 和 `"paper_folders"`。

### 6.1 追问（课件和论文都有）

用户在网页里可以就某一页向 AI 提问、接着追问，问答按“对话”存在 `<课件或论文ID>/qa.json`：

```json
{"threads": [{"id": "t3f9a1c2b7d", "page": 19, "quote": "选中的原文（可空）", "at": 1764000000,
              "turns": [{"q": "问题", "a": "回答（Markdown）", "by": "Claude Code", "at": 1764000000,
                         "merged": {"to": "add", "at": 1764000100}}]}]}
```

- 一轮回答还可以有这些字段（网页直接回答时自动写，可以没有）：`next` 推荐接着问的问题，`steps` 查了哪些资料，`cut` 没写完的原因，`secs` 用时，`use` token 数和大约花费。
- 回答里可以用：Markdown 表格、代码块、`$公式$`；`[[p12]]` 是可以点的页码，`[[课件ID p12]]` 指向同一门课的另一份课件；第一行写 ` ```mermaid 标题 `（流程图、时序图、状态图）、` ```plot 标题 `（曲线、条形图）、` ```layers 标题 `、` ```timeline 标题 ` 的代码块会自动排版成示意图；你只写内容，不写坐标和颜色。都不合适时才用 ` ```svg 标题 `。写法见 `kejian/qa.py` 的 `DIAGRAM_RULE`。
- 论文的对话还有 `sec`（小节编号）和 `note` `{at: 放在哪一部分下面, title, text}`：回答浓缩成的补充，网页把它显示在对应那段讲解的下面。
- `merged` 表示这轮回答已经被用户并进了讲解（`add` 原样放进补充 / `tip` 考点 / `points` 要点，旧版本）或论文解读（`problem` / `solution` / `framework` / `method:<序号>`）。
- 并进讲解的回答存在这一页讲解的 `add` 里：`[{"id", "h": 标题, "md": 选中的那几块（原样的 Markdown，表格、公式、示意图都在）, "pos": "p" 要点后面 / "x" 难点讲解和例子后面 / "end" 最后, "at", "src": {"t": 对话 ID, "i": 第几轮, "at"}}]`。`save notes` 和重新生成都会保留它，不用你处理。
- `export <ID>` 会带上追问：课件在每页的“我的追问”下，论文在“我的追问”一节，每段对话都标出对话 ID。
- `prompt quiz` 会自动带上学生在这些课件上问过的问题，让题目多检查这些没弄懂的地方。

你也可以替用户回答（用户说“帮我问一下第 19 页的 xxx”时）：

```bash
python -m kejian prompt ask <课件或论文ID> --page 19 --q "这里的 session 和 cookie 有什么区别？" --out tmp-ask.md
# 读提示词（这一页的文字、已有讲解 / 解读、之前的问答），把回答写成 Markdown 存到 tmp-answer.md
python -m kejian save ask <课件或论文ID> --page 19 --q "这里的 session 和 cookie 有什么区别？" --file tmp-answer.md
python -m kejian save ask <ID> --thread t3f9a1c2b7d --q "那过期时间呢？" --file tmp-answer2.md   # 接着这段对话问
```

论文用 `--sec <小节编号>` 代替 `--page`：提示词会带上这一节的原文和讲解，并要求在回答后面用 `---NOTE---` 另起一段补充，保存时原样留着，程序会自己拆开。

`--quote "原文"` 带上选中的一段；只给 `--quote` 不给 `--q`，就是让 AI 解释这段。回答用学习语言，短段落，`**加粗**`，“- ” 开头的行是列表，不要标题和 JSON。

## 7. 直接改文件时的规则

- 所有 JSON 用 UTF-8；改之前先读，改完运行 `python -m kejian check`。
- 不要改 `pages/`、`thumbs/`、`words.json`（由导入程序生成）。
- `_progress/` 和 `_vocab.json` 里的复习记录是用户自己的学习历史，除非用户要求，不要清空。
- 用户说“删错了 / 东西没了”，先看 `python -m kejian trash` 和 `backup --list`。
- 网页的删除接口（`DELETE /api/decks|papers|quizzes/<id>`）只是移进回收站，返回的 `key` 可以 `POST /api/trash/<key>/restore` 恢复；`GET /api/trash`、`GET|POST /api/backups`。
- 网页打开时也可以通过 HTTP 接口修改（同源请求）：
  - `POST /api/courses`、`PUT /api/decks/<id>` `{"course": "econ101"}`、`PUT /api/quizzes/<id>` `{"course": …}`
  - `POST /api/vocab` `{"w", "m", "d", "src": [...]}`
  - `PUT /api/decks/<id>/marks/<页码>` `{"star", "note", "hl"}`
  - `POST /api/quizzes/import`：请求体是 `.json` / `.pptx` 文件本身，请求头 `X-Filename: 文件名`、`X-Course: 课程ID`
  - `GET /api/vocab`、`POST /api/vocab/<单词>/review` `{"grade": "again|hard|good|easy"}`
  - `POST /api/studio/<quiz|words>/<prompt|save|run>` `{"decks": [...], "count", "focus", "pages", "text"}`：出题 / 挑生词的提示词、保存回复、（Claude Code / API 模式下）自动生成
  - `POST /api/vocab/collect` `{"deck": id}` 或 `{"quiz": id}`；`GET /api/vocab/where?course=`；`GET /api/decks/<id>/vocab`
  - 论文：`GET /api/papers`（论文和文件夹）、`GET|PUT|DELETE /api/papers/<id>` `{"title", "folder", "note", "meta"}`、
    `POST /api/papers/import`（请求体是 PDF，请求头 `X-Filename`、`X-Folder`）、`POST /api/papers/fetch` `{"url", "folder"}`、
    `GET|POST /api/folders`、`PUT|DELETE /api/folders/<id>`、`POST /api/papers/<id>/<brief|ask>/<prompt|save|run>`、
    `GET /api/papers/<id>/sections`、`POST /api/papers/<id>/sections/<prompt|save|run>` `{"secs": [...], "text"}`、`DELETE /api/papers/<id>/brief`、`POST /api/translate` `{"q"}`（划句翻译）
  - 学期：`GET|POST /api/terms`、`PUT|DELETE /api/terms/<id>`；`PUT /api/courses/<id>` `{"term": 学期ID 或 null}`
  - 总结导出 PDF：`POST /api/print` `{"decks": [...], "paper": "A4|A3", "orient": "portrait|landscape", "density": "normal|compact", "color", "intro"}` → `{"id"}`，再 `GET /api/print/<id>` 下载（用本机的 Edge / Chrome 打印）
  - 手机：`GET|POST /api/phone`、`POST /api/phone/code`、`POST /api/phone/name`（改这台电脑在 Tailscale 里的名字）、`DELETE /api/phone/devices/<id>`，只能在这台电脑上调用。手机走单独的端口（8771 起），配对过的才能访问；登记的手机存在设置文件旁边的 `phone.local.json`（只存哈希）。手机同步用 `GET /api/sync`（每份内容的版本和大小）；`PUT /api/decks/<id>/marks/<页>` 带上 `base`（改之前的这一页）时，会和别的设备改过的内容合并；`GET /api/dict/mini` 是离线小词典（`python -m kejian dict <ecdict.csv>` 生成）
