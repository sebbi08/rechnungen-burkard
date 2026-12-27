# Paid grave invoices as a ZIP — design

## Intent

The grave overview's "Rechnungen (ZIP)" hands out every grave invoice of the
half-year the overview shows, paid or not. The user wants that download replaced
by one that hands out only the **paid** grave invoices of a half-year, chosen in
a small dialog before the download. Printing ("Drucken") stays as it is: all
grave invoices of the overview's half-year.

## Decided by the user

- "Half-year" is the **invoiced** half-year (`PeriodYear`/`PeriodHalf`), not the
  half-year in which an invoice was marked paid. `PaidOn` is the day it was
  marked, set automatically and never shown, so it says nothing reliable about
  when the money came in; here it only counts as paid or not.
- Only grave invoices: ordinary invoices have no invoiced half-year.
- The current ZIP of all invoices goes away entirely — button and endpoint
  semantics.
- The half-year is picked in a small dialog, not taken silently from the page.

## Approaches

1. **Narrow the existing endpoint** `BulkDownloadDocuments` to paid invoices and
   keep its request shape (kind, year, half). Fewest moving parts; the name
   still fits ("documents in bulk"). **Chosen.**
2. A new endpoint (`PaidGraveInvoicesZip`) and the old one deleted. Clearer
   name, but renames the client call, `NullBodyTests` and every test that posts
   to it, for no behavioural gain.
3. Keep the endpoint unfiltered and filter in the browser. Impossible: the ZIP
   is built on the server from stored documents.

## Design

**Backend**

- `GraveInvoiceDocuments` gains `PaidOfHalfYear(db, year, half)`: `OfHalfYear`
  plus `Invoice.PaidOn != null`. `OfHalfYear` stays for the print, so print and
  the old ZIP no longer share a set by design — the print is all, the ZIP is
  paid.
- `BulkDownloadDocuments` uses it. Its checks stay (`InvalidRequest`,
  `InvalidKind`, `InvalidHalfYear`). A half-year with no paid invoice is refused
  with `400 NoPaidGraveInvoices`, the way the print refuses with
  `NoGraveInvoices`, instead of answering an empty archive.
- The archive is named `bezahlte-rechnungen-<year>-<half>.zip` (e.g.
  `bezahlte-rechnungen-2026-2.zip`).

**Frontend**

- On the grave overview the button reads **"Bezahlte Rechnungen (ZIP)"** and
  opens a dialog instead of downloading straight away.
- The dialog (`PaidInvoicesDialog.vue`, laid out like `GenerateDialog`): header
  "Bezahlte Rechnungen herunterladen", a year picker and an H1/H2 switch,
  preset to the overview's half-year, and the buttons "Abbrechen" and
  "Herunterladen". No lower bound on the year.
- "Herunterladen" shows a spinner while the ZIP is built. On success the file is
  saved under the name the server gives and the dialog closes. On
  `NoPaidGraveInvoices` the message "Für {Halbjahr} gibt es keine bezahlten
  Grabrechnungen." appears and the dialog stays open, so another half-year can
  be tried; other errors show as usual.
- The client-side "nothing to download" check goes: the dialog's half-year need
  not be the one the page has loaded, so the server decides.

**Docs**: FR-045 and User Story 9 in `docs/spec.md` say "paid" and name the
dialog, the file name and `NoPaidGraveInvoices`; FR-045a (print) refers to "all
grave invoices of a half-year" instead of "the documents of FR-045".

**Tests**: backend `BulkDownloadTests` cover paid-only, the refusal and the file
name; `GraveInvoicePrintTests`, `LatestRevisionTests` and `DeleteGraveTests`
that post to the endpoint mark their invoices paid first. E2E in
`graves.spec.ts`: the dialog, the refusal for a half-year with nothing paid, and
the download after marking the test's own grave paid.

## Start page

Added by the user on 2026-12-27: the grave overview becomes the page the app
opens on. `/` and an unknown path redirect to `/graves` instead of `/invoices`
(`frontend/src/router.ts`). The navigation's order stays as it is. The E2E
checks for the start page (`app.spec.ts`, `serving.spec.ts`) expect `/graves`
and its heading "Gräber"; the comment in `InvoicesPage.vue` that calls the
invoice list the start page is corrected.

## Non-goals

- No change to printing, to marking paid, or to the paid date.
- No download by payment date, no ordinary invoices.

## Left to the builder

Exact wording of helper names and test names; where the dialog's i18n keys sit.
