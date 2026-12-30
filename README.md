# Task Sender

Installable web app (PWA) for instructors to send session task PDFs to
class groups through **one WhatsApp number** (the group admin/assistant
who forwards them). Works on **iPhone and Android**, offline too. History
stays on the phone: no accounts.

The app is hosted on **GitHub Pages**. Instructors open the link once and
add it to their home screen.

## How it works

1. **My Groups** lists your classes from the schedule sheet, by day
   (Fri → Thu), with today's groups on top and the last task sent to each.
   **Pull down** (or tap refresh) to read the latest schedule from the sheet.
2. Tap a group → pick **Course → Level → Session**. A session's task and
   summary are one item and are sent together. The course folder
   closest to the group's course name is pre-selected. PDFs already sent to
   that group show **Sent ✓ date**.
3. **Preview & send** shows the files and an editable caption. *Send as
   link* opens the recipient's WhatsApp chat with one message: the caption
   and a link to each file (task, summary and, if there is one, the video).
4. Press send in WhatsApp. Back in the app, answer **Did you send it?**
   Yes → saved to History.

> A web page can't open a specific WhatsApp chat with a file attached (the
> old Android app could), so the app sends links to the published files.

## For instructors: install

| Phone | Steps |
|---|---|
| iPhone | Open the link in **Safari** → Share button → **Add to Home Screen**. |
| Android | Open the link in **Chrome** → **Install** (or menu ⋮ → *Install app*). |

The first launch asks for your name (from the schedule) and confirms the
recipient number (the tasks number, +201055011413, is filled in). Change
them, the caption template and the theme in **Settings**.
**Settings → Refresh the app** gets the newest version, tasks and schedule
right away; the history and settings stay.

On iPhone, keep using the home-screen app: Safari may clear a website's
data (your history) after 7 days without a visit, but not an installed
app's. **History → Export** saves a CSV backup.

## How content gets into the app

Browsers can't download from Google Drive / Sheets links directly (no
CORS), so the content is fetched **at build time** and published with the
app:

```
Google Drive tasks folder ─┐
                           ├─ npm run content ─► public/content/ ─► GitHub Pages
Schedule script ───────────┘   (scripts/build-content.ts)
      └── pull to refresh ─► saved on the phone
```

* `content/tasks/<Course>/<Level>/<file>`: the PDFs and task videos.
* `content/tasks.json`: the task tree, with a content hash per file so
  phones re-download only changed files.
* `content/schedule.json`: each instructor's regular groups. **The .xlsx
  itself is never published**, only the parsed groups (name, day, time,
  course).

The GitHub Actions workflow (`.github/workflows/deploy.yml`) does this on
every push to `main`, **every morning at 05:00 Cairo time**, and on demand.
After changing the tasks or the schedule, run it now from **Actions →
Deploy → Run workflow**. If Drive or Sheets can't be read, the build fails
and the previous version stays online.

The Discovery Drive folder link is built in (`scripts/build-content.ts`). If
it moves, set the repository variable `TASKS_DRIVE_LINK` (Settings → Secrets
and variables → Actions → Variables). It must be shared **Anyone with the
link → Viewer**.

### The schedule script

