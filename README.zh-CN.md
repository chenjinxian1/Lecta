<p align="center">
  <img src="docs/images/banner.png" alt="Lecta 课读" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="README.ms.md">Bahasa Melayu</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Latest release" src="https://img.shields.io/github/v/release/chenjinxian1/Lecta?color=0e5d6f&label=release"></a>
  <img alt="Python 3.10+" src="https://img.shields.io/badge/python-3.10%2B-0e5d6f">
  <img alt="本地运行" src="https://img.shields.io/badge/%E6%9C%AC%E5%9C%B0-%E8%BF%90%E8%A1%8C-2e7d4f">
  <img alt="无需构建" src="https://img.shields.io/badge/%E5%89%8D%E7%AB%AF-%E6%97%A0%E9%9C%80%E6%9E%84%E5%BB%BA-847e72">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-f3d27a">
  <img alt="Remote access with Tailscale" src="https://img.shields.io/badge/remote%20access-Tailscale-242424?logo=tailscale&logoColor=white">
</p>

**Lecta 课读**把英文课件变成精读页面：左边看 PPT，右边看 AI 为这一页写的讲解，课件上每个单词点一下就能查。导入 `.pptx` / `.pdf` 之后，可以边读边查词、高亮批注、刷题，再用间隔复习把生词背下来。按课程整理，所有东西都在你自己的电脑上运行。

它是为用英语上课的中文学生做的，所以有两种学习语言：**中文**（中文讲解、中文释义）和 **English**（全英文讲解、英英释义），第一次打开时选，之后随时切换。

<p align="center">
  <img src="docs/images/zh-reader.png" alt="阅读页：左边课件，右边讲解，单词上弹出词典" width="100%">
</p>

**0.5.1 新增**：用量与费用页。每个 AI 模型用了多少 token、按官网最新价格花了多少钱、换个模型要多少，一页看完。详见[更新日志](CHANGELOG.md)。

## 目录

