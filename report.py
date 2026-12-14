"""Local weekly hiring reports. Python 3.10+."""
import argparse
import csv
import re
import tempfile
import webbrowser
from collections import defaultdict
from datetime import date, datetime
from html import escape
from pathlib import Path

FIELDS = "Candidate Name|Email|Job Title|Hiring Manager|Status|Status Date".split("|")
RULES = {
    "assessment completed": (2, "Assessment complete", "Check call notes. If nobody reached out, call today."),
    "interview requested": (3, "Booking unconfirmed", "Check the calendar. Resend the booking link if needed."),
    "interview scheduled": (8, "Interview scheduled", "Check the appointment date. Record the outcome if past."),
    "new candidate": (8, "New application", "Review the application and record a decision."),
    "send assessment": (8, "Assessment pending", "Check delivery and follow up if incomplete."),
    "offer sent": (8, "Offer outstanding", "Check the deadline and confirm the candidate's decision."),
}
CLOSED = {"rejected", "hired", "withdrawn", "declined", "offer declined"}


def parse_day(value):
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%m/%d/%Y", "%Y/%m/%d",
                "%b %d, %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            pass
    return None


def analyze(path, today):
    groups = defaultdict(list)
    managers = defaultdict(list)
    review, duplicates, notices = [], [], []
    total = clear = 0
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, strict=True)
        headers = [h.strip().casefold() for h in next(reader, [])]
        missing = [h for h in FIELDS if h.casefold() not in headers]
        if not headers:
            return managers, [], ["Empty file. Check the export."], 0, 0, 0
        if missing or len(headers) != len(set(headers)):
            raise ValueError("Check repeated headers and missing columns " + ", ".join(missing))
        indexes = [headers.index(h.casefold()) for h in FIELDS]
        extra = [h for i, h in enumerate(headers) if i not in indexes and h != "assessment score"]
        if extra:
            notices.append("Ignored columns - " + ", ".join(extra))
        if indexes != sorted(indexes):
            notices.append("Matched reordered columns by name.")
        for number, row in enumerate(reader, 2):
            total += 1
            if len(row) != len(headers):
                review.append((number, "Check column count in source", " | ".join(row)))
                continue
            fields = tuple(row[i].strip() for i in indexes)
            name, email, job, manager, status, raw = fields
            if manager:
                managers[manager]
            errors = ["Missing " + h for h, v in zip(FIELDS, fields) if not v]
            if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                errors.append("Check email")
            stage = status.casefold()
            if status and stage not in RULES and stage not in CLOSED:
                errors.append("Unknown status")
            day = parse_day(raw) if raw else None
            if raw and (not day or day > today):
                errors.append("Invalid or future date")
            key = (email.casefold(), job.casefold()) if email and job else number
            groups[key].append((number, fields, errors, day))

    for group in groups.values():
        number, fields, errors, day = group[0]
        if any(item[1] != fields for item in group):
            for n, values, issues, _ in group:
                review.append((n, "; ".join(["Conflicting application"] + issues), " | ".join(values)))
            continue
        for n, *_ in group[1:]:
            duplicates.append((n, f"Duplicate of record {number}", " | ".join(fields)))
        if errors:
            review.append((number, "; ".join(errors), " | ".join(fields)))
            continue
        name, email, job, manager, status, raw = fields
        age = (today - day).days
        rule = RULES.get(status.casefold())
        if not rule or age < rule[0]:
            clear += 1
            continue
        threshold, reason, action = rule
        managers[manager].append((age, name, job, email, f"{reason} ({threshold}+ days)", action))
    if not total:
        notices.append("No applicant records. Check the export.")
    return managers, review + duplicates, notices, total, clear, len(duplicates)


def candidate_list(rows):
    cards = []
    for age, name, job, email, reason, action in rows:
        cards.append(
            f"<section><strong>{age} days</strong><div><b>{escape(name)}</b> &middot; {escape(job)}"
            f"<span>{escape(email)}</span><span>{reason}</span>{action}</div></section>"
        )
    return "".join(cards)


