# One search for the grave page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the grave overview's per-column text searches with one field that searches every grave (by its details, recipients and invoice numbers) through a new server route, so a payment carrying only an invoice number leads to its grave.

**Architecture:** A new attribute-routed controller `GraveSearchController` (`GET odata/GraveSearch`) answers plain JSON like `GraveInvoicingStatusController`. The "is this grave on the half-year's overview" rule moves into a shared service used by both controllers. Invoice-number recognition is its own small static class. In the frontend, `GravesPage.vue` switches between the half-year list (field empty) and the search hits (field filled); the selects stay.

**Tech Stack:** ASP.NET Core + EF Core (SQLite), xUnit integration tests (`ApiTestHost`); Vue 3 + PrimeVue + TanStack Query; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-grave-search-design.md` (read it first; it holds every rule this plan cites).

## Global Constraints

- English code, comments, docs and commit messages; every user-visible string German and in `frontend/src/i18n/de.json` (constitution VII).
- No schema change, so no migration.
- Commits are Conventional Commits (`feat`, `test`, `docs`, …); end each with the session's attribution lines.
- Backend tests: `scripts/dotnet.sh test Invoicing.sln` (in a worktree no container stop is needed). Frontend: `cd frontend && npm run typecheck && npm run lint && npm run build`, all clean. E2E: `cd e2e && npm test` (own stack on 8081) — never against the dev stack on 8080.
- Search semantics are `SearchWords.InAny` (backend) — every word in some value, any order, `OrdinalIgnoreCase`. Searching runs in memory after loading, not in SQL (SQLite does not fold umlauts).
- The search route reads only; it declares no audit action.
- Invoice numbers: base `yyyy-NNNN` (`InvoiceNumberFormatter.ForOriginal`), revisions `<base>-R<n>`, quotes `A<base>`.
- Mark paid stays exactly as today (`useGraveMarkPaid`), also for hits found by invoice number — decided by the user.

## Review Focus

1. A term with a typo'd or non-existent number next to a real one (`2026-0153 2026-9999`) — the real one's grave shows and a notice names the unknown one. Test in Task 3.
2. A quote number pasted from an old email (`A2026-0153`) must not find invoice 2026-0153's grave. Test in Task 2 (parser) and Task 3 (route).
3. A term with only whitespace or punctuation (`" - "`) — treated as empty: the half-year list, no request. Test in Task 4's E2E step and Task 3 (route answers empty).
4. A grave with no recipients, no end month and no invoices among the hits — no crash, empty recipient cell, no payment tag. Test in Task 3.
5. Coming back from a grave opened from the hits (breadcrumb or browser back) shows the same hits — `q` is in the URL. Test in Task 6.

---

### Task 1: Share the overview's "on the half-year list" rule

**Files:**

- Create: `backend/src/Invoicing.Api/Services/GraveOverview.cs`
- Modify: `backend/src/Invoicing.Api/OData/Controllers/GraveInvoicingStatusController.cs`
- Test: existing `GraveInvoicingStatus` tests (`PaymentTests`, `GraveGenerationTests`, `CooperativeGraveTests`, `CemeteryTests`, `SaveGraveTests`, `GraveTermGenerationTests`) — a pure refactor, no new test.

**Interfaces:**

- Produces:
  - `public sealed record GraveHalfYearFacts(HashSet<long> InvoicedIds, Dictionary<long, IReadOnlyList<BillableLink>> Links, Dictionary<long, int> OpenInvoiceCounts)` — the facts both routes need.
  - `public static class GraveOverview` with
    - `static Task<GraveHalfYearFacts> LoadAsync(AppDbContext db, int year, int half)` — the invoiced-ids set (`GraveInvoiceRuns` of the half-year), `GraveBilling.LinksByGraveAsync(db)`, and every grave's count of unpaid latest revisions (all half-years) — the three queries the status controller runs today.
    - `static bool IsListed(GraveHalfYearFacts facts, long graveId, DateOnly start, DateOnly? end, int year, int half)` — invoiced for the half-year, or `GraveBilling.IsDue(...)`; exactly today's `Where` in the status controller.
    - `static (int Year, int Half) CurrentHalfYear(IClock clock)` and `static DateOnly CurrentHalfYearStart(IClock clock)` — first day of January or July of `clock.GetLocalNow()`; used for "beendet". Reuse an existing helper instead if `grep -rn "Half" backend/src/Invoicing.Api/Services` finds one.

- [ ] **Step 1:** Move the three queries and the listing condition out of `GraveInvoicingStatusController.Status` into `GraveOverview`; the controller calls `LoadAsync` and `IsListed`. Its answer must not change by a single field.
- [ ] **Step 2:** Run `scripts/dotnet.sh test Invoicing.sln --filter "FullyQualifiedName~Payment|FullyQualifiedName~GraveGeneration|FullyQualifiedName~Cooperative|FullyQualifiedName~Cemetery|FullyQualifiedName~SaveGrave|FullyQualifiedName~GraveTerm"`. Expected: all pass.
- [ ] **Step 3:** Commit `refactor(backend): share the grave overview's half-year rule`.

