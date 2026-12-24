<p align="center">
  <img src="docs/images/banner.png" alt="Lecta — read your lecture slides closely" width="100%">
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ms.md">Bahasa Melayu</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Latest release" src="https://img.shields.io/github/v/release/chenjinxian1/Lecta?color=0e5d6f&label=release"></a>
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

**New in 0.5.1:** a usage and cost page. See how many tokens each AI model used, what that cost at the official prices, and what another model would have cost. See the [changelog](CHANGELOG.md).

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
- [Exam sprint](#exam-sprint)
- [Bulk actions and resource packs](#bulk-actions-and-resource-packs)
- [Reading papers](#reading-papers)
- [All your devices, one private network](#all-your-devices-one-private-network)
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
| 🖨️ **Export summaries as PDF** | Save one deck's summary page, a whole course, or any decks you tick as a single A4 or A3 PDF: portrait or landscape, normal or compact, colour or black and white. Several decks get a cover with a contents list and PDF bookmarks. |
| 🎓 **Semesters** | Put courses into semester folders by dragging them. Mark one as the current semester; the others fold away. |
| 🗂️ **Order by course planner** | Upload the course planner or syllabus (PDF, Word, Excel or text). The AI matches each deck to its week, then numbers and names the decks in teaching order ("Lecture 3 · Elasticity"). You check and edit a preview first, and can restore the original names. |
| 💬 **Ask follow-up questions** | Still unsure after reading the notes? Ask the AI about the slide or paper page, or select a sentence and choose **Ask AI**, then keep asking: follow-ups are a real chat that remembers what you already asked. Answers stay under the notes, and you can add the useful parts to the notes with one click. |
| 🔑 **Uses the AI you already have** | No API key needed. Use ChatGPT, Claude or Kimi in the browser (Lecta writes the prompt, you paste the reply back), or let an AI assistant such as Claude Code or Codex do the work from this folder. |
| 💰 **Usage and cost** | See the cost, requests, tokens and cache hits of every AI model, by day, purpose, deck or billed item. Prices come from the official pages and update daily. Compare what the same tokens would cost on another model, set a monthly budget, and export to CSV. |
| 🔗 **Everything linked** | AI notes, quizzes and words all hang off the same course. Each question links back to its slide. Word-book words are underlined on the slides, and each one lists every slide and question in the course that uses it. |
| 👆 **Tap any word** | Click a word on the slide, or select a phrase, to see its meaning, British IPA and British audio. Terms that the course itself defines show the course meaning first. The invisible text layer is aligned word by word with the slide, so selections match the original exactly. |
| 🔎 **Floating dictionary** | A small button in the corner of every page (or press `/`). Type a word for British IPA, audio, meanings and two example sentences, or type a sentence to translate it, English↔Chinese both ways. Save a word to your word book with ☆. Drag the button to either side; turn it off in Settings → Reading. |
| 🖍️ **Marks** | Star key pages, write page notes (saved automatically), and highlight text in four colours with comments. Thumbnails show which pages you marked. |
| ☀️ **Today** | The home page opens with what to do now: today's exam tasks, words due, mistakes to redo, and the slides you were reading. |
| 🔍 **Search everything** | Press Ctrl+K (or the magnifier on a phone) to search slides, notes, questions, words, exam concepts and papers in one box. |
| 📝 **Quizzes** | Multiple-choice and fill-in-the-blank practice. After you answer, the source slide appears beside the question with the key words highlighted, and each choice says why it is wrong. Code in questions is shown as code. The results page has your score by chapter and the questions to redo. **One quiz per deck in one go** for a whole selection. |
| ✍️ **Essay questions** | Practise the written part of a final. Write your answer, then compare it with the points that earn marks: each has a sentence you could write, an explanation and its slide. There is a sample answer, and Lecta ticks the points you already mentioned. |
| ❌ **Mistakes** | Questions you got wrong in any quiz, in rounds of up to 20, for all courses or one. A question leaves after you answer it right twice. |
| 🎯 **Exam sprint** | A countdown, daily tasks and drills for long exam questions: concept families, signal words, finding the sentence that decides the answer, and timed mocks. |
| ☑️ **Bulk actions** | Select several decks and quizzes to move them to another course, delete them, write notes, make one quiz each, or pack them. |
| 📦 **Resource packs** | Pack a course (decks, notes, quizzes, optionally your marks) into one `.zip`. Anyone with Lecta drops the zip on the home page and gets the same course, ready to study. |
| 📄 **Read papers** | A separate paper library with folders. The paper is split into its sections: the original on the left, the explanation of that section on the right, paragraph by paragraph. Ask in a box that stays in view; the answer becomes a short note under the paragraph it is about. Also translate a sentence, highlight, comment, or stick a note anywhere on the page. |
| 🖥️ **All your devices, one private network** | Keep the library on one computer. Your other computers open it in a browser and your phone keeps its own copy, from anywhere, over your own encrypted [Tailscale](https://tailscale.com/) network. Answers, words and marks show up on every device, and nobody else can connect. |
| 📱 **An app on your phone** | Add Lecta to the iPhone Home Screen and keep every course on the phone. It opens full screen from its icon with the computer off and no internet. Quiz answers, word reviews, new words and marks sync when the computer is reachable again. |
| 📚 **Word book** | Every saved word remembers where you found it: which slide or question, and the sentence. A daily plan (due reviews plus a set number of new words), a goal, a streak and a study heatmap. Search, filter, sort by difficulty, bulk move/reset/delete, export to CSV. |
| 🔁 **Spaced review (FSRS)** | Scheduled by [FSRS](https://github.com/open-spaced-repetition/fsrs4anki), the algorithm used by Anki. Three ways to practise: flashcards, spelling and multiple choice. Each grade button shows when you'll see the word next. |
| 🌏 **中文 / English** | Pick a study language on first launch and switch any time. Each word stores both a Chinese meaning and an English definition, so switching needs no new lookups. |
| 🤖 **Your AI can run it** | [`AGENTS.md`](AGENTS.md) teaches Claude Code, Codex and other agents to set Lecta up, import your slides, write the notes, make quizzes, build your word list and find your weak spots. |
| 🌙 **Comfortable reading** | Arrow-key paging, a thumbnail strip, a resizable split, and one reading position shared by all your devices: stop on the phone, go on at the computer. |
| ⚙️ **Settings** | Light, dark or system theme, six accent colours, interface and note text size, reduced motion, a collapsible sidebar, word book defaults, study language and AI, plus a list of keyboard shortcuts. |

## Screenshots

| | |
|---|---|
| <img src="docs/images/en-home.png" alt="Home page: today's tasks, slides to go on reading, and course folders"> <br> **Today.** What to do now, where you stopped reading, and your courses by semester. | <img src="docs/images/en-course.png" alt="A course page with stats and its decks"> <br> **Course page.** Stats, decks and quizzes of one course. |
| <img src="docs/images/en-search.png" alt="Search results for one word across concepts, words, slides and questions"> <br> **Search.** One box for slides, notes, questions, words and papers. | <img src="docs/images/en-sprint.png" alt="Exam sprint: countdown, day strip and today's tasks"> <br> **Exam sprint.** A countdown and what to do each day. |
| <img src="docs/images/en-quiz.png" alt="A wrong answer with a reason under each choice and the source slide on the right"> <br> **Quiz.** Why a choice is wrong, and the slide the question comes from. | <img src="docs/images/en-essay.png" alt="An essay answer compared with four points, with the source slide on the right"> <br> **Essay questions.** Your answer against the points that earn marks. |
| <img src="docs/images/en-quiz-done.png" alt="Quiz results"> <br> **Results.** Score by chapter and the questions you missed. | <img src="docs/images/en-words.png" alt="Word book grouped by lecture"> <br> **Word book.** Grouped by lecture, with today's plan, streak and heatmap. |
| <img src="docs/images/en-word.png" alt="Word details panel"> <br> **Word details.** Where it came from, its review history and **Review this word**. | <img src="docs/images/en-review.png" alt="Flashcard review with four grades"> <br> **Review.** FSRS flashcards; each grade shows its next interval. |
| <img src="docs/images/en-review-choice.png" alt="Multiple-choice review mode"> <br> **Review modes.** Flashcards, spelling, choice, or definition → word. | <img src="docs/images/en-settings.png" alt="Settings page"> <br> **Settings.** Theme, accent colour, text size, sidebar, word book and AI. |
| <img src="docs/images/en-marks.png" alt="Marks: highlights with comments and starred pages"> <br> **Marks.** Starred pages, page notes and highlights with comments. | <img src="docs/images/dark.png" alt="Dark mode reader"> <br> **Dark mode.** The same page, easy on the eyes at night. |
| <img src="docs/images/en-usage.png" alt="Usage and cost: totals, the month against its budget, a daily chart split by model and the table behind it"> <br> **Usage and cost.** What each AI model used and cost, day by day. | <img src="docs/images/en-usage-models.png" alt="The same tokens priced on other models"> <br> **Another model?** The same tokens at every model’s official price. |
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
| **Order** | Course page ⋯ menu → **Order by planner** | Decks numbered and named in teaching order, from the course planner |
| **Notes** | Reader → **AI notes**, or course page ⋯ menu → **Write all notes** | One card per slide, with key terms |
| **Quiz** | Course page → **AI quiz**, or a deck's ⋯ menu → **Make a quiz** | Questions from one or several decks; each has a chapter and slide number, and its slide opens beside it |
| **Words** | Deck ⋯ menu or reader **Words** tab → **Pick words with AI** / **Save key terms from notes** | Terms and hard words, with Chinese meaning, English definition, slide number and the original sentence |
| **Review** | Word book → **Review** | Every card shows its source; the word book also lists the other slides and questions where the word appears |

Each AI step can be done three ways. Pick whichever you have:

- **Web chat** (ChatGPT, Claude, Kimi…): the wizard copies a prompt; you paste the reply back.
- **An AI assistant in this folder** (Claude Code, Codex…): it runs `python -m kejian prompt …`, writes the JSON itself and saves it with `python -m kejian save …`. See [AGENTS.md](AGENTS.md).
- **One click**: with **Claude Code** chosen in AI settings, the same wizards have a **Generate** button that runs on your Claude subscription.

## Generating notes

Open **Settings → Language & AI** (or the gear in the reader) and pick one of four modes:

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

In a course's ⋯ menu, **Write all notes** writes notes for every deck in the course, one deck after another in course order. By default it fills only the slides without notes; tick *also rewrite* to redo existing notes in the newer, more focused format. Progress shows under the course title, and you can stop it there. To write notes for only some decks, tick them with **Select** on the course page and choose **Write notes**. It needs Claude Code or an API key; with an API key, each slide is one billed call.

### Overview and summary pages

Press ← on slide 1 (or click **Overview** at the start of the thumbnail strip) to see the deck's overview; press → on the last slide for its summary. If a deck has none yet, the page offers **Write the overview and summary with AI**: Claude Code or an API key writes them in the background, and in web-chat mode you copy the prompt and paste the reply back. Write the slide notes first: the prompt is built from them. The summary ends with **What next**: the quizzes made from this deck (or **Make a quiz**) and the next deck in course order.

| | |
|---|---|
| <img src="docs/images/en-overview.png" alt="Overview page: what the deck is about, a map of its parts, and a card per part"> <br> **Overview.** What the deck is about, its parts and what each part covers. | <img src="docs/images/en-summary.png" alt="Summary sheet with a colour key, TL;DR and colour-marked knowledge points"> <br> **Summary.** A one-page sheet: terms, key points, exam points and traps in their own colours. |

**Print them.** Click **Export PDF** on a summary page, or use a course's ⋯ menu. Tick the decks, choose A4 or A3 and the layout, and get one PDF.

<p align="center">
  <img src="docs/images/en-export.png" alt="Export dialog: tick decks, choose paper size, layout, text size and colour" width="80%">
</p>

### Order decks by the course planner

Decks often arrive as `slides_final(2).pdf`. In a course's ⋯ menu, **Order by planner** takes the course planner (upload a PDF, `.docx`, `.xlsx` or text, or paste it), and the AI works out which week each deck belongs to. You get a table of new numbers, names and weeks to edit, and nothing changes until you click **Apply**. Decks are then shown in that order with a number badge. **Restore original names** undoes it.

### API keys (optional)

Most people won't need one. If you do have a key, Lecta works with Claude (Anthropic SDK), OpenAI, and any OpenAI-compatible endpoint (DeepSeek, Qwen, Kimi, a local Ollama). The key is stored only in `config.local.json` on your computer, which is in `.gitignore`.

## Ask follow-up questions

Under every slide's notes there is an **Ask the AI** box. In a paper, the box stays at the bottom of the explanation and asks about the section you are reading.

- **Ask about the page.** Type a question, or pick a suggested one ("Give me a concrete example", "How might this come up in an exam?"). The AI sees the slide text, the speaker notes and the notes already written, so it answers about *this* slide.
- **Ask about a sentence.** Select text on the slide or paper and choose **Ask AI**. The sentence is quoted in the box; send it without a question to have it explained.
- **Keep asking.** The box continues the latest conversation on the page, shown as a chat: the AI gets your earlier questions and answers, so "why?" or "give an example of that" just work. **New chat** starts fresh (the AI still knows what you asked on this page before). Older conversations fold away.
- **Add it to the notes.** Under any answer, **Add to notes** puts the answer into the notes as it is, with its tables, formulas, diagrams and code. The window shows the result: click a part to leave it out, edit the text with the pencil (tables cell by cell), add a line of your own and choose where it goes. You can edit or remove an addition at any time, and it stays when the notes are generated again. In a paper this happens by itself: each answer is shortened to a note under the paragraph it belongs to, with the full conversation one click away.
- **Watch it being written.** The answer appears as it is written, and you can stop it at any point. Suggested next questions, **Answer again** and copy sit under it.
- **Diagrams.** Ask for a drawing, or let the AI decide: flowcharts, structures, curves and timelines appear in the answer. Enlarge one or save it as a PNG.
- **It looks things up.** With an API key the AI can search the slides of the same course and read other pages before answering. Page numbers in the answer are links.
- **Any AI mode.** With Claude Code or an API key the answer appears by itself. With a web chatbot, **Ask** copies the question with the page's context, and you paste the answer back.
- In a paper, method sections show how many questions you asked about them, and the guide's contents bar has a **Q&A** link.

| | |
|---|---|
| <img src="docs/images/en-ask.png" alt="An answer with a diagram under the slide notes, and suggested next questions"> <br> **Ask.** Answers can include diagrams; a follow-up remembers the conversation. | <img src="docs/images/en-merge.png" alt="Adding an answer to the slide notes, with a preview"> <br> **Add to notes.** Pick the parts to keep; tables and diagrams stay as they are. |

Your questions also help later: `export` includes them, and new quizzes add a few questions on the points you asked about.

## Study language

On first launch Lecta asks which language you want to study in. Switch any time with the **EN / 中文** button at the bottom of the sidebar.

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

- **AI quiz**: pick one or more decks, the type (multiple choice or essay), a number of questions and an optional focus ("calculations", "easily confused ideas"). Use the web-chat wizard, an AI assistant, or one click with Claude Code (see [One course, everything linked](#one-course-everything-linked)).
- **From a PowerPoint**: one question per slide, with `Answer: B` in the speaker notes.
- **From JSON**: the format is in [`AI_GUIDE.md`](AI_GUIDE.md).

```bash
python -m kejian quiz my-quiz.json --course econ101 --check   # validate only
python -m kejian quiz my-quiz.json --course econ101
```

**After you answer**, the slide the question comes from appears next to it with the key words highlighted and its study note below. The reason a choice is wrong is written under that choice. The question and the **Next** button stay where they are.

**Fill in the blanks.** Type each answer and press Enter to go to the next blank. Case, spaces, hyphens and plurals don't matter, and you can count an answer as right if you said the same thing in other words. These questions come from JSON, which an AI assistant can write for you from this folder.

<p align="center">
  <img src="docs/images/en-quiz-fill.png" alt="A fill-in-the-blank question after submitting: three blanks right, one corrected, with an explanation below" width="100%">
</p>

**Essay questions.** Most finals have short-answer, discussion or case questions. Lecta doesn't pretend to grade them. You practise like this:

1. Write a paragraph, or just the key words. If you are stuck, the hints show how to build the answer first, then the points.
2. Compare. Each point that earns marks has a sentence you could write in the exam, a short explanation and its slide. Lecta ticks the points it finds in your answer; correct a tick if it is wrong.
3. Read the sample answer, then say whether you can answer it now. If not, the question goes to **Mistakes**, and next time you see what you missed.

<p align="center">
  <img src="docs/images/en-essay.png" alt="Essay question after comparing: the student's answer with key phrases marked, four points with marks and slide numbers, and the source slide" width="100%">
</p>

**Mistakes** collects the questions you got wrong in every quiz. Do them in rounds of up to 20, for all courses or one. A question leaves after two right answers.

Each question can have a Chinese translation, explanations in both languages, key terms and the source slide. Answers are saved in the library, so the **Wrong** and **Ever wrong** filters in a quiz still work next week.

**Share a quiz with a friend.** Click **Export** at the top of a quiz (or *Export quiz file* in its ⋯ menu). The `.lecta-quiz.json` file holds the questions, answers, explanations, key terms and the notes of the slides each question comes from, but not your answers. Your friend opens **Quizzes → Import quiz** and picks it. Lecta matches each chapter to their copy of the same lecture (by title or file name), files the quiz in that course, and fills in slide notes they don't have yet without overwriting their own. If they haven't imported the lecture yet, the quiz still works; it links up once they do. From the command line: `python -m kejian export <quiz-id> --share --out quiz.lecta-quiz.json`, then `python -m kejian quiz quiz.lecta-quiz.json`.

## Exam sprint

A sprint is a plan for one exam: a countdown, a few tasks for each day, and drills for long questions that take too much time to read.

<p align="center">
  <img src="docs/images/en-sprint.png" alt="Exam sprint page: ten days to go, a strip of days, and today's five tasks" width="100%">
</p>

- **Concept families**: the ideas that show up together as answer choices, and what tells them apart.
- **Signal words**: read a short scene and pick the concept it points to.
- **Long questions**: read the question first, click the sentence that decides the answer, then choose. Lecta shows the deciding sentence and how long you took.
- **Timed mocks**: the same kind of questions at exam speed, without hints.

Today's tasks also show on the home page. Move the exam date and the whole plan moves with it.

An AI assistant writes the sprint from your slides. Open Claude Code or Codex in this folder and say, for example: "My ECON101 final is on 1 January and covers Lectures 1–4. Write a 14-day sprint, one hour a day." It follows [`docs/design-sprint.md`](docs/design-sprint.md) (in Chinese) and saves the plan with `python -m kejian sprint save --file sprint.json`.

## Bulk actions and resource packs

**Select several things at once.** On a course page, click **Select** and tick decks and quizzes, or **Select all**. The bar at the bottom can move them to another course, delete them, write notes for them, make **a quiz per deck**, or pack them. Esc leaves selection mode.

**One quiz per deck.** From the selection bar, or the *Make a separate quiz for each ticked deck* link in the AI quiz dialog: choose the number of questions and an optional focus. With Claude Code or an API key the quizzes are made one after another in the background (you can stop them); with a web chatbot Lecta walks you through one deck at a time. Each quiz is named "<deck> · self-test" and filed in the deck's course.

**Resource packs.** In a course's ⋯ menu choose **Pack course**, or pack a selection. You choose whether to include the PDFs, your marks and highlights, and your follow-up questions. The result is one `.zip` with the decks (pages, notes, terms), the quizzes and the course planner. Anyone with Lecta clicks **Add → Import a package** on the home page (or drops the zip there), and the course appears with everything in it. Decks they already have are skipped, clashing ids are renamed, and quizzes link up to their decks. Only Lecta's own files are read from a pack, and sizes are limited.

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

<p align="center">
  <img src="docs/images/en-paper.png" alt="A paper section on the left and its explanation on the right, with a typeset equation, a worked example and a comparison table" width="100%">
</p>

- **Add**: drop in a PDF, or paste an arXiv id or a PDF link (`2504.15278`, `https://arxiv.org/abs/2504.15278`). Lecta reads the title, authors and abstract, and cuts out every numbered figure and table.
- **Organise**: make folders, drag papers into them, and write a note on each paper ("why I saved this").
- **Read**: the paper scrolls on the left. Click a word to look it up; select a sentence to see its translation, then highlight it, comment on it, or ask the AI to explain it in context. Press **N** (or the **Note** button) to pin a note anywhere on the page. All comments and notes are listed in **My notes**.
- **Section by section**: the paper is split into its sections. The left side shows only the section you are reading (switch to full pages at any time); the right side explains it. Point at an explanation to see which paragraph it is about.
- **Explanations in three depths**: *Skim* shows each point in one sentence, *Read* adds the details, and *Think* opens the questions behind them: why this way, what if not, does the evidence hold. Equations are typeset with KaTeX right where the text needs them, with what they say and what each symbol means. Every section ends with a critical reading and a self-check.
- **Reflowed text**: the original is re-typeset to fill the window instead of keeping the PDF's narrow columns; **A−** / **A+** change its size, and a click on a figure opens it full screen.
- **Questions land where they belong**: ask in the box at the bottom, about the section, one paragraph or a selected sentence. The answer is kept as a short note under that part of the explanation.
- **Overview tab**: the problem, the approach, the framework, a part-by-part reading of the framework figure, results, limitations and questions to think about.
- Write both with a web chatbot (copy the prompt, paste the reply), with Claude Code or an API key in one click, or let an AI assistant do it from this folder (`prompt section` / `save section`, `prompt paper` / `save paper`).

```bash
python -m kejian paper add https://arxiv.org/abs/2504.15278 --folder "3D reconstruction"
python -m kejian prompt paper <paper-id> --out prompt.md     # the brief, the figure list and the paper text
python -m kejian save paper <paper-id> --file reply.md
```

## All your devices, one private network

<p>
  <a href="https://tailscale.com/"><img alt="Tailscale" src="https://img.shields.io/badge/Tailscale-private%20network-242424?logo=tailscale&logoColor=white"></a>
</p>

Your library stays on one computer. Your other computers and your phone reach it through [Tailscale](https://tailscale.com/), a free private network that links only your own devices, at home, in the library or on the train. Lecta has no account and no server of its own, so there is nothing to sign up for and the library isn't uploaded anywhere.

<p align="center">
  <img src="docs/images/remote-en.svg" alt="Your computer runs Lecta and keeps the one library. Your other computer opens it live in a browser, and your phone keeps its own offline copy that syncs both ways. Everything runs inside your private, encrypted Tailscale network; everyone else has no access" width="100%">
</p>

| | Your computer | Your other computers | Your phone |
|---|---|---|---|
| **Needs** | Lecta and the library | Tailscale and a browser | Tailscale and the Lecta icon on the Home Screen |
| **Works without the library computer** | – | No, it opens the library live | Yes, with everything you kept on the phone |
| **Your changes** | Saved in the library | Saved straight into the library | Saved on the phone, then synced both ways |
| **Gets in with** | – | Your Tailscale account, plus an access code if you set one | A QR code, scanned once |

### Other computers

1. Install [Tailscale](https://tailscale.com/download) on both computers and sign in to the same account.
2. On the computer that has your library, start Lecta like this:

   ```bash
   python -m kejian serve --host tailscale
   ```

   It prints the address to open, for example `http://100.101.102.103:8770`. You can also find this computer's `100.x.x.x` address in the Tailscale menu.
3. On the other computer, open that address in a browser.

The library computer has to stay on, with Lecta running. The first time, Windows may ask whether Python may use the network. Allow it.

### Your phone

Install it once, then use it anywhere, even with the computer off.

<p align="center">
  <img src="docs/images/en-phone.png" alt="Five phone screens: today's tasks, a slide with its notes, a quiz, a paper and the page showing that everything is on this phone" width="100%">
</p>

1. Install [Tailscale](https://tailscale.com/download) (free) on the computer and on the phone, and sign in to the same account on both.
2. On the computer, click **Connect a phone** at the bottom of the sidebar. The **Install on phone** tab ticks off each step by itself. It suggests a neutral name for the computer before turning on the secure (HTTPS) address, because that name stays in public certificate records; your slides never do.
3. Scan the QR code with the iPhone camera, tap **Connect**, then in Safari tap Share → **Add to Home Screen**.
4. Open Lecta from the Home Screen and choose **Keep everything**. New decks are added on their own later.

<p align="center">
  <img src="docs/images/en-connect.png" alt="Connect a phone: a QR code and five steps that tick themselves off" width="80%">
</p>

From then on it opens from its icon, and what is on the phone shows at once. Whenever the computer is reachable, Lecta syncs in the background:

- Quiz answers, word reviews, new words and marks go to the computer; new decks and notes come to the phone. A page marked on both devices is merged.
- Questions you ask the AI while offline are saved and asked later.
- **Me** shows the last sync and anything still waiting. Don't remove the icon before that has synced, because the phone's copy goes with it.

To look up words offline, download `ecdict.csv` from the open [ECDICT](https://github.com/skywind3000/ECDICT) dictionary and run `python -m kejian dict path/to/ecdict.csv` once. It keeps the words used in your slides plus common ones.

**Just a quick look:** the **Quick look on Wi-Fi** tab works on the same Wi-Fi without Tailscale, as long as the computer is on. It can't work offline, because Safari only stores HTTPS pages.

The computer has to be on for anything you haven't downloaded, and for the AI to answer.

### Who can get in

- **Computers:** with `--host tailscale`, Lecta accepts connections from this computer and from Tailscale addresses (`100.64.0.0/10`) only. Someone on the same Wi-Fi, the LAN or the Internet is refused, and so are requests sent by other websites or under an unknown host name.
- **Phones:** the phone gets its own address and its own sign-in. Nothing is visible without pairing, a phone can't change the AI settings or connect other phones, and you can remove it in the dialog at any time.
- **Set an access code** for other computers in **Settings → Data → Remote access code** (only on the library computer), or with `python -m kejian config remote_pin <code>`. They then ask for it once (it is remembered for 30 days); this computer never does. After 5 wrong tries an address is locked out for 10 minutes.
- Even with a code, never open Lecta to a network you don't trust with `--host 0.0.0.0`.

## For AI assistants

Open Claude Code, Codex or another AI assistant in this folder. It reads [`AGENTS.md`](AGENTS.md) (Claude Code loads it through `CLAUDE.md`) and can then do the whole job, with no API key:

- "Set Lecta up and import everything in my Downloads/ECON101 folder into a new course."
- "Write the notes for Lecture 4, then make a 20-question quiz from Lectures 3–5."
- "Pick the words I should learn from Lecture 5 and add them to my word book."
- "Which questions do I keep getting wrong? Explain the concepts and quiz me again on them."
- "The final has essay questions. Write five from Lectures 3 and 4 with the points that earn marks."
- "My exam is on 1 January. Write me a 14-day sprint for Lectures 1–4."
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

Using a chatbot in the browser instead? **Settings → Language & AI → For AI assistants** copies the library overview or your word book, and each deck or quiz has **Copy for AI** in its ⋯ menu.

## Command line

```bash
python -m kejian                                        # start (same as: serve)
python -m kejian serve --port 8770 --no-browser
python -m kejian term add "2026/2027 Semester 1" --current   # semesters: list, assign, rename, delete
python -m kejian prompt section <paper-id> [--sec ids]        # explain a paper section by section, then save section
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
python -m kejian prompt quiz <deck-id>… --type essay --count 5   # essay questions with the points that earn marks
python -m kejian save quiz <deck-id>… --file reply.json
python -m kejian sprint save --file sprint.json         # an exam sprint written by an AI; also: sprint list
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
  _sprints/       exam sprints and what you have done in them
  _reading.json   where you stopped in each deck
  <deck-id>/
    deck.json     slide titles, text, speaker notes, course
    words.json    position of every word (the invisible text layer)
    notes.json    AI notes per slide; safe to edit by hand
    guide.json    the deck's overview and summary pages
    marks.json    your stars, page notes and highlights
    pages/ thumbs/
```

- **Everything stays on your computer.** By default the server listens on `127.0.0.1` only; `--host tailscale` also lets in your own Tailscale devices (see [All your devices, one private network](#all-your-devices-one-private-network)). **Connect a phone** opens a separate port that only phones you paired can use. Move the `library/` folder to move your data, or set `KEJIAN_LIBRARY` to keep it elsewhere.
- **What leaves your computer:** slide text (and slide images, if enabled) goes to the AI provider *you* choose when you generate notes or ask a follow-up question, and words you look up go to the dictionary (Youdao; in English mode also [Free Dictionary API](https://dictionaryapi.dev/)). Sentences typed into the floating dictionary go to Youdao's translator, or [MyMemory](https://mymemory.translated.net/) if that fails. To price your AI usage, Lecta also reads the providers’ public price pages and the European Central Bank’s exchange rates once a day; it sends no key and nothing about you, and you can turn this off on the Usage and cost page.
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
  paper_split.py    splits a paper into sections, paragraphs and page strips
  paper_flow.py     re-typesets a section so its lines fill the window
  paper_sections.py section explanations; answers → short notes
  printer.py     summary pages → PDF with the installed Edge / Chrome
  phone.py       phone: pairing, its own port, Tailscale HTTPS
  server.py      HTTP layer: security checks, access code, static files (ETag, gzip, Range)
  api.py         JSON API: one route table (@route), one function per endpoint
  progress.py    quiz answers, the single rule for right / wrong / unanswered, and the mistakes list
  essay.py       essay questions: format, prompt, export
  sprint.py      exam sprints and today's tasks
  search.py      search across slides, notes, questions, words and papers
  reading.py     reading position, shared by all devices
  trash.py       recycle bin: deleted decks, papers and quizzes are kept for 30 days
  backup.py      daily automatic backup of notes, marks, quizzes and words (zip, last 14 kept)
  library.py     library read/write
  userdata.py    courses, word book, review log, marks, quiz progress
  quiz.py        quizzes: PPT / JSON import, validation, export
  manifest.py    overview for AI, Markdown export, self-check
  dictionary.py  dictionary proxy (the browser can't call it directly because of CORS)
  web/           frontend: plain JavaScript ES modules, no build step
    app.css  quiz.css  motion.css   styles: everything, the quiz pages, animation
    app/main.js      loads every module in order: core → features → views → router
    app/shell.js     sidebar, top bar and the phone's tab bar
    app/core/        api(), ask() confirm box, undo toast, i18n, preferences, speech
    app/components/  pure helpers (Markdown / LaTeX text, question text, grading blanks, matching essay points), testable in node
    app/features/    dictionary, today, search, slide beside the question, essay area, AI tasks, Q&A, paper guide, marks
    app/views/       one module per page: home, reader, quiz, quizzes, sprint, papers, vocab, settings
examples/        the example deck
scripts/         script that builds the example deck
tests/           unit, API and browser smoke tests (Python); tests/js: frontend unit tests (node)
docs/            design notes; docs/images: README images
```

## Development

```bash
python -m unittest discover -s tests -v     # all tests share one temporary library (tests/_env.py)
node --test tests/js/*.test.mjs             # frontend unit tests
pip install playwright && python -m playwright install chromium   # optional: browser smoke tests
KEJIAN_DEBUG=1 python -m kejian serve --no-browser    # log requests
```

The backend is the Python standard library plus PyMuPDF; the frontend is plain JavaScript ES modules in `kejian/web/app/`. GitHub Actions runs both test suites on every push. Edit and reload, no build needed. AI coding agents should read [`AGENTS.md`](AGENTS.md) first.

**Versions.** Lecta uses [semantic versioning](https://semver.org/). [`CHANGELOG.md`](CHANGELOG.md) lists what changed, and every version is a [release](https://github.com/chenjinxian1/Lecta/releases). To update, run `git pull` and restart Lecta; `python -m kejian --version` shows what you have.

Issues and pull requests are welcome.

## Roadmap

- [ ] Export a deck with its notes as PDF
- [ ] Export the word book to Anki
- [ ] OCR for scanned PDFs
- [ ] More study languages

## License

[MIT](LICENSE) © Lecta contributors. Includes [KaTeX](https://katex.org) ([MIT](kejian/web/vendor/katex/LICENSE)).
