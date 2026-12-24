# AGENTS.md — for AI assistants

You are an AI assistant (Claude Code, Codex, Cursor, …) opened in the **Lecta** folder. Lecta is a local study app: lecture slides on the left, a study note for each slide on the right, a dictionary under every word, quizzes, and a spaced-repetition word book, all organised by course.

**You can be Lecta's AI.** The user doesn't need an API key: you read the slides, write the notes, quiz questions and word lists yourself, and save them with the commands below. The web app picks them up straight away.

Reply to the user in the language they write in. The detailed reference (file formats, every field) is [AI_GUIDE.md](AI_GUIDE.md), written in Chinese.

> The user's slides are usually copyrighted. Never upload them anywhere and never commit `library/` (it is in `.gitignore`).

---

## 1. Set it up (first time)

Run these from this folder and fix anything that fails before moving on:

```bash
python --version                     # needs 3.10+
pip install -r requirements.txt      # PyMuPDF (required); anthropic, openai (optional)
python -m kejian doctor              # checks Python, PyMuPDF, PPT→PDF converter, Claude Code, library
```

- Ask which language they study in: `python -m kejian config language zh` (Chinese notes and meanings) or `python -m kejian config language en` (English only).
- Start the app **in the background**: `python -m kejian serve --no-browser` (Windows users can double-click `启动.bat` instead). Then tell the user to open <http://127.0.0.1:8770>. If 8770 is busy the server picks the next free port and prints it.
- To open Lecta from the user's other computer: install Tailscale on both and sign in to the same account, then run `python -m kejian serve --host tailscale`. It accepts only this PC and Tailscale addresses (100.64.0.0/10) and prints the URL to open. Suggest an access code for the other devices: `python -m kejian config remote_pin <code>` (this PC never needs it). Even then, never expose Lecta with `--host 0.0.0.0` on an untrusted network.
- To read on a phone, the user clicks **Connect a phone** in the app's sidebar and scans the QR code. This opens a second port (8771+) that only paired phones can use. The **Install on phone** tab walks them through Tailscale, a neutral computer name (it ends up in public certificate records) and HTTPS; after Add to Home Screen, Lecta works with the computer off. Don't run `tailscale set`, `tailscale serve` or change their Tailscale settings without asking. For looking up words offline: `python -m kejian dict path/to/ecdict.csv` (from the open ECDICT dictionary; ask before downloading it).
- `.pptx` / `.ppt` import needs PowerPoint (Windows) or LibreOffice. If `doctor` finds neither, ask the user to export PDFs instead.

## 2. Build a course

```bash
python -m kejian course add "Principles of Microeconomics" --code ECON101     # prints the course id, e.g. econ101
python -m kejian import "path/to/Lecture 3.pptx" --title "Lecture 3 · Supply and Demand" --course econ101
python -m kejian list                                                         # courses → decks / quizzes, with ids
```

Import every file the user gives you into the course it belongs to. Deck ids are printed after each import and by `list`.

Courses can be grouped into semesters: `python -m kejian term add "2026/2027 Semester 1" --current`, `term list`, `term assign <term-id> <course-id>…` (`none` takes a course out), `term rename`, `term current`, `term delete` (the courses stay).

If the user has a course planner or syllabus, use it to order, number and name the decks:

```bash
python -m kejian course planner econ101 "path/to/planner.pdf"      # PDF, .docx, .xlsx, .txt or .md
python -m kejian prompt planner econ101 --out tmp-planner-prompt.md
# read it, write the JSON it asks for (one entry per deck: id, order, label, name, week, why) to tmp-planner.json
python -m kejian save planner econ101 --file tmp-planner.json      # renames and orders the decks
python -m kejian course planner econ101 --reset                    # undo: original names, no order
```

## 3. Write the study notes for a deck

Work in batches of about 8 slides:

```bash
python -m kejian prompt notes <deck-id> --pages 1-8 --out tmp-notes-prompt.md
```

1. Read the prompt file. It contains the writing brief, the deck outline, each slide's text and speaker notes, and the exact JSON format.
2. If you can read images, also look at `library/<deck-id>/pages/001.jpg` … (three-digit page numbers). Charts and diagrams are often only in the image.
3. Write the JSON array exactly as specified, in the study language, to a file, then save it:

```bash
python -m kejian save notes <deck-id> --file tmp-notes.json
```

Repeat for the next pages (`--pages missing` gives the slides that still have no notes). Delete your temp files when done.

