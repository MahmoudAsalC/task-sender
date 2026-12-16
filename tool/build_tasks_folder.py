r"""Builds a clean "Course / Level / Session.pdf" tasks folder for Task Sender
from the messy "Discovery Content 2025" content tree.

Only send-ready PDFs (parent summaries, homework/tasks, session summaries)
are copied, plus the Scratch task videos, which are saved next to their PDF
with the same name ("Task 1.pdf" + "Task 1.mp4") so the app sends them
together. PowerPoint task sheets (Cyber Security) are converted to PDF with
Microsoft PowerPoint in "local" mode; "phone" mode skips them.
The original folder is never modified.

Two modes:

  local  — build the clean folder on this PC from a local copy of the
           content, then push it to the phone with adb:
      python tool/build_tasks_folder.py local "Discovery Content 2025" out/"Discovery Tasks"
      adb shell rm -rf "/sdcard/Discovery Tasks"
      adb push out/"Discovery Tasks" /sdcard/

  local --zip — also writes out/"Discovery Tasks.zip": upload it to Google
           Drive, share "Anyone with the link", and paste that link in the
           app (Get the tasks → Download from Google Drive).

  phone  — build it on the phone from the copy already there:
      adb shell 'cd "/sdcard/Discovery Content 2025" && find . -type f \( -iname "*.pdf" -o -iname "*.mp4" \)' > pdfs.txt
      python tool/build_tasks_folder.py phone pdfs.txt build.sh MAP.csv
      adb push build.sh MAP.csv /data/local/tmp/ && adb shell sh /data/local/tmp/build.sh

Both accept --only PREFIX (repeatable). Default: "Programming Content/",
"AI/" and "CyberSecurity/"; --only "" takes everything (Kits, Robot, …).
A MAP.csv (new path → original path) is written into the output folder.

To change where a file goes, edit RULES below. Each rule is
(regex on the source path, course, level, session-name template); regex
groups are available in level/session as {1}, {2}, ...
"""

import argparse
import csv
import os
import re
import shutil
import sys

N = r"(\d+)"
PP = r"(?:pdf|pptx)"  # a PDF, or a PowerPoint file converted to PDF

