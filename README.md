# Reshape a CSV to a template

> Part of a set of thirty-six small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

The import rejects your file because it wants `Customer Name` and you sent `customer_name`. Or it wants twelve columns in a fixed order and you have nine of them, in a different order, plus four it does not want.

This page does that mapping in the browser, shows you which column feeds which, and lets you fix any guess it made before you download.

The CSV can be dropped in as a file or pasted as text, and so can the header the template wants.

https://mr-noor-aldeen.github.io/headermap/

Part of a set of thirty-six small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

## What it does

- Takes the header list the template demands, typed in or read from a template file, and keeps that order.
- Reads your CSV, comma, semicolon or tab.
- Matches by name first, ignoring case, spaces, underscores and dashes: `Customer Name`, `customer_name` and `CUSTOMER-NAME` are the same thing.
- Falls back to words in common when the names differ (`Email Address` finds `contact_email`).
- Never points two required columns at the same source column.
- Leaves a column blank when nothing fits, and says so, instead of filling it with something wrong.
- Drops the columns the template does not ask for.

## Why the preview matters

A mapping that looks complete and is off by one column produces a file that imports cleanly and puts every phone number in the postcode field. The table shows the pairing in words before you download, and every row is previewable.

## Runs offline

One page, two scripts, no dependencies, no network calls. Open `index.html` from disk and it works.

## Checks

```
node test.js
```

Twenty checks: name matching, punctuation differences, the word-overlap fallback, one-source-per-column, blanks for missing data, row order and short rows, and Arabic headers that match when they are spelled the same, when the alef or ta marbuta differs, and on a shared word.