Notes only need to make the slide's key points clear. Each has a title, a `gist` that states the point itself (not "this slide introduces…"), 2–5 key points of at most ~30 characters each, 0–5 key terms and an exam tip. `explain` is empty by default; only a genuinely hard idea gets one short paragraph (≤ 3 sentences) plus a concrete `example`. About 150 Chinese characters for a normal slide, 300 at most; no filler such as "非常重要" or "总之". In `zh` the text is in Chinese and subject terms stay in English, glossed in Chinese the first time.

Once a deck has notes, write its **overview and summary pages** (shown before slide 1 and after the last slide):

```bash
python -m kejian prompt guide <deck-id> --out tmp-guide-prompt.md
# write the JSON it asks for: intro (what the deck is about, then 3–7 parts with page ranges: what each part covers,
# the ideas in it and what each is for, what the part is for) and summary (a cheat sheet: one section per part with
# grouped knowledge points, colour marks, 2–5 comparison tables, 5–10 exam points marked must / often)
python -m kejian save guide <deck-id> --file tmp-guide.json
```

The overview has no learning goals: it says what the deck teaches and how it is split up. In summary text, mark sparingly: `[[term]]`, `==key point==`, `!!likely exam!!`, `??easy to get wrong??`, `` `code` ``; a point's `mark` is `key`, `exam` or `trap` (at most two tagged points per group). In `zh`, terms, definitions and exam points are written in English with a Chinese translation in `zh` / `tr`; everything else is in Chinese. In `en`, leave the Chinese fields empty.

With Claude Code or an API key set up in the app, `python -m kejian course generate <course-id>` writes notes for every deck in a course in course order (`--overwrite` redoes existing notes). In the app the user can also select some decks and choose **Write notes**.

## 4. Make a quiz from one or more decks

```bash
python -m kejian prompt quiz <deck-id> [<deck-id> …] --count 15 --focus "easily confused ideas" --out tmp-quiz-prompt.md
# write the quiz JSON as the prompt describes
python -m kejian save quiz <deck-id> [<deck-id> …] --file tmp-quiz.json
```

Pass the same deck ids to `prompt` and `save`. Lecta links each question's `chapter` and `page` to the right deck, so a wrong answer can jump straight back to its slide. The quiz goes into the decks' course automatically.

**Fill-in-the-blank questions**: instead of `opts` / `ans`, write `______` in `q` for each blank and list the answers in `blanks` (`"a|b"` accepts either spelling; `"*"` takes any unused answer from `pool`). Put code in a fenced block inside the string, one statement per line. See the quiz format in [AI_GUIDE.md](AI_GUIDE.md).

**Essay questions** (short answer, discussion, case questions; what most finals use): add `--type essay` to `prompt quiz` and ask for 3 to 8. Instead of `opts` / `ans`, each question has `points`: what earns marks, each with a sentence the student could write, a short explanation, the slide `page` and a few `keys` that show it was mentioned. Add `frame` (how to build the answer) and `model` (a sample answer with `[1]` after the sentence that covers point 1). Lecta doesn't grade these: the student writes, compares with the points and slides, and says whether they can answer it. The format is in [AI_GUIDE.md](AI_GUIDE.md).

To make **one quiz per deck**, run `prompt quiz` / `save quiz` once for each deck id. In the app the same thing is a bulk action (a background job with Claude Code or an API key: `POST /api/studio/quiz-batch {"decks": [...], "count": 10, "type": "choice"}`); each quiz is titled "<deck> · 自测" (or "· self-test"), and "<deck> · 大题" (or "· essay questions") with `"type": "essay"`.

## 5. Build the word list

```bash
python -m kejian vocab collect <deck-id|quiz-id>     # no AI: saves the key terms already in the notes or quiz
python -m kejian prompt words <deck-id> --count 25 --out tmp-words-prompt.md
python -m kejian save words <deck-id> --file tmp-words.json
python -m kejian vocab add "opportunity cost" --m "机会成本" --d "n. the value of the next best alternative" --deck <deck-id> --page 5
python -m kejian vocab where "elasticity" --course econ101       # every slide and question that uses it
```

Each word keeps where it came from (deck page or quiz question, plus the original sentence). The web app underlines word-book words on the slides and lists, for every word, the other slides and questions in the same course where it appears.

## 6. Read research papers

Papers live in their own library (the **Papers** tab), sorted into folders, apart from courses. Each paper keeps the user's note, highlights with comments, and sticky notes placed on the page.