# Order matters: the first matching rule wins. A rule with course None
# explicitly skips the file.
RULES = [
    # ---- Skipped on purpose -------------------------------------------
    (r"For Parents OLD/", None, None, None),             # outdated copies
    (r"_task_ans\.pdf$", None, None, None),              # answer keys
    (r"CSS Basic  \(LEVEL 2\)/S5/Task/", None, None, None),  # misplaced HTML file

    # ---- AI track (top-level "AI/", lvl1 … lvl7) -----------------------
    # Slides and task sheets come as PDF and/or PowerPoint (PP): a PDF wins,
    # otherwise the PowerPoint is converted. Solutions are never copied.
    # Task rules come before summary rules: "L3_S1_..." would match both.
    (r"[_ ]Solutions?\.(?:pdf|pptx)$", None, None, None),
    (rf"^\./AI/lvl1/Level1_Session{N}_Task\.{PP}$",
     "AI", "L1 - Python Basics", "Session {1} - Task"),
    (rf"^\./AI/lvl2/Level2_Session{N}_Task\.{PP}$",
     "AI", "L2 - Python OOP", "Session {1} - Task"),
    (rf"^\./AI/lvl2/Level2_Session{N}\.{PP}$",
     "AI", "L2 - Python OOP", "Session {1} - Summary"),
    (rf"^\./AI/lvl3/L3_S{N}_Tasks?\.{PP}$",
     "AI", "L3 - Statistics", "Session {1} - Task"),
    (rf"^\./AI/lvl3/L3_S{N}_[^/]+\.{PP}$",
     "AI", "L3 - Statistics", "Session {1} - Summary"),
    (rf"^\./AI/lvl4/Session{N}_Task\.{PP}$",
     "AI", "L4 - NumPy", "Session {1} - Task"),
    (rf"^\./AI/lvl4/Level4_NumPy_Session{N}_[^/]+\.{PP}$",
     "AI", "L4 - NumPy", "Session {1} - Summary"),
    (rf"^\./AI/lvl5/L5_S{N}_Task\.{PP}$",
     "AI", "L5 - Pandas", "Session {1} - Task"),
    (rf"^\./AI/lvl5/L5_S{N}_[^/]+\.{PP}$",
     "AI", "L5 - Pandas", "Session {1} - Summary"),
    (rf"^\./AI/lvl6/Level6_ML_Session{N}_Task\.{PP}$",
     "AI", "L6 - ML Foundations", "Session {1} - Task"),
    (rf"^\./AI/lvl6/Level6_ML_Session{N}_[^/]+\.{PP}$",
     "AI", "L6 - ML Foundations", "Session {1} - Summary"),
    (rf"^\./AI/lvl7[^/]*/Session{N}_Task\.{PP}$",
     "AI", "L7 - Classification", "Session {1} - Task"),
    (rf"^\./AI/lvl7[^/]*/Level7_Classification_Session{N}_[^/]+\.{PP}$",
     "AI", "L7 - Classification", "Session {1} - Summary"),

    # ---- Cyber Security (top-level "CyberSecurity/", lvl1, lvl2) -------
    # Session summaries are PDFs. Task sheets use the exported "Task.pdf"
    # when there is one, else a local build converts the "Task.pptx"
    # (see CONVERT_TO_PDF). Solutions are skipped.
    (r"^\./CyberSecurity/[^/]+/Solutions/", None, None, None),
    (rf"^\./CyberSecurity/lvl{N}/Cyber Security Level \d+ [–-] Session {N} [^/]+\.pdf$",
     "Cyber Security", "L{1}", "Session {2} - Summary"),
    (rf"^\./CyberSecurity/lvl{N}/Tasks/Session {N} - [^/]+ - Task\.(?:pdf|pptx)$",
     "Cyber Security", "L{1}", "Session {2} - Task"),

    # ---- Robotics -----------------------------------------------------
    (rf"^\./robot/Level {N}/[Pp]arents/Robotics Course Level \d+ ?_Session {N}\.pdf$",
     "Robot", "L{1}", "Session {2}"),
    (rf"^\./robot/Level 4/parents/ROBOT_LEVEL4 \({N}\)\.pdf$",
     "Robot", "L4", "Session {1}"),
    (rf"^\./robot/LEVEL 8/level 8/parent/[Ss]ession {N}\.pdf$",
     "Robot", "L8", "Session {1}"),

    # ---- LEGO / Spike / WeDo kits (parent summaries) ------------------
    (rf"^\./Kits Content/LEGO \(Level 3\)/Level {N} For Parents/Session {N}\.pdf$",
     "Lego", "L{1}", "Session {2}"),
    (rf"^\./Kits Content/Spike Essential \(Level 2\)/Level {N} For Parents/Session {N}\.pdf$",
     "ESS - Spike Essential", "L{1}", "Session {2}"),
    (rf"^\./Kits Content/Spike Prime \(Level 4\)/Spike Prime Basic Content/Level {N} For Parents/Session {N}\.pdf$",
     "Spike Prime", "Basic L{1}", "Session {2}"),
    (rf"^\./Kits Content/Spike Prime \(Level 4\)/Spike Prime ADVContent/Level {N} For Parents/LEVEL ?\d+ [Ss]ession {N} ?\.pdf$",
     "Spike Prime", "Advanced L{1}", "Session {2}"),
    (rf"^\./Kits Content/Wedo \(Level 1\)/Wedo Basic/Level {N} For Parents/Session {N}\.pdf$",
     "Wedo", "Basic L{1}", "Session {2}"),
    (rf"^\./Kits Content/Wedo \(Level 1\)/Wedo Advance/Level {N} For Parents/(?i:level) \d+ Session {N}\.pdf$",
     "Wedo", "Advanced L{1}", "Session {2}"),

    # ---- Programming: task sheets --------------------------------------
    # Python (LEVEL4), 2025-12 layout: "L<n>- <name>/s<k>/{Summary session k,taskk}.pdf"
    (rf"^\./Programming Content/Python \(LEVEL4\)/L{N}- Python ([^/]+)/s{N}/Summary session \d+\.pdf$",
     "Python", "L{1} - {2}", "Session {3} - Summary"),
    (rf"^\./Programming Content/Python \(LEVEL4\)/L{N}- Python ([^/]+)/s{N}/task\s*\d+\.pdf$",
     "Python", "L{1} - {2}", "Session {3} - Task"),

    (rf"^\./Programming Content/C\+\+ \(LEVEL 5\)/LEVEL {N}/LEVEL \d+ TASKS/C\+\+ L\d+ Task {N}\.pdf$",
     "C++", "L{1}", "Task {2}"),
    (rf"^\./Programming Content/Mobile App \(LEVEL 2\)/App Inventor Basic \(LEVEL 1\)/Mobile app Tasks \(Level 1\)/Mobile App Task {N}\.pdf$",
     "Mobile App", "L1 - App Inventor Basic", "Task {1}"),
    (rf"^\./Programming Content/Mobile App \(LEVEL 2\)/App Inventor Advanced \(LEVEL 2\)/Mobile app Tasks \(Level 2\)/Mobile App Task {N}\.pdf$",
     "Mobile App", "L2 - App Inventor Advanced", "Task {1}"),
    (rf"^\./Programming Content/Web \(LEVEL 3\)/Java Script Project Junior \(LEVEL 7\)/Java Script Project Junior Tasks/JS Project JR Task {N}\.pdf$",
     "Web", "L7 - JS Project Junior", "Task {1}"),

    # ---- Scratch ---------------------------------------------------------
    (rf"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch \(L1 & L2\)/Scratch Basic \(LEVEL 1\)/Scratch Basic Tasks/[Tt]ask {N}/[Tt]ask \d+\.(?:pdf|mp4)$",
     "Scratch", "L1 - Basic", "Task {1}"),
    (rf"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch \(L1 & L2\)/Scratch Advanced \(LEVEL 2\)/Scratch Advanced Tasks/Task {N} Adv/[Tt]ask \d+ Adv\.(?:pdf|mp4)$",
     "Scratch", "L2 - Advanced", "Task {1}"),
    (r"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch \(L1 & L2\)/Scratch Basic \(LEVEL 1\)/Summary/(.+?) ?-? ?Summary\.pdf$",
     "Scratch", "L1 - Basic", "Summary {1}"),
    (r"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch \(L1 & L2\)/Scratch Advanced \(LEVEL 2\)/Summary/(.+?) ?-? ?Summary\.pdf$",
     "Scratch", "L2 - Advanced", "Summary {1}"),
    (r"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch AI \(L3 & L4\)/Scratch Ai Basic \(Level 3\)/Summary/Summary session (.+)\.pdf$",
     "Scratch", "L3 - AI Basic", "Summary Session {1}"),
    (r"^\./Programming Content/Scratch \(LEVEL 1\)/Scratch AI \(L3 & L4\)/Scratch Ai Advanced \(Level 4\)/Summary/Summary session (.+)\.pdf$",
     "Scratch", "L4 - AI Advanced", "Summary Session {1}"),

    # ---- Web: per-session summary + homework ----------------------------
    (rf"^\./Programming Content/Web \(LEVEL 3\)/(HTML|CSS Basic|CSS Advanced|CSS Project|Java Script Basic|Java Script Advanced) +\(LEVEL {N}\)/S{N}/Summary/[^/]+\.pdf$",
     "Web", "L{2} - {1}", "Session {3} - Summary"),
    (rf"^\./Programming Content/Web \(LEVEL 3\)/(HTML|CSS Basic|CSS Advanced|Java Script Basic|Java Script Advanced) +\(LEVEL {N}\)/S{N}/Tasks/[^/]+\.pdf$",
     "Web", "L{2} - {1}", "Session {3} - Homework"),
]

