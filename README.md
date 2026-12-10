<p align="center">
  <img src="docs/images/banner.png" alt="Lecta — read your lecture slides closely" width="100%">
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ms.md">Bahasa Melayu</a>
</p>

<p align="center">
  <img alt="Python 3.10+" src="https://img.shields.io/badge/python-3.10%2B-0e5d6f">
  <img alt="Runs locally" src="https://img.shields.io/badge/runs-locally-2e7d4f">
  <img alt="No build step" src="https://img.shields.io/badge/frontend-no%20build%20step-847e72">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-f3d27a">
  <img alt="Remote access with Tailscale" src="https://img.shields.io/badge/remote%20access-Tailscale-242424?logo=tailscale&logoColor=white">
</p>

**Lecta** turns lecture slides into a study page: the slide on the left, an AI-written explanation for that slide on the right, and a dictionary under every word. Import a `.pptx` or `.pdf`, then read, look up, highlight, practise with quizzes and review your words with spaced repetition. It is organised by course and runs entirely on your own computer.

It was built for students who study in English as a second language, so it has two study languages: **中文**, with Chinese explanations and Chinese meanings, or **English**, with English-only notes and English–English definitions.

<p align="center">
  <img src="docs/images/en-reader.png" alt="Reader: slide on the left, AI notes on the right, dictionary popup over a word" width="100%">