```bash
python -m kejian paper add https://arxiv.org/abs/2504.15278 --folder "3D reconstruction"   # arXiv id / link / PDF link / local PDF
python -m kejian paper list                     # ids, folders, whether a guide exists
python -m kejian paper folders ["New folder"]   # list folders, or create one
python -m kejian paper move <paper-id> "Robotics"     # "none" takes it out of its folder
python -m kejian paper note <paper-id> "why I saved this"
python -m kejian paper figures <paper-id>       # list (and re-detect) the cropped figures and tables
```

The app splits a paper into its sections and shows the original of one section next to its explanation. There are two things to write.

**The explanation of each section** (the main reading view):

```bash
python -m kejian prompt section <paper-id>                          # lists the sections and their ids; ✓ = already explained
python -m kejian prompt section <paper-id> --sec abstract,introduction --out tmp-sec-prompt.md    # 1–3 sections at a time
python -m kejian save section <paper-id> --file tmp-sec.md          # one ```json block per section
```

Follow the original paragraph by paragraph: each block names the paragraphs (`"p": [1, 2]`, from the `[P1]` marks) it explains. Explain rather than translate, and cover every paragraph. Look at the section's figures before you write about them, and check every formula against the page image: text extracted from a PDF loses subscripts and hats.

The explanation has layers, so never write one long paragraph. `key` is the block's point in one sentence and must make sense alone. `body` is the details in reading order: text, an equation right after the sentence that needs it (with what it says and every symbol), steps, a worked example with numbers, a small comparison, a figure with where to look. `deep` is the thinking: why this way, what if not, does it hold. `critique` and `check` close the section. Say what is the authors' claim and what is your inference.

**The overview** (the "Overview" tab):

```bash
python -m kejian prompt paper <paper-id> --out tmp-paper-prompt.md
python -m kejian save paper <paper-id> --file tmp-paper-brief.md
```

The prompt has the brief, the figure/table list (★ marks the likely framework figure), the paper text, and the paths of the PDF and of each cropped figure. **Look at the figure images**, above all the framework figure. Write the one ```json block it asks for: the problem, solution, framework, a part-by-part reading of the framework figure, other figures, results, limitations and questions. Refer to figures as `"2"` and tables as `"T1"`. A later save fills in what is missing.

`python -m kejian export <paper-id>` gives the paper's text with the user's note, highlights, comments, sticky notes and follow-up questions, for questions like "what did I mark in this paper?".

## 7. Answer follow-up questions

In the app the user can ask the AI about any slide or paper page and keep asking. The Q&A is saved in `library/<id>/qa.json` and shows under the notes or the guide. You can answer for them:

```bash
python -m kejian prompt ask <deck-or-paper-id> --page 19 --q "How is a session different from a cookie?" --out tmp-ask.md
# read it (the page text, the existing notes or guide, earlier Q&A), write the answer as Markdown in tmp-answer.md
python -m kejian save ask <deck-or-paper-id> --page 19 --q "How is a session different from a cookie?" --file tmp-answer.md
python -m kejian save ask <id> --thread <thread-id> --q "And when does it expire?" --file tmp-answer2.md   # continue a thread
```

- Follow-ups are a real conversation: with `--thread`, the prompt carries the earlier turns of that thread (numbered `[1] Q: … A: …`), so "why?" refers to them. A new thread also sees the last questions asked on the same page, so don't repeat those answers.
- For a paper, use `--sec <section-id>` instead of `--page`: the prompt then carries that section and its explanation, and asks for a short note after `---NOTE---`. Keep that part in the file you save; Lecta shows the note under the paragraph it belongs to.
- `--quote "text"` attaches a passage; `--quote` without `--q` means "explain this passage".
- `export <id>` lists the Q&A with each thread id. `prompt quiz` adds the questions the user asked, so the quiz checks what they found unclear.
- Answer in the study language. The first sentence is the answer; no restating the question, no repeating earlier turns, no filler. Short paragraphs, `**bold**` for key words, `- ` lines for lists, no headings or JSON.

## 8. Help the user study

