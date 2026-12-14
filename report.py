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


STYLE = """
body{font:16px/1.5 system-ui;color:#173447;margin:5% auto;width:92%;max-width:1120px}
header{border-top:5px solid #08796e;padding-top:18px;color:#00695e;font-weight:bold}
h1{letter-spacing:-1px;margin:.4em 0}table{width:100%;border-collapse:collapse}
td,th{padding:12px;text-align:left;vertical-align:top;border-bottom:1px solid #ccdada}
th{background:#173447;color:white}tr:nth-child(even){background:#eff6f5}
td:first-child,a{color:#00695e;font-weight:bold}td{overflow-wrap:anywhere}
section{overflow:auto}tr{break-inside:avoid}li{margin:.5em 0}
"""


def table(headings, rows):
    head = "".join(f"<th>{h}</th>" for h in headings)
    body = "".join("<tr>" + "".join(f"<td>{escape(str(v))}</td>" for v in row)
                   + "</tr>" for row in rows)
    return f"<section><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></section>"


def generate(path, today):
    managers, audit, notices, total, clear, copies = analyze(path, today)
    out = Path(tempfile.mkdtemp(prefix=f"Follow-up-{today}-", dir=path.resolve().parent))

    def save(filename, title, body):
        title = escape(title)
        (out / filename).write_text(
            f'<!doctype html><html lang="en"><meta charset="utf-8"><title>{title}</title>'
            f'<style>{STYLE}</style><header>HIRING &nbsp; / &nbsp; {today}</header>'
            f'<h1>{title}</h1>{body}</html>', encoding="utf-8")

    links = ""
    count = 0
    for i, (manager, rows) in enumerate(sorted(managers.items()), 1):
        filename = f"manager-{i}.html"
        count += len(rows)
        links += f'<li><a href="{filename}">{escape(manager)}</a> ({len(rows)}) &mdash; {filename}</li>'
        rows.sort(key=lambda row: (-row[0], row[1]))
        body = f"<p>{len(rows)} follow-ups. Days count from the last status change. Verify activity before contacting anyone.</p>"
        if rows:
            body += table(["Days", "Candidate", "Role", "Email", "Reason", "Next step"], rows)
        save(filename, manager + " / Weekly follow-up", body)
    summary = (f"{total} records = {count} follow-ups + {clear} below threshold or closed"
               f" + {len(audit)-copies} to review + {copies} duplicates")
    body = f"<p>{summary}</p>" + "".join(f"<p>{escape(n)}</p>" for n in notices)
    body += f"<p>Verify each recipient. Share only their individual file.</p><ul>{links}</ul>"
    if audit:
        body += "<h2>Office review and duplicate log</h2><p>Header is record 1. Correct the source and rerun.</p>"
        body += table(["Record", "Issue", "Applicant details"], audit)
    save("index.html", "Office only / Weekly review", body)
    print(summary)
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
