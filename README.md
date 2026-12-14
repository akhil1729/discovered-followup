# Weekly follow-up

On Windows, unzip the folder and double-click **Weekly Follow-up.pyw**. Choose **sample.csv** to try it. The report opens in your browser. The launcher uses today's date and requires Python 3.10 or newer with Tkinter (included in the standard Windows installation).

## Every Monday

1. Save a CSV UTF-8 export of all open applications. A last-week-only export misses older cases.
2. Double-click **Weekly Follow-up.pyw** and choose that CSV.
3. Expand **Review** if it appears. Fix any missing owners, dates or conflicts in the source and run again.
4. Open a manager's name to check their list. Go back, click **Copy email**, then paste into a message to that manager and check the recipient. If the browser blocks copying, the draft appears selected. Press Ctrl+C to copy it.

Each run creates a fresh dated folder beside your CSV. Keep index.html private because it contains every draft. Each manager page also works as an individual attachment or printable page. HTML lets you preview lists offline. The tool sends nothing. Names must identify managers uniquely.

## Reproduce the sample on a fixed date

Open PowerShell in the unzipped folder. On Mac or Linux use Terminal and replace python with python3.

    python report.py sample.csv --as-of 2026-12-14 --open

Expect 47 rows, with 17 follow-ups for Dana Wu, 7 for Mike Torres, 4 closed, 18 for review and 1 duplicate. The CSV comes from the supplied fictional workbook with timestamps preserved.

## Input and limits

Use comma-separated text with Candidate Name, Email, Job Title, Hiring Manager, Status and Status Date in any order. Extra columns including Assessment Score do not affect decisions. Missing or repeated headers stop processing. Invalid records appear in office review. Record numbers start with the header as 1.

Dates can look like 2026-12-03, 2026-12-03 00:00:00, 2026/12/03, 12/03/2026 (US month first), Dec 3, 2026 or December 3, 2026 (English locale). Use ISO dates when unsure. Time of day is ignored.

See [the original rules](RULES.md). Active stages are Assessment Completed, Interview Requested, New candidate, Send Assessment, Interview Scheduled and Offer Sent. Rejected, Hired, Withdrawn, Declined and Offer Declined are closed. Unrecognized labels require review. Duplicates must match all six trimmed fields. Different versions under one email and job are held together. Repeat applications for one job need a human decision.

## Reproduce the checks

    python report.py messy.csv --as-of 2026-12-14 --open
    python -m unittest -v

Expect three follow-ups, two review items, one duplicate and one closed record. The tests also generate 10,001 fictional applications in a temporary folder. See [test output](evidence.txt) and [next steps](NEXT.md).

