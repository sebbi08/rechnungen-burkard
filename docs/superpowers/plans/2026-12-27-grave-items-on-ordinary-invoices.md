# Grave Items on Ordinary Invoices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warn in the new-invoice editor when a line uses an item that graves use, offer to turn the draft into a new grave instead, and confirm before saving such an invoice anyway.

**Architecture:** Frontend only. A query on the read-only `GraveItems` set tells, per item, whether any grave links it. `InvoiceEditor` shows the warning and emits the draft; `InvoicesPage` hosts a `GraveEditor` that takes the draft as a new `draft` prop.

**Tech Stack:** Vue 3, PrimeVue, TanStack Vue Query, odata2ts client, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-grave-items-on-ordinary-invoices-design.md`

## Global Constraints

- English code and comments, German UI texts in `frontend/src/i18n/de.json` (constitution VII).
- No backend or EDM change.
- Only a new ordinary invoice (`kind === "invoice"`, `target === null`) warns; quotes and revisions do not.
- E2E runs against its own stack (`cd e2e && npm test`), never the dev stack on 8080.
- `npm run typecheck`, `npm run lint`, `npm run build` in `frontend/` all clean.

## Review Focus

- An item picked, then swapped for an ordinary one: the warning goes away.
- A line without an item (empty draft line): never counts as a grave item.
- Cancel on the save confirmation: the invoice is not created, the editor stays open with its draft.
- A grave created from the draft, then closed with Cancel: asks before discarding (the draft counts as typed).
- Gross-entered price on a grave-item line: not carried into the grave (grave prices are net); the line starts at the item's default price.

---

### Task 1: Warn, hand over and confirm

**Files:**

- Create: `frontend/src/composables/useGraveItemIds.ts`
- Modify: `frontend/src/components/InvoiceEditor.vue`, `frontend/src/components/GraveEditor.vue`, `frontend/src/pages/InvoicesPage.vue`, `frontend/src/i18n/de.json`
- Test: `e2e/tests/invoices.spec.ts`

**Interfaces:**

- `useGraveItemIds(itemIds: Ref<readonly number[]>): ComputedRef<ReadonlySet<number>>` — the ids among `itemIds` that at least one `GraveItems` row links; one query per item (`$filter=ItemId eq X&$top=1&$select=Id`), query key `["items", "graveLinked", id]`.
- `export interface GraveDraft { recipient: Recipient | null; lines: { itemId: number; count: number; unitPrice: number | null }[] }` in `frontend/src/lib/graveDraft.ts` (Create), used by both editors.
- `GraveEditor` prop `draft?: GraveDraft | null`: for a new grave, fills recipients and lines and leaves the form dirty (no `markClean`).
- `InvoiceEditor` emit `createGrave: [draft: GraveDraft]`, sent after the drawer closed without the discard prompt.

- [ ] **Step 1: Write the failing E2E tests** in `invoices.spec.ts`:
  - `"a new invoice warns about an item graves use and hands the draft to a new grave"`: seed recipient, item, and a grave linking the item (`seedGrave`); open a new invoice, pick both; expect the drawer to contain "wird für Gräber verwendet"; click "Stattdessen Grab anlegen"; expect drawer header "Grab anlegen", the recipient's name in it and the item's number in line 1.
  - `"saving an invoice with a grave item asks first"`: same seed; fill count and price; click Speichern; expect `confirmation(page)` to contain "nicht mehr löschen"; click Abbrechen → drawer still open; Speichern again, Ja → drawer closes, invoice row exists.
  - `"an invoice with ordinary items neither warns nor asks"`: existing `seedMasterData`; no warning text, `saveEditor` closes without confirmation.
  - `"the invoice list opens an empty grave editor"`: click "Grab anlegen" on `/invoices` → drawer header "Grab anlegen".
- [ ] **Step 2: Run them, expect FAIL** — `cd e2e && npm test -- tests/invoices.spec.ts --project=desktop`.
- [ ] **Step 3: Implement** the interfaces above. Warning: PrimeVue `Message severity="warn"` above the lines, naming the items as `"<Number> <Description>"`. Confirmation via `useConfirmAsync`. "Grab anlegen" button on `InvoicesPage`: `severity="secondary" outlined`, before "Rechnung erstellen".
- [ ] **Step 4: Run the tests, expect PASS**; then `npm run typecheck && npm run lint && npm run build` in `frontend/`.
- [ ] **Step 5: Commit** — `feat: warn when an ordinary invoice bills items that graves use`.