def email_text(manager, rows, today):
    lines = [f"Hi {manager},", "", f"Please review these applications as of {today}. "
             "Check recent activity before reaching out.", ""]
    for age, name, job, email, reason, action in rows:
        lines.extend([f"{name} - {job} ({email})", f"{age} days in status - {reason}", action, ""])
    return "\n".join(lines)


def review_list(items):
    cards = []
    for number, issue, values in items:
        cards.append(
            f"<section><small>Row {number}</small><div><b>{escape(issue)}</b>"
            f"<span>{escape(values)}</span></div></section>"
        )
    return "".join(cards)


def generate(path, today):
    managers, audit, notices, total, clear, copies = analyze(path, today)
    assets = Path(__file__).parent
    style = (assets / "style.css").read_text(encoding="utf-8-sig")
    script = (assets / "copy.js").read_text(encoding="utf-8-sig")
    out = Path(tempfile.mkdtemp(prefix=f"Follow-up-{today}-", dir=path.resolve().parent))

    def save(filename, title, label, body):
        (out / filename).write_text(
            '<!doctype html><html lang="en"><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{escape(title)}</title><style>{style}</style>'
            f'<header><strong>{label}</strong><time>{today:%B %d, %Y}</time></header>'
            f'<h1>{escape(title)}</h1>{body}<script>{script}</script></html>', encoding="utf-8")

    links = []
    count = 0
    for i, (manager, rows) in enumerate(sorted(managers.items()), 1):
        filename = f"manager-{i}.html"
        count += len(rows)
        rows.sort(key=lambda row: (-row[0], row[1]))
        quantity = "1 follow-up" if len(rows) == 1 else f"{len(rows)} follow-ups"
        description = f"{quantity} &middot; Days since the last status change"
        save(filename, manager, "Weekly follow-up", f"<p>{description}</p>" + candidate_list(rows))
        button = ""
        if rows:
            draft = escape(email_text(manager, rows, today))
            button = (f'<button data-copy="draft{i}" aria-live="polite">Copy email</button>'
                      f'<textarea hidden readonly aria-label="Email for {escape(manager)}" id="draft{i}">{draft}</textarea>')
        links.append(f'<article><div><a href="{filename}">{escape(manager)}</a>'
                     f'<span>{quantity}</span></div>{button}</article>')

    pending = len(audit) - copies
    print(f"{total} records = {count} follow-ups + {clear} below threshold or closed"
          f" + {pending} to review + {copies} duplicates")
    body = f"<p>{count} for follow-up &middot; {pending} for office review &middot; {total} rows</p>"
    if count:
        body += "<p>Open a name to review the list, then copy the email for that manager.</p>"
    elif total:
        body += "<p>No follow-ups ready to share.</p>"
    body += "".join(links)
    if pending:
        body += (f"<details><summary>Review {pending} {'row' if pending == 1 else 'rows'}</summary>"
                 "<p>Correct these rows in the export and run again. The header is row 1.</p>"
                 + review_list(audit[:pending]) + "</details>")
    body += (f"<details><summary>Export details</summary><p>{escape(path.name)}</p>"
             f"<p>{clear} closed or below threshold &middot; {copies} duplicates</p>")
    body += "".join(f"<p>{escape(n)}</p>" for n in notices if total)
    body += review_list(audit[pending:]) + "</details>"
    if not total:
        body = f"<p>{escape(notices[-1])}</p>"
    body += "<footer>Office use only. Share each manager's individual list.</footer>"
    save("index.html", "Weekly follow-up", "Hiring", body)
    return out / "index.html"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("csv", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, default=date.today())
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    try:
        index = generate(args.csv, args.as_of)
    except (OSError, ValueError, csv.Error) as error:
        parser.error(f"Check the UTF-8 CSV and folder permissions. {error}")
    print(index)
    if args.open:
        webbrowser.open(index.as_uri())

