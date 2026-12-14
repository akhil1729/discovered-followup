# Weekly follow-up

Unzip the project and double-click **index.html** in a current browser. The page works offline. You can also copy just index.html to another computer. No installation or account is needed.

1. Click **Try the sample** or drop a CSV or Excel (.xlsx) file on the page. **Choose a file** also works. Excel uses the first worksheet. Export all open applications so earlier applicants are included.
2. Open **Office review**. Edit incomplete rows and save. For conflicting applications, compare the records before choosing which row to keep. You can undo corrections in reverse order. Fix malformed CSV column counts in the source.
3. **Save corrected CSV** downloads a separate copy with your changes. It omits rows you explicitly excluded and keeps unresolved records and duplicates. The CSV contains cell values from the first sheet. Workbook formatting and formulas are lost.
4. Open a manager's name. **Preview & edit email** lets you change the subject and message. **Copy email** includes both and covers the full list, including rows beyond the first 50. Paste into your email app, move the first line to the subject field and verify the recipient. If copying is blocked, use Ctrl+C or Command+C on the selected draft.
5. **Follow-up rules** changes the three waiting periods for this tab. Turn off **Count weekends** to count Monday through Friday, including holidays. An edited draft that falls out of date stays available for review. Save any wording you need before refreshing it from the current list.

Reloading clears edits and restores default rules. Save corrections and copy drafts first.

The built-in example uses December 14, 2026. Expect 24 follow-ups (Dana Wu 17 and Mike Torres 7), 18 rows for review, four closed and one duplicate. Files you choose use today's date on your device. Use a single sheet with headers in the first row. Save older .xls workbooks as .xlsx or CSV first.

The browser keeps the report in memory until you replace it or close the tab. Copying one manager's email makes a separate message easy to check before sending. The page makes no network requests. Each manager name must uniquely identify one recipient.

## Input and limits

Use a worksheet or comma-separated text with Candidate Name, Email, Job Title, Hiring Manager, Status and Status Date in any order. Extra columns including Assessment Score do not affect decisions. Missing or repeated headers stop processing. Invalid records appear in office review. Record numbers start with the header as 1.

Dates can look like 2026-12-03, 2026-12-03 00:00:00, 2026/12/03, 12/03/2026 (US month first), Dec 3, 2026 or December 3, 2026 (English locale). Use ISO dates when unsure. Time of day is ignored.

See [the original rules](RULES.md). Active stages are Assessment Completed, Interview Requested, New candidate, Send Assessment, Interview Scheduled and Offer Sent. Rejected, Hired, Withdrawn, Declined and Offer Declined are closed. Unrecognized labels require review. Duplicates must match all six trimmed fields. Different versions under one email and job are held together. Repeat applications for one job need a human decision.

## Developer checks

The ready-to-open index.html includes the spreadsheet readers and sample. To rebuild with Node 22, run npm ci, node build.cjs and node test-web.cjs from this folder. The tests use jsdom with a fixed date and simulated clipboard. See web-evidence.txt and LICENSES.txt.

The original optional Python version remains available with python report.py sample.csv --as-of 2026-12-14 --open and python -m unittest -v. The browser version runs independently.