---

### Task 2: Recognise invoice numbers in a search term

**Files:**

- Create: `backend/src/Invoicing.Api/Services/InvoiceNumberTerm.cs`
- Test: `backend/tests/Invoicing.IntegrationTests/InvoiceNumberTermTests.cs` (beside `InvoiceNumberFormatterTests.cs`, same style)

**Interfaces:**

- Produces: `public static class InvoiceNumberTerm { public static IReadOnlyList<string> BaseNumbers(string? term); }` — the distinct base numbers (`"2026-0153"` form) the term names, in the order they appear; empty when none.

Rule (spec, "Invoice numbers"): split with `SearchWords.Of`; strip punctuation around each word except the inner `-`; a word matches `^(?<prefix>[A-Za-zÄÖÜäöü.]*)(?<year>\d{4})-?(?<seq>\d{4})(-R\d+)?$` (case-insensitive `R`); the prefix with dots removed must not be exactly `A`/`a` (a quote). Result: `$"{year}-{seq}"`.

- [ ] **Step 1: Write the failing tests** — a `[Theory]` `Finds_the_base_number(string term, string expected)` with rows:
      `"2026-0153"`, `"20260153"`, `"2026-0153-R2"`, `"2026-0153-r2"`, `"RE2026-0153"`, `"Nr.2026-0153"`, `"Rg.-Nr. 2026-0153 Grabpflege"`, `"(2026-0153)"`, `"2026-0153,"` → `"2026-0153"`;
      `[Fact] Finds_every_number_once`: `"2026-0153 2026-0154 2026-0153"` → `["2026-0153", "2026-0154"]`;
      a `[Theory]` `Finds_none(string term)`: `"A2026-0153"`, `"a2026-0153"`, `"0153"`, `"12"`, `"2026-015"`, `"2026-01534"`, `"müller"`, `""`, `"   "`, `" - "`, `null` → empty.
- [ ] **Step 2:** Run `scripts/dotnet.sh test Invoicing.sln --filter FullyQualifiedName~InvoiceNumberTerm`. Expected: FAIL (type missing).
- [ ] **Step 3:** Implement `InvoiceNumberTerm.BaseNumbers`.
- [ ] **Step 4:** Run the same filter. Expected: PASS.
- [ ] **Step 5:** Commit `feat(backend): recognise invoice numbers in a search term`.

---

### Task 3: The `GraveSearch` route

**Files:**

- Create: `backend/src/Invoicing.Api/OData/Controllers/GraveSearchController.cs`
- Test: `backend/tests/Invoicing.IntegrationTests/GraveSearchTests.cs`

**Interfaces:**

- Consumes: `GraveOverview` (Task 1), `InvoiceNumberTerm.BaseNumbers` (Task 2), `SearchWords.InAny`, `InvoiceNumberFormatter.StripRevision`, `IClock`.
- Produces: `GET /odata/GraveSearch?term=&year=&half=` answering (PascalCase, `ODataJsonDefaults.PascalCase`):

