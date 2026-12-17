# Changelog · 更新日志

Versions follow [semantic versioning](https://semver.org/): while Lecta is below 1.0, new features raise the middle number and fixes raise the last one.
版本号按语义化版本来：1.0 之前，加新功能升中间一位，只修问题升最后一位。

To update · 更新方法: `git pull`, then restart Lecta.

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

- **填空题**：直接输入答案，按回车到下一空。大小写、空格、连字符、单复数不影响判分；一个空可以有几种写法，也可以设成几个空顺序不限；意思一样但写法不同时，可以点“算对”。用题库 JSON 写，格式见 `AI_GUIDE.md`。
- **题目里的代码**按代码显示：一条语句一行，有缩进和浅着色。
- **解析更好读**：有小标题、分段，每个错误选项单独一行；给 AI 的提示词也按这个格式要求。
- **论文公式不再被切开**：编号落在分式旁边、多行公式、占满整栏的公式，都完整显示成一块，旁边也没有滚动条了。
- **图里的字不再混进作者栏和正文**：离图注较远的图、在 PDF 里被裁剪过的图、比图注宽的图，以及大表格，现在都能完整识别。
- **IEEE 的罗马数字表格**（TABLE IV）也能识别；挨得很近的表和图不再互相裁进来。
- **丢失的正文**：“3 Method”和“3.1”之间的第一行字补回来了。
- 已有的论文在下次打开时自动重新识别，讲解、高亮和笔记都保留。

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

- **手机应用**：扫码配对，添加到主屏幕。课件、题库、单词和论文都存在手机里，不开电脑、没有网也能打开。
- **双向同步**：离线时做的题、背的单词、加的生词、标注和问 AI 的问题，连上电脑后自动同步；两边标注过同一页会合并。
- **安装向导**：一步步检查 Tailscale、建议中性的电脑名、打开安全地址。
- **离线词典**：用开源词典 ECDICT 生成，命令是 `python -m kejian dict ecdict.csv`。
- **论文分节精读**：原文按窗口宽度重新排版，旁边是这一节的讲解，分速读、精读、深读三层；公式用 KaTeX 排版，图可以全屏看。
- **论文里问的问题**：回答整理成短笔记，放在对应那一段下面。
- **总结导出 PDF**：一份课件、一门课或任意几份，A4 或 A3，彩色或黑白。
- **学期文件夹**：在应用里拖动，或用 `python -m kejian term`。
- **手机排版重做**：底部标签栏，按钮更大，上面课件下面讲解。
- **README**：多设备互联合并成一节，换了新图和新截图。
- **修复**：窗口较窄时论文段落编号被切掉；英文的导读和总结页标签重复。

## [0.1.0] - 2026-12-10

The first numbered version. It covers everything from the first public release on 2026-11-25 to 2026-12-10.
第一个带版本号的版本，包含 2026-11-25 首次公开到 2026-12-10 的全部功能。

- Slides (PPTX / PDF) with AI notes per slide, overview and summary pages, marks, and a dictionary under every word
- Quizzes linked to their slides, one quiz per deck, sharing as a file
- Word book with FSRS spaced review; floating dictionary and sentence translation
- Follow-up questions on slides and papers
- Paper library with folders, highlights and notes
- Course planner ordering, bulk actions, resource packs
- Trash, daily backups, remote access code, access from your other computers through Tailscale
- 中文 and English study languages; commands and guides for AI assistants

[0.3.0]: https://github.com/chenjinxian1/Lecta/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/chenjinxian1/Lecta/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/chenjinxian1/Lecta/releases/tag/v0.1.0