DEFAULT_ONLY = ("Programming Content/", "AI/", "CyberSecurity/")

# Files the tool looks at. Videos are only copied where a rule matches them
# (Scratch task videos, sent together with their task PDF).
INCLUDED_EXTENSIONS = (".pdf", ".mp4", ".pptx")

# Source types that are converted to PDF instead of copied (the app only
# sends PDFs). Needs Microsoft PowerPoint, so only "local" mode on Windows.
CONVERT_TO_PDF = (".pptx",)

COMPILED = [(re.compile(p), c, l, s) for p, c, l, s in RULES]

# The naming convention (see "NAMING RULES.md" in the content folder):
#   <Course>/L<n> - <Level name>/Session <n> - <Task|Summary|Homework>.<pdf|pptx|mp4>
# anywhere in the tree. Such files are copied as they are, whatever --only
# says, and need no rule above. Solutions don't match, so they are skipped.
CONVENTION = re.compile(
    r"(?:^\./|/)(?P<course>[^/]+)/(?P<level>L\d+(?: - [^/]+)?)/"
    r"(?P<session>Session \d+ - (?:Task|Summary|Homework))\.(?P<ext>pdf|pptx|mp4)$"
)

# Folder names that differ from the course name shown in the app.
COURSE_ALIASES = {"CyberSecurity": "Cyber Security"}


