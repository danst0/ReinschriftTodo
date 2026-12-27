# AGENTS.md

This file provides guidance to coding agents (Claude Code, Codex, …) when working with code in this repository.

## Session Workflow

- **Start of every session**: run `git pull` first so the work starts from the latest state of `main`.
- **During the work**: commit and push regularly in small, coherent steps — do not wait until the end (see "Versioning & Release" for the version bump rules).

## Project Overview

Reinschrift is a multi-platform todo application:
- **Desktop GUI**: Native Rust + libadwaita (GTK4) application for GNOME
- **GNOME Shell extension**: "My Day" in the top bar (GJS, `extension/`)
- **CLI**: Command-line interface for terminal workflows
- **Web**: Python Flask application with Docker support (PWA, push, share links, CalDAV for iOS Reminders)

User-facing docs: `README.md` / `README.de.md` (keep both in sync; they carry the onboarding for every app), `webapp/README.md` (all web env vars), `extension/README.md`, `po/README.md`. Update them together with the feature.

Todos are stored as plain Markdown files, making them version-controllable and editor-agnostic. Supports WebDAV/Nextcloud synchronization.

## Project Structure (Cargo Workspace)

```
reinschrift/
├── Cargo.toml              # Workspace root
├── core/                   # Shared library (reinschrift-core)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs          # Module declarations and re-exports
│       ├── data.rs         # Backward-compatible re-exports from modules
│       ├── types.rs        # TodoItem, TodoKey, DEFAULT_DUE_TIME
│       ├── config.rs       # BackendConfig, path management
│       ├── webdav.rs       # WebDAV client operations
│       ├── storage.rs      # Unified read/write abstraction
│       ├── parser.rs       # Regex patterns, parse_line, extract_title
│       ├── renderer.rs     # render_line, rewrite_line, rewrite_due
│       ├── todo.rs         # Business logic (load, toggle, add, delete)
│       ├── util.rs         # String helpers, marker generation
│       ├── i18n.rs         # Internationalization (gettext, domain "reinschrift")
│       ├── sorting.rs      # Sorting functions
│       ├── filter.rs       # List filters (due range, projects, places)
│       ├── search.rs       # Search query (+project/@place tokens, title vs. secondary hits)
│       ├── feedback.rs     # "Send feedback" links (GitHub issue, mailto) with system info
│       ├── undo.rs         # Undo stack for destructive operations
│       ├── pending.rs      # Write journal: changes shown in the GUI but not yet stored
│       ├── conflict.rs     # Conflict detection for concurrent file access
│       ├── reminders.rs    # Due date reminder logic
│       ├── embeddings.rs   # Semantic embeddings via Ollama /api/embed
│       └── preferences.rs  # User preferences (~/.config/reinschrift_todo/preferences.json)
├── po/                     # gettext translations (.pot template + .po files)
├── gui/                    # GTK application (reinschrift-gui)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs         # GUI entry point
│       ├── ui.rs           # GTK4/libadwaita UI
│       └── due_view.rs     # Relative due labels, date-view horizons (mirror of webapp due_view.py)
├── cli/                    # CLI application (reinschrift-cli)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs         # CLI entry point (clap)
│       ├── commands.rs     # Command implementations
│       └── output.rs       # Colored terminal output
├── extension/              # GNOME Shell extension (GJS, uuid reinschrift@dumke.me)
│   ├── extension.js        # Entry point: enable/disable only
│   ├── shell/              # Shell UI: indicator.js (panel button), myDayMenu.js (menu + actions), row/item widgets
│   ├── prefs.js            # Preferences window (to-do file choice)
│   ├── lib/format.js       # Line format (mirror of core parser/renderer; tests/run.js checks parity)
│   ├── lib/todoFile.js     # Loads, watches and writes the to-do file
│   ├── lib/paths.js        # Finds the app's file (Flatpak/native prefs, Nextcloud mirror for WebDAV)
│   ├── po/                 # gettext domain "reinschrift-shell"
│   └── install.sh          # Build + install (--pack: ZIP for extensions.gnome.org)
└── webapp/                 # Web application (Python Flask)
```

## Build Commands

### Workspace (all Rust crates)
```bash
# Build entire workspace
cargo build --workspace --release

# Check entire workspace
cargo check --workspace

# Build specific crate
cargo build -p reinschrift-gui --release
cargo build -p reinschrift-cli --release
```

### GUI Application
```bash
# Development build & run
cargo run -p reinschrift-gui --release

# With custom database path
TODOS_DB_PATH=/path/to/db.md cargo run -p reinschrift-gui

# With custom language
cargo run -p reinschrift-gui -- --language en
```

