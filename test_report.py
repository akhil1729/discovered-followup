import csv
import tempfile
import unittest
from datetime import date
from pathlib import Path

from report import analyze, generate, FIELDS

DAY = date(2026, 12, 14)


class Reports(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "input.csv"

    def write(self, rows):
        with self.path.open("w", newline="", encoding="utf-8-sig") as f:
            csv.writer(f).writerows([FIELDS])
            csv.writer(f).writerows(rows)

    def test_sample(self):
        managers, audit, _, total, clear, copies = analyze(Path("sample.csv"), DAY)
        self.assertEqual((total, clear, len(audit), copies), (47, 4, 19, 1))
        self.assertEqual(sum(map(len, managers.values())), 24)
        self.assertEqual(sum("Conflicting" in item[1] for item in audit), 4)
        print({m: len(r) for m, r in managers.items()})

    def test_messy_and_isolation(self):
        self.path.write_bytes(Path("messy.csv").read_bytes())
        index = generate(self.path, DAY)
        office = index.read_text(encoding="utf8")
        for phrase in ("reordered", "branch", "Missing Hiring Manager", "Missing Status Date",
                       "future date", "Unknown status", "Duplicate of record 3"):
            self.assertIn(phrase, office)
        north, south = [(index.parent / f"manager-{i}.html").read_text(encoding="utf8") for i in (1, 2)]
        self.assertIn("Sales", north)
        self.assertNotIn("Blair", north)
        self.assertNotIn("Sales", south)
        self.assertIn("Blair", south)
        self.assertEqual(south.count("Avery"), 1)
        self.assertNotIn("Casey", north + south)

    def test_boundary_days(self):
        stages = ["Assessment Completed", "Interview Requested", "Offer Sent"]
        self.write([["A", f"{n}@example.com", "Job", "M", stage, f"2026-12-{14-age:02}"]
                    for n, (stage, age) in enumerate(zip(stages * 2, [1, 2, 7, 2, 3, 8]))])
        self.assertEqual([row[0] for row in analyze(self.path, DAY)[0]["M"]], [2, 3, 8])

    def test_empty_and_bad_header(self):
        self.path.touch()
        self.assertIn("Empty file", generate(self.path, DAY).read_text(encoding="utf8"))
        self.write([])
        self.assertTrue(analyze(self.path, DAY)[2])
        self.path.write_text("name,name")
        with self.assertRaises(ValueError):
            analyze(self.path, DAY)

    def test_bad_rows_and_html(self):
        self.write([["<script>", "a@example.com", "Job", "../M", "Offer Sent", "2026-11-01"],
                    ["short"], ["A", "", "Job", "M", "Offer Sent", "02/30/2026"]])
        index = generate(self.path, DAY)
        self.assertIn("Invalid", index.read_text(encoding="utf8"))
        self.assertIn("&lt;script&gt;", index.with_name("manager-1.html").read_text(encoding="utf8"))

    def test_large(self):
        self.write((["A", f"{i}@example.com", "Job", "M", "Offer Sent", "2026-11-01"]
                    for i in range(10001)))
        index = generate(self.path, DAY)
        self.assertEqual(index.with_name("manager-1.html").read_text(encoding="utf8").count("@example.com"), 10001)

    def test_each_email_is_private(self):
        import re
        self.path.write_bytes(Path("messy.csv").read_bytes())
        page = generate(self.path, DAY).read_text(encoding="utf8")
        north, south = re.findall(r"<textarea[^>]*>(.*?)</textarea>", page, re.S)
        self.assertIn("Hi North,", north)
        self.assertIn("Sales", north)
        self.assertNotIn("Tech", north)
        self.assertIn("Hi South,", south)
        self.assertIn("Blair", south)
        self.assertNotIn("Sales", south)
        self.assertNotIn("Casey", north + south)
