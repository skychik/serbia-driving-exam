# Design & Architecture Spec for `study_app.html` Redesign

## Goal
Build a refined, calm, super-readable, modern educational web application (`study_app.html`) to prepare a Russian speaker (learning Serbian) for the Serbian theoretical driving exam (eUprava / MUP — all **14 areas, 89 subcategories, 1,702 official questions, 89 terms, 146 vocabulary words**).

## Key User Requirements
1. **Browse all 14 areas & 89 subcategories in order**, choosing any area or subarea freely (just like eUprava, showing question counts and progress per area/subarea; clearly marking lecture-only areas/subareas with 0 exam questions).
2. **Ћирилица / Latinica instant toggle** everywhere (sidebar, cards, vocabulary, exam questions).
3. **Contextual "Уточнить у агента" & "Дополнить информацию" everywhere**:
   - On EVERY **term card**, **vocabulary row**, **exam question**, and **subarea header**, provide a clean action to open a **Contextual Agent Drawer / Panel**:
     - Shows the pre-filled context (Area, Subarea, `qId` or `termId`, Serbian text, current explanation).
     - One-click quick clarification presets:
       - «Разобрать каждое слово и грамматику»
       - «Почему верный именно этот ответ, а другие — нет?»
       - «Придумать мнемонику / этимологию»
       - «Пример из реальной езды в Сербии»
       - «Точная ссылка на статью ЗОБС»
     - Custom free-text question input.
     - **Two seamless save modes**:
       - When served via `python3 scripts/study_server.py` (`GET /api/health` succeeds): **"Отправить в очередь агенту"** (`POST /api/inbox` → persists to `data/agent_inbox.json`!) AND **"Сохранить заметку / дополнение"** (`POST /api/notes` → persists to `data/user_notes.json`!) + **"Добавить слово в словарь"** (`POST /api/notes` with `action: "add_custom_word"`).
       - Fallback when opened directly via `file://`: stores in `localStorage` + one-click **"Копировать промпт для чата с агентом"** + JSON export/import of inbox & notes.
   - Dedicated **«Вопросы агенту (Inbox)»** badge & view showing pending vs. answered agent clarifications; answered items also render **inline right inside the term / word / question card** they belong to!
4. **Clean, high-craft UI design**:
   - Crisp light/dark theme toggle (default: warm, high-contrast editorial light theme or refined dark theme — readable for long study sessions!).
   - Left collapsible sidebar with the **14 areas in order** + expandable subareas + live progress bar (`solved / 1,702`).
   - Top bar: Ћирилица/Latinica switch, global search, Inbox badge with pending/answered count, server connection status pill (`Локальный сервер подключён` / `Автономный режим`).
   - Smooth performance for large subareas (e.g., Area 6 has 633 questions, Area 8 has 471 questions): paginate or focus-mode (single-question exam simulator OR compact list view + filter: Все / Неотвеченные / Ошибки / Закладки / С картинками).
   - Interactive exam question view: click choices, check answer, keyboard shortcuts (`←` / `→` / `Enter`), official eUprava image lightbox, toggleable **"Словарь и термины вопроса"** helper, inline **User Note** and **Agent Answers** attached to that question!

## Backend API Contract (`scripts/study_server.py` on `http://127.0.0.1:8765`)
- `GET /api/health` → `{ ok: true }`
- `GET /api/bundle` → `{ source, areas, glossary, vocab, notes, inbox, progress }`
- `GET /api/questions?areaId=<id>&subId=<id>` → `{ count, questions: [...] }`
- `GET /api/inbox` / `POST /api/inbox` / `DELETE /api/inbox/<id>`
- `GET /api/notes` / `POST /api/notes` (`action: "set_note" | "add_custom_word" | "add_custom_term"`)
- `GET /api/progress` / `POST /api/progress`

## Static Data Files (for `file://` or direct inspection)
- `data/all_questions.json` (2.7 MB — 14 areas, 1,702 questions, Cyrillic + Latin + `imageUrl`)
- `data/glossary_all.json` (89 terms across all 14 areas)
- `data/vocabulary_all.json` (146 words across all 14 areas with corpus frequencies)
- `data/user_notes.json` (persisted user/agent notes & custom terms/words)
- `data/agent_inbox.json` (queued & answered agent clarification items)
- `data/progress.json` (persisted answered/marked questions)
