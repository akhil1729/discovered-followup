# Monday hiring follow-up

Use a computer with Python 3.10 or newer. No packages, accounts or internet connection required. Unzip the folder first. On Windows, open the folder, type powershell in the address bar and press Enter. On Mac or Linux use Terminal in that folder and replace python with python3.

## Try the supplied example

    python report.py sample.csv --as-of 2026-12-14 --open

The browser opens a private office summary. The example should show 47 records. Dana Wu has 17 follow-ups and Mike Torres has 7. Four records are closed, 18 need review and one repeats an earlier row. The example is the supplied fictional workbook saved as CSV with timestamps preserved.

## Every Monday

1. Export **all open applications** as CSV UTF-8. A file limited to last week's applicants misses older cases. Save it beside report.py as weekly.csv.
2. Run the command below. Without a date it uses today's local date.

       python report.py weekly.csv --open

3. Check the totals and the review table in index.html. Fix missing owners, dates or conflicting entries in the source and rerun. Each run creates a fresh dated folder beside the CSV. Use the latest printed path.
4. Click a manager's name and verify every job and recipient. Attach only the matching manager file shown beside their name, or print that page to PDF if email blocks HTML. Keep the index, CSV and full folder private. Delete old reports according to your retention policy.

HTML keeps a sortable-by-priority reading order (oldest first), opens offline and makes it easy to check each list before sharing. The tool sends nothing. Manager names must uniquely identify recipients. A zero count means no confirmed follow-ups in this file. Check office exceptions before drawing conclusions.

## Input and limits

Use comma-separated text with Candidate Name, Email, Job Title, Hiring Manager, Status and Status Date in any order. Extra columns including Assessment Score do not affect decisions. Missing or repeated headers stop processing. Invalid records appear in office review. Record numbers start with the header as 1.

Dates can look like 2026-12-03, 2026-12-03 00:00:00, 2026/12/03, 12/03/2026 (US month first), Dec 3, 2026 or December 3, 2026 (English locale). Use ISO dates when unsure. Time of day is ignored.

See [the original rules](RULES.md). Active stages are Assessment Completed, Interview Requested, New candidate, Send Assessment, Interview Scheduled and Offer Sent. Rejected, Hired, Withdrawn, Declined and Offer Declined are closed. Unrecognized labels require review. Duplicates must match all six trimmed fields. Different versions under one email and job are held together. Repeat applications for one job need a human decision.

## Reproduce the checks

    python report.py messy.csv --as-of 2026-12-14 --open
    python -m unittest -v

Expect three follow-ups, two review items, one duplicate and one closed record. The tests also generate 10,001 fictional applications in a temporary folder. See [test output](evidence.txt) and [next steps](NEXT.md).
