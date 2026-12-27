# Paid grave invoices ZIP and graves start page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the grave overview's ZIP of all invoices by a ZIP of a chosen
half-year's paid grave invoices, and open the app on the grave overview.

**Architecture:** `BulkDownloadDocuments` keeps its request and filters to paid
invoices through a new `GraveInvoiceDocuments.PaidOfHalfYear`; the print keeps
`OfHalfYear`. The grave overview opens a `PaidInvoicesDialog` (laid out like
`GenerateDialog`) that posts the chosen half-year. The router's root and
catch-all redirect to `/graves`.

**Tech Stack:** ASP.NET Core OData, EF Core/SQLite, xUnit; Vue 3, PrimeVue,
vue-i18n; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-paid-grave-invoices-zip-design.md`

## Global Constraints

- Button label: `Bezahlte Rechnungen (ZIP)`; dialog header: `Bezahlte Rechnungen herunterladen`; confirm button: `Herunterladen`.
- Archive name: `bezahlte-rechnungen-<year>-<half>.zip`.
- Nothing paid: `400` with code `NoPaidGraveInvoices`; the UI says `Für {Halbjahr} gibt es keine bezahlten Grabrechnungen.` with `halfYearText`, dialog stays open.
- Paid means `Invoice.PaidOn != null`; half-year means `PeriodYear`/`PeriodHalf`.
- Printing ("Drucken") is unchanged.
- Never run E2E against the dev stack (port 8080).

## Review Focus

- A half-year with only **some** invoices paid: only those are in the ZIP (Task 1 test `Only_paid_invoices_go_into_the_zip`).
- A paid invoice later revised: the revision is latest and carries `PaidOn` only if marked again — the ZIP follows `IsLatestRevision` + `PaidOn` of that row (Task 1 updates `LatestRevisionTests` to mark the revision paid).
- A paid invoice of a deleted grave stays out (Task 1 updates `DeleteGraveTests` to mark both paid).
- The dialog reopened after a failed try starts again from the overview's half-year (Task 2, `watch(visible)` preset).
- Double click on "Herunterladen" while one download runs: the button is `loading`, so disabled (Task 2).

---

### Task 1: Backend — only paid invoices in the ZIP

**Files:**

- Modify: `backend/src/Invoicing.Api/Services/GraveInvoiceDocuments.cs` (wherever the class lives)
- Modify: `backend/src/Invoicing.Api/OData/Controllers/BulkDownloadController.cs`
- Test: `backend/tests/Invoicing.IntegrationTests/BulkDownloadTests.cs`, `GraveInvoicePrintTests.cs`, `LatestRevisionTests.cs`, `DeleteGraveTests.cs`

**Interfaces:**

- Produces: `GraveInvoiceDocuments.PaidOfHalfYear(AppDbContext db, int year, int half) : IQueryable<Document>`; test helper `BulkDownloadTests.MarkPaidAsync(ApiTestHost host, Func<Invoice, bool>? which = null) : Task` that sets `PaidOn = 2026-12-01` on latest-revision invoices matching `which` (all grave invoices when null), through `host.Services.CreateScope()`.

- [ ] **Step 1: Tests.** In `BulkDownloadTests`:
  - rename the first fact to `Only_paid_invoices_go_into_the_zip`: seed `"B-1", "B-2"`, mark only B-1's H2 invoice paid, expect the ZIP entries to equal exactly that invoice's normal file name, `Content-Disposition` file name `bezahlte-rechnungen-2026-2.zip`.
  - `A_half_year_with_nothing_paid_is_refused`: seed, mark nothing, expect `400` and code `NoPaidGraveInvoices`.
  - In `GraveInvoicePrintTests.A_half_years_print_holds_the_same_invoices_as_its_zip`: call `MarkPaidAsync(host)` before the ZIP request (print = all, and with all paid the two still agree), and rename it `A_half_years_print_holds_the_invoices_its_zip_holds_once_all_are_paid`.
  - `LatestRevisionTests` (bulk test near line 264): mark the revision paid before the request.
  - `DeleteGraveTests.The_bulk_download_leaves_out_invoices_of_deleted_graves`: mark both graves' invoices paid before deleting.
- [ ] **Step 2: Run** `scripts/dotnet.sh test Invoicing.sln --filter "FullyQualifiedName~BulkDownload|FullyQualifiedName~GraveInvoicePrint|FullyQualifiedName~LatestRevision|FullyQualifiedName~DeleteGrave"` — expect the two new BulkDownload facts to fail (unpaid in ZIP, file name `rechnungen.zip`).
- [ ] **Step 3: Implement.** `PaidOfHalfYear` = `OfHalfYear(...).Where(d => d.Invoice!.PaidOn != null)`, keeping the order; update the class summary (print = all, ZIP = paid). Controller: use it; empty list → `BadRequest` with `NoPaidGraveInvoices` / "There are no paid grave invoices for this half-year."; file name as above. Update comments that call it "FR-045: the grave invoices of one half-year".
- [ ] **Step 4: Run** the same filter, then the full `scripts/dotnet.sh test Invoicing.sln` — all green.
- [ ] **Step 5: Commit** `feat: download only the paid grave invoices of a half-year` (no `!`: the endpoint's only client is this frontend, so this is no major release).

### Task 2: Frontend — dialog and button

**Files:**

- Create: `frontend/src/components/PaidInvoicesDialog.vue`
- Modify: `frontend/src/pages/GravesPage.vue`, `frontend/src/api/endpoints.ts`, `frontend/src/i18n/de.json`

**Interfaces:**

- Consumes: Task 1's endpoint and error code.
- Produces: `bulkDownload(kind, year, half): Promise<{ blob: Blob; fileName: string }>` via the existing `readDownload` (fallback `bezahlte-rechnungen.zip`); `PaidInvoicesDialog` props `{ initialYear: number; initialHalf: number }`, `v-model:visible`, no emits — it downloads itself.

- [ ] **Step 1: i18n.** `bulkGraveInvoices` → `Bezahlte Rechnungen (ZIP)`; add `paidInvoicesTitle` `Bezahlte Rechnungen herunterladen`, `downloadNow` `Herunterladen`, `bulkNothingPaid` `Für {0} gibt es keine bezahlten Grabrechnungen.`, `errorNoPaidGraveInvoices` `Für dieses Halbjahr gibt es keine bezahlten Grabrechnungen.`; remove `bulkNothingToDownload`.
- [ ] **Step 2: Dialog.** Year `DatePicker` (`input-id="paidInvoicesYear"`, `view="year"`, no min) and H1/H2 `SelectButton` (`aria-label` `Halbjahr`), preset from props on every open. "Herunterladen" (`icon="pi pi-download"`, `:loading`) downloads with `downloadBlob(blob, fileName)` and closes; `ApiError` with code `NoPaidGraveInvoices` → `showMessage(t("paidInvoicesTitle"), t("bulkNothingPaid", [halfYearText(y, h)]), "info")`, stays open; other errors → `useErrorToast().showError`.
- [ ] **Step 3: Page.** Button opens the dialog (`paidOpen`); delete `zipping`/`downloadZip` and the `bulkDownload`/`downloadBlob` imports if unused; fix `printAll`'s "as for the ZIP" comment.
- [ ] **Step 4: Run** `cd frontend && npm run typecheck && npm run lint && npm run build` — clean.
- [ ] **Step 5: Commit** `feat(frontend): choose the half-year of the paid invoices ZIP in a dialog`.

### Task 3: Start page

**Files:**

- Modify: `frontend/src/router.ts`, `frontend/src/pages/InvoicesPage.vue` (comment at "on the start page"), `e2e/tests/app.spec.ts`, `e2e/tests/serving.spec.ts`

- [ ] **Step 1: Tests.** `app.spec.ts`: rename to `the start page is the grave overview and ...`, expect `/\/graves$/` and heading `Gräber`; English-locale test expects heading `Gräber`; unknown path expects `/\/graves$/`. `serving.spec.ts`: expect `/\/graves$/`.
- [ ] **Step 2: Implement.** Both redirects in `router.ts` to `/graves`; comment in `InvoicesPage.vue` no longer calls it the start page.
- [ ] **Step 3: Verify** with Task 4's E2E run.
- [ ] **Step 4: Commit** `feat(frontend): open the app on the grave overview`.

### Task 4: E2E for the dialog, and the spec

**Files:**

- Modify: `e2e/tests/graves.spec.ts` (the bulk block near line 2054), `docs/spec.md` (User Story 9, FR-045, FR-045a)

- [ ] **Step 1: E2E.** In the existing test: after generating, open the dialog with `Bezahlte Rechnungen (ZIP)`, `waitForOverlayOpen`, set year 2001 / H1 (no test invoices there), click `Herunterladen`, expect the info message `Für 1. Halbjahr 2001 gibt es keine bezahlten Grabrechnungen.` (use `halfYearText`'s real output) and the dialog still open; close the message. Then mark the test grave's invoice paid via `POST /odata/SetInvoicePaid`, reopen the dialog (preset = current half-year), download, expect `bezahlte-rechnungen-${CURRENT_YEAR}-${CURRENT_HALF}.zip` and that the archive's bytes contain the invoice's PDF file name (ZIP central directory names are stored uncompressed). Update the comment above it.
- [ ] **Step 2: Spec.** US 9 and FR-045: paid grave invoices of a half-year chosen in a dialog, file name and `NoPaidGraveInvoices`; FR-045a: "all grave invoices of the selected half-year" instead of "the documents of FR-045", order by file name. Add an FR for the start page next to the navigation FRs if one names the start page; otherwise none.
- [ ] **Step 3: Run** `cd e2e && npm test -- --project=desktop tests/graves.spec.ts tests/app.spec.ts tests/serving.spec.ts`, then the full `npm test`.
- [ ] **Step 4: Commit** `test(e2e): download a half-year's paid invoices through the dialog` (spec in a separate `docs:` commit).
