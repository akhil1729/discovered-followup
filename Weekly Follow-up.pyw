"""Double-click to choose a weekly export."""
import csv
from datetime import date
from pathlib import Path
from tkinter import Tk, filedialog, messagebox
import webbrowser

from report import generate


def main():
    root = Tk()
    root.withdraw()
    while True:
        selected = filedialog.askopenfilename(
            title="Choose your weekly applicant CSV",
            filetypes=[("CSV export", "*.csv")],
        )
        if not selected:
            break
        try:
            page = generate(Path(selected), date.today())
            if not webbrowser.open(page.as_uri()):
                messagebox.showinfo("Open your report", str(page))
            break
        except (ValueError, OSError, csv.Error) as error:
            messagebox.showerror("Check your export", f"{error}\n\nChoose a UTF-8 CSV in a folder where you can save reports.")
    root.destroy()


if __name__ == "__main__":
    main()