</p>

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [One course, everything linked](#one-course-everything-linked)
- [Generating notes](#generating-notes)
- [Ask follow-up questions](#ask-follow-up-questions)
- [Study language](#study-language)
- [Word book and review](#word-book-and-review)
- [Quizzes](#quizzes)
- [Bulk actions and resource packs](#bulk-actions-and-resource-packs)
- [Reading papers](#reading-papers)
- [Use it from your other computer](#use-it-from-your-other-computer)
- [For AI assistants](#for-ai-assistants)
- [Command line](#command-line)
- [Your data, privacy and copyright](#your-data-privacy-and-copyright)
- [Project structure](#project-structure)
- [Development](#development)
- [Roadmap](#roadmap)
- [License](#license)

## Features

| | |
|---|---|
| 📥 **Import slides** | Drop in `.pptx`, `.ppt` or `.pdf`. Lecta renders each page, makes thumbnails, and records the exact position of every word plus the speaker notes. |
| ✨ **AI notes per slide** | Each slide gets a short card that says what the slide's key points are: the point in one line and 2–5 short key points. Only hard ideas get a short explanation and a concrete example. No filler. In 中文 mode the explanation is in Chinese and subject terms stay in English. Generate one page, a range, a whole deck or **a whole course in one click**, regenerate, or edit by hand. |
| 🧭 **Overview and summary pages** | Before slide 1, an overview page says what the deck is about, how it is split into parts (with page links), what each part covers and what it is for. After the last slide, a one-page summary sheet lists the knowledge points part by part, colour-marking terms, key points, likely exam points and easy mistakes, with comparison tables and an exam checklist, then lets you choose: take the quiz or read the next deck. In 中文 mode, terms, definitions and exam points are in English with a Chinese translation. |
| 🗂️ **Order by course planner** | Upload the course planner or syllabus (PDF, Word, Excel or text). The AI matches each deck to its week, then numbers and names the decks in teaching order ("Lecture 3 · Elasticity"). You check and edit a preview first, and can restore the original names. |
| 💬 **Ask follow-up questions** | Still unsure after reading the notes? Ask the AI about the slide or paper page, or select a sentence and choose **Ask AI**, then keep asking: follow-ups are a real chat that remembers what you already asked. Answers stay under the notes, and you can add the useful parts to the notes with one click. |
| 🔑 **Uses the AI you already have** | No API key needed. Use ChatGPT, Claude or Kimi in the browser (Lecta writes the prompt, you paste the reply back), or let an AI assistant such as Claude Code or Codex do the work from this folder. |
| 🔗 **Everything linked** | AI notes, quizzes and words all hang off the same course. Each question links back to its slide. Word-book words are underlined on the slides, and each one lists every slide and question in the course that uses it. |
| 👆 **Tap any word** | Click a word on the slide, or select a phrase, to see its meaning, British IPA and British audio. Terms that the course itself defines show the course meaning first. The invisible text layer is aligned word by word with the slide, so selections match the original exactly. |
| 🔎 **Floating dictionary** | A small button in the corner of every page (or press `/`). Type a word for British IPA, audio, meanings and two example sentences, or type a sentence to translate it, English↔Chinese both ways. Save a word to your word book with ☆. Drag the button to either side; turn it off in Settings → Reading. |
| 🖍️ **Marks** | Star key pages, write page notes (saved automatically), and highlight text in four colours with comments. Thumbnails show which pages you marked. |
| 📝 **Quizzes** | Multiple-choice practice with explanations, key terms and a link back to the source slide. A start card, progress dots, instant feedback and a results page with your score, chapters and wrong answers to redo. **One quiz per deck in one go** for a whole selection. |
| ☑️ **Bulk actions** | Select several decks and quizzes to move them to another course, delete them, write notes, make one quiz each, or pack them. |
| 📦 **Resource packs** | Pack a course (decks, notes, quizzes, optionally your marks) into one `.zip`. Anyone with Lecta drops the zip on the home page and gets the same course, ready to study. |
| 📄 **Read papers** | A separate paper library with folders. Add a PDF or an arXiv link; select any sentence to translate it, ask the AI about it, highlight and comment, or stick a note anywhere on the page. The AI guide explains the problem, the approach, the framework, translates the Abstract and Introduction, walks through the method section by section with its figures, and reads the framework figure part by part. |
| 🖥️ **Use it from your other computer** | Run Lecta on one computer and open it in a browser on your others, from anywhere, through your own private [Tailscale](https://tailscale.com/) network. One library: answers, words and marks are saved once and show up everywhere. |
| 📚 **Word book** | Every saved word remembers where you found it: which slide or question, and the sentence. A daily plan (due reviews plus a set number of new words), a goal, a streak and a study heatmap. Search, filter, sort by difficulty, bulk move/reset/delete, export to CSV. |
| 🔁 **Spaced review (FSRS)** | Scheduled by [FSRS](https://github.com/open-spaced-repetition/fsrs4anki), the algorithm used by Anki. Three ways to practise: flashcards, spelling and multiple choice. Each grade button shows when you'll see the word next. |
| 🌏 **中文 / English** | Pick a study language on first launch and switch any time. Each word stores both a Chinese meaning and an English definition, so switching needs no new lookups. |
| 🤖 **Your AI can run it** | [`AGENTS.md`](AGENTS.md) teaches Claude Code, Codex and other agents to set Lecta up, import your slides, write the notes, make quizzes, build your word list and find your weak spots. |
| 🌙 **Comfortable reading** | Arrow-key paging, thumbnail strip, resizable split, and it remembers where you stopped. A sidebar lists your courses; the home page shows your courses and where you left off. |
| ⚙️ **Settings** | Light, dark or system theme, six accent colours, interface and note text size, reduced motion, a collapsible sidebar, word book defaults, study language and AI, plus a list of keyboard shortcuts. |

## Screenshots

| | |
|---|---|
| <img src="docs/images/en-home.png" alt="Home page with course cards and recent decks"> <br> **Home.** Your courses with note progress, and where you left off. | <img src="docs/images/en-course.png" alt="A course page with stats and its decks"> <br> **Course page.** Stats, decks and quizzes of one course. |
| <img src="docs/images/en-quiz-start.png" alt="Quiz start screen"> <br> **Quiz start.** Chapters, length and keyboard keys at a glance. | <img src="docs/images/en-quiz.png" alt="Quiz feedback after a wrong answer"> <br> **Quiz feedback.** Explanation, key terms, the slide's notes and a link to the slide. |
| <img src="docs/images/en-quiz-done.png" alt="Quiz results"> <br> **Results.** Score by chapter and the questions you missed. | <img src="docs/images/en-words.png" alt="Word book grouped by lecture"> <br> **Word book.** Grouped by lecture, with today's plan, streak and heatmap. |
| <img src="docs/images/en-word.png" alt="Word details panel"> <br> **Word details.** Where it came from, its review history and **Review this word**. | <img src="docs/images/en-review.png" alt="Flashcard review with four grades"> <br> **Review.** FSRS flashcards; each grade shows its next interval. |
| <img src="docs/images/en-review-choice.png" alt="Multiple-choice review mode"> <br> **Review modes.** Flashcards, spelling, choice, or definition → word. | <img src="docs/images/en-settings.png" alt="Settings page"> <br> **Settings.** Theme, accent colour, text size, sidebar, word book and AI. |
| <img src="docs/images/en-marks.png" alt="Marks: highlights with comments and starred pages"> <br> **Marks.** Starred pages, page notes and highlights with comments. | <img src="docs/images/dark.png" alt="Dark mode reader"> <br> **Dark mode.** Short notes: a hard idea gets one explanation and one example. |
| <img src="docs/images/zh-reader.png" alt="Chinese mode reader"> <br> **中文 mode.** Chinese notes and meanings, English terms kept. | <img src="docs/images/language.png" alt="Language picker"> <br> **First launch.** Choose your study language. |

All screenshots use the original demo courses in this README, not real course material.

## Quick start

You need **Python 3.10 or later**.

```bash
git clone https://github.com/chenjinxian1/Lecta.git
cd Lecta
```

### Option A: let your AI set it up

If you use [Claude Code](https://claude.com/claude-code), Codex or another AI assistant that can run commands, open it in an empty folder and paste:

```text
Clone https://github.com/chenjinxian1/Lecta.git, read its AGENTS.md, then set Lecta up
for me and start it. My study language is English. Create a course called
"Principles of Microeconomics" (ECON101) and import the slides in <folder with your slides>.
Then write the study notes for every slide, make a 15-question quiz, and build my word list.
```

The assistant installs everything, imports your slides and does the AI work itself, with no API key. Open <http://127.0.0.1:8770> when it says it's ready.

Only have ChatGPT or Claude in the browser? Ask it: *"Read https://github.com/chenjinxian1/Lecta/blob/main/llms.txt and walk me through installing Lecta on my computer."*

### Option B: set it up yourself

**Windows:** double-click `启动.bat`. The first run installs the dependencies, then your browser opens <http://127.0.0.1:8770>.

**macOS / Linux:** run `./start.sh`, or do it by hand:

```bash
pip install -r requirements.txt
python -m kejian            # starts the server and opens the browser
```

> The Python package is called `kejian`, the project's original working name. All commands use `python -m kejian`.

The library starts with a fully annotated **example deck** (*Supply and Demand*), so you can try word lookup straight away.

### Importing PowerPoint files

PDFs import directly. `.ppt` and `.pptx` are converted to PDF first, using:

- **Windows:** Microsoft PowerPoint, if installed. Presentations you have open are left alone.
- **Other systems:** [LibreOffice](https://www.libreoffice.org/).

If you have neither, export to PDF from PowerPoint or Keynote and import the PDF. PDFs don't carry speaker notes.

## One course, everything linked

```
 slides ──► AI notes for every slide ──► key terms ──────────┐
   │                                                          ▼
   └──────► AI quiz (each question links to its slide) ──► word book ──► spaced review
                                                              │
         words are underlined on every slide that uses them ◄─┘
```

| Step | In the app | What gets linked |
|---|---|---|
| **Order** | Course header → **Order by planner** | Decks numbered and named in teaching order, from the course planner |
| **Notes** | Reader → **AI notes**, or course header → **Write all notes** | One card per slide, with key terms |
| **Quiz** | Course header → **AI quiz**, or a deck's ⋯ menu → **Make a quiz** | Questions from one or several decks; each has a chapter and slide number, and **Slides** jumps back to it |
| **Words** | Deck ⋯ menu or reader **Words** tab → **Pick words with AI** / **Save key terms from notes** | Terms and hard words, with Chinese meaning, English definition, slide number and the original sentence |
| **Review** | Word book → **Review** | Every card shows its source; the word book also lists the other slides and questions where the word appears |

Each AI step can be done three ways. Pick whichever you have:

- **Web chat** (ChatGPT, Claude, Kimi…): the wizard copies a prompt; you paste the reply back.
- **An AI assistant in this folder** (Claude Code, Codex…): it runs `python -m kejian prompt …`, writes the JSON itself and saves it with `python -m kejian save …`. See [AGENTS.md](AGENTS.md).
- **One click**: with **Claude Code** chosen in AI settings, the same wizards have a **Generate** button that runs on your Claude subscription.

## Generating notes

Open **AI settings** in the top-right corner and pick one of four modes:

| Mode | What you need | Good for |
|---|---|---|
| **Web chat** (default) | Any chatbot account: ChatGPT, Claude, Kimi, DeepSeek, Qwen… | Most people, no API key |
| **Claude Code** | [Claude Code](https://claude.com/claude-code) installed and logged in (Claude Pro / Max) | Fully automatic, without paying for an API |
| **API key** | A key from your provider | Bulk generation, fastest |
| **Offline outline** | Nothing | An outline now, AI notes later |

### Web chat: three steps per batch

Click **AI notes** in the reader. The wizard splits the deck into batches of 8 slides (you can change this).

1. **Copy the prompt.** It already contains the writing brief, the deck outline, the text and speaker notes of each slide in the batch, and the output format. Tick "I will upload the slide PDF to the AI too" and attach the PDF in the chat for better notes on charts.
2. **Paste it into the chatbot.** Start a new chat for the first batch and continue in the same chat for the rest. If the reply stops halfway, say "continue".
3. **Paste the whole reply back.** Lecta shows which slides it recognised and which are missing, then moves on to the next batch. Truncated replies, several replies pasted together and different page-number styles are all handled.

### Claude Code: use your subscription

Run `claude` once in a terminal and log in with your Claude account. Then choose **Claude Code** in AI settings and click "Test connection". From then on, **AI notes** generates in the background, two slides at a time. Lecta only calls your local `claude -p`, allows only the read-only Read tool so it can look at slide images, and never reads or stores your login.

### A whole course at once

In the course header, **Write all notes** writes notes for every deck in the course, one deck after another in course order. By default it fills only the slides without notes; tick *also rewrite* to redo existing notes in the newer, more focused format. Progress shows under the course title, and you can stop it there. To write notes for only some decks, select them with **Select** on the home page and choose **Write notes**. It needs Claude Code or an API key; with an API key, each slide is one billed call.

### Overview and summary pages

Press ← on slide 1 (or click **Overview** at the start of the thumbnail strip) to see the deck's overview; press → on the last slide for its summary. If a deck has none yet, the page offers **Write the overview and summary with AI**: Claude Code or an API key writes them in the background, and in web-chat mode you copy the prompt and paste the reply back. Write the slide notes first: the prompt is built from them. The summary ends with **What next**: the quizzes made from this deck (or **Make a quiz**) and the next deck in course order.

| | |
|---|---|
| <img src="docs/images/zh-overview.png" alt="Overview page: what the deck is about, a map of its parts, and a card per part"> <br> **Overview.** What the deck is about, its parts and what each part covers. | <img src="docs/images/zh-summary.png" alt="Summary sheet with a colour key, TL;DR and colour-marked knowledge points"> <br> **Summary.** A one-page sheet: terms, key points, exam points and traps in their own colours. |

### Order decks by the course planner

Decks often arrive as `slides_final(2).pdf`. In the course header, **Order by planner** takes the course planner (upload a PDF, `.docx`, `.xlsx` or text, or paste it), and the AI works out which week each deck belongs to. You get a table of new numbers, names and weeks to edit, and nothing changes until you click **Apply**. Decks are then shown in that order with a number badge. **Restore original names** undoes it.

### API keys (optional)

Most people won't need one. If you do have a key, Lecta works with Claude (Anthropic SDK), OpenAI, and any OpenAI-compatible endpoint (DeepSeek, Qwen, Kimi, a local Ollama). The key is stored only in `config.local.json` on your computer, which is in `.gitignore`.

## Ask follow-up questions

Under every slide's notes (and at the end of a paper's AI guide) there is an **Ask the AI** box.

- **Ask about the page.** Type a question, or pick a suggested one ("Give me a concrete example", "How might this come up in an exam?"). The AI sees the slide text, the speaker notes and the notes already written, so it answers about *this* slide.
- **Ask about a sentence.** Select text on the slide or paper and choose **Ask AI**. The sentence is quoted in the box; send it without a question to have it explained.
- **Keep asking.** The box continues the latest conversation on the page, shown as a chat: the AI gets your earlier questions and answers, so "why?" or "give an example of that" just work. **New chat** starts fresh (the AI still knows what you asked on this page before). Older conversations fold away.
- **Add it to the notes.** Under any answer, **Add to notes** opens a preview: trim the text, choose *key points* or *exam tip* (for papers: a part of the guide or a method section), and see the result before saving. The notes stay yours; nothing is changed until you click **Add**.
- **Any AI mode.** With Claude Code or an API key the answer appears by itself. With a web chatbot, **Ask** copies the question with the page's context, and you paste the answer back.
- In a paper, method sections show how many questions you asked about them, and the guide's contents bar has a **Q&A** link.

| | |
|---|---|
| <img src="docs/images/en-ask.png" alt="A two-turn follow-up conversation under the slide notes"> <br> **Ask.** Conversations under the notes; a follow-up remembers the thread. | <img src="docs/images/en-merge.png" alt="Adding an answer to the slide notes, with a preview"> <br> **Add to notes.** Trim the answer and preview it before it joins the notes. |

Your questions also help later: `export` includes them, and new quizzes add a few questions on the points you asked about.

## Study language

On first launch Lecta asks which language you want to study in. Switch any time with the **EN / 中文** button in the header.

| | 中文 | English |
|---|---|---|
| Interface | Chinese | English |
| AI notes | Chinese, English terms kept | English only |
| Dictionary | Chinese meanings (Youdao) | English–English definitions |
| Word book and flashcards | Chinese meaning | English definition |
| Quizzes | Chinese translation on demand, explanations in both | English only |

Each saved word keeps both meanings (`m` for Chinese, `d` for English), so switching language doesn't need new lookups. If a deck's notes are in the other language, the reader offers to regenerate them.

## Word book and review

- **Save while reading.** Click ☆ in the dictionary popup, or next to a key term in a quiz. Lecta records the course, the slide or question, and the sentence it came from.
- **Word book page.** Words are grouped by lecture (or by course, progress, first letter or date added) in folding groups, as a compact list or as cards. Click any word to open its details: meanings, every sentence it came from, its review history, and **Review this word**. Each group also has **Review group**. Search, filter by course or level, edit the meaning, definition and tags, and export to CSV. "Add English definitions" (or, in 中文 mode, the Chinese equivalent) fills in any that are missing.
- **Today.** The top of the page shows today's plan: words due for review plus new words up to your daily limit (default 15; change it there), a goal meter, your streak and an 18-week heatmap.
- **Review.** Pick a mode: **Flashcards** (Space flips), **Spelling** (type the word from its meaning; a typo or hint suggests *Hard* or *Forgot*) or **Choice** (pick the meaning out of four). Then grade 1–4 (*Forgot, Hard, Good, Easy*); Enter takes the suggested grade.
- **Scheduling.** [FSRS](https://github.com/open-spaced-repetition/free-spaced-repetition-scheduler) aims for 90% recall: new words go through short steps (1, 6, 10 minutes), then intervals grow with how well you know each word. Each button shows its next interval. Words you saved before this version keep their progress.
- **Bulk.** **Select** in the list to move words to another course, reset their progress or delete them.

## Quizzes

Quizzes live inside a course. There are three ways to add one:

- **AI quiz**: pick one or more decks, a number of questions and an optional focus ("calculations", "easily confused ideas"). Use the web-chat wizard, an AI assistant, or one click with Claude Code (see [One course, everything linked](#one-course-everything-linked)).
- **From a PowerPoint**: one question per slide, with `Answer: B` in the speaker notes.
- **From JSON**: the format is in [`AI_GUIDE.md`](AI_GUIDE.md).

```bash
python -m kejian quiz my-quiz.json --course econ101 --check   # validate only
python -m kejian quiz my-quiz.json --course econ101
```

Each question can have a Chinese translation, explanations in both languages, key terms and the source slide. Answers are saved in the library, so the **Wrong** and **Ever wrong** filters still work next week.

**Share a quiz with a friend.** Click **Export** at the top of a quiz (or *Export quiz file* in its ⋯ menu). The `.lecta-quiz.json` file holds the questions, answers, explanations, key terms and the notes of the slides each question comes from, but not your answers. Your friend opens **Quizzes → Import quiz** and picks it. Lecta matches each chapter to their copy of the same lecture (by title or file name), files the quiz in that course, and fills in slide notes they don't have yet without overwriting their own. If they haven't imported the lecture yet, the quiz still works; it links up once they do. From the command line: `python -m kejian export <quiz-id> --share --out quiz.lecta-quiz.json`, then `python -m kejian quiz quiz.lecta-quiz.json`.

## Bulk actions and resource packs

**Select several things at once.** On the home page, click **Select** (or **Select all** in a course) and tick decks and quizzes. The bar at the bottom can move them to another course, delete them, write notes for them, make **a quiz per deck**, or pack them. Esc leaves selection mode.

**One quiz per deck.** From the selection bar, or the *Make a separate quiz for each ticked deck* link in the AI quiz dialog: choose the number of questions and an optional focus. With Claude Code or an API key the quizzes are made one after another in the background (you can stop them); with a web chatbot Lecta walks you through one deck at a time. Each quiz is named "<deck> · self-test" and filed in the deck's course.

**Resource packs.** In a course's ⋯ dialog choose **Pack course**, or pack a selection. You choose whether to include the PDFs, your marks and highlights, and your follow-up questions. The result is one `.zip` with the decks (pages, notes, terms), the quizzes and the course planner. Anyone with Lecta clicks **Import package** on the home page (or drops the zip there), and the course appears with everything in it. Decks they already have are skipped, clashing ids are renamed, and quizzes link up to their decks. Only Lecta's own files are read from a pack, and sizes are limited.

| | |
|---|---|
| <img src="docs/images/en-bulk.png" alt="Three decks ticked, with the bulk action bar"> <br> **Select.** Move, write notes, a quiz per deck, pack or delete. | <img src="docs/images/en-pack.png" alt="Pack course dialog"> <br> **Pack course.** One .zip with slides, notes and quizzes. |

```bash
python -m kejian pack econ101 --out econ101.zip       # --decks a,b --quizzes q1 --marks --pdf --no-qa
python -m kejian unpack econ101.zip --course econ101
```

Packs contain the slides, so only share them where the course material allows it.

## Reading papers

The **Papers** tab is a library of research papers, kept apart from your courses.

- **Add**: drop in a PDF, or paste an arXiv id or a PDF link (`2504.15278`, `https://arxiv.org/abs/2504.15278`). Lecta reads the title, authors and abstract, and cuts out every numbered figure and table.
- **Organise**: make folders, drag papers into them, and write a note on each paper ("why I saved this").
- **Read**: the paper scrolls on the left. Click a word to look it up; select a sentence to see its translation, then highlight it, comment on it, or ask the AI to explain it in context. Press **N** (or the **Note** button) to pin a note anywhere on the page. All comments and notes are listed in **My notes**.
- **AI guide**: on the right, in this order: what problem the paper solves, how it solves it, the overall framework (input → modules → output), the full translation of the Abstract and Introduction, the method section by section with its figures and key formulas, a deep, part-by-part reading of the framework figure, the other figures and tables, results, limitations and questions to think about. Make it with a web chatbot (copy the prompt, paste the reply), with Claude Code or an API key in one click, or let an AI assistant do it from this folder (`prompt paper` / `save paper`).

```bash
python -m kejian paper add https://arxiv.org/abs/2504.15278 --folder "3D reconstruction"
python -m kejian prompt paper <paper-id> --out prompt.md     # the brief, the figure list and the paper text
python -m kejian save paper <paper-id> --file reply.md
```

## Use it from your other computer

<p>
  <a href="https://tailscale.com/"><img alt="Tailscale" src="https://img.shields.io/badge/Tailscale-private%20network-242424?logo=tailscale&logoColor=white"></a>
</p>

Keep your library on one computer and open Lecta from your other computers, at home, in the library or anywhere else, through [Tailscale](https://tailscale.com/): a free private network that links only your own devices. The other computer doesn't need Lecta, Python or your slides. It only needs Tailscale and a browser. Both computers use the same library, so quiz answers, the word book, marks and notes are saved once and show up on both.

<p align="center">
  <img src="docs/images/remote-en.svg" alt="This PC runs Lecta and keeps the library; your other PC opens it in a browser through a private, encrypted Tailscale network; strangers on Wi-Fi, LAN or the Internet are refused" width="100%">
</p>

1. Install [Tailscale](https://tailscale.com/download) on both computers and sign in to the same account.
2. On the computer that has your library, start Lecta like this:

   ```bash
   python -m kejian serve --host tailscale
   ```

   It prints the address to open, for example `http://100.101.102.103:8770`. You can also find this computer's `100.x.x.x` address in the Tailscale menu.
3. On the other computer, open that address in a browser.

- **Only your devices can connect.** In this mode Lecta accepts connections from this computer and from Tailscale addresses (`100.64.0.0/10`) only. Someone on the same Wi-Fi, the LAN or the Internet is refused, and so are requests sent by other websites or under an unknown host name.
- **The library computer has to stay on**, with Lecta running.
- The first time, Windows may ask whether Python may use the network. Allow it.
- **Set an access code.** In **Settings → Data → Remote access code** (only on the library computer), or `python -m kejian config remote_pin <code>`. Other devices then ask for it once (it is remembered for 30 days); this computer never does. After 5 wrong tries an address is locked out for 10 minutes.
- Even with a code, never open Lecta to a network you don't trust with `--host 0.0.0.0`.

## For AI assistants

Open Claude Code, Codex or another AI assistant in this folder. It reads [`AGENTS.md`](AGENTS.md) (Claude Code loads it through `CLAUDE.md`) and can then do the whole job, with no API key:

- "Set Lecta up and import everything in my Downloads/ECON101 folder into a new course."
- "Write the notes for Lecture 4, then make a 20-question quiz from Lectures 3–5."
- "Pick the words I should learn from Lecture 5 and add them to my word book."
- "Which questions do I keep getting wrong? Explain the concepts and quiz me again on them."
- "On slide 12 of Lecture 4, ask why the curve shifts and save the answer."

The commands it uses:

```bash
python -m kejian prompt notes|quiz|words <deck-id>…   # the brief, the slide text and the JSON format
python -m kejian save   notes|quiz|words <deck-id>… --file reply.json
python -m kejian vocab  collect|add|where|list
python -m kejian export <deck-id|quiz-id|vocab>       # slide text, notes, marks, answers, word history
python -m kejian prompt ask <deck-or-paper-id> --page 5 --q "..."   # answer a follow-up question, then: save ask … --file answer.md
python -m kejian manifest                             # the whole library as JSON
```

[`llms.txt`](llms.txt) is a short summary for chatbots that read the repository from the web; [`AI_GUIDE.md`](AI_GUIDE.md) documents every file format.

Using a chatbot in the browser instead? The **For AI** button on the home page copies the library overview or your word book, and each deck or quiz has **Copy for AI** in its ⋯ menu.

## Command line

```bash
python -m kejian                                        # start (same as: serve)
python -m kejian serve --port 8770 --no-browser
python -m kejian serve --host tailscale                # also open to your own Tailscale devices
python -m kejian import lecture3.pptx --title "Lecture 3" --course econ101
python -m kejian list                                   # courses → decks / quizzes
python -m kejian course add "Principles of Microeconomics" --code ECON101
python -m kejian course assign econ101 <deck-or-quiz-id>
python -m kejian generate <deck-id> --pages 1-10        # only pages without notes
python -m kejian generate <deck-id> --pages all --overwrite
python -m kejian course generate econ101                # notes for every deck in the course
python -m kejian course planner econ101 planner.pdf     # attach the course planner, then:
python -m kejian prompt planner econ101                 # prompt for any AI; save planner econ101 --file reply.json
python -m kejian quiz quiz.json --course econ101
python -m kejian pack econ101 --out econ101.zip         # resource pack; unpack econ101.zip --course econ101
python -m kejian prompt quiz <deck-id>… --count 15     # prompt for any AI; also: notes, words
python -m kejian save quiz <deck-id>… --file reply.json
python -m kejian vocab collect <deck-id|quiz-id>        # key terms → word book, no AI
python -m kejian vocab where "elasticity" --course econ101
python -m kejian export <deck-id|quiz-id|vocab> --out notes.md
python -m kejian prompt ask <deck-or-paper-id> --page 5 --q "Why?"   # follow-up question; save ask … --file answer.md
python -m kejian manifest
python -m kejian paper add <pdf|arxiv-id|url> --folder NAME   # also: list, folders, move, note, figures
python -m kejian config language en                     # study language: zh or en
python -m kejian doctor                                 # check Python, dependencies, converters
python -m kejian check                                  # check the library for problems
```

## Your data, privacy and copyright

```
library/
  _courses.json   courses
  _vocab.json     word book, including review state
  _quizzes/       quizzes
  _progress/      quiz answers
  <deck-id>/
    deck.json     slide titles, text, speaker notes, course
    words.json    position of every word (the invisible text layer)
    notes.json    AI notes per slide; safe to edit by hand
    guide.json    the deck's overview and summary pages
    marks.json    your stars, page notes and highlights
    pages/ thumbs/
```

- **Everything stays on your computer.** By default the server listens on `127.0.0.1` only; `--host tailscale` also lets in your own Tailscale devices (see [Use it from your other computer](#use-it-from-your-other-computer)). Move the `library/` folder to move your data, or set `KEJIAN_LIBRARY` to keep it elsewhere.
- **What leaves your computer:** slide text (and slide images, if enabled) goes to the AI provider *you* choose when you generate notes or ask a follow-up question, and words you look up go to the dictionary (Youdao; in English mode also [Free Dictionary API](https://dictionaryapi.dev/)). Sentences typed into the floating dictionary go to Youdao's translator, or [MyMemory](https://mymemory.translated.net/) if that fails.
- **Copyright.** Lecture slides usually belong to your lecturer or a publisher. Import only material you have the right to use, and **never commit `library/` to a public repository**. It is in `.gitignore` for that reason. The example deck and every screenshot here use original demo content.

## Project structure

```
kejian/
  importer.py    PPTX/PDF → page images, word boxes, speaker notes (PowerPoint / LibreOffice + PyMuPDF)
  ai.py          note generation: Claude Code, Claude API, OpenAI-compatible, offline outline
  studio.py      quizzes and word lists from slides; links words to slides and questions
  manual.py      web-chat mode: batch prompts and parsing pasted replies
  jobs.py        background jobs (import, bulk generation, a whole course, one quiz per deck) and progress
  package.py     resource packs: pack a course into a .zip and install one safely
  srs.py         FSRS spaced-repetition scheduler for the word book
  planner.py     course planner: read the file, order, number and name the decks
  server.py      HTTP layer: security checks, access code, static files (ETag, gzip, Range)
  api.py         JSON API: one route table (@route), one function per endpoint
  progress.py    quiz answers and the single rule for right / wrong / unanswered
  trash.py       recycle bin: deleted decks, papers and quizzes are kept for 30 days
  backup.py      daily automatic backup of notes, marks, quizzes and words (zip, last 14 kept)
  library.py     library read/write
  userdata.py    courses, word book, review log, marks, quiz progress
  quiz.py        quizzes: PPT / JSON import, validation, export
  manifest.py    overview for AI, Markdown export, self-check
  dictionary.py  dictionary proxy (the browser can't call it directly because of CORS)
  web/           frontend: plain JavaScript ES modules, no build step
    app/main.js      loads every module in order: core → features → views → router
    app/core/        api(), ask() confirm box, undo toast, i18n, preferences, speech
    app/components/  pure helpers (Markdown / LaTeX text, web-chat links), testable in node
    app/features/    dictionary, floating dictionary, word data, AI tasks, Q&A, paper guide, marks
    app/views/       one module per page: home, reader, papers, quizzes, vocab, settings
examples/        the example deck
scripts/         script that builds the example deck
tests/           unit, API and browser smoke tests (Python); tests/js: frontend unit tests (node)
docs/images/     README images
```

## Development

```bash
python -m unittest discover -s tests -v     # all tests share one temporary library (tests/_env.py)
node --test tests/js/*.test.mjs             # frontend unit tests
pip install playwright && python -m playwright install chromium   # optional: browser smoke tests
KEJIAN_DEBUG=1 python -m kejian serve --no-browser    # log requests
```

The backend is the Python standard library plus PyMuPDF; the frontend is plain JavaScript ES modules in `kejian/web/app/`. GitHub Actions runs both test suites on every push. Edit and reload, no build needed. AI coding agents should read [`AGENTS.md`](AGENTS.md) first.

Issues and pull requests are welcome.

## Roadmap

- [ ] Export a deck with its notes as PDF
- [ ] Export the word book to Anki
- [ ] OCR for scanned PDFs
- [ ] More study languages

## License

[MIT](LICENSE) © Lecta contributors
