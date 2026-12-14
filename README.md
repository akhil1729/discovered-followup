# Weekly follow-up

Unzip the project and double-click **index.html** in a current browser. The page works offline. You can also copy just index.html to another computer. No installation or account is needed.

1. Click **Try the sample** or drop a CSV or Excel (.xlsx) file on the page. **Choose a file** also works. Excel uses the first worksheet. Export all open applications so earlier applicants are included.
2. Open a manager's name to review their list, oldest first. **Copy email** copies their entire list, including any rows beyond the first 50. Paste into your email app and verify the recipient. If copying is blocked, use Ctrl+C or Command+C on the selected draft.
3. Expand **Office review** to see missing fields or conflicting records. Correct the source and drop the updated file anywhere on the page. Use **Choose another file** to clear the results.

The built-in example uses December 14, 2026. Expect 24 follow-ups (Dana Wu 17 and Mike Torres 7), 18 rows for review, four closed and one duplicate. Files you choose use today's date on your device. Use a single sheet with headers in the first row. Save older .xls workbooks as .xlsx or CSV first.

The browser keeps the report in memory until you replace it or close the tab. Copying one manager's email makes a separate message easy to check before sending. The page makes no network requests. Each manager name must uniquely identify one recipient.

## Developer checks

The ready-to-open index.html includes the spreadsheet readers and sample. To rebuild with Node 22, run npm ci, node build.cjs and node test-web.cjs from this folder. The tests use jsdom with a fixed date and simulated clipboard. See web-evidence.txt and LICENSES.txt.

The original optional Python version remains available with python report.py sample.csv --as-of 2026-12-14 --open and python -m unittest -v. The browser version runs independently.