| The user asks | Do this |
|---|---|
| "What am I weak at?" | `python -m kejian export <quiz-id>` (answers, wrong counts) and `python -m kejian export vocab` (lapses, levels) |
| "Explain this lecture" | `python -m kejian export <deck-id>`: slide text, notes and the user's own stars, notes and highlights |
| "Quiz me on what I got wrong" | Read the wrong questions, then `prompt quiz` with `--focus` on those concepts |
| "My exam is on …", "Plan my revision" | Write an exam sprint. Read [docs/design-sprint.md](docs/design-sprint.md) (what goes in it) and the top of `kejian/sprint.py` (every JSON field). Take concepts and signal words from the slides and traps from the questions they got wrong, then run `python -m kejian sprint save --file tmp-sprint.json`. Saving the same `id` again updates the sprint and keeps their progress |
| "Make a revision sheet" | Use the starred pages and highlights from `export <deck-id>`; write Markdown for the user, not into `library/` |
| "Print / PDF of the summaries" | In the app: **Export PDF** on a summary page, or in the course's ⋯ menu (A4 / A3, any decks in one file) |
| "Pack this course for a classmate" | `python -m kejian pack <course-id> --out <name>.zip` (add `--marks`, `--pdf`, `--no-qa`, or `--decks a,b --quizzes q1`); they run `python -m kejian unpack <name>.zip --course <their-course>` or use **Import package** in the app |
| "Send this quiz to my friend" | `python -m kejian export <quiz-id> --share --out <name>.lecta-quiz.json` (questions, answers, explanations, slide notes); the friend runs `python -m kejian quiz <file>` or uses Import quiz in the app |

`python -m kejian manifest` prints the whole library as JSON, including `"language"`. Write in that language: see the table in AI_GUIDE.md §1.

## 9. Rules

- Use the commands. If you must edit JSON in `library/` by hand, read [AI_GUIDE.md](AI_GUIDE.md) first, keep UTF-8, and run `python -m kejian check` afterwards.
- Deleting a deck, paper or quiz in the app moves it to the trash for 30 days: `python -m kejian trash` lists it, `trash restore <key>` brings an item back, `trash empty` clears it. A backup of notes, marks, quizzes, answers and words is made every day in `library/_backups/` (`python -m kejian backup` makes one now, `backup --list` lists them, `restore <zip>` restores one after saving a safety copy first). Use these before telling the user something is lost.
- Never delete the user's review history (`_vocab.json` `srs`, `_vocab_log.json`, `_progress/`), marks or notes unless they ask.
- Packs contain slides: only share them where the course material allows it.
- Keep notes and questions faithful to the slides. Say so when a slide looks wrong instead of inventing facts.
- The example deck (`examples/`) is read-only.

---

## Developing Lecta itself