```jsonc
{
  "value": [
    {
      "Id": 1,
      "GraveNumber": "A-12",
      "FieldNumber": "",
      "SiteName": "",
      "CemeteryId": 1,
      "CemeteryName": "Waldfriedhof",
      "StartDate": "2020-01-01",
      "EndDate": null,
      "Recipients": [{ "Id": 3, "Name": "…", "Address": "…" }],
      "Place": "due", // "due" | "notDue" | "ended" | "cooperative" | "deleted"
      "Invoiced": false, // for the selected half-year; false unless Place == "due"
      "DeletedAt": null,
      "InvoiceCount": 2, // latest revisions of all half-years
      "OpenInvoiceCount": 1, // unpaid latest revisions of all half-years
      "MatchedInvoices": [
        {
          "Id": 9,
          "RootId": 7,
          "InvoiceNumber": "2026-0153",
          "PeriodYear": 2025,
          "PeriodHalf": 2,
          "Paid": false,
        },
      ],
    },
  ],
  "NonGraveInvoices": [{ "Id": 4, "RootId": 4, "InvoiceNumber": "2026-0150" }],
  "UnknownNumbers": ["2026-9999"],
}
```

Rules, all from the spec: invalid/missing `year` or `half` (half not 1 or 2) → 400 with `{ error: { code: "InvalidHalfYear", message: "A year and a half (1 or 2) are required." } }` as `BulkDownloadController` does. A term without words → `value: []`, empty lists. Place order deleted → cooperative → due (`GraveOverview.IsListed`) → ended (`EndDate < CurrentHalfYearStart`) → notDue. Number lookup: for each base number, the latest revision whose `InvoiceNumberFormatter.StripRevision(InvoiceNumber)` equals it (compare in memory or by `InvoiceNumber == base || InvoiceNumber.StartsWith(base + "-R")`); grave invoices group onto their grave's row; non-grave ones go to `NonGraveInvoices`; numbers not found to `UnknownNumbers`; `MatchedInvoices[].InvoiceNumber` is the base number. If at least one number was found (grave or not), the word search is skipped; if none was found, the term runs through the word search and `UnknownNumbers` stays empty (spec: fall back). Word search values: grave number, site name, field number, cemetery name, contract number, start and end month as `MM/yyyy`, each recipient's name, address and number. Invoice numbers are never word-search values. Order: rows with matched invoices first; then place rank due-open, due-invoiced, notDue, ended, cooperative, deleted; then grave number (ordinal).

