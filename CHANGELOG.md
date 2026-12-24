# Changelog · 更新日志

Versions follow [semantic versioning](https://semver.org/): while Lecta is below 1.0, new features raise the middle number and fixes raise the last one.
版本号按语义化版本来：1.0 之前，加新功能升中间一位，只修问题升最后一位。

To update · 更新方法: `git pull`, then restart Lecta.

## [0.5.1] - 2026-12-25

A usage and cost page: how many tokens each AI model used, what it cost at the official prices, and what another model would have cost.

### Added

- **Usage and cost.** A new page (bottom of the sidebar, or the Me tab on a phone) with cost, requests, tokens and cache hits for today, 7 days, 30 days, a month or all time, compared with the period before. Click a number to chart it, and split it by model, purpose, deck or paper, or billed item (input, cache read, cache write, output). The table under the chart is also its legend: click a row to see only that, or a bar to see that day's requests.
- **The month at a glance.** A running total with last month's line, an estimate for the month end and your budget.
- **The sum behind every request.** Open a request to see its tokens, the unit prices and where they came from, or export them all as CSV.
- **Every AI request is counted**: notes, questions, quizzes, word lists, overviews and papers. Numbers come from the provider's reply; an answer you stopped is estimated and marked. Only the numbers are kept, not your questions or the answers. Costs already shown under earlier answers are carried over.
- **Prices from the official pages.** Lecta reads the public price pages of Claude, OpenAI, Gemini, DeepSeek, Kimi, GLM and Qwen once a day, or when you press **Update now**, and lists recent price changes. If a page cannot be read, the last good prices stay. Models that are not listed use a reference price, or one you enter.
- **What another model would cost.** The same tokens priced on every model on those pages.
- **Budget and currency.** Set a monthly budget and see where the month is heading. It is a reminder and never blocks the AI. Amounts can be shown in 14 currencies.

### Changed

- The cost under an answer now covers every provider with a known price, not only Claude.

### Fixed

- The Claude 5.6 family and other new models had no price, so no cost was shown for them.
- Typing a question right after opening a deck could lose the cursor when the page finished loading, most often on a slow connection.

### 中文

新增“用量与费用”页：每个 AI 模型用了多少 token，按官网最新价格花了多少钱，换个模型又要多少。

#### 新增

- **用量与费用**：侧边栏底部（手机在“我的”里）多了一页，能看今天、7 天、30 天、某个月或全部的花费、请求数、token 和缓存命中，并和上一段时间比。点哪个数字，图就画哪个；可以按模型、用途、课件或论文、计费项（输入、读缓存、写缓存、输出）拆开。图下面的表也是图例：点一行就只看它，点一根柱子就看那天的请求。
- **这个月一眼看清**：一条累计的线，带上个月的走势、到月底的估计和你的预算。
- **每一笔怎么算出来的**：点开一条请求，能看到 token 数、单价和价格来源；全部请求也能导出成 CSV。
- **每次 AI 请求都算进来**：写讲解、问答、出题、提取单词、导读总结和论文。数字取自接口的返回；中途停止的回答是估算，会标出来。只记数字，不记问题和回答。以前显示在回答下面的花费也会搬过来。
- **价格直接读官网**：每天读一次 Claude、OpenAI、Gemini、DeepSeek、Kimi、GLM 和 Qwen 的公开价格页，也可以点“现在更新”，并列出最近的改价。读不到时沿用上一次的价格。官网没列出的模型用参考价，或者自己填。
- **换个模型要多少钱**：把同样的 token 按这些网页上每个模型的单价算一遍。
- **预算和币种**：可以设每月预算，看照现在的速度到月底会花多少。只提醒，不会拦住 AI。金额可以换成 14 种货币显示。

#### 变化

- 回答下面的花费不再只支持 Claude，只要知道单价的平台都会显示。

#### 修复

- Claude 5.6 系列等新模型以前没有价格，所以不显示花费。
- 刚打开课件就在提问框里打字，页面载入完时光标可能会消失，网慢时更常见。

## [0.5.0] - 2026-12-24

Asking the AI is rebuilt: answers appear as they are written, can include diagrams, and go into your notes whole, with their tables and diagrams. The AI can also look things up in the course.

### Added

- **Live answers.** The answer appears while it is being written, with the step the AI is on. Stop it at any time and keep what is there. Closing or refreshing the page does not lose it.
- **Diagrams.** The AI can put flowcharts, sequence and state diagrams, curves, bar charts, layers and timelines in the answer. It only describes the content; Lecta lays it out, so every diagram has the same clean look in light and dark. Enlarge one or save it as a PNG. A drawing cannot run code or load anything.
- **It looks things up.** With an API key the AI can search the slides of the same course and read other pages, or other pages of the paper, before answering. It names the pages it read, and page references in the answer are links.
- **What next.** Suggested questions under the latest answer, **Answer again**, **Go on** when an answer was cut short, and copy.
- **Answers join the notes whole.** Add to notes keeps tables, formulas, diagrams and code instead of flattening them into lines of text. Click a part to leave it out, edit text or table cells, add a line of your own, and choose where it goes. Additions can be edited, removed and undone, and they stay when notes are generated again.
- **Time and cost.** Time, tokens and approximate cost are shown under each answer (Claude API).

### Changed

- Answers can hold tables, code blocks, headings and quotes, and use the full width of the panel.
- A question that fails goes back into the box, with the reason.
- Follow-up questions reuse the material already sent (prompt caching), so they start sooner and cost less.
- Claude Opus 5.6 and Sonnet 5.6 are on the list of models that switch to a fallback model when a request is declined.

### Fixed

- On Linux, an answer saved right after another one could be shown with its older state.

### 中文

重做了“追问 AI”：回答边写边出现，能画示意图，还能连表格带图原样并进讲解。AI 也会自己去课件里查资料。

#### 新增

- **边写边看**：回答一边写一边显示，也能看到 AI 正在做哪一步。随时可以停，写好的部分会留下；关掉或刷新页面也不会丢。
- **示意图**：AI 可以在回答里画流程图、时序图、状态图、曲线、条形图、层次图和时间线。AI 只描述内容，排版和配色由 Lecta 统一来做，所以每张图都整齐，深浅色主题都好看。能放大，也能存成 PNG；图里不能运行代码，也不能加载外部内容。
- **自己查资料**：用 API Key 时，AI 可以先搜同一门课的课件、翻看其他页（论文则是其他页），再回答。会写明看了哪几页，回答里的页码可以点。
- **接下来问什么**：最新的回答下面有推荐的问题；还能重新回答、把没写完的接着写完、复制回答。
- **并入讲解，原样保留**：表格、公式、示意图和代码都能并进去，不再拆成一行行文字。不要的块点一下去掉，文字和表格格子可以改，也能加一段自己的话，再选放在哪里。并进去的内容能改、能移走、能撤销，重新生成讲解时也会留着。
- **用时和花费**：每个回答下面显示用时和大约花费，鼠标停上去能看 token 数（Claude API）。

#### 变化

- 回答支持表格、代码块、小标题和引用，占满整个面板的宽度。
- 提问失败时，问题会回到输入框，并说明原因。
- 接着追问时会复用已经发过的材料（提示缓存），更快也更便宜。
- 请求被拒时自动换备用模型的名单里，加上了 Claude Opus 5.6 和 Sonnet 5.6。

#### 修复

- 在 Linux 上，紧接着保存的两次作答，页面有时还显示前一次的结果。

## [0.4.0] - 2026-12-22

The home page now shows what to do today, one search covers everything, and mistakes from every quiz are in one place.

### Added

- **Today.** The home page opens with today's sprint tasks, words due, mistakes to redo, and the slides you were reading.
- **Search everything** with Ctrl+K (or the magnifier on a phone): slides, notes, questions, sprint concepts, words and papers.
- **Mistakes.** Questions you got wrong in any quiz, up to 20 per round, for all courses or one. A question leaves after you answer it right twice.
- **Essay questions.** Write your answer, then compare it with the points that earn marks. Each point has a sentence you could write, an explanation and its slide, and there is a sample answer. Lecta ticks the points you mentioned; you decide whether you can answer it. AI quiz can write these for finals.
- **The slide beside the question.** After you answer, the slide the question comes from appears next to it with the key words highlighted, together with its study note.
- **Exam sprint**: a countdown, daily tasks and reading drills for one exam.
- **Reading position on every device.** Stop on the phone, go on at the computer. Progress bars now show the pages you have read, not the pages that have notes.
- **Version number** in Settings → About Lecta, with a link to what that version changed. On a phone it is at the bottom of the Me tab.

### Changed

- **New look**: a light neutral background instead of beige, one set of font sizes and corners, one style for "selected", and text that is easier to read in light and dark.
- **Answering a question** no longer redraws the page: the question and the Next button stay where they are, and the reason a choice is wrong is written under that choice.
- **Quizzes** are listed one per line and can be filtered by not started, unfinished, with mistakes or essay questions.
- **Word book**: groups open one at a time and long lists load as you scroll.
- Pages load less: data is compressed, unchanged data is not sent again, and fonts no longer hold up the first screen.

### Fixed

- Going back returns to where you were on the page.
- Leaving a page before it had loaded no longer brings that page back over the new one.
- Undo in the message bar works with the keyboard, and Enter in a delete dialog no longer deletes by default.
- Switches, colour buttons and quiz controls have names for screen readers.

### 中文

首页告诉你今天该做什么，一个搜索框能找到所有内容，各套题的错题放到了一起。

#### 新增

- **今天**：打开首页先看到今天的冲刺任务、到期的单词、要重练的错题，还有上次在读的课件。
- **全站搜索**：按 Ctrl+K（手机上点放大镜），课件、讲解、题目、冲刺概念、单词和论文一起找。
- **错题本**：所有题库里做错的题放在一起，一轮最多 20 题，可以只练一门课。同一题做对两次就拿掉。
- **大题**：先自己写，再对照采分点。每个采分点有可以直接写进答卷的英文句子、讲解和对应的课件页，还有一份参考答案。写到的采分点会先替你勾上，会不会由你自己说。“AI 出题”可以专门出期末大题。
- **课件就在题目旁边**：答完后，这道题出自的那一页课件会出现在旁边，考点划了出来，下面是这一页的讲解。
- **考前冲刺**：一场考试一份，有倒计时、每日任务和读题训练。
- **各设备共用阅读位置**：手机上读到哪，电脑上接着读。进度条现在表示读了多少页，不再是写了多少讲解。
- **版本号**：在“设置 → 关于 Lecta”里，旁边可以打开这一版的更新说明；手机上在“我的”页底部。

#### 变化

- **新外观**：米色底换成很浅的中性色，字号和圆角各用一套规格，“选中”只有一种样子，浅色和深色下的文字都更清楚。
- **答题**时页面不再整页重画：题目和“下一题”按钮都留在原位，每个选项为什么错就写在那个选项下面。
- **题库页**改成一套题一行，可以只看还没做、没做完、有错题的，或者只看大题。
- **单词本**的分组逐个展开，长列表滚到哪加载到哪。
- 打开页面要传的数据更少：数据会压缩，没变的不再重传，字体也不再挡住第一屏。

#### 修复

- 按返回会回到离开时的位置。
- 页面还没加载完就离开，它不会再跳出来盖住新页面。
- 提示条里的“撤销”可以用键盘操作；删除确认框里按回车不再默认删除。
- 开关、颜色按钮和做题页的控件都有了读屏能念的名字。

## [0.3.0] - 2026-12-17

Fill-in-the-blank questions, code and explanations that are easier to read in quizzes, and papers that are recognised correctly.

### Added

- **Fill-in-the-blank questions.** Type the answers and press Enter to move on. Case, spaces, hyphens and plurals don't matter, a blank can accept several spellings, and a group of blanks can be filled in any order. If you wrote the same thing in other words, count it as right. They are written as quiz JSON; the format is in `AI_GUIDE.md`.
- **Code in quizzes** is shown as code: one statement per line, indented and lightly coloured.
- **Tables numbered in Roman numerals** (IEEE's "TABLE IV") are found in papers.

### Changed

- Quiz explanations are set out with headings, short paragraphs and one line per wrong option, and the AI prompts ask for that layout.
- Papers you already have are recognised again the first time you open them. Explanations, highlights and notes stay.

### Fixed

- **Equations in papers** are no longer cut in two when the equation number sits beside a fraction, and equations with several lines or as wide as the column stay in one piece, without a scrollbar.
- **Text from inside a figure** no longer shows up among the authors or in the body. Figures set far above their caption, pictures that are cropped in the PDF, and figures wider than their caption are now found whole, as are large tables.
- A table and a figure that sit close together are no longer cropped into each other.
- The first line under a heading such as "3 Method" was lost when it came just before "3.1". It is back.

### 中文

这一版加了填空题，题目里的代码和解析更好读，并修好了论文识别。

#### 新增

- **填空题**：直接输入答案，按回车到下一空。大小写、空格、连字符、单复数不影响判分；一个空可以有几种写法，也可以设成几个空顺序不限；意思一样但写法不同时，可以点“算对”。用题库 JSON 写，格式见 `AI_GUIDE.md`。
- **题目里的代码**按代码显示：一条语句一行，有缩进和浅着色。
- **罗马数字编号的表格**（IEEE 的“TABLE IV”）在论文里也能识别。

#### 变化

- 题目解析有小标题、分段，每个错误选项单独一行；给 AI 的提示词也按这个格式要求。
- 已有的论文在下次打开时自动重新识别，讲解、高亮和笔记都保留。

#### 修复

- **论文公式**：编号落在分式旁边时，公式不再被切成两半；多行公式和占满整栏的公式都完整显示成一块，旁边也没有滚动条了。
- **图里的字**不再混进作者栏和正文。离图注较远的图、在 PDF 里被裁剪过的图、比图注宽的图，以及大表格，现在都能完整识别。
- 挨得很近的表和图不再互相裁进来。
- “3 Method”这类标题后面紧跟“3.1”时，中间的第一行字会丢失，现在补回来了。

## [0.2.0] - 2026-12-15

Lecta now works on your phone with the computer off, and explains papers section by section.

### Added

- **Phone app.** Pair a phone with a QR code and add Lecta to the Home Screen. It keeps your courses, quizzes, words and papers on the phone and opens without the computer or the Internet.
- **Sync both ways.** Quiz answers, word reviews, new words, marks and AI questions made offline are sent to the computer later. A page marked on two devices is merged.
- **Install guide** for the phone: checks Tailscale, suggests a neutral computer name and turns on the secure address, one step at a time.
- **Offline dictionary** for the phone, built from the open ECDICT word list with `python -m kejian dict ecdict.csv`.
- **Papers, section by section.** The original is re-typeset to fill the window, with its explanation beside it in three depths: Skim, Read and Think. Equations are set with KaTeX and figures open full screen.
- **Answers about a paper** are kept as short notes under the paragraph they belong to.
- **Summaries as PDF**: one deck, a course or any selection, A4 or A3, in colour or black and white.
- **Semesters**: folders for courses, in the app and with `python -m kejian term`.

### Changed

- Phone layout redesigned: bottom tab bar, larger touch targets, slide above notes, and papers set for a small screen.
- README: one section on using Lecta across your devices, with a new diagram and new screenshots.

### Fixed

- Paragraph numbers beside a paper no longer get cut off in narrow windows.
- The English overview and summary pages no longer show their label twice.

### 中文

这一版让 Lecta 在电脑关着时也能在手机上用，论文改成一节一节地讲解。

#### 新增

- **手机应用**：扫码配对，添加到主屏幕。课件、题库、单词和论文都存在手机里，不开电脑、没有网也能打开。
- **双向同步**：离线时做的题、背的单词、加的生词、标注和问 AI 的问题，连上电脑后自动同步；两边标注过同一页会合并。
- **安装向导**：一步步检查 Tailscale、建议中性的电脑名、打开安全地址。
- **离线词典**：手机用，由开源词典 ECDICT 生成，命令是 `python -m kejian dict ecdict.csv`。
- **论文分节精读**：原文按窗口宽度重新排版，旁边是这一节的讲解，分速读、精读、深读三层；公式用 KaTeX 排版，图可以全屏看。
- **论文里问的问题**：回答整理成短笔记，放在对应那一段下面。
- **总结导出 PDF**：一份课件、一门课或任意几份，A4 或 A3，彩色或黑白。
- **学期文件夹**：在应用里拖动，或用 `python -m kejian term`。

#### 变化

- 手机排版重做：底部标签栏，按钮更大，上面课件下面讲解，论文也按小屏幕排版。
- README：多设备互联合并成一节，换了新图和新截图。

#### 修复

- 窗口较窄时，论文旁边的段落编号不再被切掉。
- 英文的导读和总结页，标签不再重复显示。

## [0.1.0] - 2026-12-10

The first numbered version: lecture slides with AI notes, quizzes, a word book and papers, all on your own computer. It covers everything from the first public release on 2026-11-25 to 2026-12-10.

### Added

- **Slides.** Import PPTX, PPT or PDF and read each slide with its AI notes beside it. Star pages, write notes and highlight text in four colours.
- **A dictionary under every word.** Click a word or select a phrase on a slide for its meaning, British IPA and audio. A floating dictionary works on every page and also translates sentences.
- **Overview and summary pages** before the first slide and after the last one: what the deck covers, then a one-page cheat sheet with likely exam points.
- **Quizzes** made from your decks, one quiz per deck if you like. Every question links back to its slide, wrong answers can be redone, and a quiz can be sent to a friend as a file.
- **Word book** with FSRS spaced review: flashcards, spelling and multiple choice, a daily plan and a heatmap. Each word remembers the slide or question it came from.
- **Follow-up questions** about any slide or paper page. Answers stay under the notes and can be added to them.
- **Paper library.** Add a PDF or an arXiv link, sort papers into folders, translate, highlight and comment, and get an AI guide with the paper's figures and tables.
- **Courses.** Upload a course planner to number and name the decks in teaching order, or write the notes for a whole course at once.
- **Bulk actions and resource packs**: move, delete or write notes for several decks together, and pack a course into one `.zip` for a classmate.
- **Use it from your other computers** through Tailscale, with an optional access code.
- **Safety**: deleted items stay in the trash for 30 days, and notes, marks, answers and words are backed up every day.
- **No API key needed.** Copy and paste with a web chatbot, use Claude Code, or use an API key. `AGENTS.md` teaches AI assistants to run Lecta from the command line.
- **Chinese or English** as the study language, light and dark themes, and settings for text size, colours and motion.

### 中文

第一个带版本号的版本：课件配 AI 讲解，加上题库、单词本和论文，全部在自己的电脑上运行。包含 2026-11-25 首次公开到 2026-12-10 的全部功能。

#### 新增

- **课件精读**：导入 PPTX、PPT 或 PDF，每一页旁边都有 AI 讲解。可以标重点页、写笔记，用四种颜色高亮。
- **划词查词**：在课件上点一个词或选一段话，就能看到释义、英式音标和发音。悬浮词典在每个页面都能用，也能翻译句子。
- **导读页和总结页**：第一页之前讲这份课件说什么，最后一页之后是一页纸的总结，标出可能的考点。
- **题库**：用课件出题，也可以每份课件各出一套。每道题都能跳回对应的课件页，错题可以重做，还能存成文件发给同学。
- **单词本**：按 FSRS 算法安排复习，有卡片、拼写和选择三种练法，带每日计划和热力图。每个词都记得来自哪一页或哪道题。
- **追问**：对任何一页课件或论文接着问 AI。回答留在讲解下面，也可以并进讲解。
- **论文库**：添加 PDF 或 arXiv 链接，用文件夹整理，可以翻译、高亮、批注，还有带图表的 AI 导读。
- **课程**：上传教学计划，按上课顺序给课件编号和命名；也可以一次写好整门课的讲解。
- **批量操作和资源包**：几份课件一起移动、删除或写讲解；把一门课打包成一个 `.zip` 发给同学。
- **在其他电脑上用**：通过 Tailscale 访问，可以另设访问口令。
- **数据安全**：删除的内容在回收站保留 30 天，讲解、标注、作答和单词每天自动备份。
- **不需要 API Key**：可以和网页版聊天机器人复制粘贴，也可以用 Claude Code 或 API Key。`AGENTS.md` 教 AI 助手用命令行操作 Lecta。
- **中文或英文学习**，浅色和深色主题，可以调字号、颜色和动效。

[0.5.1]: https://github.com/chenjinxian1/Lecta/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/chenjinxian1/Lecta/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/chenjinxian1/Lecta/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/chenjinxian1/Lecta/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/chenjinxian1/Lecta/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/chenjinxian1/Lecta/releases/tag/v0.1.0
