<p align="center">
  <img src="docs/images/banner.png" alt="Lecta — baca slaid kuliah dengan teliti" width="100%">
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <b>Bahasa Melayu</b>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Latest release" src="https://img.shields.io/github/v/release/chenjinxian1/Lecta?color=0e5d6f&label=release"></a>
  <img alt="Python 3.10+" src="https://img.shields.io/badge/python-3.10%2B-0e5d6f">
  <img alt="Berjalan secara lokal" src="https://img.shields.io/badge/berjalan-secara%20lokal-2e7d4f">
  <img alt="Tiada langkah build" src="https://img.shields.io/badge/frontend-tiada%20build-847e72">
  <img alt="Lesen: MIT" src="https://img.shields.io/badge/lesen-MIT-f3d27a">
  <img alt="Remote access with Tailscale" src="https://img.shields.io/badge/remote%20access-Tailscale-242424?logo=tailscale&logoColor=white">
</p>

> Terjemahan ini disediakan untuk kemudahan. Jika ada percanggahan, rujuk [README dalam bahasa Inggeris](README.md).

**Lecta** menukar slaid kuliah menjadi halaman belajar: slaid di sebelah kiri, nota AI untuk slaid itu di sebelah kanan, dan kamus di bawah setiap perkataan. Import fail `.pptx` atau `.pdf`, kemudian baca, cari makna perkataan, serlahkan teks, berlatih dengan kuiz dan ulang kaji perkataan dengan ulangan berjarak (*spaced repetition*). Semuanya disusun mengikut kursus dan berjalan sepenuhnya di komputer anda sendiri.

Lecta dibina untuk pelajar yang belajar dalam bahasa Inggeris sebagai bahasa kedua. Ia ada dua bahasa pembelajaran: **中文** (nota dan makna dalam bahasa Cina) atau **English** (nota dalam bahasa Inggeris sahaja dan definisi Inggeris–Inggeris).

