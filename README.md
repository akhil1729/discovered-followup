# Weekly follow-up

Unzip the project and double-click **index.html** in a current browser. The page works offline. You can also copy just index.html to another computer. No installation or account is needed.

1. Click **Try the sample** or drop a CSV or Excel (.xlsx) file on the page. **Choose a file** also works. Excel uses the first worksheet. Export all open applications so earlier applicants are included.
2. Start with **Review now**. Select applicants who share a missing manager and choose **Assign selected**. For individual corrections, edit just the missing fields. Compare conflicting rows before choosing which one to keep. **Undo last correction** reverses one change, including a whole bulk assignment.
3. Use **Continue without these rows** to defer unresolved applications. They stay out of the emails. **Save corrected CSV** downloads a copy containing unresolved rows and exact duplicates, excluding rows you chose to discard. The CSV carries cell values from the first worksheet. Keep the original workbook for formatting and formulas.
4. Open a manager and choose **Preview & edit email**. Enter an optional recipient, personalize the introduction and copy the subject and message separately. The list updates automatically. **Open email app** uses the default mail application for short drafts. For long messages, use the copy controls to avoid truncation.
5. After sending through your mail app, choose **Mark as sent**. A changed list flags earlier copies and sent messages for review. **Finish weekly review** shows the number of deferred rows. Download any corrections before leaving.

**Follow-up rules** sets the waiting periods. Turn off weekend counting to count Monday through Friday, including holidays. Only these preferences persist when browser storage is available. Use **Restore defaults** then **Apply rules** to reset them. Drafts, addresses, corrections and progress are temporary. Reloading clears them.

The built-in example uses December 14, 2026. Expect 24 follow-ups (Dana Wu 17 and Mike Torres 7), 18 rows for review, four closed and one duplicate. Files you choose use today's date on your device. Use a single sheet with headers in the first row. Save older .xls workbooks as .xlsx or CSV first.

The browser keeps the report in memory until you replace it or close the tab. Copying one manager's email makes a separate message easy to check before sending. The page processes files locally. Copying a draft places applicant information on the clipboard. Opening an email passes that draft to the configured mail app. Each manager name must uniquely identify one recipient.

## Input and limits

Use a worksheet or comma-separated text with Candidate Name, Email, Job Title, Hiring Manager, Status and Status Date in any order. Extra columns including Assessment Score do not affect decisions. Missing or repeated headers stop processing. Invalid records appear in office review. Record numbers start with the header as 1.

Dates can look like 2026-12-03, 2026-12-03 00:00:00, 2026/12/03, 12/03/2026 (US month first), Dec 3, 2026 or December 3, 2026 (English locale). Use ISO dates when unsure. Time of day is ignored.

See [the original rules](RULES.md). Active stages are Assessment Completed, Interview Requested, New candidate, Send Assessment, Interview Scheduled and Offer Sent. Rejected, Hired, Withdrawn, Declined and Offer Declined are closed. Unrecognized labels require review. Duplicates match on the six report fields. We ignore capitalization in emails, jobs, statuses and manager names, normalize spaces in manager names and compare valid dates by calendar day. A correction applies to every matching copy. Unrelated columns stay with their original rows. Different versions under one email and job are held together. Repeat applications for one job need a human decision.

## Review materials

- [Original definition of done and customer questions](RULES.md)
- [Test results and browser walkthrough](evidence/web-evidence.txt)
- [Next steps and reuse](NEXT.md)
- [Sample exports](samples/)

## Developer checks

With Node.js 22, run `npm ci` and `npm test` from this folder to check the supplied index.html. Run `npm run build` to regenerate it from src/ and the fictional sample CSV. Then repeat `npm test`. Tests use a fixed date and simulate browser interactions with jsdom. Bundled library notices are in LICENSES.txt.