### CLI Application
```bash
# Run CLI
cargo run -p reinschrift-cli -- list
cargo run -p reinschrift-cli -- add "New task +project @context"
cargo run -p reinschrift-cli -- done ^marker

# After build, binaries are at:
# - target/release/reinschrift_todo (GUI)
# - target/release/reinschrift (CLI)
```

### CLI Command Reference
```
reinschrift [OPTIONS] <COMMAND>

OPTIONS:
        --database <PATH>    Markdown database for this call (overrides saved path/WebDAV, not saved)
    -l, --language <LANG>    Language (de, en, es, fr, ja, sv)
    -j, --json               JSON output for scripting
        --no-color           Disable colored output

COMMANDS:
    list (ls)       List todos with filtering/sorting
                    (--due any|overdue|today|tomorrow|week|month|undated, --undated,
                     --project, --context, --all)
    add             Add a new todo
    edit            Edit an existing todo
    delete (rm)     Delete todo(s)
    done            Mark as completed
    undone          Mark as incomplete
    today           Set due date to today
    tomorrow        Set due date to tomorrow
    undo            Undo the last destructive action
    search          Search todos
    feedback        Print prefilled GitHub-issue and email links for feedback
    config          show / webdav-test (`config set` is not implemented; settings come from the GUI's preferences.json)
```

Installed binaries: the GUI is `reinschrift`, the CLI `reinschrift-cli` (Flatpak: `flatpak run --command=reinschrift-cli me.dumke.Reinschrift`, AUR: `/usr/bin/reinschrift-cli`); only cargo builds name them `reinschrift_todo` / `reinschrift`.

### Web Application (Flask)
```bash
cd webapp

# Docker deployment
docker-compose up --build
# Access at http://localhost:5000

# Local development
python run.py
# Or: flask run

# Run tests
pip install -r requirements-dev.txt
pytest tests/ -v

# Type checking
mypy app/
```

### Git Hooks Setup
```bash
git config core.hooksPath .githooks
```

## Architecture

### Core Library (core/)

Modular design with focused responsibilities:

- **types.rs**: Core data structures
  - `TodoItem`, `TodoKey` structs with Serialize support
  - `DEFAULT_DUE_TIME` constant
- **config.rs**: Configuration management
  - `BackendConfig` enum (Local/WebDav)
  - Path management (`todo_path`, `set_todo_path`)
- **webdav.rs**: WebDAV client operations
  - URL construction, Nextcloud fallback logic
  - `test_webdav_connection`, read/write operations
- **storage.rs**: Unified storage abstraction
  - `read_content`, `write_content`, `get_fingerprint`
  - Dispatches to local filesystem or WebDAV
- **parser.rs**: Markdown parsing
  - Regex patterns for: +projects, @contexts, due:dates, ^IDs, rec:recurrence, ~note:"text"
  - `parse_line`, `extract_title`, `find_line_by_marker`
- **renderer.rs**: Line rendering
  - `render_line`, `rewrite_line`, `rewrite_due`
  - Completion marker handling
- **todo.rs**: Business logic
  - `load_todos`, `toggle_todo`, `add_todo`, `delete_todo`
  - Due date operations (`set_due_today/tomorrow/weekend/sometime`)
  - `next_due_date` for recurrence
- **util.rs**: String utilities
  - `generate_marker`, `encode_base36`
  - Note escaping/unescaping, token normalization