> Antara muka Lecta kini tersedia dalam bahasa Cina dan Inggeris. Bahasa Melayu ada dalam [pelan](#pelan-pembangunan).

<p align="center">
  <img src="docs/images/en-reader.png" alt="Pembaca: slaid di kiri, nota AI di kanan, kamus di atas perkataan" width="100%">
</p>

**Baharu dalam 0.5.1:** halaman penggunaan dan kos. Lihat berapa token yang digunakan oleh setiap model AI, kosnya mengikut harga rasmi, dan kos jika menggunakan model lain. Lihat [log perubahan](CHANGELOG.md).

## Kandungan

- [Ciri-ciri](#ciri-ciri)
- [Tangkapan skrin](#tangkapan-skrin)
- [Mula pantas](#mula-pantas)
- [Satu kursus, semuanya berpaut](#satu-kursus-semuanya-berpaut)
- [Menjana nota](#menjana-nota)
- [Tanya soalan susulan](#tanya-soalan-susulan)
- [Bahasa pembelajaran](#bahasa-pembelajaran)
- [Buku perkataan dan ulang kaji](#buku-perkataan-dan-ulang-kaji)
- [Kuiz](#kuiz)
- [Pecutan peperiksaan](#pecutan-peperiksaan)
- [Tindakan pukal dan pakej sumber](#tindakan-pukal-dan-pakej-sumber)
- [Membaca kertas penyelidikan](#membaca-kertas-penyelidikan)
- [Semua peranti anda, satu rangkaian peribadi](#semua-peranti-anda-satu-rangkaian-peribadi)
- [Untuk pembantu AI](#untuk-pembantu-ai)
- [Baris arahan](#baris-arahan)
- [Data, privasi dan hak cipta](#data-privasi-dan-hak-cipta)
- [Struktur projek](#struktur-projek)
- [Pembangunan](#pembangunan)
- [Pelan pembangunan](#pelan-pembangunan)
- [Lesen](#lesen)

## Ciri-ciri

| | |
|---|---|
| 📥 **Import slaid** | Seret masuk `.pptx`, `.ppt` atau `.pdf`. Lecta memaparkan setiap halaman, membuat gambar kecil, dan merekod kedudukan tepat setiap perkataan serta nota penceramah. |
| ✨ **Nota AI bagi setiap slaid** | Setiap slaid mendapat kad ringkas yang menerangkan isi penting slaid itu: intinya dalam satu ayat dan 2–5 isi penting yang pendek. Hanya idea yang sukar mendapat penerangan pendek dan satu contoh konkrit. Tanpa ayat kosong. Jana satu halaman, satu julat, keseluruhan dek atau **seluruh kursus dengan satu klik**, jana semula, atau sunting sendiri. |
| 🗂️ **Susun ikut perancang kursus** | Muat naik perancang kursus atau silibus (PDF, Word, Excel atau teks). AI memadankan setiap dek dengan minggunya, lalu menomborkan dan menamakannya mengikut urutan pengajaran. Anda semak pratonton dahulu dan boleh memulihkan nama asal. |
| 🖨️ **Eksport ringkasan ke PDF** | Simpan halaman ringkasan satu dek, seluruh kursus, atau dek yang anda pilih sebagai satu PDF A4 atau A3. |
| 🎓 **Semester** | Seret kursus ke dalam folder semester. Tandakan satu sebagai semester semasa; yang lain dilipat. |
| 💬 **Tanya soalan susulan** | Masih keliru selepas membaca nota? Tanya AI tentang slaid atau halaman kertas itu, atau pilih satu ayat dan klik **Ask AI**, kemudian terus bertanya: soalan susulan ialah perbualan sebenar yang mengingati apa yang sudah anda tanya. Jawapan kekal di bawah nota, dan bahagian yang berguna boleh ditambah ke nota dengan satu klik. |
| 🔑 **Guna AI yang anda sudah ada** | Tidak perlu kunci API. Gunakan ChatGPT, Claude atau Kimi dalam pelayar (Lecta menulis prompt, anda tampal semula jawapannya), atau biar pembantu AI seperti Claude Code atau Codex membuat kerja itu terus dari folder ini. |
| 💰 **Penggunaan dan kos** | Lihat kos, permintaan, token dan penggunaan cache bagi setiap model AI, ikut hari, tujuan atau dek. Harga dibaca dari halaman rasmi dan dikemas kini setiap hari. Bandingkan kos token yang sama pada model lain, tetapkan bajet bulanan dan eksport ke CSV. |
| 🔗 **Semuanya berpaut** | Nota AI, kuiz dan perkataan semuanya berada di bawah kursus yang sama. Setiap soalan memaut kembali ke slaidnya. Perkataan dalam buku perkataan digariskan pada slaid, dan setiap satu menyenaraikan semua slaid dan soalan dalam kursus yang menggunakannya. |
| 👆 **Klik mana-mana perkataan** | Klik perkataan pada slaid, atau pilih frasa, untuk melihat maknanya, sebutan IPA British dan audio British. Istilah yang ditakrifkan dalam kursus itu sendiri dipaparkan dahulu. Lapisan teks halimunan dijajarkan perkataan demi perkataan, jadi pilihan anda tepat dengan teks asal. |
| 🔎 **Kamus terapung** | Butang kecil di sudut setiap halaman (atau tekan `/`). Taip perkataan untuk IPA British, audio, makna dan dua contoh ayat, atau taip ayat untuk menterjemahkannya, Inggeris↔Cina kedua-dua arah. Simpan perkataan ke buku perkataan dengan ☆. Seret butang ke kiri atau kanan; matikan di Tetapan → Membaca. |
| 🖍️ **Tanda** | Bintangkan halaman penting, tulis nota halaman (disimpan secara automatik), dan serlahkan teks dalam empat warna dengan komen. |
| ☀️ **Hari ini** | Laman utama dibuka dengan apa yang perlu dibuat sekarang: tugas peperiksaan hari ini, perkataan untuk diulang kaji, soalan yang salah, dan slaid yang sedang anda baca. |
| 🔍 **Cari semuanya** | Tekan Ctrl+K (atau kanta pembesar pada telefon) untuk mencari slaid, nota, soalan, perkataan, konsep peperiksaan dan kertas dalam satu kotak. |
| 📝 **Kuiz** | Latihan aneka pilihan dan isi tempat kosong. Selepas menjawab, slaid sumber muncul di sebelah soalan dengan kata kunci diserlahkan, dan sebab sesuatu pilihan salah ditulis di bawahnya. Kod dalam soalan dipaparkan sebagai kod. Halaman keputusan menunjukkan markah ikut bab dan soalan untuk diulang. **Satu kuiz bagi setiap dek** sekali gus. |
| ✍️ **Soalan esei** | Tulis jawapan anda, kemudian bandingkan dengan isi yang mendapat markah: setiap isi ada ayat yang boleh ditulis, penerangan dan slaidnya. Ada juga contoh jawapan, dan Lecta menandakan isi yang sudah anda sebut. |
| ❌ **Kesilapan** | Soalan yang salah daripada semua kuiz, sehingga 20 setiap pusingan, untuk semua kursus atau satu sahaja. Soalan dikeluarkan selepas dijawab betul dua kali. |
| 🎯 **Pecutan peperiksaan** | Kiraan detik, tugas harian dan latihan membaca soalan panjang: keluarga konsep, kata isyarat, mencari ayat penentu, dan ujian bermasa. |
| ☑️ **Tindakan pukal** | Pilih beberapa dek dan kuiz untuk dipindahkan ke kursus lain, dipadam, dijana nota, dibuat satu kuiz setiap satu, atau dibungkus. |
| 📦 **Pakej sumber** | Bungkus satu kursus (dek, nota, kuiz, dan tanda anda jika mahu) dalam satu `.zip`. Sesiapa yang ada Lecta hanya seret zip itu ke halaman utama dan mendapat kursus yang sama, sedia untuk belajar. |
| 📄 **Baca kertas penyelidikan** | Perpustakaan kertas yang berasingan, dengan folder. Kertas dibahagikan mengikut bahagiannya: teks asal di kiri, penerangan bahagian itu di kanan, perenggan demi perenggan. Kotak soalan sentiasa kelihatan; jawapan menjadi nota pendek di bawah perenggan yang berkaitan. Anda juga boleh menterjemah ayat, menyerlah, mengulas dan menampal nota. |
| 🖥️ **Semua peranti anda, satu rangkaian peribadi** | Simpan perpustakaan pada satu komputer. Komputer lain membukanya dalam pelayar dan telefon menyimpan salinannya sendiri, dari mana-mana sahaja, melalui rangkaian [Tailscale](https://tailscale.com/) anda yang disulitkan. Jawapan, perkataan dan tanda kelihatan pada setiap peranti, dan orang lain tidak boleh menyambung. |
| 📱 **Aplikasi pada telefon** | Tambah Lecta ke Home Screen iPhone dan simpan semua kursus pada telefon. Ia dibuka dari ikonnya walaupun komputer ditutup dan tiada internet; jawapan, perkataan dan tanda anda disegerakkan kemudian. |
| 📚 **Buku perkataan** | Setiap perkataan yang disimpan mengingati tempat anda menjumpainya: slaid atau soalan mana, dan ayatnya. Pelan harian (ulang kaji yang tiba + perkataan baharu), sasaran, rentetan hari dan peta haba. Cari, tapis, isih ikut kesukaran, pindah / set semula / padam secara pukal, eksport ke CSV. |
| 🔁 **Ulang kaji berjarak (FSRS)** | Dijadualkan oleh [FSRS](https://github.com/open-spaced-repetition/fsrs4anki), algoritma yang digunakan oleh Anki. Tiga cara berlatih: kad imbas, ejaan dan aneka pilihan. Setiap butang penilaian menunjukkan bila perkataan itu muncul semula. |
| 🌏 **中文 / English** | Pilih bahasa pembelajaran semasa pelancaran pertama dan tukar bila-bila masa. Setiap perkataan menyimpan makna Cina dan definisi Inggeris. |
| 🤖 **Pembantu AI boleh menguruskannya** | [`AGENTS.md`](AGENTS.md) mengajar Claude Code, Codex dan ejen lain untuk memasang Lecta, mengimport slaid, menulis nota, membuat kuiz, membina senarai perkataan dan mencari kelemahan anda. |
| 🌙 **Selesa dibaca** | Tukar halaman dengan kekunci anak panah, jalur gambar kecil, panel boleh diubah saiz, dan satu kedudukan bacaan untuk semua peranti: berhenti pada telefon, sambung pada komputer. |
| ⚙️ **Tetapan** | Tema cerah, gelap atau ikut sistem, enam warna aksen, saiz antara muka dan teks nota, kurangkan animasi, bar sisi boleh dilipat, tetapan buku perkataan, bahasa pembelajaran dan AI, serta senarai pintasan papan kekunci. |

## Tangkapan skrin

| | |
|---|---|
| <img src="docs/images/en-home.png" alt="Laman utama"> <br> **Hari ini.** Apa yang perlu dibuat, tempat anda berhenti membaca, dan kursus ikut semester. | <img src="docs/images/en-course.png" alt="Halaman kursus"> <br> **Halaman kursus.** Statistik, dek dan kuiz bagi satu kursus. |
| <img src="docs/images/en-search.png" alt="Hasil carian"> <br> **Carian.** Satu kotak untuk slaid, nota, soalan, perkataan dan kertas. | <img src="docs/images/en-sprint.png" alt="Pecutan peperiksaan"> <br> **Pecutan peperiksaan.** Kiraan detik dan tugas setiap hari. |
| <img src="docs/images/en-quiz.png" alt="Maklum balas kuiz"> <br> **Kuiz.** Sebab sesuatu pilihan salah, dan slaid asal soalan itu. | <img src="docs/images/en-essay.png" alt="Soalan esei"> <br> **Soalan esei.** Jawapan anda dibandingkan dengan isi yang mendapat markah. |
| <img src="docs/images/en-quiz-done.png" alt="Keputusan kuiz"> <br> **Keputusan.** Markah ikut bab dan soalan yang salah. | <img src="docs/images/en-words.png" alt="Buku perkataan"> <br> **Buku perkataan.** Dikumpulkan ikut kuliah, dengan rancangan hari ini, rentetan dan peta haba. |
| <img src="docs/images/en-word.png" alt="Butiran perkataan"> <br> **Butiran perkataan.** Asal-usulnya, sejarah ulang kaji dan **Review this word**. | <img src="docs/images/en-review.png" alt="Ulang kaji"> <br> **Ulang kaji.** Kad imbas FSRS; setiap gred menunjukkan selang seterusnya. |
| <img src="docs/images/en-settings.png" alt="Tetapan"> <br> **Tetapan.** Tema, warna aksen, saiz teks, bar sisi, buku perkataan dan AI. | <img src="docs/images/dark.png" alt="Mod gelap"> <br> **Mod gelap.** |
| <img src="docs/images/en-usage.png" alt="Penggunaan dan kos"> <br> **Penggunaan dan kos.** Penggunaan dan kos setiap model AI, hari demi hari. | <img src="docs/images/en-usage-models.png" alt="Token yang sama pada model lain"> <br> **Model lain?** Token yang sama pada harga rasmi setiap model. |
| <img src="docs/images/zh-reader.png" alt="Mod 中文"> <br> **Mod 中文.** Nota dan makna dalam bahasa Cina. | <img src="docs/images/language.png" alt="Pilih bahasa"> <br> **Kali pertama.** Pilih bahasa pembelajaran. |

Semua tangkapan skrin menggunakan kursus demo asli, bukan bahan kuliah sebenar.

## Mula pantas

Anda perlukan **Python 3.10 atau lebih baharu**.

```bash
git clone https://github.com/chenjinxian1/Lecta.git
cd Lecta
```

### Pilihan A: biar AI memasangnya

Jika anda menggunakan [Claude Code](https://claude.com/claude-code), Codex atau pembantu AI lain yang boleh menjalankan arahan, bukanya dalam folder kosong dan tampal:

```text
Clone https://github.com/chenjinxian1/Lecta.git, read its AGENTS.md, then set Lecta up
for me and start it. My study language is English. Create a course called
"Principles of Microeconomics" (ECON101) and import the slides in <folder slaid anda>.
Then write the study notes for every slide, make a 15-question quiz, and build my word list.
```

Pembantu itu memasang semuanya, mengimport slaid anda dan membuat kerja AI sendiri, tanpa kunci API. Buka <http://127.0.0.1:8770> apabila ia sudah sedia.

Hanya ada ChatGPT atau Claude dalam pelayar? Minta: *"Read https://github.com/chenjinxian1/Lecta/blob/main/llms.txt and walk me through installing Lecta on my computer."*

### Pilihan B: pasang sendiri

**Windows:** klik dua kali `启动.bat`. Larian pertama memasang kebergantungan, kemudian pelayar anda membuka <http://127.0.0.1:8770>.

**macOS / Linux:** jalankan `./start.sh`, atau secara manual:

```bash
pip install -r requirements.txt
python -m kejian            # mulakan pelayan dan buka pelayar
```

> Pakej Python dinamakan `kejian`, nama asal projek ini. Semua arahan menggunakan `python -m kejian`.

Pustaka anda bermula dengan **dek contoh** yang lengkap dengan nota (*Supply and Demand*), jadi anda boleh terus mencuba carian perkataan.

### Mengimport fail PowerPoint

PDF boleh diimport terus. `.ppt` dan `.pptx` ditukar kepada PDF terlebih dahulu menggunakan:

- **Windows:** Microsoft PowerPoint, jika dipasang. Persembahan yang sedang dibuka tidak akan diganggu.
- **Sistem lain:** [LibreOffice](https://www.libreoffice.org/).

Jika anda tiada kedua-duanya, eksport ke PDF daripada PowerPoint atau Keynote dan import PDF itu. PDF tidak membawa nota penceramah.

## Satu kursus, semuanya berpaut

```
 slaid ──► nota AI setiap slaid ──► istilah utama ─────────┐
   │                                                        ▼
   └──► kuiz AI (setiap soalan memaut ke slaidnya) ──► buku perkataan ──► ulang kaji
                                                        │
        perkataan digariskan pada setiap slaid yang menggunakannya ◄─┘
```

| Langkah | Dalam aplikasi | Apa yang dipautkan |
|---|---|---|
| **Susun** | Menu ⋯ halaman kursus → **Order by planner** | Dek dinombor dan dinamakan mengikut urutan pengajaran, daripada perancang kursus |
| **Nota** | Pembaca → **AI notes**, atau menu ⋯ halaman kursus → **Write all notes** | Satu kad setiap slaid, dengan istilah utama |
| **Kuiz** | Halaman kursus → **AI quiz**, atau menu ⋯ dek → **Make a quiz** | Soalan daripada satu atau beberapa dek; setiap satu ada bab dan nombor slaid, dan slaidnya dibuka di sebelah |
| **Perkataan** | Menu ⋯ dek atau tab **Words** dalam pembaca → **Pick words with AI** / **Save key terms from notes** | Istilah dan perkataan sukar, dengan makna Cina, definisi Inggeris, nombor slaid dan ayat asal |
| **Ulang kaji** | Buku perkataan → **Review** | Setiap kad menunjukkan sumbernya; buku perkataan juga menyenaraikan slaid dan soalan lain yang menggunakan perkataan itu |

Setiap langkah AI boleh dibuat dengan tiga cara. Pilih yang anda ada:

- **Sembang web** (ChatGPT, Claude, Kimi…): wizard menyalin prompt; anda tampal semula jawapannya.
- **Pembantu AI dalam folder ini** (Claude Code, Codex…): ia menjalankan `python -m kejian prompt …`, menulis JSON sendiri dan menyimpannya dengan `python -m kejian save …`. Lihat [AGENTS.md](AGENTS.md).
- **Satu klik**: jika **Claude Code** dipilih dalam AI settings, wizard yang sama ada butang **Generate** yang menggunakan langganan Claude anda.

## Menjana nota

Buka **Settings → Language & AI** (atau ikon gear dalam pembaca) dan pilih satu daripada empat mod:

| Mod | Apa yang diperlukan | Sesuai untuk |
|---|---|---|
| **Sembang web** (lalai) | Mana-mana akaun chatbot: ChatGPT, Claude, Kimi, DeepSeek, Qwen… | Kebanyakan orang, tanpa kunci API |
| **Claude Code** | [Claude Code](https://claude.com/claude-code) dipasang dan log masuk (Claude Pro / Max) | Automatik sepenuhnya tanpa bayaran API |
| **Kunci API** | Kunci daripada penyedia anda | Penjanaan pukal, paling pantas |
| **Rangka luar talian** | Tiada | Rangka sekarang, nota AI kemudian |

### Sembang web: tiga langkah setiap kumpulan

Klik **AI notes** dalam pembaca. Wizard membahagikan dek kepada kumpulan 8 slaid (boleh diubah).

1. **Salin prompt.** Ia sudah mengandungi arahan penulisan, rangka dek, teks dan nota penceramah setiap slaid dalam kumpulan itu, serta format output. Tandakan "I will upload the slide PDF to the AI too" dan lampirkan PDF dalam sembang untuk nota yang lebih baik pada carta.
2. **Tampal ke dalam chatbot.** Mulakan sembang baharu untuk kumpulan pertama dan teruskan dalam sembang yang sama untuk yang lain. Jika jawapan terhenti, taip "continue".
3. **Tampal semula keseluruhan jawapan.** Lecta menunjukkan slaid yang dikenal pasti dan yang tertinggal, kemudian beralih ke kumpulan seterusnya.

### Claude Code: gunakan langganan anda

Jalankan `claude` sekali dalam terminal dan log masuk dengan akaun Claude anda. Kemudian pilih **Claude Code** dalam AI settings dan klik "Test connection". Selepas itu, **AI notes** menjana di latar belakang, dua slaid pada satu masa. Lecta hanya memanggil `claude -p` tempatan anda, membenarkan alat Read (baca sahaja) untuk melihat imej slaid, dan tidak pernah membaca atau menyimpan maklumat log masuk anda.

### Seluruh kursus sekali gus

Dalam menu ⋯ kursus, **Write all notes** menulis nota untuk setiap dek dalam kursus, satu demi satu mengikut urutan kursus. Secara lalai hanya slaid tanpa nota diisi; tandakan *also rewrite* untuk menulis semula nota lama dalam format baharu yang lebih padat. Perlukan Claude Code atau kunci API; dengan kunci API, setiap slaid ialah satu panggilan yang dicaj. Untuk beberapa dek sahaja, pilih dek itu dengan **Select** di halaman kursus dan klik **Write notes**.

### Halaman gambaran keseluruhan dan ringkasan

Tekan ← pada slaid 1 (atau klik **Overview** di awal jalur lakaran kecil) untuk melihat gambaran keseluruhan dek: tentang apa dek itu, bahagian-bahagiannya (dengan pautan halaman), apa yang diliputi setiap bahagian dan kegunaannya. Tekan → pada slaid terakhir untuk helaian ringkasan: isi penting mengikut bahagian, dengan warna berbeza untuk istilah, isi utama, isi yang mungkin keluar dalam peperiksaan dan kesilapan biasa, serta jadual perbandingan dan senarai semak peperiksaan. Di hujungnya anda boleh memilih untuk menjawab kuiz atau membaca dek seterusnya. Jika belum ada, halaman itu menawarkan untuk menulisnya dengan AI (Claude Code / kunci API secara automatik, atau salin dan tampal dengan sembang web). Tulis nota slaid dahulu: arahan dibina daripada nota itu.

| | |
|---|---|
| <img src="docs/images/en-overview.png" alt="Halaman gambaran keseluruhan"> <br> **Gambaran keseluruhan.** Tentang apa dek itu, bahagiannya dan isi setiap bahagian. | <img src="docs/images/en-summary.png" alt="Helaian ringkasan berwarna"> <br> **Ringkasan.** Satu halaman: istilah, isi utama, isi peperiksaan dan kesilapan biasa dalam warna masing-masing. |

**Cetak.** Klik **Export PDF** pada halaman ringkasan, atau guna menu ⋯ kursus. Tandakan dek, pilih A4 atau A3 dan susun atur, dan dapatkan satu PDF.

<p align="center">
  <img src="docs/images/en-export.png" alt="Dialog eksport: pilih dek, saiz kertas, susun atur dan warna" width="80%">
</p>

### Susun dek ikut perancang kursus

Dalam menu ⋯ kursus, **Order by planner** menerima perancang kursus (PDF, `.docx`, `.xlsx`, teks, atau tampal), dan AI menentukan minggu bagi setiap dek. Anda boleh menyunting jadual nombor, nama dan minggu baharu; tiada apa berubah sehingga anda klik **Apply**. **Restore original names** membatalkannya.

### Kunci API (pilihan)

Kebanyakan orang tidak memerlukannya. Jika anda ada kunci, Lecta menyokong Claude (Anthropic SDK), OpenAI, dan mana-mana titik akhir serasi OpenAI (DeepSeek, Qwen, Kimi, Ollama tempatan). Kunci disimpan hanya dalam `config.local.json` di komputer anda, yang ada dalam `.gitignore`.

## Tanya soalan susulan

Di bawah nota setiap slaid ada kotak **Ask the AI**. Dalam kertas penyelidikan, kotak itu kekal di bawah penerangan dan bertanya tentang bahagian yang sedang anda baca.

- **Tanya tentang halaman itu.** Taip soalan, atau pilih soalan cadangan. AI melihat teks slaid, nota penceramah dan nota yang sudah ditulis, jadi jawapannya tentang slaid *ini*.
- **Tanya tentang satu ayat.** Pilih teks pada slaid atau kertas dan klik **Ask AI**. Ayat itu dipetik dalam kotak; hantar tanpa soalan untuk mendapatkan penerangannya.
- **Terus bertanya.** Kotak soalan menyambung perbualan terkini pada halaman itu, dipaparkan sebagai sembang: AI menerima soalan dan jawapan sebelumnya, jadi "kenapa?" atau "beri contoh" terus berfungsi. **New chat** memulakan perbualan baharu (AI masih tahu apa yang pernah anda tanya pada halaman ini).
- **Tambah ke nota.** Di bawah setiap jawapan, **Add to notes** memasukkan jawapan ke dalam nota seadanya, termasuk jadual, formula, rajah dan kod. Tetingkap menunjukkan hasilnya: klik bahagian yang tidak diperlukan, sunting teks dengan ikon pensel, tambah ayat sendiri dan pilih kedudukannya. Tambahan boleh disunting atau dibuang pada bila-bila masa, dan kekal apabila nota dijana semula. Dalam kertas, jawapan diringkaskan secara automatik menjadi nota di bawah perenggan yang berkaitan.
- **Lihat jawapan semasa ditulis.** Jawapan muncul semasa ditulis dan boleh dihentikan bila-bila masa. Di bawahnya ada cadangan soalan seterusnya, butang jawab semula dan salin.
- **Gambar rajah.** Minta AI melukis, atau biar AI yang tentukan: carta alir, struktur, lengkung dan garis masa muncul dalam jawapan. Boleh dibesarkan atau disimpan sebagai PNG.
- **AI mencari sendiri.** Dengan kunci API, AI boleh mencari dalam slaid kursus yang sama dan membaca halaman lain sebelum menjawab. Nombor halaman dalam jawapan boleh diklik.
- **Semua mod AI.** Dengan Claude Code atau kunci API, jawapan muncul sendiri. Dengan chatbot web, **Ask** menyalin soalan bersama konteks halaman, dan anda tampal jawapannya semula.

| | |
|---|---|
| <img src="docs/images/en-ask.png" alt="Jawapan dengan gambar rajah di bawah nota slaid, dan cadangan soalan seterusnya"> <br> **Tanya.** Jawapan boleh mengandungi gambar rajah; soalan susulan mengingati perbualan itu. | <img src="docs/images/en-merge.png" alt="Menambah jawapan ke nota slaid, dengan pratonton"> <br> **Tambah ke nota.** Pilih bahagian yang mahu disimpan; jadual dan rajah kekal seperti asal. |

Soalan anda juga berguna kemudian: `export` menyertakannya, dan kuiz baharu menambah beberapa soalan tentang perkara yang anda tanya.

## Bahasa pembelajaran

Semasa pelancaran pertama, Lecta bertanya bahasa yang anda mahu gunakan. Tukar bila-bila masa dengan butang **EN / 中文** di bahagian bawah bar sisi.

| | 中文 | English |
|---|---|---|
| Antara muka | Cina | Inggeris |
| Nota AI | Cina, istilah Inggeris dikekalkan | Inggeris sahaja |
| Kamus | Makna Cina (Youdao) | Definisi Inggeris–Inggeris |
| Buku perkataan dan kad imbas | Makna Cina | Definisi Inggeris |
| Kuiz | Terjemahan Cina jika perlu, penerangan dalam kedua-dua bahasa | Inggeris sahaja |

Setiap perkataan menyimpan kedua-dua makna (`m` untuk Cina, `d` untuk Inggeris), jadi menukar bahasa tidak memerlukan carian baharu.

## Buku perkataan dan ulang kaji

- **Simpan sambil membaca.** Klik ☆ dalam tetingkap kamus, atau di sebelah istilah utama dalam kuiz. Lecta merekod kursus, slaid atau soalan, dan ayat asalnya.
- **Halaman buku perkataan.** Perkataan dikumpulkan ikut kuliah (atau kursus, kemajuan, huruf pertama atau tarikh ditambah) dalam kumpulan yang boleh dilipat, sebagai senarai padat atau kad. Klik mana-mana perkataan untuk melihat butirannya: makna, setiap ayat asal, sejarah ulang kaji, dan **Review this word**. Setiap kumpulan juga ada **Review group**. Cari, tapis mengikut kursus atau tahap, sunting makna, definisi dan tag, dan eksport ke CSV.
- **Hari ini.** Bahagian atas halaman menunjukkan pelan hari ini: perkataan yang perlu diulang kaji serta perkataan baharu hingga had harian anda (lalai 15), meter sasaran, rentetan hari dan peta haba 18 minggu.
- **Ulang kaji.** Pilih mod: **Flashcards** (Space untuk terbalikkan), **Spelling** (taip perkataan daripada maknanya) atau **Choice** (pilih makna daripada empat). Kemudian nilai 1–4 (*Forgot, Hard, Good, Easy*); Enter memilih penilaian yang dicadangkan.
- **Penjadualan.** [FSRS](https://github.com/open-spaced-repetition/free-spaced-repetition-scheduler) menyasarkan 90% ingatan: perkataan baharu melalui langkah pendek (1, 6, 10 minit), kemudian selang masa bertambah mengikut tahap penguasaan setiap perkataan. Perkataan lama mengekalkan kemajuannya.
- **Pukal.** **Select** dalam senarai untuk memindahkan perkataan ke kursus lain, menetapkan semula kemajuan atau memadamnya.

## Kuiz

Kuiz berada di dalam kursus. Ada tiga cara untuk menambahnya:

- **Kuiz AI**: pilih satu atau beberapa dek, jenis soalan (aneka pilihan atau esei), bilangan soalan dan fokus pilihan ("pengiraan", "konsep yang mudah keliru"). Gunakan wizard sembang web, pembantu AI, atau satu klik dengan Claude Code (lihat [Satu kursus, semuanya berpaut](#satu-kursus-semuanya-berpaut)).
- **Daripada PowerPoint**: satu soalan setiap slaid, dengan `Answer: B` dalam nota penceramah.
- **Daripada JSON**: formatnya ada dalam [`AI_GUIDE.md`](AI_GUIDE.md).

```bash
python -m kejian quiz kuiz-saya.json --course econ101 --check   # semak sahaja
python -m kejian quiz kuiz-saya.json --course econ101
```

**Isi tempat kosong.** Taip setiap jawapan dan tekan Enter untuk ke tempat kosong seterusnya. Huruf besar atau kecil, ruang, sengkang dan bentuk jamak tidak dikira, dan anda boleh mengira jawapan sebagai betul jika maksudnya sama. Soalan ini ditulis dalam JSON; pembantu AI dalam folder ini boleh menulisnya untuk anda.

<p align="center">
  <img src="docs/images/en-quiz-fill.png" alt="Soalan isi tempat kosong selepas dihantar: tiga betul, satu dibetulkan, dengan penerangan di bawah" width="100%">
</p>

**Soalan esei.** Lecta tidak berpura-pura memberi markah. Anda berlatih begini:

1. Tulis satu perenggan, atau kata kunci sahaja. Jika buntu, petunjuk memberi susunan jawapan dahulu, kemudian isinya.
2. Bandingkan dengan isi yang mendapat markah. Setiap isi ada ayat yang boleh ditulis dalam peperiksaan, penerangan ringkas dan slaidnya. Isi yang sudah anda sebut ditandakan; betulkan jika salah.
3. Baca contoh jawapan, kemudian tentukan sama ada anda sudah boleh menjawabnya. Jika belum, soalan itu masuk ke **Mistakes**.

<p align="center">
  <img src="docs/images/en-essay.png" alt="Soalan esei selepas dibandingkan: jawapan pelajar, empat isi dengan markah dan nombor slaid, serta slaid sumber" width="100%">
</p>

**Mistakes** mengumpulkan soalan yang salah daripada semua kuiz. Jawapan disimpan dalam pustaka, jadi penapis **Wrong** dan **Ever wrong** dalam sesuatu kuiz masih berguna minggu depan.

**Kongsi kuiz dengan rakan.** Klik **Export** di bahagian atas kuiz (atau *Export quiz file* dalam menu ⋯). Fail `.lecta-quiz.json` mengandungi soalan, jawapan, penerangan, istilah utama dan nota slaid bagi setiap soalan, tetapi bukan jawapan anda. Rakan anda membuka **Quizzes → Import quiz** dan memilih fail itu. Lecta memadankan setiap bab dengan salinan kuliah yang sama di komputer mereka (mengikut tajuk atau nama fail) dan menambah nota slaid yang belum ada tanpa menimpa nota mereka sendiri. Baris arahan: `python -m kejian export <id-kuiz> --share --out kuiz.lecta-quiz.json`, kemudian `python -m kejian quiz kuiz.lecta-quiz.json`.

## Pecutan peperiksaan

Satu rancangan untuk satu peperiksaan: kiraan detik, beberapa tugas setiap hari, dan latihan untuk soalan panjang.

<p align="center">
  <img src="docs/images/en-sprint.png" alt="Halaman pecutan: sepuluh hari lagi, jalur hari dan lima tugas hari ini" width="100%">
</p>

Latihannya ialah keluarga konsep (idea yang selalu muncul bersama sebagai pilihan jawapan), kata isyarat, soalan panjang (klik ayat yang menentukan jawapan), dan ujian bermasa. Tugas hari ini juga muncul di laman utama. Ubah tarikh peperiksaan dan seluruh rancangan bergerak bersamanya.

Pembantu AI menulis rancangan ini daripada slaid anda. Buka Claude Code atau Codex dalam folder ini dan minta, contohnya: "Peperiksaan ECON101 saya pada 1 Januari, meliputi Kuliah 1–4. Tulis pecutan 14 hari, sejam sehari." Ia mengikut [`docs/design-sprint.md`](docs/design-sprint.md) (dalam bahasa Cina) dan menyimpannya dengan `python -m kejian sprint save --file sprint.json`.

## Tindakan pukal dan pakej sumber

**Pilih banyak sekali gus.** Di halaman kursus, klik **Select** dan tandakan dek dan kuiz, atau **Select all**. Bar di bawah boleh memindahkannya ke kursus lain, memadamnya, menulis nota, membuat **a quiz per deck**, atau membungkusnya. Esc untuk keluar.

**Satu kuiz bagi setiap dek.** Dari bar pilihan, atau pautan *Make a separate quiz for each ticked deck* dalam dialog kuiz AI. Dengan Claude Code atau kunci API, kuiz dibuat satu demi satu di latar belakang (boleh dihentikan); dengan chatbot web, Lecta membimbing anda satu dek pada satu masa. Setiap kuiz bernama "<dek> · self-test" dan diletakkan dalam kursus dek itu.

**Pakej sumber.** Dalam menu ⋯ kursus pilih **Pack course**, atau bungkus pilihan anda. Anda memilih sama ada untuk menyertakan PDF, tanda dan serlahan, serta soalan susulan anda. Hasilnya satu `.zip` dengan dek (halaman, nota, istilah), kuiz dan perancang kursus. Sesiapa yang ada Lecta klik **Add → Import a package** di halaman utama (atau seret zip ke situ), dan kursus itu muncul lengkap. Dek yang sudah ada dilangkau, ID yang bertembung ditukar nama, dan kuiz dipautkan semula ke deknya. Hanya fail Lecta sendiri dibaca daripada pakej, dan saiznya dihadkan.

| | |
|---|---|
| <img src="docs/images/en-bulk.png" alt="Tiga dek dipilih"> <br> **Pilih.** Alih, tulis nota, satu kuiz setiap dek, pek atau padam. | <img src="docs/images/en-pack.png" alt="Pek kursus"> <br> **Pek kursus.** Satu .zip dengan slaid, nota dan kuiz. |

```bash
python -m kejian pack econ101 --out econ101.zip       # --decks a,b --quizzes q1 --marks --pdf --no-qa
python -m kejian unpack econ101.zip --course econ101
```

Pakej mengandungi slaid, jadi kongsikan hanya jika bahan kursus membenarkannya.

## Membaca kertas penyelidikan

Tab **Papers** ialah perpustakaan kertas penyelidikan, berasingan daripada kursus anda.

<p align="center">
  <img src="docs/images/en-paper.png" alt="Satu bahagian kertas di kiri dan penerangannya di kanan, dengan persamaan, contoh dan jadual perbandingan" width="100%">
</p>

- **Tambah**: seret masuk PDF, atau tampal ID atau pautan arXiv atau pautan PDF (`2504.15278`, `https://arxiv.org/abs/2504.15278`). Lecta membaca tajuk, pengarang dan abstrak, serta memotong setiap rajah dan jadual yang bernombor.
- **Susun**: buat folder, seret kertas ke dalamnya, dan tulis nota pada setiap kertas.
- **Baca**: kertas ditatal di sebelah kiri. Klik perkataan untuk mencarinya; pilih ayat untuk melihat terjemahannya, kemudian serlahkan, ulas, atau minta AI menerangkannya mengikut konteks. Tekan **N** untuk menampal nota di mana-mana pada halaman. Semua ulasan dan nota disenaraikan dalam **My notes**.
- **Bahagian demi bahagian**: kiri menunjukkan bahagian yang sedang dibaca, kanan menerangkannya dalam tiga tahap: inti sahaja, penuh, atau dengan soalan yang lebih mendalam. Formula dipaparkan dengan KaTeX di tempat ia diperlukan, bersama maksud setiap simbol. Teks disusun semula supaya memenuhi tetingkap; **A−** / **A+** menukar saiznya, dan rajah boleh dibuka skrin penuh.
- **Overview**: masalah, pendekatan, rangka kerja, bacaan rajah rangka kerja, keputusan dan batasan.

```bash
python -m kejian paper add https://arxiv.org/abs/2504.15278 --folder "3D reconstruction"
python -m kejian prompt section <id-kertas> --sec abstract,introduction --out prompt.md
python -m kejian save section <id-kertas> --file reply.md
python -m kejian prompt paper <id-kertas> --out prompt.md
python -m kejian save paper <id-kertas> --file reply.md
```

## Semua peranti anda, satu rangkaian peribadi

<p>
  <a href="https://tailscale.com/"><img alt="Tailscale" src="https://img.shields.io/badge/Tailscale-private%20network-242424?logo=tailscale&logoColor=white"></a>
</p>

Perpustakaan anda kekal pada satu komputer. Komputer lain dan telefon anda mencapainya melalui [Tailscale](https://tailscale.com/), rangkaian peribadi percuma yang menghubungkan peranti anda sendiri sahaja. Lecta tiada akaun dan tiada pelayan sendiri, jadi tiada apa yang perlu didaftarkan dan perpustakaan tidak dimuat naik ke mana-mana.

<p align="center">
  <img src="docs/images/remote-en.svg" alt="Komputer anda menjalankan Lecta dan menyimpan satu-satunya perpustakaan. Komputer lain membukanya secara langsung dalam pelayar, dan telefon menyimpan salinan luar talian yang disegerakkan dua hala. Semuanya dalam rangkaian Tailscale yang peribadi dan disulitkan; orang lain tiada akses" width="100%">
</p>

| | Komputer anda | Komputer lain | Telefon anda |
|---|---|---|---|
| **Perlu** | Lecta dan perpustakaan | Tailscale dan pelayar | Tailscale dan ikon Lecta pada Home Screen |
| **Berfungsi tanpa komputer perpustakaan** | – | Tidak, ia membuka perpustakaan secara langsung | Ya, dengan semua yang disimpan pada telefon |
| **Perubahan anda** | Disimpan dalam perpustakaan | Disimpan terus dalam perpustakaan | Disimpan pada telefon, kemudian disegerakkan dua hala |
| **Masuk dengan** | – | Akaun Tailscale anda, dan kod akses jika ditetapkan | Kod QR, diimbas sekali |

### Komputer lain

1. Pasang [Tailscale](https://tailscale.com/download) pada kedua-dua komputer dan log masuk ke akaun yang sama.
2. Pada komputer yang menyimpan perpustakaan anda, mulakan Lecta begini:

   ```bash
   python -m kejian serve --host tailscale
   ```

   Ia memaparkan alamat untuk dibuka, contohnya `http://100.101.102.103:8770`. Anda juga boleh melihat alamat `100.x.x.x` komputer ini dalam menu Tailscale.
3. Pada komputer yang satu lagi, buka alamat itu dalam pelayar.

Komputer yang menyimpan perpustakaan mesti terus hidup, dengan Lecta berjalan. Kali pertama, Windows mungkin bertanya sama ada Python dibenarkan menggunakan rangkaian. Benarkan.

### Telefon anda

Pasang sekali, kemudian guna di mana-mana, walaupun komputer ditutup.

<p align="center">
  <img src="docs/images/en-phone.png" alt="Lima skrin telefon: tugas hari ini, slaid dengan nota, kuiz, kertas, dan halaman yang menunjukkan semuanya ada pada telefon" width="100%">
</p>

1. Pasang [Tailscale](https://tailscale.com/download) (percuma) pada komputer dan telefon, dengan akaun yang sama.
2. Pada komputer, klik **Connect a phone** di bawah bar sisi dan ikut langkah dalam tab **Install on phone**. Ia mencadangkan nama yang neutral untuk komputer sebelum menghidupkan alamat selamat (HTTPS), kerana nama itu kekal dalam rekod sijil awam; slaid anda tidak.
3. Imbas kod QR dengan kamera iPhone, ketik **Connect**, kemudian dalam Safari ketik Share → **Add to Home Screen**.
4. Buka Lecta dari Home Screen dan pilih **Keep everything**. Dek baharu ditambah sendiri kemudian.

<p align="center">
  <img src="docs/images/en-connect.png" alt="Sambung telefon: kod QR dan lima langkah yang ditanda sendiri" width="80%">
</p>

Selepas itu ia dibuka dari ikonnya dan terus menunjukkan kandungan pada telefon. Apabila komputer dapat dicapai, Lecta menyegerak di latar belakang: jawapan, ulang kaji, perkataan baharu dan tanda pergi ke komputer, dek dan nota baharu datang ke telefon. Soalan kepada AI semasa luar talian disimpan dan ditanya kemudian. Jangan buang ikon sebelum **Me** menunjukkan semuanya sudah disegerakkan.

Untuk mencari perkataan di luar talian, muat turun `ecdict.csv` daripada kamus terbuka [ECDICT](https://github.com/skywind3000/ECDICT) dan jalankan `python -m kejian dict laluan/ecdict.csv` sekali.

Untuk lihat sekejap pada Wi-Fi yang sama, guna tab **Quick look on Wi-Fi**. Komputer perlu hidup untuk kandungan yang belum dimuat turun dan untuk jawapan AI.

### Siapa yang boleh masuk

- **Komputer:** dengan `--host tailscale`, Lecta hanya menerima sambungan daripada komputer ini dan alamat Tailscale (`100.64.0.0/10`). Orang lain di Wi-Fi yang sama, LAN atau Internet ditolak, begitu juga permintaan daripada laman web lain atau dengan nama hos yang tidak dikenali.
- **Telefon:** telefon ada alamat dan log masuknya sendiri. Tiada apa-apa kelihatan tanpa padanan, dan anda boleh membuangnya pada bila-bila masa.
- **Tetapkan kod akses.** Dalam **Tetapan → Data → Kod akses jauh** (hanya pada komputer pustaka), atau `python -m kejian config remote_pin <kod>`. Peranti lain akan memintanya sekali (diingat 30 hari); komputer ini tidak pernah. Selepas 5 cubaan salah, alamat itu dikunci 10 minit.
- Walaupun ada kod, jangan sekali-kali membuka Lecta kepada rangkaian yang tidak dipercayai dengan `--host 0.0.0.0`.

## Untuk pembantu AI

Buka Claude Code, Codex atau pembantu AI lain dalam folder ini. Ia membaca [`AGENTS.md`](AGENTS.md) (Claude Code memuatkannya melalui `CLAUDE.md`) dan boleh membuat keseluruhan kerja, tanpa kunci API:

- "Pasang Lecta dan import semua fail dalam folder Downloads/ECON101 ke kursus baharu."
- "Tulis nota untuk Kuliah 4, kemudian buat kuiz 20 soalan daripada Kuliah 3–5."
- "Pilih perkataan yang patut saya pelajari daripada Kuliah 5 dan tambah ke buku perkataan."
- "Soalan mana yang saya selalu salah? Terangkan konsepnya dan uji saya lagi."

Arahan yang digunakannya:

```bash
python -m kejian prompt notes|quiz|words <id-dek>…   # arahan, teks slaid dan format JSON
python -m kejian save   notes|quiz|words <id-dek>… --file jawapan.json
python -m kejian vocab  collect|add|where|list
python -m kejian export <id-dek|id-kuiz|vocab>       # teks slaid, nota, tanda, jawapan, sejarah perkataan
python -m kejian prompt ask <id-dek-atau-kertas> --page 5 --q "..."   # jawab soalan susulan, kemudian save ask … --file jawapan.md
python -m kejian manifest                            # seluruh pustaka sebagai JSON
```

[`llms.txt`](llms.txt) ialah ringkasan untuk chatbot yang membaca repositori dari web; [`AI_GUIDE.md`](AI_GUIDE.md) mendokumenkan setiap format fail.

Menggunakan chatbot dalam pelayar? **Settings → Language & AI → For AI assistants** menyalin gambaran keseluruhan pustaka atau buku perkataan anda, dan setiap dek atau kuiz ada **Copy for AI** dalam menu ⋯.

## Baris arahan

```bash
python -m kejian                                        # mula (sama seperti: serve)
python -m kejian serve --port 8770 --no-browser
python -m kejian serve --host tailscale                # buka juga kepada peranti Tailscale anda sendiri
python -m kejian import kuliah3.pptx --title "Kuliah 3" --course econ101
python -m kejian list                                   # kursus → dek / kuiz
python -m kejian course add "Principles of Microeconomics" --code ECON101
python -m kejian course assign econ101 <id-dek-atau-kuiz>
python -m kejian generate <id-dek> --pages 1-10         # hanya halaman tanpa nota
python -m kejian generate <id-dek> --pages all --overwrite
python -m kejian course generate econ101                # nota untuk setiap dek dalam kursus
python -m kejian course planner econ101 perancang.pdf   # lampirkan perancang kursus, kemudian: prompt planner / save planner
python -m kejian quiz kuiz.json --course econ101
python -m kejian pack econ101 --out econ101.zip         # pakej sumber; unpack econ101.zip --course econ101
python -m kejian prompt quiz <id-dek>… --count 15       # prompt untuk mana-mana AI; juga: notes, words
python -m kejian prompt quiz <id-dek>… --type essay --count 5   # soalan esei dengan isi yang mendapat markah
python -m kejian save quiz <id-dek>… --file jawapan.json
python -m kejian sprint save --file sprint.json         # pecutan peperiksaan yang ditulis oleh AI; juga: sprint list
python -m kejian vocab collect <id-dek|id-kuiz>          # istilah utama → buku perkataan, tanpa AI
python -m kejian vocab where "elasticity" --course econ101
python -m kejian export <id-dek|id-kuiz|vocab> --out nota.md
python -m kejian prompt ask <id-dek-atau-kertas> --page 5 --q "Kenapa?"   # soalan susulan; save ask … --file jawapan.md
python -m kejian manifest
python -m kejian paper add <pdf|id-arxiv|url> --folder NAMA   # juga: list, folders, move, note, figures
python -m kejian config language en                      # bahasa pembelajaran: zh atau en
python -m kejian doctor                                  # semak Python, kebergantungan, penukar PPT
python -m kejian check                                  # semak pustaka
```

## Data, privasi dan hak cipta

```
library/
  _courses.json   kursus
  _vocab.json     buku perkataan, termasuk status ulang kaji
  _quizzes/       kuiz
  _progress/      jawapan kuiz
  <id-dek>/
    deck.json     tajuk slaid, teks, nota penceramah, kursus
    words.json    kedudukan setiap perkataan (lapisan teks halimunan)
    notes.json    nota AI setiap slaid; boleh disunting sendiri
    guide.json    halaman gambaran keseluruhan dan ringkasan dek
    marks.json    bintang, nota halaman dan serlahan anda
    pages/ thumbs/
```

- **Semuanya kekal di komputer anda.** Secara lalai pelayan hanya mendengar pada `127.0.0.1`; `--host tailscale` turut membenarkan peranti Tailscale anda sendiri (lihat [Semua peranti anda, satu rangkaian peribadi](#semua-peranti-anda-satu-rangkaian-peribadi)). Pindahkan folder `library/` untuk memindahkan data anda, atau tetapkan `KEJIAN_LIBRARY` untuk menyimpannya di tempat lain.
- **Apa yang keluar dari komputer anda:** teks slaid (dan imej slaid, jika dihidupkan) dihantar kepada penyedia AI yang *anda* pilih semasa menjana nota atau bertanya soalan susulan, dan perkataan yang anda cari dihantar ke kamus (Youdao; dalam mod English juga [Free Dictionary API](https://dictionaryapi.dev/)). Ayat yang ditaip dalam kamus terapung dihantar ke penterjemah Youdao, atau [MyMemory](https://mymemory.translated.net/) jika gagal. Untuk mengira kos AI, Lecta juga membaca halaman harga awam penyedia dan kadar pertukaran Bank Pusat Eropah sekali sehari; tiada kunci atau maklumat anda dihantar, dan ini boleh dimatikan pada halaman penggunaan dan kos.
- **Hak cipta.** Slaid kuliah biasanya milik pensyarah atau penerbit anda. Import hanya bahan yang anda berhak gunakan, dan **jangan sekali-kali commit `library/` ke repositori awam**. Ia ada dalam `.gitignore` atas sebab ini. Dek contoh dan setiap tangkapan skrin di sini menggunakan kandungan demo asli.

## Struktur projek

```
kejian/
  importer.py    PPTX/PDF → imej halaman, kotak perkataan, nota penceramah
  ai.py          penjanaan nota: Claude Code, Claude API, serasi OpenAI, rangka luar talian
  studio.py      kuiz dan senarai perkataan daripada slaid; memautkan perkataan ke slaid dan soalan
  manual.py      mod sembang web: prompt berkumpulan dan menghurai jawapan yang ditampal
  jobs.py        tugas latar belakang (import, penjanaan pukal, seluruh kursus, satu kuiz setiap dek) dan kemajuan
  package.py     pakej sumber: bungkus kursus dalam .zip dan pasang dengan selamat
  srs.py         penjadual ulang kaji berjarak FSRS untuk buku perkataan
  planner.py     perancang kursus: baca fail, susun, nombor dan namakan dek
  server.py      lapisan HTTP: semakan keselamatan, kod akses, fail statik (ETag, gzip, Range)
  api.py         API JSON: satu jadual laluan (@route), satu fungsi bagi setiap titik akhir
  progress.py    jawapan kuiz, satu peraturan untuk betul / salah / belum dijawab, dan senarai kesilapan
  essay.py       soalan esei: format, prompt, eksport
  sprint.py      pecutan peperiksaan dan tugas hari ini
  search.py      carian merentas slaid, nota, soalan, perkataan dan kertas
  reading.py     kedudukan bacaan, dikongsi oleh semua peranti
  trash.py       tong sampah: dek, kertas dan kuiz yang dipadam disimpan 30 hari
  backup.py      sandaran automatik harian untuk nota, tanda, kuiz dan perkataan (zip, 14 terakhir disimpan)
  library.py     baca/tulis pustaka
  userdata.py    kursus, buku perkataan, log ulang kaji, tanda, kemajuan kuiz
  quiz.py        kuiz: import PPT / JSON, pengesahan, eksport
  manifest.py    gambaran keseluruhan untuk AI, eksport Markdown, semakan kendiri
  dictionary.py  proksi kamus (pelayar tidak dapat memanggilnya terus kerana CORS)
  web/           frontend: modul ES JavaScript biasa, tiada langkah build
    app/main.js      memuatkan setiap modul mengikut urutan: core → features → views → router
    app/shell.js     bar sisi, bar atas dan bar tab telefon
    app/core/        api(), kotak pengesahan ask(), toast buat asal, bahasa, keutamaan, sebutan
    app/components/  fungsi tulen (teks Markdown / LaTeX, pautan sembang web), boleh diuji dalam node
    app/features/    kamus, hari ini, carian, slaid di sebelah soalan, ruang esei, tugas AI, soalan susulan, panduan kertas, tanda
    app/views/       satu modul setiap halaman: utama, pembaca, kuiz, pecutan, kertas, perkataan, tetapan
examples/        dek contoh
scripts/         skrip yang membina dek contoh
tests/           ujian unit, API dan asap pelayar (Python); tests/js: ujian unit frontend (node)
docs/            nota reka bentuk; docs/images: imej README
```

## Pembangunan

```bash
python -m unittest discover -s tests -v     # semua ujian berkongsi satu pustaka sementara (tests/_env.py)
node --test tests/js/*.test.mjs             # ujian unit frontend
pip install playwright && python -m playwright install chromium   # pilihan: ujian asap pelayar
KEJIAN_DEBUG=1 python -m kejian serve --no-browser    # log permintaan
```

Backend ialah pustaka standard Python serta PyMuPDF; frontend ialah modul ES JavaScript biasa dalam `kejian/web/app/`. GitHub Actions menjalankan kedua-dua set ujian pada setiap push. Sunting dan muat semula, tiada build diperlukan. Ejen pengekodan AI patut membaca [`AGENTS.md`](AGENTS.md) dahulu.

**Versi.** Lecta menggunakan [versi semantik](https://semver.org/). [`CHANGELOG.md`](CHANGELOG.md) menyenaraikan perubahan, dan setiap versi ialah satu [release](https://github.com/chenjinxian1/Lecta/releases). Untuk mengemas kini, jalankan `git pull` dan mulakan semula Lecta; `python -m kejian --version` menunjukkan versi anda.

Isu dan *pull request* dialu-alukan.

## Pelan pembangunan

- [ ] Eksport dek bersama nota sebagai PDF
- [ ] Eksport buku perkataan ke Anki
- [ ] OCR untuk PDF yang diimbas
- [ ] Lebih banyak bahasa pembelajaran, termasuk antara muka Bahasa Melayu

## Lesen

[MIT](LICENSE) © Lecta contributors. Termasuk [KaTeX](https://katex.org) ([MIT](kejian/web/vendor/katex/LICENSE)).