def tidy(text: str) -> str:
    """Normalises session labels: "S4,5,6" → "S4-6", "2&3" → "2-3"."""
    text = re.sub(r"\s*[,&]\s*S?", "-", text)
    text = re.sub(r"(\d+)(?:-\d+)*-(\d+)", r"\1-\2", text)
    text = text.replace("Java Script", "JavaScript")
    return re.sub(r"\s+", " ", text).strip()


def classify(path: str):
    m = CONVENTION.search(path)
    if m:
        course = COURSE_ALIASES.get(m["course"], m["course"])
        ext = ".pdf" if m["ext"] == "pptx" else "." + m["ext"]
        return course, m["level"], m["session"] + ext
    for regex, course, level, session in COMPILED:
        m = regex.search(path)
        if not m:
            continue
        if course is None:
            return None
        groups = {str(i): g for i, g in enumerate(m.groups(), start=1)}
        fmt = lambda t: tidy(re.sub(r"\{(\d+)\}", lambda x: groups[x.group(1)], t))
        ext = os.path.splitext(path)[1].lower()
        if ext in CONVERT_TO_PDF:
            ext = ".pdf"
        return course, fmt(level), fmt(session) + ext
    return None


def sh_quote(s: str) -> str:
    return "'" + s.replace("'", "'\\''") + "'"


def map_paths(paths, only):
    """Returns [(source_path, new_relative_path)] or raises on duplicates.

    A ready-made PDF wins over a PowerPoint file mapped to the same target
    ("Task.pdf" next to "Task.pptx"); the PowerPoint is then not converted.
    [only] is a list of path prefixes; an empty string matches everything.
    """
    prefixes = tuple(only)
    seen = {}
    wanted = (p for p in paths if p[2:].startswith(prefixes) or CONVENTION.search(p))
    for path in sorted(wanted):
        target = classify(path)
        if target is None:
            continue
        rel = "/".join(target)
        if rel in seen:
            kept = seen[rel]
            if needs_conversion(kept) != needs_conversion(path):
                seen[rel] = kept if needs_conversion(path) else path
                continue
            raise SystemExit(f"DUPLICATE target {rel}:\n  {kept}\n  {path}")
        seen[rel] = path
    return sorted(((src, rel) for rel, src in seen.items()), key=lambda m: m[0])


def needs_conversion(src: str) -> bool:
    return os.path.splitext(src)[1].lower() in CONVERT_TO_PDF


# Reads "source<TAB>target" lines from the file in $env:JOBS and saves each
# PowerPoint file as PDF (ppSaveAsPDF = 32), in one PowerPoint session.
_PPT_TO_PDF_PS = r"""
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
try {
  foreach ($line in Get-Content -LiteralPath $env:JOBS -Encoding UTF8) {
    if (-not $line) { continue }
    $src, $dst = $line -split "`t", 2
    # Open2007(file, ReadOnly, Untitled, WithWindow, OpenAndRepair): some
    # exported decks only open with PowerPoint's repair.
    $pres = $app.Presentations.Open2007($src, -1, 0, 0, -1)
    try { $pres.SaveAs($dst, 32) } finally { $pres.Close() }
  }
} finally { $app.Quit() }
"""


def convert_to_pdf(jobs) -> None:
    """Converts [(source.pptx, target.pdf)] with Microsoft PowerPoint."""
    if not jobs:
        return
    if os.name != "nt":
        raise SystemExit("Converting PowerPoint tasks to PDF needs Windows + PowerPoint.")
    import subprocess
    import tempfile
    with tempfile.NamedTemporaryFile("w", suffix=".txt", encoding="utf-8",
                                     delete=False) as f:
        for src, dst in jobs:
            f.write(f"{src}\t{dst}\n")
        jobs_file = f.name
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", _PPT_TO_PDF_PS],
            env={**os.environ, "JOBS": jobs_file}, check=True,
        )
    finally:
        os.remove(jobs_file)
    missing = [dst for _, dst in jobs if not os.path.isfile(dst)]
    if missing:
        raise SystemExit("PowerPoint did not produce:\n  " + "\n  ".join(missing))
    print(f"{len(jobs)} PowerPoint tasks converted to PDF")


def write_map(path, mapped):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["new_path", "original_path"])
        for src, rel in mapped:
            w.writerow([rel, src[2:]])