- Python standard library + PyMuPDF; frontend is plain JavaScript ES modules in `kejian/web/app/` with no build step . Layers: `core/` → `components/` → `features/` → `shell.js` → `views/` → `router.js`; a module only imports from its own layer or a lower one, and there are no import cycles (`tests/js/modules.test.mjs` checks this, plus missing and unused imports). A module that must change another module's variable calls its `setX()` function.
- Frontend rules: a page is one line in `ROUTES` in `router.js`. A view that waits for data starts with `const here = arrive()` and stops when `here()` is false, so late data can't draw over the page the user went to. Go to the same page with new data with `rerender()`, change the address without history with `replaceHash()` (`core/nav.js`, which also restores the scroll position on Back). Drop-down menus: `menuHTML()` in `components/menu.js`; colour pickers: `components/swatches.js`.
- Styles: `app.css`, plus `quiz.css` for the quiz pages, `usage.css` for the usage page and `motion.css` for animation. Use the variables at the top of `app.css` and nothing else: `--f0`…`--f8` for font sizes, `--r1`…`--r4` and `--rf` for corners, `--accent-soft` + `--accent` for "selected", `--marker` only for highlights. Text needs a contrast of 4.5:1 in light and dark; every control needs a name.
- Tests: `python -m unittest discover -s tests -v` (all tests share one temporary library set up by `tests/_env.py`; `test_ui_smoke.py` drives a real browser with Playwright and is skipped without it) and `node --test tests/js/*.test.mjs`. CI: `.github/workflows/test.yml`.
- Map: `importer.py` (PPTX/PDF → pages, word boxes, notes) · `ai.py` (note generation engines) · `manual.py` (notes prompt and reply parsing) · `guide.py` (a deck's overview and summary pages: prompt, parsing, next steps) · `studio.py` (quiz and word prompts, linking words to slides and questions) · `papers.py` (paper library, folders, figure cropping, reading-guide prompt and parsing) · `paper_split.py` (finds a paper's sections, paragraphs and page strips) · `paper_flow.py` (re-typesets a section as wrapping text, with small image crops for formulas; its docstring has the format) · `paper_sections.py` (section explanations, notes from answers; its docstring has the format, `web/app/components/explain-html.js` renders it) · `printer.py` (summary pages → PDF with headless Edge/Chrome) · `phone.py` (pairing, the phone port, Tailscale name and HTTPS) · `web/sw.js` + `web/app/core/offline.js` (the phone's local copy: cache first, queued changes, downloads, sync) · `dictionary.py` (word lookup, offline word list) · `qa.py` (follow-up questions: prompts, threads, merging answers into notes or the guide) · `tutor.py` (answers a question: the agent loop with two lookup tools, live events, stop; `web/app/features/answer-live.js` shows it, `web/app/components/answer.js` renders the text; `sketch.js` lays out diagrams from a short description (Mermaid subset, `plot`, `layers`, `timeline`) so the model never writes coordinates or colours; raw SVG goes through the allowlist in `diagram.js`; `web/app/features/note-adds.js` puts chosen parts of an answer into a slide's notes unchanged, stored in the note's `add`, see `library.clean_adds`) · `planner.py` (course planner: reading the file, ordering and naming decks) · `quiz.py` (quizzes: import, checks, export) · `essay.py` (essay questions: format, prompt, export) · `userdata.py` (courses, word book, marks, progress) · `server.py` (HTTP layer: host/origin checks, access code, static files) · `api.py` (every JSON endpoint, registered with `@route`) · `progress.py` (quiz answers, right/wrong rule, when a mistake counts as fixed) · `reading.py` (reading position, shared by all devices) · `search.py` (search across slides, notes, questions, words, papers) · `sprint.py` (exam sprints and today's tasks) · `manifest.py` (the course list the home page and sidebar use) · `trash.py` (recycle bin) · `backup.py` (daily backups) · `usage.py` (one ledger line per AI request, totals for the usage page; every new place that calls a model must record through it, inside `usage.tag(purpose, item)`) · `prices.py` (reads the official price pages, one parser per provider; `prices.json` is the copy shipped with Lecta) · `__main__.py` (CLI)
- Formulas are set with KaTeX, shipped in `kejian/web/vendor/katex/` (MIT, woff2 fonts only, no network). Text goes through `md()` / `tex()` in `components/text.js`; invalid LaTeX is shown as source.
- Quiz questions go through `components/quiz-text.js` (code blocks, headings, option lists) and `components/quiz-fill.js` (grading blanks), essay questions through `components/essay.js` (which points an answer mentions), and `components/slide-find.js` finds the words to highlight on the slide. `core/answers.js` applies answers that have not reached the computer yet and must follow the same rules as `progress.py`. None of them touches the DOM, so all are tested in node.
- The quiz page: `views/quiz.js` holds the frame, navigation, keys and multiple choice; `features/quiz-essay.js` the essay area; `features/slide-pane.js` the slide beside the question; `features/quiz-pages.js` the start and result pages. Answering changes the page in place: the question and the button at the bottom right must not move (`test_quiz_answer` checks it).
- The usage page (`views/usage.js`; design in [docs/design-usage.md](docs/design-usage.md)): the arithmetic is in `components/usage-math.js` (no DOM, tested in node), the bar and line charts in `components/plot.js`, the series colours `--s1`…`--s7` in `usage.css`. The server sends one finest-grained list (`cells`) and every number, bar and row is summed from it, so views can't disagree. A model keeps its colour when the period changes. Tests never go online (`LECTA_PRICES=off`): when a price page changes, fix its parser and add the new shape to `tests/test_usage.py`.
- Recognising papers: after changing how figures are found, raise `FIG_VERSION` in `papers.py`; after changing sections, paragraphs or the re-typeset text, raise `VERSION` in `paper_split.py`. Existing papers are then redone when opened.
- UI strings are written as `L('中文', 'English')`; keep both languages in sync.
- **Releasing a version** (only when the user asks): raise `__version__` in `kejian/__init__.py` (new features raise the middle number, fixes only the last), turn the `[Unreleased]` section at the top of `CHANGELOG.md` into the new version (add it if there is none), update the READMEs and screenshots, run `python scripts/release_notes.py --check` and both test suites. Commit, push, wait for CI to pass, then `git tag -a vX.Y.Z -m "Lecta X.Y.Z"` and `git push origin vX.Y.Z`. Never move or reuse a published tag; fix a mistake with a new version. Screenshots show original demo content only, never the user's slides.
- **Release notes live only in `CHANGELOG.md`.** Each version has a one-line summary and `### Added` / `### Changed` / `### Fixed` in English, then `### 中文` with the same items, in the same order, under `#### 新增` / `#### 变化` / `#### 修复`, and a compare link at the bottom of the file; `--check` enforces this. `.github/workflows/release.yml` keeps the GitHub releases equal to it, creating missing ones and updating changed ones, so to correct a release, edit `CHANGELOG.md` and push: don't edit it on GitHub.
