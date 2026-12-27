# Warn when an ordinary invoice bills grave items

## Intent

Users sometimes write an ordinary invoice ("Einzelrechnung") for what should
have been a new grave. The app opens on the invoice list, whose most prominent
button is "Rechnung erstellen", and the invoice editor accepts any item. An
invoice, once created, has a number and cannot be deleted, so the mistake has
to be caught before the save.

## Goals

- A new ordinary invoice whose lines use an item that graves use shows a
  warning in the editor, with a button that turns the draft into a new grave
  (recipient and those lines carried over).
- Saving such an invoice anyway asks once more, naming that the invoice gets a
  number and cannot be deleted.
- The invoice list offers "Grab anlegen" beside "Rechnung erstellen".

## Non-goals

- Blocking grave items on ordinary invoices (decided: warn first; a block can
  follow if the warning is not enough).
- Quotes and revisions of existing invoices: a quote is no invoice, and a
  revision's number is already taken.
- Any backend or EDM change.

## Approaches

1. **Warn in the editor (picked).** A grave item is one that at least one grave
   links (any `GraveItems` row, deleted graves included, as the item dialog's
   "linked" does). Cheap, no data model change, and legitimate one-off grave
   work (an extra planting) stays possible.
2. Block grave items on ordinary invoices. Rejected for now by the user: some
   one-off grave work may be billed singly.
3. A new "grave only" flag on items. Needs an EDM change and upkeep of the flag;
   the link to graves already says the same.

## Design

- `GraveItems?$filter=ItemId eq X&$top=1&$select=Id`, once per distinct item of
  the draft, cached per item, tells whether graves use it.
- `InvoiceEditor` (kind invoice, no target): a warn `Message` above the lines
  naming the grave items, with a button "Stattdessen Grab anlegen". The button
  closes the editor without the discard prompt and emits the draft (picked
  recipient, lines with item, count, and the net price where one was entered
  net) to the host.
- On save with grave items present, a confirmation; cancel returns to the
  editor.
- `InvoicesPage` hosts a `GraveEditor`, opened empty from a new secondary
  "Grab anlegen" button or prefilled from the invoice draft. `GraveEditor`
  gains a `draft` prop for a new grave: recipients and lines prefilled, the
  rest empty, the form counting as changed (closing asks before discarding).
- A gross-entered line price is not carried over: grave prices are net, so the
  grave line starts at the item's default price.

## Left to the builder

Wording of the German texts; E2E coverage in `e2e/tests/invoices.spec.ts`.
