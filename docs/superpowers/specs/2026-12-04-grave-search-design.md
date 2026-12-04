# One search for the grave page — design

Status: Approved

## Intent

Some customers pay a grave invoice under someone else's name, with nothing but
the invoice number in the transfer. Today the user cannot get from that number
to the grave: the grave page has no invoice number search, and grave invoices
are deliberately left out of the invoice list. Marking the payment means
clicking through graves.

Behind that sits a broader complaint from the user about searching graves:
**too many different fields, and different places**. The grave overview has a
text field per column, searches only the graves due in the selected half-year,
and ended, deleted and cooperative graves live on other pages with searches of
their own. You have to know which field and which page before you can search.

## Goals

- One search field at the top of the grave page that finds a grave by anything
  the user is likely to have: grave number, site name, field number, cemetery,
  start or end month, a recipient's name, address or customer number, and an
  invoice number.
- The search covers **every** grave, wherever it lives: due in the selected
  half-year or not, ended, deleted, cooperative. Each hit says where it
  belongs.
- An invoice number from a bank transfer leads straight to its grave, whatever
  half-year the invoice is from, and the grave's open invoices can be marked
  paid from the hit's row. Working through a bank statement goes number
  after number from the one field.
- With the field empty, the page is the half-year list it is today.

## Non-goals