- [ ] **Step 1: Write the failing tests** in `GraveSearchTests` (seed through `host.Services.CreateScope()` as `PaymentTests.SeedGraveAsync` does; `ApiTestHost.Now` is 2026-10-06, so the current half-year starts 2026-07-01). One `[Fact]` each:
  - `Refuses_an_invalid_half_year` — `half=3` and missing `year` → 400, code `InvalidHalfYear`.
  - `An_empty_term_finds_nothing` — `term=` and `term=%20-%20` → `value` empty.
  - `Finds_by_each_value` — a `[Theory]` over grave number, site, field, cemetery name, contract number, `"03/2020"` start month, recipient name, address, recipient number, and two words from different values in reverse order (`"hauptstr müller"`); each finds the seeded grave.
  - `Tells_where_each_grave_belongs` — five graves sharing a marker: deleted, cooperative, ended 2025-12, due in H2 2026, not due in H2 2026 (no billable link) → `Place` `deleted`/`cooperative`/`ended`/`due`/`notDue`, order due, notDue, ended, cooperative, deleted.
  - `A_past_half_year_shows_due_before_ended` — the grave ended 2025-12, `year=2025&half=2` → `Place` `due`.
  - `Invoiced_refers_to_the_selected_half_year` — a grave without billable links (so never due) but with a `GraveInvoiceRun` for 2026/2 → with `half=2`: `Place` `due`, `Invoiced` true; with `half=1`: `Place` `notDue`, `Invoiced` false.
  - `Counts_open_invoices_of_every_half_year` — invoices in 2025/2 (unpaid), 2026/1 (paid), 2026/2 (unpaid, with a superseded revision) → `InvoiceCount` 3, `OpenInvoiceCount` 2.
  - `Finds_the_grave_of_an_invoice_number` — a `[Theory]` over `"2025-0153"`, `"20250153"`, `"2025-0153-R1"`, `"Rg.-Nr. 2025-0153 Grabpflege"`, with the invoice revised once → one row, its `MatchedInvoices` one entry with the latest revision's `Id`, `InvoiceNumber` `"2025-0153"`, `PeriodYear` 2025, `PeriodHalf` 2.
  - `Finds_several_numbers` — `"2025-0153 2025-0154"` on two graves → both rows, both first; two numbers on one grave → one row, two matched invoices.
  - `A_partial_number_finds_no_invoice` — `"0153"` matches no grave by invoice (seed no other value containing "0153").
  - `A_quote_number_finds_no_invoice` — a quote numbered `A2025-0153` and an invoice `2025-0153` on grave X; term `"A2025-0153"` → X not in `value`.
  - `Names_ordinary_and_unknown_numbers` — `"2025-0150 2025-0153 2025-9999"` where 0150 is a non-grave invoice → `value` has 0153's grave, `NonGraveInvoices` has 0150, `UnknownNumbers` `["2025-9999"]`.
  - `A_number_nobody_has_falls_back_to_words` — a grave numbered `"2025-7777"`, no such invoice → found by `"2025-7777"`, `UnknownNumbers` empty.
  - `Finds_the_grave_of_a_deleted_graves_invoice` — `Place` `deleted`, matched invoice present.
  - `A_bare_grave_is_found` — no recipients, no end, no invoices → `Recipients` `[]`, `EndDate` null, counts 0.
- [ ] **Step 2:** Run `scripts/dotnet.sh test Invoicing.sln --filter FullyQualifiedName~GraveSearch`. Expected: FAIL (404s).
- [ ] **Step 3:** Implement `GraveSearchController.Search([FromQuery] string? term, [FromQuery] int? year, [FromQuery] int? half)` with `[Route("odata")]`, `[HttpGet("GraveSearch")]`, `IClock` injected beside `AppDbContext`. Load all graves with cemetery and recipients (`AsNoTracking`), the facts from `GraveOverview.LoadAsync`, latest-revision invoice counts per grave, then filter in memory.
- [ ] **Step 4:** Run the same filter, then the whole backend suite. Expected: PASS.
- [ ] **Step 5:** Commit `feat(backend): search every grave by its details and invoice numbers`.

---

### Task 4: One search field on the grave page

**Files:**