The schedule sheet is private, so the app reads it through a small Google
Apps Script named **Task Sender schedule**
([script.google.com](https://script.google.com)). It runs as the account that
made it, has read-only Drive access and returns only that one file. The app's
morning build and pull to refresh both use its link
(`src/core/content/schedule-source.ts`).

* **The sheet moved:** change `FILE_ID` in the script, then Deploy → Manage
  deployments → edit → Version: **New version** → Deploy. The link stays the
  same, so the app needs no change. The script's account must be able to open
  the new sheet, and it must be an uploaded `.xlsx` file.
* **Stop sharing it:** archive the deployment there.
* `SCHEDULE_SHEET_LINK` (a repository variable) makes the morning build read a
  public sheet instead; pull to refresh still uses the script.

> **Privacy:** the published site is public to anyone with its URL (it is
> marked `noindex`, so search engines skip it). That matches the "anyone
> with the link" sharing of the Drive folder. Anyone with the schedule
> script's link can also read the schedule.

### One-time GitHub setup

1. Repository **Settings → Pages → Build and deployment → Source: GitHub
   Actions**.
2. Push to `main` (or run the workflow). The site appears at
   `https://<user>.github.io/<repo>/`.

GitHub limits: 1 GB per site and 100 MB per file (the build skips files
over 95 MB). The current content is about 275 MB. Scheduled workflows
pause after 60 days without commits; re-enable them under Actions.

### Expected folder structure

```
Discovery Tasks/            ← the shared Drive folder
  Python/
    L1 - Basic/
      Session 1 - Task.pdf
      Session 10 - Task.pdf
  Scratch/
    L1 - Basic/
      Task 1.pdf
      Task 1.mp4            ← its link is sent with Task 1.pdf
```

Only `.pdf` files (and videos next to them) are used. Sessions are sorted
naturally (2 before 10).

### Building the tasks folder from the content tree

The original `Discovery Content 2025` tree mixes slides, code and kit files.
`tool/build_tasks_folder.py` copies only the send-ready PDFs (session
summaries, task/homework sheets, parent summaries) into a clean
`Discovery Tasks` folder with consistent names, plus a `MAP.csv`
(new path → original path). The original is never modified. By default
`Programming Content/`, `AI/` and `CyberSecurity/` are included; pass `--only ""` to add Kits
and Robot. Solution / answer-key PDFs are never copied. Only PDFs are used:
PowerPoint files are ignored, so export a deck to PDF to include it. The tool
copies the Scratch task videos automatically.

```bash
python tool/build_tasks_folder.py local "Discovery Content 2025" out/"Discovery Tasks"
```

Then upload `out/Discovery Tasks` to the shared Drive folder and run the
Deploy workflow.

**New content:** name it `<Course>/L<n> - <Level name>/Session <n> -
<Task|Slides|Summary|Homework>.<pdf|mp4>` anywhere in the content tree and the
tool copies it with no code change (see `NAMING RULES.md` in the content
folder and `CONVENTION` in the tool). Solutions are never copied.
To map an older, differently named layout, add a rule to `RULES`.

### Schedule sheet rules

* **One worksheet per instructor** (the real file): the instructor name is
  the sheet tab name.
* **One worksheet with several blocks**: each block starts with a row
  containing the instructor name.
* A grid header is any row with at least 4 day names (`Friday … Thursday`,
  any case, `Thurs`/`Thu` OK). Columns are detected from that row, so blocks
  can be offset.
* A row's time is the time cell to the left of the first day column
  (`10:00 AM`, `5:30 PM`, or a real Excel time).
* **Only the first grid of each block is used.** A second grid (usually
  under a `compensation` row) is ignored.
* Ignored cells: empty, `Day off` (any case), and cells without letters.
* A `تعويض` cell in the regular grid is shown as a group. It names no
  course, so the caption uses the course of the task you pick.
* The notes on the cells are shown by the notes button in My Groups. They
  hold students' names and phone numbers, so they are read from the sheet by
  the phone (your own groups only) and are never in the published content.
* Level tokens (`L1`, `l 6`, `Level 3`) and `online` / `pr` / `private` are
  removed from course names. Levels in the sheet are outdated, so you
  choose the level folder yourself.

### Caption template

Placeholders: `{course} {day} {time} {date} {level} {session}`.
`{date}` is the date of the group's nearest class day: today if the class
is today, otherwise the closer of the previous or next occurrence.
`{session}` is the PDF name without `.pdf`.

## Development

Requires Node.js 24+ (runs the TypeScript build script natively).

```bash
npm install
npm run content          # download tasks + schedule into public/content/
npm run dev              # http://localhost:5173
npm test
npm run build            # → dist/  (npm run preview to try the service worker)
```

`npm run content` also takes local sources, handy offline:

```bash
npm run content -- --tasks-dir "out/Discovery Tasks" --schedule-file test/fixtures/schedule.xlsx
```

To test the parser against the real sheet, put it at
`test/fixtures/schedule.xlsx` (git-ignored). Those tests are skipped
while the file is missing.

### Architecture

Vite + TypeScript, no UI framework, no runtime dependencies. Feature-first
layers (`features/<name>/{domain,data,presentation}`), shared code in
`src/core/`, wiring in `src/app/services.ts`.

* **domain**: pure logic (schedule grouping, folder matching, captions,
  history), no DOM.
* **data**: published content (`fetch` + validation), `localStorage`
  (settings, history, refreshed schedule), Web Share API, the schedule
  parser.
  Failures are returned as typed `Result` values.
* **presentation**: pages built with a tiny `h()` DOM helper
  (`src/ui/`), hash routing (`#/history`).
* `public/sw.js`: service worker for offline use (cached app shell,
  tasks list and schedule).

SheetJS (`xlsx`, from its official CDN; the npm registry copy is outdated)
is a separate file that phones only load to refresh the schedule.