def run_local(args) -> int:
    src_root = os.path.abspath(args.src_dir)
    out_root = os.path.abspath(args.out_dir)
    if not os.path.isdir(src_root):
        raise SystemExit(f"Source folder not found: {src_root}")
    try:
        inside = os.path.commonpath([src_root, out_root]) == src_root
    except ValueError:  # different drives on Windows
        inside = False
    if inside:
        raise SystemExit("The output folder must not be inside the source folder.")

    paths = []
    for dirpath, _, files in os.walk(src_root):
        for name in files:
            if name.lower().endswith(INCLUDED_EXTENSIONS):
                rel = os.path.relpath(os.path.join(dirpath, name), src_root)
                paths.append("./" + rel.replace(os.sep, "/"))
    mapped = map_paths(paths, args.only)

    if os.path.exists(out_root):
        if not os.path.isfile(os.path.join(out_root, "MAP.csv")):
            raise SystemExit(
                f"{out_root} exists and was not made by this tool; refusing to replace it."
            )
        shutil.rmtree(out_root)
    conversions = []
    for src, rel in mapped:
        dst = os.path.join(out_root, *rel.split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        source = os.path.join(src_root, *src[2:].split("/"))
        if needs_conversion(src):
            conversions.append((source, dst))
        else:
            shutil.copy2(source, dst)
    convert_to_pdf(conversions)
    write_map(os.path.join(out_root, "MAP.csv"), mapped)
    print(f"{len(mapped)} files copied into {out_root}")

    if args.zip:
        # "<out>/../Discovery Tasks.zip" containing the "Discovery Tasks/" folder,
        # ready to upload to Google Drive for the app's "Download from Drive".
        parent, name = os.path.split(out_root)
        archive = shutil.make_archive(
            os.path.join(parent, name), "zip", root_dir=parent, base_dir=name
        )
        size_mb = os.path.getsize(archive) / (1024 * 1024)
        print(f"Zip for Google Drive: {archive} ({size_mb:.1f} MB)")
    return 0


def run_phone(args) -> int:
    with open(args.pdf_list, encoding="utf-8") as f:
        paths = [line.strip() for line in f if line.strip()]
    mapped = map_paths(paths, args.only)
    # The phone cannot convert PowerPoint files; use "local" mode for those.
    skipped = [src for src, _ in mapped if needs_conversion(src)]
    if skipped:
        print(f"Skipping {len(skipped)} PowerPoint files (use local mode to convert them)")
        mapped = [(src, rel) for src, rel in mapped if not needs_conversion(src)]

    with open(args.out_script, "w", encoding="utf-8", newline="\n") as out:
        out.write("set -e\n")
        out.write(f"rm -rf {sh_quote(args.dst)}\n")
        for src, rel in mapped:
            dst = f"{args.dst}/{rel}"
            out.write(f"mkdir -p {sh_quote(dst.rsplit('/', 1)[0])}\n")
            out.write(f"cp {sh_quote(args.src + '/' + src[2:])} {sh_quote(dst)}\n")
        out.write(f"cp /data/local/tmp/MAP.csv {sh_quote(args.dst + '/MAP.csv')}\n")
        out.write(f"echo copied {len(mapped)} files\n")
    write_map(args.map_csv, mapped)
    print(f"{len(mapped)} of {len(paths)} PDFs mapped")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="mode", required=True)

    local = sub.add_parser("local", help="build the folder on this PC")
    local.add_argument("src_dir")
    local.add_argument("out_dir")
    local.add_argument("--zip", action="store_true",
                       help="also write <out_dir>.zip to upload to Google Drive")

    phone = sub.add_parser("phone", help="generate a script that builds it on the phone")
    phone.add_argument("pdf_list")
    phone.add_argument("out_script")
    phone.add_argument("map_csv")
    phone.add_argument("--src", default="/sdcard/Discovery Content 2025")
    phone.add_argument("--dst", default="/sdcard/Discovery Tasks")

    for p in (local, phone):
        p.add_argument("--only", action="append",
                       help='only take PDFs under this path; repeatable '
                            '(default: "Programming Content/" and "AI/"; '
                            '"" = everything)')

    args = ap.parse_args()
    if not args.only:
        args.only = list(DEFAULT_ONLY)
    return run_local(args) if args.mode == "local" else run_phone(args)


if __name__ == "__main__":
    sys.exit(main())