- The pages for inactive graves and cooperative graves stay, with their own
  searches; they are just no longer needed for finding a grave. The
  cooperative list keeps its search per column (FR-024a refers to FR-024's;
  the rewritten FR-024 must leave that list's columns as they are).
- No search in the invoice list for grave invoices; that list keeps leaving
  them out.
- No search by amount or by invoice date.

## Anti-goals

- A partial number that lands on the wrong grave: typing "12" must not find
  every grave with a "12" somewhere in one of its invoice numbers.
- A search that finds nothing without saying why, when the number exists but
  belongs to something the page does not list as a grave of the business.
- Losing the filters that are still useful: "nur unbezahlte" for reminders,
  invoicing status, cemetery.

## Approaches

1. **The server searches (chosen by the user).** A new route searches every
   grave, its recipients and its invoice numbers, and answers the hits with
   where each grave belongs and its payment state. The page asks once typing
   has paused for 300 ms, as the column filters apply today. Loads only what is
   searched, stays fast as invoices pile up half-year after half-year, and
   reuses the backend's `SearchWords` that the recipient search already uses.
2. The browser searches — rejected: the page would load every grave with every
   recipient and every grave invoice number ever written on each visit, an
   amount that grows every half-year.
3. Grave invoices searchable in the invoice list — rejected: that list leaves
   grave invoices out on purpose, and marking paid needs the grave anyway.

## The how, as decided

### What the user sees

```
[ 2026 ] [H1|H2]
Suchen: [ müller                                ] ✕      [Filter: Friedhof · Status · Zahlung]

A-12   Müller, Hauptstr. 3   Waldfriedhof   fällig 2. Hj. 2026 · offen   💳 ✏️
B-07   Müller-Lang           Bergfriedhof   beendet 06/2025              💳
G-03   Müllerstiftung        Waldfriedhof   Genossenschaft
```

- **One field "Suchen"** replaces the text fields of the columns (grave number,
  site, field, start, end, recipients). It stays visible on a phone too, above
  the table, not behind the "Filter" button.
- **The selects stay**: cemetery, invoicing status, payment status — in the
  filter row on wide screens and in the filter sheet on narrow ones, as today.
  The user confirmed keeping them.
- **Field empty**: the half-year list exactly as today, with the selects.
- **Field filled**: the list shows the search's hits across all graves instead
  of the half-year's graves. The year field and H1/H2 stay; they decide what
  "fällig"/"abgerechnet" in a hit's state refers to.
- **Each hit** shows grave number (link to the grave), recipients, cemetery,
  site and field as today, plus **where it belongs** and its payment state, and
  the row actions that apply to it (see below).

### Where a hit belongs

One state per grave, the first that applies:

1. **gelöscht** (with the day of deletion) — a deleted grave.
2. **Genossenschaft** — a cooperative grave.
3. **fällig &lt;Hj.&gt; · offen** / **fällig &lt;Hj.&gt; · abgerechnet** — on the
   overview for the selected half-year (due by `GraveBilling.IsDue`, or
   invoiced for it anyway), with its invoicing status for that half-year.
   This comes before "beendet" so that a past half-year searched shows what
   that half-year's list shows (my call).
4. **beendet MM/yyyy** — not deleted, end before the first month of the
   _current_ half-year (the rule of the inactive graves page, FR-024b).
5. **nicht fällig &lt;Hj.&gt;** — a grave of the business that is not on the
   selected half-year's overview.

### Invoice numbers

Invoice numbers have the form `2026-0153`, revisions `2026-0153-R1`.

- **A term that holds invoice numbers is a lookup of those invoices.** A word
  of the term counts as an invoice number when, with the punctuation around it
  stripped, it reads as a base number — `2026-0153`, `20260153`,
  `2026-0153-R2` (the revision marker is dropped) — optionally with letters
  glued in front (`RE2026-0153`, `Nr.2026-0153`), **except a lone `A`**: that is
  a quote number (`A2026-0153`) and never counts (my call). Then the search
  looks up **every** such number in the term and ignores the other words, so a
  pasted reference like `Rg.-Nr. 2026-0153 Grabpflege` finds the grave, and
  `2026-0153 2026-0154` (one transfer for two invoices) finds both graves, or
  the one grave marked with both (my call). If none of the numbers exists, the
  term falls back to the ordinary word search below (a grave number may happen
  to look like an invoice number); numbers that do not exist next to ones
  that do are named in a notice ("Rechnung 2026-0999 nicht gefunden").
- **Only whole numbers count.** Outside that lookup, invoice numbers take no
  part in the word search: "0153" or "12" find no invoice.
- **A grave invoice found** gives its grave as a hit, marked with the
  invoice: "Rechnung 2026-0153 (2. Hj. 2025, offen|bezahlt)", the number as
  printed, without the revision marker. The row's grave state is as above.
- **Not a grave invoice of a listed grave** — the page says so instead of a
  bare "Keine Daten":
  - an ordinary invoice: "Rechnung 2026-0153 ist keine Grabrechnung" with a
    link to the invoice;
  - a grave invoice of a deleted grave: the hit shows, marked "gelöscht", with
    no "mark paid" (deleted graves' invoices cannot be marked paid,
    FR-018e/FR-071).

### Ordinary word search

Every word of the term must be found in at least one of the grave's values,
in any order, ignoring case — the existing `SearchWords.InAny`. The values: the
grave number, site name, field number, cemetery name, contract number (for
cooperative graves), start and end month as shown (`MM/yyyy`), and the name,
address and customer number of each of its recipients.

### The selects together with the search

All three combine with the search (AND):

- **Friedhof**: the grave's cemetery, as today.
- **Status** (offen / abgerechnet): refers to the selected half-year. With a
  status chosen, only hits in state 3 with that status remain.
- **Zahlung "unbezahlt"**: in the half-year list, as today (an unpaid invoice of
  that half-year); in the search, a grave with an unpaid invoice of **any**
  half-year — what the row's "mark paid" covers.

### The payment column in the search (my call)

The search's payment column shows what "mark paid" acts on: the grave's open
invoices across **all** half-years — "2 offen" (warn) when there are any,
"bezahlt" (success) when the grave has invoices and none is open, nothing for
a grave without invoices. The matched invoice's own state is in its mark. The
half-year list keeps its FR-077 column as it is.

### Row actions in the search

- **Bezahlt markieren** (wallet): exactly as today, also for a hit found by
  invoice number (decided by the user): every open invoice of the grave,
  whatever half-year and recipient; one is confirmed, several open the dialog
  with nothing ticked, and the user ticks what was paid. Disabled without an
  open invoice; absent for deleted graves. Considered and not chosen: the
  matched invoice ticked in advance, or marking only the matched invoice.
- **Bearbeiten**: for graves that are not deleted.
- **Löschen**: for graves that are not deleted and not cooperative, as today.
- After marking paid the hits are fetched anew; the row shows its new payment
  state, or leaves the list when "unbezahlt" is chosen (a filter does what it
  says, as in the half-year list today; my call). Focus goes back to the search
  field with its text selected, so the next number from the statement can be
  typed straight over it.

### Keeping it

- The term goes into the URL (`q`) like the other filters, through
  `useColumnFilters`, so coming back from a grave shows the same hits and the
  breadcrumb carries it. The old column keys (`number`, `site`, `field`,
  `start`, `end`, `recipients`) are dropped; a URL that still holds them
  ignores them.
- The ✕ in the field clears it and shows the half-year list again; changing
  the half-year keeps the term (it only changes what "fällig" refers to).
- A new term starts on page one; hits are paged like the list.

### API

`GET odata/GraveSearch?term=&year=&half=` — `year`/`half` the selected
half-year (refused with `InvalidHalfYear` when invalid, as elsewhere). An empty
term answers an empty list. Answers JSON in the style of
`GraveInvoicingStatus` (`ODataJsonDefaults.PascalCase`), one row per grave:

- the overview's columns: `Id`, `GraveNumber`, `FieldNumber`, `SiteName`,
  `CemeteryId`, `CemeteryName`, `StartDate`, `EndDate`, `Recipients`;
- `Place`: `deleted` | `cooperative` | `ended` | `due` | `notDue`, with
  `DeletedAt` and `Invoiced` (for the selected half-year) where they apply;
- `OpenInvoiceCount` (every half-year's latest revisions, unpaid);
- `MatchedInvoices`: `[{ Id, RootId, InvoiceNumber, PeriodYear, PeriodHalf, Paid }]`
  — the latest revisions of the invoices the term named that belong to this
  grave; empty for a hit of the word search;
- beside the rows, the answer lists the numbers of the term that are ordinary
  invoices (`NonGraveInvoices`, each with `Id`/`RootId`/`InvoiceNumber`) and
  those found nowhere (`UnknownNumbers`), so the page can show the notices.
  The answer is therefore `{ value: [...], NonGraveInvoices: [...],
UnknownNumbers: [...] }`.

Order: graves with a matched invoice first, then by place in the order 3
(open before invoiced), 5, 4, 2, 1, then by grave number. No cap: the hits are paged
in the browser.

The search runs in memory over the graves after loading them, like the
overview does now, because SQLite's case folding does not cover umlauts and
`SearchWords` must behave like its browser twin.

### Spec, tests

- `docs/spec.md`: FR-024 rewritten for the one field, the search over all
  graves and the invoice lookup; the user story's acceptance scenarios
  adjusted.
- Backend integration tests for `GraveSearch`: each place, each searched value,
  the invoice lookup (dash, no dash, revision, pasted reference, fallback to
  words), partial numbers finding nothing, non-grave invoice, deleted grave.
- E2E: the grave page specs that use `searchColumn(page, "Grabnummer", …)` on
  the grave overview move to a helper for the new field. New specs: an invoice
  number from an earlier half-year finds its grave and marks it paid; a grave
  not due, an ended and a deleted grave are found with their place; the
  non-grave invoice notice.

## Left to the builder

- Wording of the German strings (i18n catalogue), the exact look of the place
  tag and of the matched-invoice mark.
- Whether the search mode reuses the overview's `DataTable` with different
  columns or a separate table component.
- How the search route shares the "due" and payment logic with
  `GraveInvoicingStatusController` (a shared service is expected; no
  duplicate rules).
- How the grave detail page's breadcrumb behaves for a deleted or cooperative
  grave opened from the search (lead back to the grave page with the search is
  the expectation).