- **data.rs**: Backward-compatible re-exports from all modules
- **i18n.rs**: GNU gettext (domain "reinschrift"); source strings in code are English (msgid), translations in po/{de,es,fr,ja,sv}.po, fallback is English
  - `t(msgid)` = gettext, `tc(context, msgid)` = pgettext; language via `--language`, `LANGUAGE`/`LC_ALL`/`LC_MESSAGES`/`LANG`
  - Dev builds: core/build.rs compiles po/*.po via msgfmt; installed builds load from `<prefix>/share/locale` (Flatpak: /app/share/locale); see po/README.md
  - Environment-based language detection (LANGUAGE, LC_ALL, LANG)
- **sorting.rs**: `SortMode` enum and sorting functions
  - Topic (+project), Location (@context), Date (due:)
- **search.rs**: `SearchQuery` / `SearchMatch` — search shared by GUI and CLI, mirrored in `webapp/app/services/search.py`
  - `+frag`/`@frag` words filter by project/place (substring, case-insensitive) and count as primary hits
  - Remaining text in the title = primary; only in project, place or note = secondary (listed after the primary sections)
- **filter.rs**: `TodoFilter` / `DueRange` — list filter shared by GUI and CLI, mirrored in `webapp/app/services/filters.py`
  - Ranges: any, overdue, today, tomorrow, week (7 days), month (30 days), undated; bounded ranges include overdue, never "sometime"
  - Projects/places: any-of, case-insensitive, `NO_TAG` ("") = without project/place
  - Stored in `Preferences.filter`; `effective_filter()` maps the old `show_due_only` to "due by today, undated kept"

### GUI App (gui/)

- **main.rs**: Entry point, argument parsing (--database, --language)
- **ui.rs**: GTK4/libadwaita UI (~7000 lines); needs libadwaita ≥ 1.7
  - Header: All/My Day toggle; sorting, completed tasks and filters share one popover, a banner names the active filter
  - Rows: postpone buttons appear on hover/focus only, everything is also in the row menu (⋮, right-click)
  - Features: search, voice transcription (Whisper), AI task parsing
  - Preferences: WebDAV config, AI settings, display preferences

### CLI App (cli/)

- **main.rs**: Clap-based argument parsing
- **commands.rs**: Implementation of all CLI commands
- **output.rs**: Colored terminal output and JSON formatting

### Web App (webapp/)

Modular Flask application with proper separation of concerns:

```
webapp/
├── app/
│   ├── __init__.py          # Flask app factory
│   ├── config.py            # Configuration classes
│   ├── extensions.py        # Flask extensions (CSRF, OAuth)
│   ├── exceptions.py        # Custom exception classes
│   ├── models/
│   │   └── todo.py          # TodoItem dataclass, regex patterns
│   ├── services/
│   │   ├── parser.py        # parse_line, extract_title
│   │   ├── storage.py       # read/write (local + WebDAV)
│   │   ├── todo_service.py  # CRUD operations
│   │   ├── date_service.py  # Date calculations, next_due_date
│   │   ├── sorting.py       # Sort key functions
│   │   ├── ai_service.py    # AI parsing, context building
│   │   ├── search.py        # SearchQuery (mirror of core/src/search.rs)
│   │   ├── filters.py       # TodoFilter (mirror of core/src/filter.rs)
│   │   ├── undo_service.py  # Session-based undo
│   │   ├── share_service.py # Public share links scoped to one +project/@context
│   │   ├── push_service.py  # Web Push reminders
│   │   ├── ical_service.py  # VTODO ↔ Markdown line
│   │   ├── caldav_service.py # CalDAV task store
│   │   └── embedding_service.py # Semantic embeddings (mirror of core/src/embeddings.rs)
│   ├── routes/
│   │   ├── main.py          # Index, language
│   │   ├── auth.py          # Login, OIDC
│   │   ├── todo.py          # Toggle, postpone, edit, delete
│   │   ├── api.py           # JSON API endpoints
│   │   ├── share.py         # Public share pages /s/<token> (no login)
│   │   └── caldav.py        # CalDAV protocol under /caldav/
│   └── utils/
│       ├── due_view.py      # Relative due labels, date-view horizons
│       ├── markers.py       # generate_marker
│       ├── feedback.py      # Feedback links (mirror of core/src/feedback.rs)
│       ├── escaping.py      # escape/unescape_note
│       └── helpers.py       # parse_flag, format helpers
├── static/
│   ├── css/styles.css
│   └── js/
│       ├── app.js           # Main entry point
│       └── modules/         # ES6 modules (api, modal, drag-drop, etc.)
├── templates/               # Jinja2 templates
├── tests/                   # pytest test suite
├── README.md                # Setup and all environment variables
├── docker-compose.example.yml
├── run.py                   # Entry point
├── app.py                   # Legacy entry point (deprecated)
├── requirements.txt
└── pyproject.toml           # Project configuration
```

**JS Modules (static/js/modules/):**
- **drag-drop.js**: Drag-and-drop between section groups (projects/contexts) with mouse and touch (long-press) support
- **swipe.js**: Swipe gestures on todo items (right=complete, left=postpone)
- **auto-reload.js**: Background partial reload every 30s
- **pull-refresh.js**: Pull-to-refresh on mobile
- **api.js**: CSRF-aware fetch wrapper
- **modal.js**: Edit modal with bottom-sheet on mobile
- **todo-actions.js**: Toggle, postpone, group postpone
- **ai.js**: Smart Add with Ollama/LLM parsing
- **filters.js**: Filter UI state management
- **keyboard.js**: Keyboard shortcuts
- **voice.js**: Web Speech API voice input
- **push.js**: Settings toggle for Web Push reminders (subscribes via /static/sw.js)
- **menus.js**: `<details class="menu">` popups (group actions, filters) and expandable todo rows (note, postpone, edit); keeps the open row across partial reloads
- **add-preview.js**: Live preview under the add line of the +project/@place/due:/rec: tokens the server will recognize
- **autocomplete.js**: Title autocomplete for the add and edit inputs
- **bulk-select.js**: Multi-select mode with bulk actions
- **date-picker.js**: Date picker shared by modal and edit page
- **myday.js**: "My Day" planning actions
- **share.js** / **shared-view.js**: Share-link dialog / the public shared page
- **undo-toast.js**: Undo toast after destructive actions

**Key Services:**
- **parser.py**: Regex patterns matching Rust core, parse_line, extract_title
- **utils/due_view.py**: Relative due dates for the list ("Morgen, 10:00") and the time horizons of the date view (overdue … no date)
- **storage.py**: Unified storage abstraction (local + WebDAV)
- **todo_service.py**: load_todos, toggle_todo, add_todo, delete_todo
- **search.py**: `SearchQuery` (mirror of core/src/search.rs)
- **filters.py**: `TodoFilter` (mirror of core/src/filter.rs); persisted in settings.json as `filter_due`, `filter_undated`, `filter_projects`, `filter_contexts`
- **ai_service.py**: Ollama/LLM integration for natural language parsing
- **push_service.py**: Web Push reminders — VAPID key, subscriptions, background loop (one gunicorn worker sends, chosen by file lock)
- **ical_service.py**: iCalendar VTODO ↔ Markdown line conversion (icalendar)
- **caldav_service.py**: CalDAV tasks: one list `Reinschrift` (projects/places as `#x @y` after the title; `#x`/`+x` from the device = project, a removed tag is removed; device VALARMs — time and location — kept per marker in caldav.json with the due they were set for; served back as sent, but a fixed-time alarm moves with a due date changed elsewhere, because iOS shows it as the date), CTag/ETag, UID↦marker mapping (caldav.json + flock), gravestones for DELETE+PUT moves; reads never write the todo file, each PUT/DELETE is one fingerprint-guarded write

**Routes (Blueprints):**
- `main_bp`: Index view, language selection
- `auth_bp`: Login (form + OIDC), logout
- `todo_bp`: Toggle, postpone, edit, delete, add
- `api_bp`: JSON endpoints (/api/todo, /api/parse, /api/add, /api/move-to-section, /api/shares/<name>)
- `share_bp`: Public share pages `/s/<token>` (view, toggle, add) — the token is the capability
- `caldav_bp`: CalDAV protocol (PROPFIND, REPORT, GET, PUT, DELETE); Basic auth, CSRF-exempt, registered under `/caldav/` when CALDAV_ENABLED; logs every request as `CalDAV <method> <path> Depth=… -> <status>` (gunicorn has no access log)

## Shell Extension: extensions.gnome.org Review

Reviewed by hand; versions 2 and 3 were rejected on 2026-12-20 as AI-generated. Reviews are public: `https://extensions.gnome.org/review/76575` lists all versions. Before an upload, read the [review guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html) and [best practices](https://gjs.guide/extensions/review-guidelines/best-practices.html), and check what Shexli does not catch:

- `destroy()` order: main loop sources, signals, children, `super.destroy()`. The class that creates a resource also cleans it up. No `_destroyed`/`_enabled` flags; cancel pending work with a `Gio.Cancellable`.
- Remove an existing timeout/idle source directly before creating a new one.
- No `try/catch` around code that cannot throw, no `?.` on things that always exist, no comments that narrate the code.
- `constructor()` instead of `_init()`, `console.error()` instead of `log()`/`logError()`, no synchronous file IO.
- `St.Icon` instead of Unicode symbols or emojis in the UI.
- `metadata.json`: `url` is the GitHub repository; only released Shell versions.
- The ZIP contains only what is needed: no `.po`, scripts, tests or compiled schemas (`install.sh --pack`, then `unzip -l`).
- Shexli has no open findings (exception: EGO-M-004 for Shell 51, its maximum is hard-coded to 50 as of 2026-12).
- The maintainer has read the code and can explain it.

## Markdown Todo Format

```markdown
- [ ] Task title +project @context due:2026-01-20 ^ID123 rec:weekly ~note:"Additional details"
- [x] Completed task ✅ 2026-01-15
```

**Parsed fields**: title, project (+), context (@), due date, reference ID (^), recurrence (rec:), note (~note:), completion status (✅)

## Key Dependencies

**Core**: anyhow, chrono, regex, serde, serde_json, reqwest, once_cell

**GUI**: reinschrift-core, gtk4/adw (0.8/0.6), whisper-rs, cpal, tokio

**CLI**: reinschrift-core, clap (4), colored (2)

**Python**: Flask, markdown, requests, Flask-WTF, Authlib

## Versioning & Release

Before every commit, update the version and all Flatpak manifests. There are two kinds of
release — **dev versions** for day-to-day commits and **bundled releases** that reach users:

| | Dev version | Bundled release |
|---|---|---|
| Version | `1.2.1-dev.1`, `1.2.1-dev.2`, … | `1.2.1` |
| Installed | local Flatpak (`--user`) only | local Flatpak, Flathub, AUR |
| Tag push builds | webapp image `:1.2.1-dev.1` (not `latest`), no GitHub release | webapp image `:1.2.1` + `latest`, GitHub release with Flatpak bundle |

Why: every Flathub update is a download for every active install (~250). Several updates a
week look like churn to users; bundle a few dev versions into one patch release instead.

1. **Increment version**:
   - From a release `X.Y.Z` the next dev version is the *next patch* plus `-dev.1`: `1.2.0` → `1.2.1-dev.1`. From a dev version, count up: `1.2.1-dev.1` → `1.2.1-dev.2`.
   - Bundling drops the suffix: `1.2.1-dev.3` → `1.2.1`.
   - Every numeric component counts 0–9 and then carries, like an odometer: if patch would pass 9, reset it to 0 and increment minor; if minor would pass 9, reset it to 0 and increment major. No component ever exceeds 9. (e.g. 0.1.9 → 0.2.0-dev.1, and 0.9.9 → 1.0.0-dev.1)
   - Use a bundled release directly (no dev phase) only for urgent fixes.
2. **Update files**:
   - `Cargo.toml` — `version` field in `[workspace.package]`
   - `webapp/pyproject.toml` — `version` field in `[project]` (same string; PEP 440 reads `1.2.1-dev.1` as `1.2.1.dev1`)
   - `me.dumke.Reinschrift.yml` — `tag:` value
   - `me.dumke.Reinschrift.metainfo.xml` — add a new `<release>` entry at the top of `<releases>` with today's date. Dev versions get `type="development"`. When bundling, **merge all `-dev.N` entries into the one release entry and delete them** — AppStream sorts `1.2.1-dev.1` *after* `1.2.1`, so a leftover dev entry would outrank the real release on Flathub.
3. **Commit message**: Prefix with `v<version>:` (e.g. `v1.2.1-dev.1: Add feature X`, `v1.2.1: …`)

### Publishing after the tag

Only bundled releases are published (Flathub, AUR); `flathub_publish.sh` refuses dev versions.
The Flatpak manifest in this repo is the template; the package itself lives in a
separate checkout of `github.com/flathub/me.dumke.Reinschrift`. When copying the
manifest over, add a `commit:` line next to `tag:` with the commit behind the tag
(`git rev-parse v<version>^{commit}` — not the SHA of the annotated tag object).
Flathub's linter requires tag and commit together; the value cannot live in this
repo's manifest because it only comes into existence with the release commit.

## Environment Variables

Desktop/CLI: `TODOS_DB_PATH` (only used while no database path is saved in the preferences; `--database` always wins)

Web (full table in `webapp/README.md`): `TODOS_DB_PATH`, `CONFIG_PATH`, `SECRET_KEY`, `APP_USER`, `APP_PASSWORD`, `OIDC_*`, `WEBDAV_*`, `OLLAMA_URL`, `OLLAMA_MODEL`, `AI_TIMEOUT_SECS`, `SEMANTIC_ENABLED`, `EMBEDDING_MODEL`, `TZ` (due dates are local time), `PUSH_ENABLED`, `PUSH_LEAD_MINUTES`, `PUSH_ALL_DAY_TIME`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`

CalDAV (iOS Reminders sync): `CALDAV_ENABLED` (default ``false``), `CALDAV_USER`, `CALDAV_PASSWORD` (fall back to `APP_USER`/`APP_PASSWORD`). Persists uid↦marker mappings, device alarms and gravestones in ``caldav.json`` next to ``CONFIG_PATH``. All tasks are in one list, "Reinschrift"; projects and places are appended to the title (``… #Garten @Daheim``); iOS has no real tags for CalDAV lists, so they are plain text there. Every incoming VALARM is logged (`CalDAV alarm from device for …`). Completed tasks from the last 30 days appear on the device; older ones stay in the file only. The settings page shows server and user, never the password. iOS must reach the server via HTTPS; the reverse proxy must forward ``PROPFIND`` and ``REPORT``.