- Modify: `frontend/src/api/endpoints.ts` (types and fetch beside `fetchGraveStatus`)
- Modify: `frontend/src/pages/GravesPage.vue`
- Modify: `frontend/src/i18n/de.json`
- Modify: `docs/spec.md` (FR-024 and its user story's acceptance scenarios, ~lines 160–175 and 859–870; FR-024a keeps its own column search — reword its "the search per column of FR-024" to name those columns itself)
- Test: E2E in Task 6; here typecheck/lint/build.

**Interfaces:**

- Consumes: the route of Task 3.
- Produces (in `endpoints.ts`):
  - `export type GravePlace = "due" | "notDue" | "ended" | "cooperative" | "deleted";`
  - `export interface MatchedInvoice { Id: number; RootId: number; InvoiceNumber: string; PeriodYear: number; PeriodHalf: number; Paid: boolean }`
  - `export interface GraveSearchRow` — `GraveStatusRow`'s fields without `PaidCount`, plus `Place: GravePlace; DeletedAt: string | null; MatchedInvoices: MatchedInvoice[]`.
  - `export interface GraveSearchAnswer { value: GraveSearchRow[]; NonGraveInvoices: { Id: number; RootId: number; InvoiceNumber: string }[]; UnknownNumbers: string[] }`
  - `export async function searchGraves(term: string, year: number, half: number): Promise<GraveSearchAnswer>` — `encodeURIComponent(term)`.
  - Field id `gravesSearch`, accessible name "Gräber durchsuchen" (Task 6's helper finds it by that).

Decisions for the page (the spec's "What the user sees" and "Keeping it"):

- `useColumnFilters` defaults become `{ period, q: "", cemetery: "", status: "", paid: "" }`; `fields` keeps only the three selects. The text columns' `#filter` templates go.
- The field: PrimeVue `IconField` + `InputText` with a clear button (✕, `aria-label` "Suche leeren"), always visible above the `ColumnFilterSheet`, full width on a phone, bound to `filters.values.q`.
- Search mode is `filters.applied.value.q` having a word (`/\S/` after stripping `-.,;:()` — so `" - "` is empty). Query `useQuery({ queryKey: ["graves", "search", q, halfYear], queryFn, enabled: searchMode, placeholderData: keepPreviousData })`. The half-year query stays enabled only outside search mode.
- The table's `:value` is the half-year rows or the hits, both after the selects (cemetery as today; status: hit's `Place === "due"` and `Invoiced` matching; paid: half-year as today, hits by `OpenInvoiceCount > 0`).
- Status column in search mode: `Place === "due"` → the existing status tag (unchanged, so "offen"/"erstellt" assertions keep working); otherwise a secondary tag — "nicht fällig", "beendet MM/yyyy", "Genossenschaft", "gelöscht dd.MM.yyyy" (format with the existing `formatMonth`/`formatDate`).
- Payment column in search mode: `OpenInvoiceCount > 0` → warn tag "{n} offen"; else `InvoiceCount > 0` → success tag "bezahlt"; else nothing. Half-year mode unchanged.
- A row with matched invoices shows under the grave number one line per invoice: "Rechnung 2025-0153 · 2. Hj. 2025 · offen|bezahlt" (`halfYearText`).
- Row actions in search mode: mark paid as today but hidden for `deleted`; edit hidden for `deleted`; delete hidden for `deleted` and `cooperative`; details as today.
- Changing the half-year keeps `q`; a new `q` sets `first` to 0 (extend the existing watch).
- i18n: add keys for the field's label/placeholder ("Gräber durchsuchen" / "Grabnummer, Name, Adresse, Rechnungsnummer …"), "Suche leeren", the four place tags, "{n} offen", the matched-invoice line. Remove keys only used by the dropped text filters, if any.

- [ ] **Step 1:** Add the types and `searchGraves` to `endpoints.ts`.
- [ ] **Step 2:** Rework `GravesPage.vue` as decided above.
- [ ] **Step 3:** Rewrite FR-024 in `docs/spec.md` after the spec's sections "What the user sees" through "Keeping it" (one field, all graves, places, invoice lookup, selects, payment column in the search) and adjust the user story's acceptance scenarios; adjust FR-024a.
- [ ] **Step 4:** Run `cd frontend && npm run typecheck && npm run lint && npm run build`. Expected: all clean.
- [ ] **Step 5:** Commit `feat(frontend): one search field for every grave on the grave page`.

---

### Task 5: Notices and the statement workflow

**Files:**

- Modify: `frontend/src/pages/GravesPage.vue`
- Modify: `frontend/src/composables/useGraveMarkPaid.ts`
- Modify: `frontend/src/i18n/de.json`

**Interfaces:**

- Consumes: `GraveSearchAnswer` (Task 4).
- Produces: `useGraveMarkPaid(options?: { onMarked?: () => void })` — `onMarked` runs after `mark()` finished (success or refusal) and after the queries were invalidated, both on the single-invoice path and through `confirm`; not when the user said no or closed the dialog.

- [ ] **Step 1:** Above the table in search mode, a PrimeVue `Message` (severity `info`) per entry: each `NonGraveInvoices` entry "Rechnung {n} ist keine Grabrechnung." with a `RouterLink` "Zur Rechnung" to `/invoices/{RootId}` (the route `/invoices/:rootId`); one for `UnknownNumbers` "Rechnung {list} nicht gefunden." Empty hits with no notice show the existing `noData`.
- [ ] **Step 2:** Add the `onMarked` option; the page passes one that focuses `#gravesSearch` and selects its text (`nextTick`, then `HTMLInputElement.select()`).
- [ ] **Step 3:** Run `cd frontend && npm run typecheck && npm run lint && npm run build`. Expected: clean.
- [ ] **Step 4:** Commit `feat(frontend): name invoice numbers the grave search cannot place`.

---

### Task 6: E2E — move the overview's specs to the field, and cover the search

**Files:**

- Modify: `e2e/vue.ts` (new helper)
- Modify: `e2e/tests/graves.spec.ts`, `e2e/tests/masterdata.spec.ts` (only the searches on `/graves`, lines ~709–719); any other spec that searches `/graves` with `searchColumn` or opens it with `?number=` (`grep -rn 'graves?number\|"/graves"' e2e/tests`). Not `cooperative-graves.spec.ts` or `inactive-graves.spec.ts`: those pages keep their searches.
- Create: `e2e/tests/grave-search.spec.ts`

**Interfaces:**

- Produces: `export async function searchGraves(page: Page, term: string): Promise<void>` in `e2e/vue.ts` — fills the textbox named "Gräber durchsuchen" and waits for the `/odata/GraveSearch` response (via the existing `search` helper) when the term has a word; for an empty term just fills.

- [ ] **Step 1:** Add `searchGraves`. Replace every `searchColumn(page, "Grabnummer"|"Empfänger"|"Grabstätte"|"Feld-Nr.", …)` on the grave overview with `searchGraves(page, …)`, and `?number=` in `/graves` URLs with `?q=`. Where a test relied on the old scoping (a grave absent from a half-year where it is not due), assert its place tag "nicht fällig" instead. The paging test (~line 1098) keeps its counts: its eleven graves match the marker in every half-year.
- [ ] **Step 2:** Write `grave-search.spec.ts` (seed with `seedGrave`, generate with `withGenerationLock` + `/odata/GenerateGraveInvoices` for a past or far-future half-year as `graves.spec.ts` does around line 1008, names from `unique.ts`). Tests:
  - "an invoice number from another half-year finds its grave and marks it paid" — generate for 2039/2, stay on today's half-year, `searchGraves(page, number)` → one row with "Rechnung {number} · 2. Hj. 2039 · offen"; click "Bezahlt markieren" → confirm → row shows "bezahlt", the search field is focused with its text selected (`expect(field).toBeFocused()` and `evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length)`).
  - "a pasted reference finds the invoice" — `Rg.-Nr. {number} Grabpflege`.
  - "graves from every place are found with where they belong" — one marker on a due, a not-due, an ended, a deleted and a cooperative grave → five rows with their tags.
  - "an ordinary invoice and an unknown number are named" — notices visible; the link leads to the invoice.
  - "the selects narrow the hits" — `filterColumn(page, "Status", "erstellt")` and the payment select on hits.
  - "a term of punctuation shows the half-year list" — `searchGraves(page, " - ")` → no `GraveSearch` request, the half-year list's rows.
  - "coming back from a grave keeps the search" — open a hit, breadcrumb back → field holds the term, same row.
- [ ] **Step 3:** Run `cd e2e && npm test -- --project=desktop tests/grave-search.spec.ts tests/graves.spec.ts tests/masterdata.spec.ts`. Expected: pass (a red full-suite run may be cross-spec interference; re-run the spec alone first).
- [ ] **Step 4:** Run `cd e2e && npm test` (all projects; layout spec on phone/tablet covers the field's width). Expected: pass.
- [ ] **Step 5:** Commit `test(e2e): cover the one grave search`.