- [功能](#功能)
- [截图](#截图)
- [快速开始](#快速开始)
- [一门课，全部连在一起](#一门课全部连在一起)
- [讲解怎么生成](#讲解怎么生成)
- [追问 AI](#追问-ai)
- [学习语言](#学习语言)
- [单词本与背单词](#单词本与背单词)
- [题库](#题库)
- [考前冲刺](#考前冲刺)
- [批量管理与资源包](#批量管理与资源包)
- [读论文](#读论文)
- [多设备私有互联](#多设备私有互联)
- [给 AI 助手用](#给-ai-助手用)
- [命令行](#命令行)
- [数据、隐私与版权](#数据隐私与版权)
- [项目结构](#项目结构)
- [开发](#开发)
- [计划](#计划)
- [License](#license)

## 功能

| | |
|---|---|
| 📥 **导入课件** | 拖入 `.pptx` / `.ppt` / `.pdf` 即可。自动生成高清页面和缩略图，并记下每个单词的精确位置和演讲者备注。 |
| ✨ **逐页 AI 讲解** | 每页一张简短的讲解卡片，讲清这一页的要点是什么：一句话说出要点，2–5 条短要点；只有难懂的知识点才加一小段讲解和一个具体例子，不长篇大论。中英双语：讲解用中文，专业术语保留英文。可以逐页、按范围、整份，或者**整门课一键生成**，也能重新生成或手动编辑。 |
| 🗂️ **按课程计划排序** | 上传 course planner / 课程大纲（PDF、Word、Excel 或文本），AI 读懂每周主题，把课件按上课顺序排好、编号并起名（如“Lecture 3 · Elasticity”）。应用前先预览、可以手改，也能一键恢复原名。 |
| 🖨️ **总结导出 PDF** | 把一份课件的总结、整门课的总结，或者自己勾选的几份课件，导出成一个 A4 或 A3 的 PDF：可选横竖、字号松紧、彩色或黑白。选多份时自动加封面目录和 PDF 书签。 |
| 🎓 **学期** | 把课程拖进学期文件夹。可以设一个当前学期，其它学期自动收起。 |
| 💬 **追问 AI** | 看完讲解还有疑问？就这一页（或论文的某一页）向 AI 提问，或者选中一句话点「问 AI」，还能接着追问：追问是真正的对话，AI 记得你前面问过什么。问答留在讲解下面，有用的部分一键并入讲解。 |
| 🔑 **用你已有的 AI** | 不需要 API Key。可以用网页版 ChatGPT / Claude / Kimi（程序写好提示词，你把回复粘贴回来），也可以让 Claude Code、Codex 这类 AI 助手直接在项目文件夹里把活干完。 |
| 💰 **用量与费用** | 每个 AI 模型的花费、请求数、token 和缓存命中，能按天、用途、课件和计费项拆开看，每一笔都能看到算式。价格每天从各家官网更新。还能算出同样的用量换个模型要多少钱、设每月预算、导出 CSV。 |
| 🔗 **全部连在一起** | AI 讲解、题库、生词都挂在同一门课下。每道题都能跳回出自的那一页；单词本里的词会在课件上标出下划线，每个词还会列出同一门课里所有用到它的课件页和题目。 |
| 👆 **点词就查** | 在课件上单击一个词或划选一个短语，弹出释义、英式音标和英式真人发音。课件里定义过的术语，优先显示“本课释义”。透明文字层按单词逐个对齐，选区和原文严丝合缝。 |
| 🔎 **悬浮词典** | 每个页面角落都有一个小按钮（或按 `/`）。输入单词，给出英式音标、发音、释义和两条例句；输入句子则整句翻译，中英双向都行。点 ☆ 存进单词本。按钮可以拖到左右两边；不需要时在 设置 → 阅读 里关掉。 |
| 🖍️ **标注** | 标 ★ 重点页、写页面笔记（自动保存）、四色高亮原文并加批注；缩略图上能看到哪些页有标注。 |
| ☀️ **今天** | 打开首页先看到现在该做什么：今天的冲刺任务、到期的单词、要重练的错题，还有上次在读的课件。 |
| 🔍 **全站搜索** | 按 Ctrl+K（手机上点放大镜），课件、讲解、题目、单词、冲刺概念和论文一起找。 |
| 📝 **题库** | 选择题和填空题练习。答完以后，这道题出自的那一页课件会出现在旁边，考点划了出来；每个选项为什么错，就写在选项下面。题目里的代码按代码显示。成绩页有各章正确率和要重做的题。还能**选几份课件，每份各出一套题**。 |
| ✍️ **大题** | 练期末的简答和论述。先自己写，再对照采分点：每一点都有可以直接写进答卷的英文句子、讲解和对应的课件页，还有一份参考答案。你写到的采分点会先替你勾上。 |
| ❌ **错题本** | 所有题库里做错的题放在一起，一轮最多 20 题，可以只练一门课。同一题做对两次就拿掉。 |
| 🎯 **考前冲刺** | 倒计时、每日任务，再加长题干的读题训练：概念族、信号词、找判据句、限时模拟。 |
| ☑️ **批量管理** | 一次选中多份课件和题库：移到别的课程、删除、生成讲解、每份出一套题，或者打包。 |
| 📦 **资源包** | 把一门课（课件、讲解、题库，可选带上你的标注）打包成一个 `.zip`。别人用 Lecta 把 zip 拖到首页，就能装好同样的一门课直接学。 |
| 📄 **读论文** | 独立的论文库，可以建文件夹收藏。论文按小节拆开：左边是这一节的原文，右边是这一节的讲解，一段对一段。提问框一直在眼前，回答会整理成一条补充，放到对应那段讲解的下面。划句翻译、高亮批注、贴便签也都有。 |
| 🖥️ **多设备私有互联** | 课件库只放在一台电脑上。其它电脑用浏览器打开，手机自己存一份，在哪里都能用，走的是你自己的 [Tailscale](https://tailscale.com/) 加密网络。做题记录、单词和标注每台设备都看得到，别人连不进来。 |
| 📱 **手机上的应用** | 把 Lecta 添加到 iPhone 主屏幕，课件全部存进手机。点图标全屏打开，电脑关着、没有网也能用；做的题、背的单词、加的生词和标注，连上电脑后自动同步。 |
| 📚 **单词本** | 收藏时自动记下出处（哪一页课件 / 哪道题）和原句。每天的学习计划（到期复习 + 定量新词）、每日目标、连续打卡和学习热力图。可以搜索、筛选、按难度排序、批量移动 / 重置 / 删除、导出 CSV。 |
| 🔁 **背单词（FSRS）** | 用 Anki 同款的 [FSRS](https://github.com/open-spaced-repetition/fsrs4anki) 算法排复习。三种练法：闪卡、拼写、四选一。每个评分按钮都显示下次什么时候再见。 |
| 🌏 **中文 / English** | 每个词同时存中文释义和英文释义，切换语言不用重查。 |
| 🤖 **AI 助手能直接用** | [`AGENTS.md`](AGENTS.md) 教会 Claude Code、Codex 等 AI 助手：安装启动、导入课件、写讲解、出题、整理单词本、找出你的薄弱点。 |
| 🌙 **阅读体验** | 方向键翻页、缩略图导航、可拖动分栏。所有设备共用一个阅读位置：手机上读到哪，电脑上接着读。 |
| ⚙️ **设置** | 浅色 / 深色 / 跟随系统、六种主题色、界面和讲解文字大小、减少动画、可收起的侧边栏、单词本默认值、学习语言和 AI 设置，还有快捷键一览。 |

## 截图

| | |
|---|---|
| <img src="docs/images/zh-home.png" alt="首页：今天的任务、接着读和课程文件夹"> <br> **今天**：现在该做什么，上次读到哪，下面是按学期放的课程。 | <img src="docs/images/zh-course.png" alt="课程页"> <br> **课程页**：一门课的统计、课件和题库。 |
| <img src="docs/images/zh-search.png" alt="搜一个词，同时找到概念、单词、课件页和题目"> <br> **搜索**：课件、讲解、题目、单词和论文，一个框就够。 | <img src="docs/images/zh-sprint.png" alt="考前冲刺：倒计时、日期条和今天的任务"> <br> **考前冲刺**：倒计时，还有每天要做的事。 |
| <img src="docs/images/zh-quiz.png" alt="答错的题：选项下面写着理由，右边是出处课件页"> <br> **做题**：选项为什么错，写在选项下面，出处课件就在旁边。 | <img src="docs/images/zh-essay.png" alt="大题：自己写的答案对照四条采分点，右边是出处课件页"> <br> **大题**：自己写的答案对照采分点。 |
| <img src="docs/images/zh-quiz-done.png" alt="成绩单"> <br> **成绩单**：各章正确率和错题回顾。 | <img src="docs/images/zh-words.png" alt="按课件分组的单词本"> <br> **单词本**：按课件分组，今天的任务、连续打卡和热力图。 |
| <img src="docs/images/zh-word.png" alt="单词详情"> <br> **单词详情**：所有原句和出处、复习记录，还能**复习这个词**。 | <img src="docs/images/zh-review.png" alt="闪卡复习"> <br> **背单词**：FSRS 安排复习，每个评分都显示下次间隔。 |
| <img src="docs/images/zh-review-choice.png" alt="选择题复习模式"> <br> **复习方式**：闪卡、拼写、选择、中→英。 | <img src="docs/images/zh-settings.png" alt="设置页"> <br> **设置**：主题、主题色、文字大小、侧边栏、单词本和 AI。 |
| <img src="docs/images/zh-marks.png" alt="我的标注"> <br> **我的标注**：重点页、页笔记、带批注的高亮。 | <img src="docs/images/zh-dark.png" alt="深色模式"> <br> **深色模式**：同一页，晚上看不刺眼。 |
| <img src="docs/images/zh-usage.png" alt="用量与费用：几个总数、本月预算、按模型分色的每日柱状图和明细表"> <br> **用量与费用**：每个 AI 模型每天用了多少、花了多少。 | <img src="docs/images/zh-usage-models.png" alt="同样的 token 按其他模型的单价计算"> <br> **换个模型**：同样的用量，按每个模型的官网价各要多少。 |
| <img src="docs/images/en-reader.png" alt="English 模式"> <br> **English 模式**：英文讲解、英英释义。 | <img src="docs/images/language.png" alt="选择语言"> <br> **第一次打开**：选择学习语言。 |

截图里都是原创的演示课程，不含任何真实课件。

## 快速开始

需要 **Python 3.10 或更高版本**。

```bash
git clone https://github.com/chenjinxian1/Lecta.git
cd Lecta
```

### 方式一：让 AI 帮你装好

如果你用 [Claude Code](https://claude.com/claude-code)、Codex 或其它能运行命令的 AI 助手，在一个空文件夹里打开它，粘贴：

```text
克隆 https://github.com/chenjinxian1/Lecta.git，先读它的 AGENTS.md，然后帮我装好并启动 Lecta。
我的学习语言是中文。新建一门课“微观经济学”（ECON101），把 <你的课件文件夹> 里的课件都导入进去。
然后为每一页写讲解，出 15 道选择题，再帮我整理这门课的生词。
```

AI 助手会自己装好依赖、导入课件，并亲自完成讲解、出题和生词，不需要 API Key。它说好了之后，打开 <http://127.0.0.1:8770> 即可。

只有网页版 ChatGPT / Claude？对它说：*“读一下 https://github.com/chenjinxian1/Lecta/blob/main/llms.txt ，一步步教我在电脑上装好 Lecta。”*

### 方式二：自己安装

**Windows**：双击 `启动.bat`。第一次会自动安装依赖，然后浏览器打开 <http://127.0.0.1:8770>。

**macOS / Linux**：运行 `./start.sh`，或者手动：

```bash
pip install -r requirements.txt
python -m kejian            # 启动并自动打开浏览器
```

> Python 包名是 `kejian`（项目最初的名字），所有命令都是 `python -m kejian`。

课件库里自带一份讲解齐全的**示例课件**（Supply and Demand），打开就能试着点词。

### 导入 PPT 需要什么？

PDF 可以直接导入。`.ppt` / `.pptx` 要先转成 PDF，程序会自动调用：

- **Windows**：已安装的 Microsoft PowerPoint（不会关闭你正在打开的演示文稿）
- **其它系统**：[LibreOffice](https://www.libreoffice.org/)

两者都没有的话，在 PowerPoint / Keynote 里“导出为 PDF”再导入即可（PDF 不带演讲者备注）。

## 一门课，全部连在一起

```
 课件 ──► 每页 AI 讲解 ──► 关键术语 ─────────────────┐
   │                                                  ▼
   └──► AI 出题（每道题能跳回原页） ──► 单词本 ──► 间隔复习
                                                      │
          单词本里的词会在课件上标出下划线 ◄──────────┘
```

| 环节 | 在哪里 | 怎么连起来 |
|---|---|---|
| **排序** | 课程页“⋯”菜单 → **按课程计划排序** | 按课程计划给课件编号、起名，按上课顺序排列 |
| **讲解** | 阅读页 → **AI 讲解**，或课程页“⋯”菜单 → **一键生成讲解** | 每页一张卡片，带关键术语 |
| **出题** | 课程页 → **AI 出题**，或课件“⋯”菜单 → **AI 出题** | 可以从一份或几份课件出题；每道题记着章节和页码，答完后那一页课件就在旁边 |
| **生词** | 课件“⋯”菜单，或阅读页 **生词** 栏 → **AI 挑生词** / **收集讲解里的术语** | 术语和难词，带中文释义、英文释义、页码和原句 |
| **复习** | 单词本 → **复习** | 每张卡片都有出处；单词本还会列出这个词在同一门课里出现的其它页和题 |

每一步 AI 工作都有三种做法，有哪个用哪个：

- **网页版 AI**（ChatGPT、Claude、Kimi…）：向导帮你复制提示词，你把回复粘贴回来。
- **在项目文件夹里的 AI 助手**（Claude Code、Codex…）：它运行 `python -m kejian prompt …` 拿到提示词，自己写好 JSON，再用 `python -m kejian save …` 存进来。详见 [AGENTS.md](AGENTS.md)。
- **一键生成**：AI 设置里选了 **Claude Code** 的话，这些向导里会多一个“自动生成”按钮，用的是你的 Claude 订阅。

## 讲解怎么生成

打开 **设置 → 语言与 AI**（阅读页里点齿轮也行），四种方式任选：

| 方式 | 需要什么 | 适合 |
|---|---|---|
| **网页版 AI**（默认） | 任意网页版 AI 账号：ChatGPT、Claude、Kimi、DeepSeek、豆包、通义… | 大多数人，没有 API Key |
| **Claude Code** | 本机装好并登录 [Claude Code](https://claude.com/claude-code)（Claude Pro / Max 订阅） | 想全自动、又不想单独付 API 费用 |
| **API Key** | 各家的 API Key | 批量生成、最快 |
| **离线提纲** | 什么都不要 | 先有个提纲，以后再用 AI 重写 |

### 网页版 AI：每组三步

在阅读页点 **AI 讲解**，向导会把课件按每组 8 页（可调）分好：

1. **复制提示词**：里面已经有写作要求、整份课件目录、这一组每页的文字和演讲者备注，以及输出格式。勾选“我会把课件 PDF 一起上传给 AI”，再把 PDF 拖进对话框，图表页会讲得更准。
2. **在 AI 网页里粘贴发送**：第一组新开对话，后面几组在同一个对话里接着发。回复中途停了就说“继续”。
3. **把完整回复粘贴回来**：程序实时显示认出了哪几页、缺哪几页，保存后自动跳到下一组。回复被截断、几段回复拼在一起、页码写法不同都能识别。

### Claude Code：用订阅自动生成

先在终端运行一次 `claude`，用你的 Claude 账号登录。然后在 AI 设置里选 **Claude Code**，点“测试连接”。之后点 **AI 讲解** 就会在后台批量生成（同时 2 页）。程序只调用你本机的 `claude -p`，只开放只读的 Read 工具来看幻灯片图片，不会读取或保存你的登录凭据。

### 整门课一键生成

在课程页的“⋯”菜单里点 **一键生成讲解**，会按课程顺序一份一份地为这门课的所有课件生成讲解。默认只补没有讲解的页；勾选“也重写”可以把旧讲解换成新版更精炼的格式。进度显示在课程标题下面，随时可以停止。只想给其中几份生成？在课程页点「批量管理」选中它们，再点「生成讲解」。需要 Claude Code 或 API Key；用 API Key 时每页调用一次，按你的账户计费。

### 导读页与总结页

在第 1 页按 ←（或点缩略图条最前面的「导读」），先看整份课件的导读：这份课件讲什么、分几个板块（可点页码跳转）、每个板块讲什么、包含哪些概念、是做什么用的。在最后一页按 →，是一页知识点速查表：按板块分组列出知识点，用不同颜色标出专业术语、重点、考试常考和容易出错的地方（顶部有颜色图例），再加易混对比表和考点清单（必考 / 常考）。专业名词、定义和考点用英文写并附中文翻译，其余用中文。总结最后可以选择「做题」或「读下一份课件」。

| | |
|---|---|
| <img src="docs/images/zh-overview.png" alt="导读页：课件讲什么、板块一览和每个板块的卡片"> <br> **导读**：这份课件讲什么、分几个板块、每个板块讲什么。 | <img src="docs/images/zh-summary.png" alt="总结页：颜色图例、TL;DR 和用颜色标注的知识点"> <br> **总结**：一页速查表，术语、重点、考点和易错点各用一种颜色。 |

还没有导读的课件，页面上有「用 AI 生成导读和总结」：Claude Code / API Key 在后台自动写；网页版模式复制提示词、粘贴回复即可。最好先写好每页讲解，提示词用的就是这些讲解。

**打印出来。** 在总结页点「导出 PDF」，或者用课程的 ⋯ 菜单。勾选课件，选 A4 或 A3 和版式，得到一个 PDF。

<p align="center">
  <img src="docs/images/zh-export.png" alt="导出总结 PDF：勾选课件，选纸张、方向、字号和颜色" width="80%">
</p>

### 按课程计划排序、编号、起名

课件文件名常常是 `slides_final(2).pdf` 这种。在课程页的“⋯”菜单里点 **按课程计划排序**，上传课程计划（PDF、`.docx`、`.xlsx`、文本，或直接粘贴），AI 会判断每份课件对应第几周、第几讲。你会先看到一张新编号、新名字和周次的表，可以改，点 **应用** 才会生效。之后课件按这个顺序显示，封面上有编号。**恢复原名和顺序** 可以撤销。

### API Key（可选）

大多数人用不到。如果你有 Key，也支持 Claude（Anthropic SDK）、OpenAI，以及 DeepSeek、通义千问、Kimi、本地 Ollama 等 OpenAI 兼容接口。Key 只保存在本机的 `config.local.json`（已加入 `.gitignore`）。

## 追问 AI

每页讲解的下面都有一个「追问」框。论文的提问框固定在讲解的底部，问的就是你正在读的这一节。

- **就这一页提问**：直接输入问题，或点推荐的问题（“举一个具体的例子”“这一页考试可能怎么考？”）。AI 会看到这页的原文、演讲者备注和已经写好的讲解，回答的是*这一页*的内容。
- **就一句话提问**：在课件或论文上选中一段文字，点「问 AI」，这段话会作为引用放进提问框；不写问题直接发送，就是让 AI 解释这段。
- **接着追问**：提问框默认接着这一页最近的那段对话，按聊天气泡显示。AI 会带着你前面的问答，所以直接问“为什么？”“再举个例子”就行。点「新对话」重新开始（AI 仍知道你之前在这页问过什么，不会重复讲）。较早的对话自动折叠。
- **并入讲解**：每个回答下面有「并入讲解」，整个回答原样放进讲解，表格、公式、示意图和代码都在。窗口里看到的就是并入后的样子：不要的块点一下去掉，铅笔可以改字（表格按格子改），也能加一段自己的话，再选放在哪里。并进去的内容随时可以改、移走，重新生成讲解也不会丢。论文里不用手动并：回答会自动压缩成一条补充，放在对应段落的讲解下面，完整对话点一下就能展开。
- **边写边看**：回答一边写一边显示，随时可以停。写完后下面有推荐的问题，也可以重新回答或复制。
- **示意图**：可以直接说“画张图”，AI 觉得需要时也会自己画：流程图、结构图、曲线、时间线都直接显示在回答里，能放大，也能存成 PNG。
- **自己查资料**：用 API Key 时，AI 可以先搜同一门课的课件、翻看其他页再回答。回答里的页码可以点。
- **三种 AI 模式都能用**：Claude Code 或 API Key 会直接回答；用网页版 AI 时，点「问」会复制带上下文的提问，粘贴回答回来即可。
- 论文里，方法详解每一节的标题旁会显示「追问 N」，解读顶部的目录也有「追问」入口。

| | |
|---|---|
| <img src="docs/images/zh-ask.png" alt="讲解下面带示意图的回答，和推荐接着问的问题"> <br> **追问**：回答里可以有示意图；接着问时 AI 记得前面聊过什么。 | <img src="docs/images/zh-merge.png" alt="把回答并入讲解，带预览"> <br> **并入讲解**：挑要留下的块；表格和图原样保留。 |

追问之后还有用：`export` 导出时会带上问答，生成新题库时会多出几道考你问过的地方的题。

## 学习语言

第一次打开时选择学习语言，之后用侧边栏底部的 **中 / English** 按钮随时切换。

| | 中文 | English |
|---|---|---|
| 界面 | 中文 | 英文 |
| AI 讲解 | 中文，保留英文术语 | 全英文 |
| 查词 | 中文释义（有道词典） | 英英释义 |
| 单词本、闪卡 | 中文释义 | 英文释义 |
| 题库 | 可开“中文对照”，中英解析 | 只显示英文 |

单词本里每个词同时存中文释义（`m`）和英文释义（`d`），切换语言不用重查。如果某份课件的讲解是另一种语言，阅读页会提示你一键重新生成。

## 单词本与背单词

- **边读边收藏**：在查词弹窗里点 ☆，或在题目的关键术语旁点 ☆。程序记下课程、出处（课件页或题号）和原句。
- **单词本页面**：单词按课件分组（也可以按课程、掌握程度、首字母、加入时间），每组可以折叠，用紧凑列表或卡片显示。点任意一个词打开详情：释义、所有原句和出处、复习记录，还能**复习这个词**；每组也有**复习这组**。可以搜索，按课程或熟练度筛选，编辑释义和标签，导出 CSV。缺释义的词可以用“补全中文释义”（English 模式下是补全英文释义）一次补齐。
- **今天**：页面顶部是今天的计划：到期要复习的词 + 今天还能学的新词（默认每天 15 个，可以就地改），旁边是每日目标进度、连续打卡天数和近 18 周的热力图。
- **背单词**：三种练法：**闪卡**（空格翻面）、**拼写**（看释义拼单词，拼错或看了提示会建议“模糊”或“忘了”）、**选择**（四个释义里选一个）。然后按 1–4 打分（忘了 / 模糊 / 认识 / 太简单），回车直接用建议的分数。
- **排期**：用 [FSRS](https://github.com/open-spaced-repetition/free-spaced-repetition-scheduler) 算法，目标记住率 90%：新词先走 1、6、10 分钟几个短步骤，之后按你对每个词的掌握程度拉长间隔。每个按钮上都写着下次间隔。旧版本收藏的词保留原来的进度。
- **批量**：列表里点「批量管理」，可以把词移到别的课程、重置进度或删除。

## 题库

题库挂在课程下，有三种来源：

- **AI 出题**：选一份或几份课件、题型（选择题或大题）、题数，可以写个侧重点（“计算题”“容易混淆的概念”）。用网页版向导、AI 助手，或者 Claude Code 一键生成（见[一门课，全部连在一起](#一门课全部连在一起)）。
- **从 PPT**：一页一道题，演讲者备注里写 `Answer: B`。
- **从 JSON**：格式见 [`AI_GUIDE.md`](AI_GUIDE.md)。

```bash
python -m kejian quiz 题库.json --course econ101 --check   # 只校验
python -m kejian quiz 题库.json --course econ101
```

**答完以后**，这道题出自的那一页课件会出现在旁边，考点划了出来，下面是这一页的讲解。每个选项为什么错，就写在那个选项下面。题目和“下一题”按钮都留在原位。

**填空题。** 直接输入答案，按回车到下一空。大小写、空格、连字符和单复数不影响判分；意思一样但写法不同时，可以点“算对”。填空题用 JSON 写，也可以让项目文件夹里的 AI 助手帮你出。

<p align="center">
  <img src="docs/images/zh-quiz-fill.png" alt="提交后的填空题：三个空对了，一个空标出正确答案，下面是分段的解析" width="100%">
</p>

**大题。** 期末考常有简答、论述和情景分析。Lecta 不假装能给你判分，而是让你这样练：

1. 先写一段，或者只列关键词。没有思路就点提示，先给答题结构，再给采分点。
2. 对照采分点。每一点都有考试时可以直接写的英文句子、中文讲解和对应的课件页。你的答案里提到的，会先替你勾上，勾得不对可以改。
3. 看参考答案，然后自己说会了没有。还要再练的进错题本，下次会告诉你上回漏了哪几点。

<p align="center">
  <img src="docs/images/zh-essay.png" alt="对照后的大题：自己写的答案里标出了关键说法，下面是四条采分点和页码，右边是出处课件页" width="100%">
</p>

**错题本。** 所有题库里做错的题都在这里，一轮最多 20 题，可以只练一门课。同一题做对两次就拿掉。

每道题可以带中文翻译、中英解析、关键术语和对应的课件页。做题记录保存在课件库里，下周再来，一套题里的“错题”“曾错”筛选照样有用。

**把题库发给同学。** 做题页右上角点「导出」（或在题库的“⋯”菜单里点“导出题库文件”），会得到一个 `.lecta-quiz.json` 文件。里面有题目、答案、中英解析、关键术语，以及每道题对应课件页的讲解，不含你的作答记录。同学在「题库 → 导入题库」里选这个文件就行：Lecta 会按标题或文件名对上他电脑里的同一份课件，自动放进那门课，并给他还没有讲解的页补上讲解（他自己写的不会被覆盖）。他还没导入那份课件也能照样做题，之后导入了会自动关联。命令行：`python -m kejian export <题库ID> --share --out 题库.lecta-quiz.json`，对方 `python -m kejian quiz 题库.lecta-quiz.json`。

## 考前冲刺

一场考试一份冲刺：倒计时、每天的几项任务，还有针对“题干太长读不完”的训练。

<p align="center">
  <img src="docs/images/zh-sprint.png" alt="考前冲刺页：离考试还有十天、日期条和今天的五项任务" width="100%">
</p>

- **概念族**：总是一起当选项出现的那几个概念，以及怎么区分它们。
- **信号词速配**：给一个短情景，选出它指向哪个概念。
- **长题干拆解**：先看问句，再点出决定答案的那一句，最后作答。做完会告诉你判据句是哪句、用了多少时间。
- **限时模拟**：同样的长题，按考试节奏做，没有提示。

今天的任务也显示在首页。改了考试日期，整份计划跟着平移。

冲刺由 AI 助手照着你的课件写。在这个文件夹里打开 Claude Code 或 Codex，对它说：“1 月 1 日考 ECON101，范围是第 1 到 4 讲，写一份 14 天的冲刺，每天一小时。”它会按 [`docs/design-sprint.md`](docs/design-sprint.md) 来写，再用 `python -m kejian sprint save --file sprint.json` 保存。

## 批量管理与资源包

**一次处理很多份。** 在课程页点「批量管理」，勾选课件和题库，也可以点「全选本课」。底部的操作栏可以：移到别的课程、删除、生成讲解、**每份出一套题**、打包。按 Esc 退出。

**每份课件各出一套题。** 在操作栏里点，或者在 AI 出题窗口里点「选中的课件不合成一套，而是每份各出一套题」：选题数，可以写侧重点。用 Claude Code 或 API Key 时在后台一份接一份地出（可以随时停）；用网页版 AI 时，Lecta 带你一份一份地复制、粘贴。每套题叫「课件名 · 自测」，自动放进课件所在的课程。

**资源包。** 在课程页的“⋯”菜单里点「打包整门课」，或者把选中的内容打包。可以选是否带上 PDF 原件、你的标注和高亮、你的追问。得到一个 `.zip`，里面有课件（页面、讲解、术语）、题库和课程计划。对方在首页点「添加 → 导入资源包」（或者直接把 zip 拖进来），整门课就装好了。已经有的课件会跳过，ID 冲突会自动改名，题库会自动关联到课件。导入时只读取 Lecta 自己的文件，并且有大小限制。

| | |
|---|---|
| <img src="docs/images/zh-bulk.png" alt="勾选三份课件和底部的批量操作栏"> <br> **批量管理**：移动、生成讲解、每份出一套题、打包、删除。 | <img src="docs/images/zh-pack.png" alt="打包成资源包"> <br> **资源包**：课件、讲解、题库打成一个 .zip。 |

```bash
python -m kejian pack econ101 --out econ101.zip       # --decks a,b --quizzes q1 --marks --pdf --no-qa
python -m kejian unpack econ101.zip --course econ101
```

资源包里有课件内容，只在课件版权允许的范围内分享。

## 读论文

顶部的「论文」是单独的论文库，和课程分开。

<p align="center">
  <img src="docs/images/zh-paper.png" alt="左边是论文的一节原文，右边是这一节的讲解，有公式、例子和对比表" width="100%">
</p>

- **导入**：拖入 PDF，或者粘贴 arXiv 编号 / 链接 / PDF 链接（`2504.15278`、`https://arxiv.org/abs/2504.15278`）。Lecta 会读出标题、作者和摘要，并把每张带编号的图和表裁出来。
- **收藏**：建文件夹，把论文拖进去；每篇论文都可以写备注（为什么收藏、读到哪了）。
- **阅读**：左边连续滚动看论文。点单词查词典；划一句话马上看到翻译，还可以高亮、批注，或者让 AI 结合上下文解释。按 **N**（或点「便签」）可以在页面任意位置贴便签。所有批注和便签都汇总在「我的批注」里。
- **分段精读**：论文按小节拆开。左边只显示正在读的这一节原文（随时可以切回整页），右边是讲解。鼠标移到讲解上，左边对应的段落会标出来。
- **讲解分三档**：*速读*每一点只看一句结论；*精读*加上细讲；*深读*再展开背后的问题：为什么这样做、换掉会怎样、证据站不站得住。公式用 KaTeX 排版，就放在用到它的那句话后面，并写明它在说什么、每个符号是什么。每节最后有批判阅读和自测。
- **原文重新排版**：铺满窗口，不再是 PDF 里那一窄栏；**A−** / **A+** 调字号，图表可以点开全屏看。
- **回答就地补充**：在底部的提问框里问这一节、某一段或选中的一句话，回答会整理成一条补充，放在对应那段讲解的下面。
- **全文概览**：研究问题、解决思路、整体框架、框架图逐块解读、实验结论、局限和思考题。
- 两部分都可以用网页版 AI（复制提示词、粘贴回复）、Claude Code / API 一键生成，或者让 AI 助手在这个文件夹里用 `prompt section` / `save section`、`prompt paper` / `save paper` 完成。

```bash
python -m kejian paper add https://arxiv.org/abs/2504.15278 --folder "3D 重建"
python -m kejian prompt paper <论文ID> --out 提示词.md     # 写作要求、图表清单和论文全文
python -m kejian save paper <论文ID> --file 回复.md
```

## 多设备私有互联

<p>
  <a href="https://tailscale.com/"><img alt="Tailscale" src="https://img.shields.io/badge/Tailscale-private%20network-242424?logo=tailscale&logoColor=white"></a>
</p>

课件库只放在一台电脑上。你的其它电脑和手机，不管在宿舍、图书馆还是地铁上，都通过 [Tailscale](https://tailscale.com/) 连到它。Tailscale 是免费的私有网络，只把你自己的设备连在一起。Lecta 没有账号，也没有自己的服务器：不用注册，课件库也不会上传到别处。

<p align="center">
  <img src="docs/images/remote-zh.svg" alt="你的电脑运行 Lecta，保存唯一一份课件库；另一台电脑用浏览器实时打开；手机自己存一份，没网也能用，双向同步。所有连接都在你的 Tailscale 加密私有网络里，其他人打不开" width="100%">
</p>

| | 你的电脑 | 其它电脑 | 手机 |
|---|---|---|---|
| **需要什么** | Lecta 和课件库 | Tailscale 和浏览器 | Tailscale 和主屏幕上的 Lecta 图标 |
| **放课件库的电脑关着时** | – | 不能用，它是实时打开课件库 | 能用，存进手机的内容都在 |
| **你的修改** | 存在课件库里 | 直接存进课件库 | 先存在手机里，再双向同步 |
| **凭什么进来** | – | 你的 Tailscale 账号；设了口令还要输口令 | 扫一次二维码 |

### 其它电脑

1. 两台电脑都安装 [Tailscale](https://tailscale.com/download)，用**同一个账号**登录。
2. 在放课件库的电脑上，这样启动 Lecta：

   ```bash
   python -m kejian serve --host tailscale
   ```

   它会打印要打开的地址，例如 `http://100.101.102.103:8770`。也可以在 Tailscale 托盘菜单里看到这台电脑的 `100.x.x.x` 地址。
3. 在另一台电脑的浏览器里打开这个地址。

放课件库的电脑要开着机，Lecta 要在运行。第一次启动时 Windows 可能询问是否允许 Python 访问网络，点「允许」。

### 手机

装一次，以后随时用，电脑关着也行。

<p align="center">
  <img src="docs/images/zh-phone.png" alt="五个手机界面：今天的任务、课件和讲解、做题、论文，以及显示全部内容已存进手机的页面" width="100%">
</p>

1. 电脑和手机都装 [Tailscale](https://tailscale.com/download)（免费），登录同一个账号。
2. 在电脑上点侧边栏底部的「连接手机」，「装到手机上」这一页会自己给每一步打勾。打开安全地址（HTTPS）之前会建议给电脑换个中性的名字，因为这个名字会永久留在公开的证书记录里；课件内容不会。
3. 用 iPhone 相机扫二维码，点「连接」，再在 Safari 里点「分享」→「添加到主屏幕」。
4. 从主屏幕打开 Lecta，选「全部放到手机」。以后新加的课件会自动补上。

<p align="center">
  <img src="docs/images/zh-connect.png" alt="连接手机：二维码和会自己打勾的五个步骤" width="80%">
</p>

之后点图标就能打开，先显示手机里存的内容；连得上电脑时在后台同步：

- 做的题、背的单词、加的生词和标注传到电脑，新课件和新讲解传到手机。两边标注过同一页，会合并。
- 没网时问 AI 的问题先记着，连上后自动提问。
- 「我的」里能看到上次同步的时间和还没同步的修改。同步之前别删图标，手机里的内容会跟着一起删掉。

想在没网时查词：从开源词典 [ECDICT](https://github.com/skywind3000/ECDICT) 下载 `ecdict.csv`，运行一次 `python -m kejian dict 路径/ecdict.csv`。只收课件里出现过的词和常用词。

**只想临时看一下**：选「同一 Wi-Fi 临时看」，不用 Tailscale，电脑要开着。这种方式不能离线，因为 Safari 只允许 HTTPS 的网页存在手机里。

没下载过的内容和 AI 的回答，需要电脑开着。

### 谁能连进来

- **电脑**：用 `--host tailscale` 启动时，Lecta 只接受本机和 Tailscale 地址（`100.64.0.0/10`）的连接。同一 Wi-Fi、局域网或公网上的其他人连不进来；其它网站发来的请求、用陌生域名访问的请求也会被拒绝。
- **手机**：手机有单独的地址和登录，没配对的设备什么都看不到。手机不能改 AI 设置，也不能再连别的手机；在电脑上随时可以移除。
- **给其它电脑设一个访问口令**：在放课件库的电脑上打开「设置 → 数据 → 远程访问口令」，或运行 `python -m kejian config remote_pin <口令>`。之后它们第一次打开要输入口令（记住 30 天），本机永远不用。同一地址连续输错 5 次会被锁 10 分钟。
- 即使设了口令，也不要用 `--host 0.0.0.0` 把它开放到不信任的网络上。

## 给 AI 助手用

用 Claude Code、Codex 等 AI 助手打开这个文件夹。它会读 [`AGENTS.md`](AGENTS.md)（Claude Code 通过 `CLAUDE.md` 自动读取），然后整套流程都能自己完成，不需要 API Key：

- “帮我装好 Lecta，把 Downloads/ECON101 文件夹里的课件都导入到一门新课里。”
- “给第 4 讲写讲解，再从第 3–5 讲出 20 道选择题。”
- “从第 5 讲挑出我该背的词，加进单词本。”
- “我老是错哪些题？把背后的概念讲一遍，再针对这些出几道题考我。”
- “期末有大题。从第 3、4 讲出五道，写清楚采分点。”
- “1 月 1 日考试。给第 1 到 4 讲写一份 14 天的冲刺。”

它用到的命令：

```bash
python -m kejian prompt notes|quiz|words <课件ID>…   # 写作要求 + 课件原文 + JSON 格式
python -m kejian save   notes|quiz|words <课件ID>… --file 回复.json
python -m kejian vocab  collect|add|where|list
python -m kejian export <课件ID|题库ID|vocab>        # 原文、讲解、标注、作答、生词记录
python -m kejian prompt ask <课件或论文ID> --page 5 --q "..."   # 替你回答追问，再 save ask … --file 回答.md
python -m kejian manifest                            # 整个课件库（JSON）
```

[`llms.txt`](llms.txt) 是给网页版 AI 读仓库用的简介；[`AI_GUIDE.md`](AI_GUIDE.md) 写清了每种文件格式。

用网页版 AI？在 **设置 → 语言与 AI → 给 AI 助手用** 里可以复制课件库总览或单词本；单份课件、题库在“⋯”菜单里点 **复制给 AI**。

## 命令行

```bash
python -m kejian                                        # 启动（等同于 serve）
python -m kejian serve --port 8770 --no-browser
python -m kejian term add "2026/2027 学期一" --current        # 学期：list、assign、rename、delete
python -m kejian prompt section <论文ID> [--sec 小节]          # 论文分段讲解，再 save section
python -m kejian serve --host tailscale                # 让自己的其它电脑通过 Tailscale 访问
python -m kejian import 第三讲.pptx --title "第三讲" --course econ101
python -m kejian list                                   # 课程 → 课件 / 题库
python -m kejian course add "微观经济学" --code ECON101
python -m kejian course assign econ101 <课件或题库ID>
python -m kejian generate <课件ID> --pages 1-10         # 只生成缺讲解的页
python -m kejian generate <课件ID> --pages all --overwrite
python -m kejian course generate econ101                # 整门课一键生成讲解
python -m kejian course planner econ101 课程计划.pdf      # 上传课程计划，然后：
python -m kejian prompt planner econ101                 # 给任意 AI 的提示词；save planner econ101 --file 回复.json
python -m kejian quiz 题库.json --course econ101
python -m kejian pack econ101 --out econ101.zip         # 打包资源包；unpack econ101.zip --course econ101 导入
python -m kejian prompt quiz <课件ID>… --count 15      # 给任意 AI 的提示词；还有 notes、words
python -m kejian prompt quiz <课件ID>… --type essay --count 5   # 出大题，带采分点
python -m kejian save quiz <课件ID>… --file 回复.json
python -m kejian sprint save --file sprint.json         # 保存 AI 写好的考前冲刺；还有 sprint list
python -m kejian vocab collect <课件ID|题库ID>          # 关键术语 → 单词本，不用 AI
python -m kejian vocab where "elasticity" --course econ101
python -m kejian export <课件ID|题库ID|vocab> --out notes.md
python -m kejian prompt ask <课件或论文ID> --page 5 --q "为什么？"   # 追问；save ask … --file 回答.md 保存回答
python -m kejian manifest
python -m kejian paper add <PDF|arXiv编号|链接> --folder 文件夹   # 还有 list、folders、move、note、figures
python -m kejian config language zh                     # 学习语言：zh 或 en
python -m kejian doctor                                 # 检查 Python、依赖、PPT 转换
python -m kejian check                                  # 自检课件库
```

## 数据、隐私与版权

```
library/
  _courses.json   课程
  _vocab.json     单词本（含复习进度）
  _quizzes/       题库
  _progress/      做题记录
  _sprints/       考前冲刺和完成情况
  _reading.json   每份课件读到哪了
  <课件ID>/
    deck.json     每页标题、正文、演讲者备注、所属课程
    words.json    每个单词的坐标（透明文字层）
    notes.json    每页讲解，可以直接手改
    guide.json    导读页和总结页
    marks.json    我的标注（重点页、笔记、高亮）
    pages/ thumbs/
```

- **数据都在你自己的电脑上**。程序默认只监听 `127.0.0.1`；用 `--host tailscale` 启动时，也允许你自己的 Tailscale 设备访问（见[多设备私有互联](#多设备私有互联)）。「连接手机」会另开一个端口，只有配对过的手机能用。换电脑时把 `library/` 整个拷走即可；用环境变量 `KEJIAN_LIBRARY` 可以把课件库放到别处。
- **哪些内容会发出去**：生成讲解或追问时，页面文字（开启时还有页面图片）会发给*你选择的* AI 服务商；查词时，所查的单词会发给词典（有道；English 模式还会用 [Free Dictionary API](https://dictionaryapi.dev/)）。在悬浮词典里输入的句子会发给有道翻译，失败时改用 [MyMemory](https://mymemory.translated.net/)。为了计算 AI 花费，Lecta 每天会读一次各家公开的价格页和欧洲央行的汇率，不带 Key，也不带你的任何信息，可以在“用量与费用”页关掉。
- **版权**：课件通常属于老师或出版社。请只导入你有权使用的材料，**不要把 `library/` 提交到公开仓库**（它已经在 `.gitignore` 里）。仓库自带的示例课件和所有截图都是原创演示内容。

## 项目结构

```
kejian/
  importer.py    PPTX/PDF → 页面图 + 单词坐标 + 备注（PowerPoint / LibreOffice + PyMuPDF）
  ai.py          讲解生成：Claude Code / Claude API / OpenAI 兼容 / 离线提纲
  studio.py      从课件出题、挑生词；把生词和课件页、题目关联起来
  manual.py      网页版模式：分组提示词、解析粘贴回来的回复
  jobs.py        后台任务（导入、批量生成、整门课一键生成、每份课件出一套题）与进度
  package.py     资源包：把课程打包成 .zip，安全地导入
  srs.py         单词本的 FSRS 间隔复习算法
  planner.py     课程计划：读文件，给课件排序、编号、起名
  paper_split.py    把论文拆成小节、段落和页面上的位置
  paper_flow.py     把一节重新排版，行宽跟着窗口走
  paper_sections.py 论文的分段讲解，追问 → 补充
  printer.py     总结页 → PDF（用本机的 Edge / Chrome）
  phone.py       手机：配对、单独的端口、Tailscale HTTPS
  server.py      HTTP 层：安全检查、访问口令、静态文件（ETag / gzip / Range）
  api.py         JSON API：一张路由表（@route），一个接口一个函数
  progress.py    做题记录、“对 / 错 / 没做”的唯一判定，以及错题本
  essay.py       大题：格式、提示词、导出
  sprint.py      考前冲刺和今天的任务
  search.py      全站搜索：课件、讲解、题目、单词、论文
  reading.py     阅读位置，各设备共用
  trash.py       回收站：删除的课件、论文、题库保留 30 天
  backup.py      每天自动备份讲解、标注、题库和单词本（zip，保留最近 14 份）
  library.py     课件库读写
  userdata.py    课程、单词本、复习记录、标注、做题进度
  quiz.py        题库：PPT / JSON 导入、校验、导出
  manifest.py    给 AI 的总览、Markdown 导出、自检
  dictionary.py  词典代理（浏览器直连会被跨域拦截）
  web/           前端（原生 JS 的 ES 模块，无需构建）
    app.css  quiz.css  motion.css   样式：全站、做题页、动效
    app/main.js      按顺序加载全部模块：core → features → views → router
    app/shell.js     侧边栏、顶栏和手机底部的标签栏
    app/core/        api()、ask() 确认框、撤销提示、语言、偏好、发音
    app/components/  纯函数（Markdown / LaTeX 文本、题目文字、填空判分、大题采分点匹配），可以在 node 里测试
    app/features/    查词、今天、搜索、题目旁的课件、大题作答区、AI 任务、追问、论文导读、标注
    app/views/       每个页面一个模块：首页、阅读器、做题、题库、冲刺、论文、单词本、设置
examples/        示例课件
scripts/         生成示例课件的脚本
tests/           单元、API 和浏览器冒烟测试（Python）；tests/js 是前端单元测试（node）
docs/            设计文档；docs/images 是 README 用图
```

## 开发

```bash
python -m unittest discover -s tests -v     # 所有测试共用一个临时课件库（tests/_env.py）
node --test tests/js/*.test.mjs             # 前端单元测试
pip install playwright && python -m playwright install chromium   # 可选：浏览器冒烟测试
KEJIAN_DEBUG=1 python -m kejian serve --no-browser    # 打印请求日志
```

后端是 Python 标准库 + PyMuPDF，前端是 `kejian/web/app/` 下的原生 JavaScript ES 模块，每次推送 GitHub Actions 都会跑两套测试，改完刷新即可，不用构建。AI 编程助手请先读 [`AGENTS.md`](AGENTS.md)。

**版本**：Lecta 使用[语义化版本](https://semver.org/lang/zh-CN/)。每一版改了什么写在 [`CHANGELOG.md`](CHANGELOG.md)，每一版都有对应的 [Release](https://github.com/chenjinxian1/Lecta/releases)。更新时运行 `git pull` 再重启 Lecta；`python -m kejian --version` 能看到当前版本。

欢迎提 Issue 和 PR。

## 计划

- [ ] 导出带讲解的 PDF
- [ ] 单词本导出到 Anki
- [ ] 扫描版 PDF 的 OCR
- [ ] 更多学习语言

## License

[MIT](LICENSE) © Lecta contributors。内含 [KaTeX](https://katex.org)（[MIT](kejian/web/vendor/katex/LICENSE)）。
