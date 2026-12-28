# Feature Specification: Invoicing App

**Feature Branch**: `001-invoice-generation`

**Created**: 2026-08-15

**Status**: Current — describes the released application. The design documents
in `docs/superpowers/specs/` record how individual requirements came to read as
they do.

**Input**: User description: "Combine spec 001 (invoice generation & grave management), 002 (data import & export), 003 (invoice copies with diagonal stamp) into one feature specification."

## Clarifications

### Session 2026-08-15

- Q: How is a VAT percentage assigned to an individual invoice line? → A: VAT rate is a fixed property of each invoice item; every invoice line always uses the item's rate.
- Q: When a grave has multiple recipients and the half-year amount is split evenly, what is generated? → A: One invoice per recipient, each containing only that recipient's share; the document states above the item list that it represents only XX% of the total invoice. _(Superseded on 2026-09-01: every recipient's invoice now carries the grave's lines in full and states its share in the VAT block — see FR-037e. Invoices generated before keep their old layout.)_
- Q: Can a generated invoice be edited or deleted afterwards? → A: Not deletable, but editable; each edit saves a new revision while the old version is kept, and the invoice number clearly marks the new revision.
- Q: How are a grave's multiple invoicing items (with counts) and recipients represented in the import CSV files? → A: A separate mapping CSV with grave-id/item-id links, covering both link types (grave↔item with count and grave↔recipient).
- Q: By which identifier does the mapping CSV reference recipients? → A: A recipient number column is added to the recipients CSV; the mapping CSV references it.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Configure Global Invoice Settings (Priority: P1)

A user defines the VAT percentages, the multi-line ending text, and the copy
stamp word once; they apply to every invoice generated afterwards.

**Why this priority**: Correct VAT, a standard ending text, and a defined stamp
word are required on every invoice; without them no invoice is complete.

**Independent Test**: Can be fully tested by saving VAT rates, an ending text,
and a stamp word, then verifying a newly generated invoice and its copy reflect
exactly those values.

**Acceptance Scenarios**:

1. **Given** no VAT rates are configured, **When** the user saves multiple VAT
   percentages (e.g., 7% and 19%), **Then** those percentages are selectable on
   all subsequent invoices.
2. **Given** the user saves a multi-line ending text, **When** an invoice is
   generated, **Then** the ending text appears exactly as entered, line breaks
   preserved. Invoices, quotes and the grave invoices of each half-year each
   carry their own text (FR-002); a grave invoice the text of the half-year it
   bills.
3. **Given** no stamp word has been configured, **When** a copy is generated,
   **Then** the word "Kopie" is stamped on it.
4. **Given** the user tries to save an empty stamp word, **When** the setting is
   validated, **Then** the empty value is rejected with a clear message.
5. **Given** the user changes the VAT rates, ending text, or stamp word, **When**
   a new invoice is generated, **Then** only invoices generated after the change
   use the new values; previously generated invoices are unchanged.
6. **Given** a cemetery "Südfriedhof" in the settings, **When** the user adds
   "SÜDFRIEDHOF", **Then** it is refused as already existing; **When** they
   rename "Südfriedhof", **Then** every grave in it shows the new name.
7. **Given** a cemetery that a grave lies in, **When** the user deletes it,
   **Then** the deletion is refused with a clear message; a cemetery without
   graves is deleted.

---

### User Story 2 - Manage Invoice Items (Priority: P1)

A user maintains a catalogue of invoice items, each identified by a number, with
a description, a VAT rate, and an optional default price.

**Why this priority**: Invoice items are the building blocks of every invoice; the
catalogue must exist before invoices can be composed quickly.

**Independent Test**: Can be fully tested by creating and editing an item in the
item management section, then selecting it by number when composing an invoice.

**Acceptance Scenarios**:

1. **Given** the item section is opened, **When** the user creates an item with a
   number, text, a VAT rate, and no price, **Then** the item is saved and
   available for selection by number.
2. **Given** an item has no price, **When** the user selects it on an invoice,
   **Then** the system requires the price to be entered before saving the invoice.
3. **Given** an item has a default price, **When** it is selected on an invoice,
   **Then** the default price is pre-filled and can still be overridden.
4. **Given** the item "Jährliche Grabpflege" has a default price and graves billing
   it at several own prices, **When** the user raises its prices by 5 %, unticks
   one row, overwrites one proposed end price and saves, **Then** the default and
   the graves' own prices of the ticked rows bill the new prices, the unticked
   row is unchanged, and the rounding corrections the new prices need are stored.

---

### User Story 3 - Manage Recipients (Priority: P1)

A user manages recipients (name and address) in a dedicated section and can also
add a recipient on the fly while creating a grave or an invoice.

**Why this priority**: A recipient address is a mandatory invoice field, so
recipients are a prerequisite for any invoice.

**Independent Test**: Can be fully tested by creating, editing, and searching a
recipient in the recipient section, then adding a new recipient during invoice
creation.

**Acceptance Scenarios**:

1. **Given** the recipient section is opened, **When** the user saves a recipient
   with a name and address, **Then** the recipient is stored and listed.
2. **Given** the user is creating a grave or invoice, **When** they add a new
   recipient, **Then** the recipient is created and linked without leaving the
   current form.
3. **Given** a recipient's name or address is changed, **When** an invoice is
   generated later, **Then** the invoice uses the updated values, while previously
   generated invoices keep the values they were issued with.

---

### User Story 4 - Generate a Non-Grave Invoice (Priority: P1)

A user creates an invoice that is not tied to a grave, bound to a single
recipient, containing one or more invoice items selected by number, each with a
count and an optional price. Generation produces a normal invoice and a stamped
copy together.

**Why this priority**: This is the simplest complete invoicing flow and delivers
value immediately, independent of grave management.

**Independent Test**: Can be fully tested by creating an invoice for one recipient
with two items, verifying counts, per-item prices, line totals, VAT, ending text,
and that a normal document and a stamped copy both result.

**Acceptance Scenarios**:

1. **Given** a recipient and invoice items exist, **When** the user creates an
   invoice for the recipient with one or more items (number, count, price), **Then**
   each line shows count, price per item, and a line total equal to count × price.
2. **Given** an invoice contains items with different VAT rates, **When** the user
   finalizes it, **Then** each line's VAT uses its item's rate and the total
   reflects all amounts.
3. **Given** a mandatory field such as the recipient address is missing, **When**
   the user tries to save, **Then** the system blocks saving and points out the
   missing field.
4. **Given** a generated invoice, **When** generation completes, **Then** a normal
   invoice and a stamped copy are both created for it.
5. **Given** a generated non-grave invoice, **When** the user edits and saves it,
   **Then** a new revision is created with a number clearly marking it as a
   revision, and the previous version remains unchanged.

---

### User Story 5 - Manage Graves (Priority: P2)

A user manages graves, each with a grave number, a field number, a site name, a
cemetery, a position, a start month and an optional end month, a creation date, one or more
invoicing items (each with a count and an optional price that
overrides the item's default), and one to four recipients.

**Why this priority**: Graves are the core business object; their configuration is
needed before half-year invoices can be generated.

**Independent Test**: Can be fully tested by creating a grave with a number, field
number, site name, cemetery, position, months, one invoicing item, and two
recipients, then listing it and finding it through the search field.

**Acceptance Scenarios**:

1. **Given** the grave section is opened, **When** the user saves a grave with a
   number, field number, site name, cemetery, position, start month, one item with count,
   and one to four recipients, **Then** the grave is stored with a creation date
   and is searchable. Saving without an end month is allowed.
2. **Given** the grave page, **When** the user types a grave number, field
   number, site name, month, a recipient's name or address, or an invoice number
   into the search field, **Then** the matching graves are listed whatever
   their place (due, not due, ended, cooperative, deleted), each saying where it
   belongs; and when they pick a cemetery, only that cemetery's graves remain.
3. **Given** a new grave that has not been saved yet, **When** the user adds items
   and recipients, **Then** they are stored together with the grave on save.
4. **Given** an item without a default price, **When** the user enters a price for
   it on the grave, **Then** the grave is saved and that price is billed.
5. **Given** a grave with recipients that has already been invoiced, **When**
   the user changes its recipients, **Then** the change is saved and applies to
   half-years generated afterwards; the invoices already issued keep their
   recipients and split.
6. **Given** a grave with number 1234 whose term runs from 01/2020 to 12/2030,
   **When** the user saves another grave with number 1234 and a term that
   overlaps it, **Then** the save is refused, naming the grave that holds the
   number and its term; a term starting 01/2031 is accepted.

---

### User Story 6 - Generate Grave Invoices per Half-Year (Priority: P2)

A user generates invoices for graves for a given half-year. Each recipient gets
their own invoice for the grave's full bill, billed at an identical amount, and
the system records each generation so the same grave cannot be invoiced twice
for the same half-year.

**Why this priority**: Half-year grave invoicing with duplicate protection is the
central recurring business process.

**Independent Test**: Can be fully tested by generating invoices for a half-year,
then verifying that re-generating for the same half-year is blocked and no grave
appears twice.

**Acceptance Scenarios**:

1. **Given** graves with invoicing items and recipients exist, **When** the user
   generates invoices for a selected half-year, **Then** one invoice per recipient
   is created, each with the grave's configured items and counts billed in full,
   at the same amount as every other recipient's invoice.
2. **Given** a grave has multiple recipients, **When** its invoice is generated,
   **Then** each recipient receives their own invoice listing the grave's items in
   full and summarising, beneath them, the grave's net sum and the recipient's
   share of it labelled with the percentage it represents (e.g., 50 % for two,
   33,33 % for three).
3. **Given** an invoice has already been generated for a grave and half-year,
   **When** the user attempts to generate again for the same half-year, **Then** the
   system prevents duplicates and shows that the grave is already invoiced.
4. **Given** the current half-year is active, **When** the grave overview is
   displayed, **Then** graves not yet invoiced for the current half-year are listed
   first.
5. **Given** the user selects a past or future half-year, **When** the view
   updates, **Then** the invoicing status for the selected half-year is displayed.
   The overview picks the year in a calendar (limited to the years in which graves
   exist, plus next year) and the half-year with an H1/H2 toggle.
6. **Given** a grave with two recipients has been invoiced for a half-year,
   **When** the user edits one of those recipients' invoices, **Then** both
   recipients receive an identical new revision of the grave's edited lines,
   and the previous invoices are preserved unchanged.
7. **Given** a grave starting in 05/2026 with an all-year item at 60,00 and a
   Sommer item at 40,00, **When** invoices are generated for H1 2026, **Then**
   the all-year item is billed at 2/6 of its price (20,00, described as
   "anteilig 05–06/2026 (2 von 6 Monaten)") and the Sommer item in full, because
   May and June touch its quarter.
8. **Given** a grave whose term has no month in the selected half-year, **When**
   invoices are generated or the grave overview is displayed for that half-year,
   **Then** no invoice is generated for the grave and it is not listed as open.
9. **Given** the generate dialog, **When** the user picks the year (calendar, any
   future year) and the half-year (H1/H2 toggle), **Then** a half-year more than
   two half-years before the current one cannot be generated: the dialog shows the
   earliest one ("Frühestens H2 2025.") and disables "Jetzt erzeugen" for anything
   older, and the server refuses it too.

---

### User Story 7 - Stamped Copy Appearance (Priority: P2)

The copy carries the configured word as a diagonal stamp across the page, clearly
visible but without hiding the invoice content.

**Why this priority**: The stamp is what makes the copy recognizable at a glance;
it can be visually refined independently of the generation flow.

**Independent Test**: Can be fully tested by opening a generated copy and
verifying the configured word appears diagonally across every page and the
invoice content remains readable.

**Acceptance Scenarios**:

1. **Given** a generated copy, **When** the user opens it, **Then** the configured
   word is stamped diagonally across the page.
2. **Given** a generated copy, **When** the user reads it, **Then** the invoice
   content remains legible despite the stamp.
3. **Given** the stamp word was changed, **When** previously generated copies are
   opened, **Then** they still show the word that was configured when they were
   generated.

---

### User Story 8 - Download Normal Invoices and Copies Separately (Priority: P2)

A user downloads normal invoices and copies via separate actions: normal invoice
downloads never contain copies, and a copy is always downloaded on its own —
there is no bulk download for copies.

**Why this priority**: Keeping the two document kinds separate in downloads
prevents accidentally sending copies where originals are expected.

**Independent Test**: Can be fully tested by bulk-downloading normal invoices and
verifying no copy is included, then downloading a single copy and verifying only
that copy results.

**Acceptance Scenarios**:

1. **Given** generated invoices with copies, **When** the user bulk-downloads
   normal invoices, **Then** only the normal documents are downloaded and no
   copies are included.
2. **Given** generated invoices with copies, **When** the user downloads a copy,
   **Then** only that copy is downloaded; there is no bulk download for copies.
3. **Given** an invoice with a copy, **When** the user downloads the invoice
   document, **Then** only the normal document is downloaded; the copy requires
   its own download action.

---

### User Story 9 - Browse Invoices and Bulk-Download Grave Invoices (Priority: P3)

A user browses the invoices that are not tied to a grave in a list that can be
searched by column, one row per invoice chain, finding them by invoice number,
recipient, date, or total. Grave invoices are browsed through their grave instead; from the grave
overview, a user bulk-downloads the normal documents of the paid grave invoices
of a half-year chosen in a dialog.

**Why this priority**: These conveniences build on the core flows and improve
day-to-day efficiency.

**Independent Test**: Can be fully tested by searching the invoice overview in
each of its four text columns, then selecting a half-year on the grave overview and
bulk-downloading its paid normal invoices.

**Acceptance Scenarios**:

1. **Given** non-grave invoices with several revisions exist, **When** the user
   opens the invoice overview, **Then** each invoice chain is listed once, showing
   its latest revision.
2. **Given** the user fills the search of a column of the invoice overview,
   **When** they enter an invoice number, a recipient's name or address, a date,
   or a total, **Then** only matching invoices are listed.
3. **Given** some grave invoices of a half-year are paid, **When** the user
   triggers the bulk download on the grave overview and chooses that half-year
   in the dialog, **Then** the normal documents of that half-year's paid grave
   invoices are downloaded, with no copies and no unpaid invoices included.
4. **Given** none of a half-year's grave invoices is paid, **When** the user
   chooses that half-year in the bulk download dialog, **Then** the page says
   so and the dialog stays open.
5. **Given** a half-year is selected on the grave overview, **When** the user
   prints its invoices, **Then** one PDF of all of that half-year's normal
   grave documents, ordered by file name, opens in a new browser tab.

---

### User Story 10 - Download Import Template (Priority: P2)

A user downloads a template archive containing four CSV files — recipients, items,
graves, and a mapping file linking graves to items and recipients — each with
header rows, so they can prepare their data offline.

**Why this priority**: Without the template, users cannot know the expected
structure, and incorrect files would be the norm.

**Independent Test**: Can be fully tested by downloading the archive, opening the
four CSV files, and verifying each contains its expected header row.

**Acceptance Scenarios**:

1. **Given** the user opens the import/export section, **When** they trigger the
   template download, **Then** a ZIP archive is downloaded containing exactly
   four CSV files with header rows: recipients, invoice items, graves, and the
   mapping file.
2. **Given** a fresh installation with no data, **When** the user downloads the
   template, **Then** the template still downloads successfully with all headers.

---

### User Story 11 - Validate Archive Before Import (Priority: P2)

A user selects a prepared ZIP archive. The system checks the archive and all of
its contents before importing anything, and reports every problem with enough
detail to locate it.

**Why this priority**: Pre-import checking protects existing data and prevents
half-imported, inconsistent datasets.

**Independent Test**: Can be fully tested by uploading an archive with known
defects and verifying a clear error report is shown while no data is changed.

**Acceptance Scenarios**:

1. **Given** a ZIP that is missing one of the four CSV files, **When** the user
   tries to import, **Then** the system reports the missing file and imports
   nothing.
2. **Given** a CSV with a wrong or missing header row, **When** the user tries to
   import, **Then** the system reports the file and the problem and imports
   nothing.
3. **Given** a CSV row with an invalid or empty required field, **When** the user
   tries to import, **Then** the system reports the file, the row, and the reason,
   and imports nothing.
4. **Given** the validation finds no errors, **When** the import proceeds, **Then**
   all data from the archive is imported.

---

### User Story 12 - Import Recipients, Items, and Graves Consistently (Priority: P2)

A user imports a valid archive. Recipients and invoice items from their files are
created, and every grave's invoicing items and recipients resolve to entries from
the other files via the mapping CSV.

**Why this priority**: This transfers configuration data into the application in
one step with total consistency.

**Independent Test**: Can be fully tested by importing an archive with recipients,
items, graves, and a mapping file that reference each other, then verifying all
cross-references exist and no data was lost.

**Acceptance Scenarios**:

1. **Given** a valid archive with recipients, items, graves, and mappings, **When**
   the import completes, **Then** all recipients, items, and graves from the
   archive exist in the application.
2. **Given** the mapping CSV references an invoice item or recipient that is not
   defined in the items or recipients CSV file, **When** the user tries to import,
   **Then** the system reports the inconsistency (file and row) and imports nothing.
3. **Given** the mapping CSV links a grave to an item defined in the items file,
   **When** the import completes, **Then** the grave's invoicing items use the
   imported item's number, text, VAT rate, and price.

---

### User Story 13 - Blocking Progress During Long Tasks (Priority: P2)

While a long-running task (large import or batch invoice generation) runs, the
user sees a progress indicator and the interface is blocked until the task
finishes, so it cannot be started twice.

**Why this priority**: Blocking progress feedback prevents duplicate imports,
duplicate generations, and data inconsistency.

**Independent Test**: Can be fully tested by starting a large import or batch
generation and verifying a progress indicator appears, the interface is
non-interactive until completion, and the task runs exactly once.

**Acceptance Scenarios**:

1. **Given** the user starts an import or batch generation, **When** the task is
   running, **Then** a progress indicator is visible and interaction with the
   affected interface is blocked.
2. **Given** a task is running, **When** the user attempts to start another,
   **Then** the second attempt is prevented until the first completes.
3. **Given** the task finishes, **When** the indicator closes, **Then** the
   interface is interactive again and the result is shown.

---

### User Story 14 - Download a Backup (Priority: P2)

The owner downloads one file that holds everything the application keeps, so
the whole instance can be moved to another server or kept as a manual backup.

**Why this priority**: Without a complete copy, moving the application or
recovering from a lost instance means rebuilding invoices, revisions, payments
and PDFs by hand.

**Independent Test**: Can be fully tested by downloading a backup of an
instance that holds graves, invoices and settings, and verifying the file name
and that the archive holds a manifest and the database.

**Acceptance Scenarios**:

1. **Given** the user opens the import/export section, **When** they trigger
   the backup download, **Then** a ZIP archive named
   `rechnungen-sicherung-YYYY-MM-DD-HHmm.zip` is downloaded.
2. **Given** a job is queued or running, **When** the user triggers the backup
   download, **Then** the system refuses with a message that a job is running
   and downloads nothing.

---

### User Story 15 - Restore a Backup (Priority: P2)

The owner uploads a backup. The system checks it without changing anything and
shows what it holds. After an explicit confirmation, it replaces all data of the
instance with the backup's.

**Why this priority**: A backup is worth only as much as the ability to restore
it, on the same instance or on a new one.

**Independent Test**: Can be fully tested by downloading a backup, changing
data, restoring the backup and verifying the data is as it was; and by
uploading files that are not backups and verifying they are refused and nothing
changes.

**Acceptance Scenarios**:

1. **Given** a valid backup, **When** the user uploads it, **Then** the system
   shows when it was taken, from which application version, and how many
   graves, recipients and invoices it holds, and asks for confirmation before
   replacing anything.
2. **Given** the checked backup, **When** the user confirms, **Then** all data of
   the instance is replaced by the backup's, a success message is shown, and the
   page reloads once the message is dismissed.
3. **Given** the checked backup, **When** the user cancels, **Then** nothing is
   changed and the staged upload is discarded.
4. **Given** a file that is not a backup, or a damaged one, or one from a newer
   application version, **When** the user uploads it, **Then** the system
   refuses with a message saying why and the instance is unchanged.
5. **Given** the instance holds invoices newer than the backup's newest,
   **When** the confirmation is shown, **Then** it warns that those invoices are
   lost and their invoice numbers will be issued again.
6. **Given** another browser still shows the data from before a restore,
   **When** it tries to save something, **Then** the system refuses and asks to
   reload.

---

### User Story 16 - Quotes (Priority: P2)

Before some jobs the owner sends the customer a quote ("Angebot"). It often goes
back and forth a few times — the customer asks for changes, the owner sends a
new version — until the customer either declines or accepts. A quote is entered
exactly like a non-grave invoice and printed like one, titled "Angebot" instead
of "Rechnung", with a number series of its own. Every round of changes is a new
version, and every earlier version stays stored. A declined quote is kept so the
owner can look up later what was offered; an accepted one becomes an invoice
from its latest version, so the invoice is not typed in again.

**Why this priority**: Quotes live outside the app today, and every accepted one
is typed in a second time as an invoice.

**Independent Test**: Can be fully tested by creating a quote for one recipient,
revising it, and checking the numbers, the stored versions and the printout.

**Acceptance Scenarios**:

1. **Given** a recipient and invoice items exist, **When** the user creates a
   quote with one or more lines, **Then** it gets the next quote number of the
   year (`A2026-0001`) and one PDF headed `**** ANGEBOT ****`, and no invoice
   number is used.
2. **Given** an open quote, **When** the user edits and saves it, **Then** a new
   version numbered as a revision (`A2026-0001-R1`) is created, and the previous
   version and its PDF remain unchanged.
3. **Given** a mandatory field such as the recipient address is missing, **When**
   the user tries to save a quote, **Then** the system blocks saving as it does
   for an invoice.
4. **Given** an open quote, **When** the user declines it, **Then** every version
   of it is marked declined and it can no longer be edited; **When** the user
   reopens it, **Then** it is open again with its versions unchanged.
5. **Given** a quote that has not become an invoice, **When** the user deletes it,
   **Then** every version and PDF is removed and its number is not given to a
   later quote.
6. **Given** an open quote, **When** the user converts it into an invoice,
   **Then** an ordinary invoice with the next invoice number, today's date and
   both PDFs is created from the quote's latest version, with its lines exactly
   as quoted, and the quote is marked converted and links to that invoice.
7. **Given** a converted or declined quote, **When** the user tries to convert
   it, **Then** the system refuses and no invoice number is used.

### User Story 17 - Print work lists (Priority: P3)

The gardeners work from paper. Once a year they need a care list of every grave
that is looked after in that year, and every quarter a planting list of the
graves that get a seasonal service in it. The owner prints both from the
application, one set of pages per cemetery, so the sheets can be handed out as
they are.

**Why this priority**: The lists change nothing in the data; they are read-only
views of what the graves already hold, and today they are put together by hand.

**Independent Test**: Can be fully tested by saving graves with all-year and
seasonal services, downloading each list and checking which graves and services
it holds.

**Acceptance Scenarios**:

1. **Given** graves running in a year, **When** the user opens the care list
   for that year, **Then** it holds every grave with at least one month of its
   term in the year, cooperative graves included and deleted ones left out, in
   one of three variants: graves only, graves with their care services, or
   graves with their care services and the seasonal services of the quarters
   they run in.
2. **Given** graves with seasonal services, **When** the user opens the
   planting list for a quarter, **Then** it holds every grave that has a service
   of that quarter and a month of its term in it, with one line per such service
   and its amount.
3. **Given** graves in more than one cemetery, **When** a list is opened,
   **Then** each cemetery starts on a page of its own, its pages are numbered
   among themselves, and cemeteries and graves are in a fixed order.
4. **Given** a grave that starts or ends within the list's period, **When** the
   list is printed, **Then** that month is printed in bold.
5. **Given** no grave is on the requested list, **When** the user asks for it,
   **Then** the system refuses with a message instead of producing a PDF.

---

### Edge Cases

- What happens when an invoice item without a price is used and no price is
  entered? The system must not save the invoice until a price is provided.
- What happens when a grave has no recipients? Invoice generation must be blocked
  with a clear message.
- What happens when a price increase gives a multi-recipient grave a price no
  rounding correction can split? The row is marked, naming the grave, and
  applying the increase is blocked until another end price is entered.
- What happens when an invoice is generated twice for the same grave and
  half-year? The second attempt must be prevented.
- How are rounding differences handled when a grave's per-rate subtotal does not
  divide evenly among its recipients? One line per invoice of the term and VAT
  rate is raised by the smallest amount, at most 1,00 €, at which the subtotal
  divides; the grave's editor shows it, the user confirms it before saving, and
  the correction is stored with the grave. A price is never lowered. Only when
  no line can be raised far enough is saving refused, naming the first invoice
  that does not divide.
- What happens when a grave's recipients were changed after a half-year was
  invoiced, and that half-year is then revised? The revision bills the
  half-year's issued recipients, not the grave's current ones.
- What happens when a recipient's address is changed after invoices were
  generated? Historical invoices must remain unchanged.
- What happens when a grave's end month lies before the selected half-year (or
  its start month after it)? The half-year has no month inside the term, so no
  invoice is generated and the grave is not listed as open for it, unless it was
  invoiced for that half-year before this rule existed.
- What happens when a grave has no end month? Its term runs indefinitely, so no
  other grave may take its number from its start month on.
- What happens when a generated invoice is edited? The previous version is kept
  unchanged and the new document is saved as a revision with a clearly marked
  number.
- What happens when the recipient invoices of a grave and half-year no longer
  carry the same lines? The edit is refused with a clear message instead of
  picking one of them.
- What happens to an invoice issued before lines became gross-led, with a line
  entered VAT-included? It keeps its figures, in its stored PDF and in every
  list, since the line has no stored gross and is calculated as it was. A
  revision of it takes the gross its dialog showed (the gross its PDF printed per
  unit), so with a count above one its total can differ by a cent from the
  original's.
- What happens when the stamp word is empty? Saving the configuration must be
  rejected.
- What happens when the stamp word is very long? The stamp must still fit on the
  page without breaking the layout.
- What happens with multi-page invoices? The stamp appears on every page of the
  copy.
- What happens when the copy generation succeeds but the normal generation fails
  (or vice versa)? No half-generated pair may be persisted.
- What happens when the archive contains more files than the four expected ones?
  Extra files are ignored without error.
- What happens when a CSV is empty apart from the header row? It is treated as
  "no data" and the import continues with the other files.
- What happens when the same number appears twice within the items file, the
  recipients file, or the graves file? Each duplicate is reported with its rows
  and the import is rejected.
- What happens when imported data conflicts with data that already exists in the
  application? The import is rejected for the conflicting rows and nothing is
  imported.
- What happens when the mapping CSV links the same grave and recipient twice or
  the same grave and item twice? The duplicate link is reported and the import is
  rejected.
- What happens when the import is interrupted (e.g., connection loss)? No partial
  data remains; the import can be repeated from scratch.
- What happens when a search returns no matches? A clear empty state is shown.
- What happens when a cemetery that graves lie in is deleted? The deletion is
  refused; the graves have to be moved to another cemetery first.
- What happens when an archive names a cemetery the settings do not have? The
  row is reported and nothing is imported; the cemetery has to be added in the
  settings first.
- What happens when a grave on a work list has no position? Its position column
  shows the field number alone, or stays empty if that is missing too.
- What happens when a service on a work list has no price, on the grave or on the
  item? Its amount is printed as a dash instead of a number.
- What happens when a grave starts or ends inside the list's period? It is on the
  list, and the month of its start or end is printed in bold.
- What happens when a grave is handed over inside the period, the old grave
  ending and a new one starting under the same number? Both are on the list, the
  old one first, each with its own bold month.
- What happens with a cooperative grave without services? It is on the care list
  with its contract number, and on the planting list only if it carries a
  service of the quarter.

## Requirements _(mandatory)_

### Functional Requirements

**Global configuration**

- **FR-001**: The system MUST allow configuring multiple VAT percentages globally.
- **FR-002**: The system MUST allow configuring four multi-line ending texts
  globally, one per kind of document: ordinary invoices (including those
  converted from a quote), quotes, grave invoices for the first half-year and
  grave invoices for the second half-year. A grave invoice MUST take the text
  of the half-year it bills, also when it is revised in another half-year.
  Every document MUST take the text of its kind as it is set when the document
  (or its revision) is made. Upgrading from the single ending text MUST put
  that text into all four.
- **FR-002a**: Users MUST be able to keep the cemeteries graves lie in, in the
  settings: list, add, rename and delete them. A cemetery has a name, required
  and trimmed, which MUST be unique ignoring case, umlauts included ("Südfriedhof"
  and "SÜDFRIEDHOF" are one name). Graves refer to their cemetery, so a rename
  MUST apply to every grave in it at once. Deleting a cemetery MUST be refused,
  with a clear message, while any grave lies in it.
- **FR-003**: Invoices MUST be generated from a template.
- **FR-004**: Invoices MUST include mandatory fields, including the recipient
  address, and MUST block generation when a mandatory field is missing.
- **FR-005**: The copy stamp word MUST be globally configurable, MUST default to
  "Kopie", and MUST NOT be empty.

**Invoice items**

- **FR-006**: Each invoice item MUST have a number, a text, and a VAT rate chosen
  from the globally configured VAT percentages.
- **FR-007**: An invoice item's price MUST be optional.
- **FR-008**: When an invoice item has no configured price, the user MUST provide
  a price when the item is used.
- **FR-009**: Users MUST be able to create and edit invoice items in a dedicated
  section.
- **FR-009a**: An invoice item's VAT rate MUST NOT change once a grave bills the
  item: the rate is billed per grave, and a change would move every linked
  grave's split at once. The same holds for the item's quarter (FR-019), which
  moves the invoices that carry the item.
- **FR-009b**: A changed default price MUST apply only to graves linked from then
  on. A grave that was billing the old default MUST keep it, written onto the
  link as its own price; a link price equal to the default counts as billing the
  default. The item section MUST show which graves bill an item, grouped by the
  price they bill. A default raised through a price increase (FR-009c) moves the
  graves billing the default along with it.
- **FR-009c**: Users MUST be able to raise an item's prices by a percentage from
  the item dialog. The default price and each distinct own price graves bill for
  the item are listed as one row each, with the number of graves on it, and each
  row can be ticked or left out. A ticked row's new price is proposed as the old
  price raised by the percentage, rounded to two decimals, and MUST be
  overwritable with any amount of at least 0,01 with at most two decimals. A live
  check against the server MUST list the rounding corrections (FR-021a) the new
  prices need and mark every row that no correction can fix, naming the grave;
  applying MUST stay blocked while a row is marked. Nothing MUST be written
  before the dialog is saved, and on save the increase MUST be applied in full or
  refused in full, together with the corrections.
- **FR-010**: Users MUST be able to select invoice items by their number when
  composing invoices.
- **FR-010a**: Where an item is picked, users MUST be able to search invoice
  items by number and description.
- **FR-010b**: The item list MUST offer a search per column (FR-068c): text
  fields for the number, the description and the default price (as the list
  shows it), and selects for the VAT rate (among the configured rates) and the
  quarter (all, whole year, or one of the quarters by the name the list shows,
  such as "Frühling" for spring).

**Invoice lines and totals**

- **FR-011**: Each invoice line MUST contain a count, a price per item, and a line
  total.
- **FR-012**: The system MUST calculate each line total as count × price per item.
- **FR-013**: The system MUST apply each invoice item's VAT rate to its line
  total.

**Recipients**

- **FR-014**: A recipient MUST have a name and an address, and MAY have an
  e-mail address; one that is given MUST look like an address (one "@" with
  text on both sides, a dot in the domain, no whitespace).
- **FR-015**: Users MUST be able to manage recipients in a separate section.
- **FR-016**: Users MUST be able to add recipients while creating a grave or an
  invoice.
- **FR-016a**: Where a recipient is picked, the list MUST offer the 20 newest
  recipients and search all of them by name, number and address, never loading
  every recipient. It MUST say so when a search leaves more than it shows. A
  recipient the grave being edited already has MUST NOT be offered again.
- **FR-016b**: The recipient picker's search MUST look in the name, the number
  and the address.
- **FR-016c**: The recipient list MUST offer a text search per column (FR-068c):
  number, name, address (all its lines) and e-mail. It MUST be answered by the
  server, which pages the list.
- **FR-016d**: Where a recipient is picked, every option and the chosen value
  MUST show the recipient's number and name, and the options and the editor MUST
  show the full address.
- **FR-017**: Changes to a recipient's name or address MUST only apply to future
  invoices; previously generated invoices MUST keep the values they were issued
  with.

**Graves**

- **FR-018**: A grave MUST have a grave number, a field number, a site name, a
  cemetery, a position (double, single or urn grave, inside or outside) and a
  start month; the end month is optional. The site name holds the site's own
  name only; the cemetery is a field of its own. A grave MAY be marked as a
  cooperative grave (Genossenschaftsgrab): the cooperative looks after it, so it
  is kept and listed here but never invoiced. A cooperative grave MUST carry a
  contract number (Vertragsnummer), stored trimmed; saving without one MUST be
  refused, and a grave that is not cooperative MUST store none. A grave that has
  invoices MUST NOT have the mark ticked or unticked.
- **FR-018a**: Two graves MUST NOT share a grave number while their terms overlap;
  a term runs from its start month through its end month, or indefinitely without
  one. Field numbers may repeat.
- **FR-018b**: Graves imported from the old program MAY carry further positions:
  single, double, urn, triple, quadruple, child, lawn, lawn urn, tree, honorary
  and slab graves inside, outside or with the side unknown, and graves whose kind
  is unknown. The editor MUST NOT offer them for a grave; a grave that has one
  MUST keep it when it is saved unchanged.
- **FR-018c**: A grave's cemetery MUST be one of those kept in the settings
  (FR-002a). The grave editor MUST offer them all in a field that can be searched,
  and MUST NOT save a grave without one; saving MUST be refused for a cemetery
  that does not exist. The cemetery MUST NOT be printed on invoices, and
  invoices MUST NOT keep a copy of it.
- **FR-018d**: A grave MAY be handed over between the cooperative and the
  business from a month on: a new grave with the same grave number, the opposite
  cooperative mark and a start month after the old grave's start takes over, and
  the old grave then ends the month before, in the same save. Saving MUST be
  refused, leaving the old grave unchanged, when the two have the same mark, when
  the numbers differ, when the old grave has invoices for a half-year that
  reaches the new start month, or when ending it earlier would change the rounding
  corrections stored for it. A successor that is cooperative MUST carry a
  contract number, and saving without one MUST be refused before the old grave
  is changed. Its earlier invoices MUST stay as they are.
- **FR-018e**: A grave MAY be deleted. Deleting marks it with the time and keeps
  it and its invoices; a deleted grave MUST NOT be saved or handed over, and MUST
  NOT count against its grave number, so the number may be given to a new grave
  with an overlapping term. A deleted grave MAY be restored until an invoice run
  for graves has finished successfully since it was deleted, whatever half-year
  that run was for; restoring MUST be refused after that, and when its number has
  meanwhile been taken by a grave whose term overlaps. Deleting a deleted grave
  and restoring one that is not deleted MUST be refused, as both MUST be while an
  invoice run for graves is active. Deleting MUST always ask for confirmation,
  spelling out the consequences: the grave leaves every list and statistic except
  "Inaktive Gräber", no invoices are generated for it any more, its invoices no
  longer count and can be neither paid nor changed, and it can be restored only
  until the next run. The detail page of a deleted grave MUST show that it is
  deleted, with the day of deletion (in the local calendar), and "Wiederherstellen"
  while the window is open or else the sentence saying why it can no longer be
  restored; it MUST offer neither editing nor handing over, show no billing
  preview, and show the grave's invoices read-only, as does the grave invoice page.
- **FR-019**: A grave MUST support one or more invoicing items, each with a count
  and an optional price that overrides the item's default price for that grave.
  An item is billable for a grave when it has either of the two prices. An item
  MAY carry one quarter: Frühling (January–March), Sommer (April–June), Herbst
  (July–September) or Winter (October–December); without one it is billed all
  year. An all-year item's price is per half-year, and in a half-year the term
  covers only partly (the first and the last) it MUST be billed at its price
  times the covered months divided by 6, rounded to the cent, with the covered
  months appended to the line's description; the start and end month each count
  as a whole month and the count is unchanged. A quarter item MUST be billed in
  full, once, in the half-year that holds its quarter, when the invoice's months
  touch that quarter at all, and not otherwise. A grave MUST have at least one
  item billed all year (without a quarter). A cooperative grave is exempt: it
  MAY have no item at all, an item without a price, and no all-year item.
- **FR-020**: A grave MUST support one to four recipients. A cooperative grave
  MAY have none, and at most four. An ordinary grave imported without recipients
  (FR-058a) stays saveable without them until it is given some; generation
  skips it until then.
- **FR-020a**: Users MUST be able to add a grave's items and recipients before the
  grave is saved; the grave and its links MUST be stored together in one step.
- **FR-020b**: A grave's set of recipients MAY change at any time; a change
  applies to half-years generated afterwards. Invoices already issued keep
  their recipients and split, also when revised (FR-034a). Unticking a
  cooperative grave applies every rule of an ordinary grave, including FR-020
  and FR-021a.
- **FR-021**: When a grave has multiple recipients, the system MUST generate one
  invoice per recipient, each carrying the grave's own items and counts in full,
  billed at the same amount as every other recipient's invoice.
- **FR-021a**: The grave's per-VAT-rate subtotals MUST divide evenly across its
  recipients so that every recipient's share is identical, and every invoice's
  VAT MUST follow from its own share of that net. This MUST hold for every
  invoice the term produces — the prorated first and last half-year as well as
  a full one — not only for a full half-year. Where a subtotal does not divide,
  the system MUST correct it instead of refusing the grave: per invoice of the
  term and VAT rate it MUST raise one line, the first all-year line of that
  rate (otherwise the first line of the rate, and the next line of the rate if
  that one cannot fix it), by the smallest amount at which the subtotal
  divides, and by at most 1,00 €. A price MUST NOT be lowered. A save that needs
  corrections MUST first list them (invoice, item, VAT rate, entered and
  corrected price) in a confirmation the user can cancel, and the corrections
  MUST be stored with the grave and applied when its invoices are generated.
  Only when no line can be raised by 1,00 € or less MUST saving be refused,
  naming the first failing invoice, the VAT rate and its subtotal. The grave's
  editor MUST show the example invoices, their check and each corrected price
  (marked as adjusted, with the price as entered) while the user types. Every
  grave MUST have an item billed all year, which carries the correction. Grave
  prices are always net; no grave price is entered as a gross.
  The start block of a term MUST be checked and corrected whenever its
  half-year can still be generated — the current half-year and up to two back,
  or a later one. Only the start of a term in an older half-year is left out,
  because it can no longer be invoiced.
- **FR-022**: Each recipient invoice MUST state which percentage of the grave's
  bill it represents, in its summary beneath the item list: the grave's net sum,
  then the recipient's share of it labelled with that percentage, then the VAT
  worked out per rate from that share. The percentage MUST be shown to at most
  two decimals, so three recipients each read 33,33 %.
- **FR-023**: The system MUST record a creation date for each grave.
- **FR-024**: The grave page MUST offer one search field, "Gräber durchsuchen",
  above its list, visible on a phone too and with a button that clears it. With
  the field empty the page MUST be the overview of the selected half-year: the
  graves the business bills, with selects for the cemetery (among those in the
  settings), the invoicing status (open or invoiced) and the payment status
  (FR-077). A cooperative grave MUST NOT appear in the overview, only in the
  list of its own (FR-024a); nor MUST a deleted grave (FR-018e), even one that
  was invoiced before it was deleted. The graves an item bills (the item
  dialog) leave deleted graves out as well.

  With a word in the field the list MUST show the hits of a search over every
  grave instead — due in the selected half-year or not, ended, deleted and
  cooperative — while the year and half-year stay. A grave is found by its
  grave number, site name, field number, cemetery name, contract number, start
  or end month (as shown, `MM/yyyy`) and the name, address or customer number
  of any of its recipients; every word of the term must be found in at least
  one of these, in any order, folding case including umlauts. Each hit MUST say
  where it belongs, the first that applies: deleted (with the day of deletion),
  cooperative, due in the selected half-year (with its invoicing status for it,
  as in the overview), ended (with the month), or not due. Changing the
  half-year MUST keep the term; a new term MUST start on the first page; the
  term MUST be kept in the page's URL.

  A term that holds invoice numbers (`2026-0153`, `20260153`, with or without
  a revision marker or letters glued in front, but not a quote number `A2026-0153`)
  MUST be a lookup of those invoices: the search shows the grave of each one
  found, with a line "Rechnung <number> · <half-year> · offen|bezahlt" under its
  grave number, whatever half-year the invoice is from. A partial number MUST NOT
  find an invoice. Only when none of the numbers exists does the term count as
  words. The three selects combine with the search: the invoicing status keeps
  only hits due in the selected half-year with that status, "unbezahlt" keeps
  graves with an unpaid invoice of any half-year.

  An invoice number that belongs to an ordinary invoice, not a grave's, MUST be
  named in a notice "Rechnung <number> ist keine Grabrechnung." with a link to
  the invoice. A number no invoice has MUST be named in a notice "Rechnung
  <number> nicht gefunden." (several: "Rechnungen ... nicht gefunden."), also
  when the term then counts as words and finds no grave; when the words find
  graves, the notice is left out. After marking a grave's invoices paid from
  the search, focus MUST return to the field with its text selected, so the
  next number can be typed over it.

  In the search the payment column MUST show what "mark paid" acts on: "{n}
  offen" when the grave has open invoices in any half-year, "bezahlt" when it
  has invoices and none is open, nothing otherwise. A hit offers the row actions
  of the overview, except that a deleted grave offers neither mark paid nor
  edit nor delete, and a cooperative grave no delete.

**Half-year grave invoicing**

- **FR-025**: Grave invoices MUST be generated per half-year period, and only for
  a half-year with at least one month inside the grave's term. Before a run the
  system MUST recompute the rounding corrections (FR-021a) of every grave it
  would invoice and stop the whole run, naming those graves, when a stored
  correction differs from the current one; such a grave has to be opened and
  saved again first. This is a safeguard against the rule or the stored data
  changing underneath a stored correction (for instance after an update).
  A cooperative grave is never invoiced: it is not due in any run, is left out of
  that check, and the generator skips it with the reason `Cooperative`.
  A deleted grave (FR-018e) is treated the same way: not due in any run, left out
  of that check, skipped by the generator with the reason `Deleted`. A run with
  nothing due but deleted graves is refused like a half-year that is already
  invoiced.
  A run MUST NOT reach further back than two half-years before the current one
  and MUST refuse an older half-year, naming the earliest one allowed.
- **FR-026**: The system MUST record that a grave's invoices have been generated
  for a given half-year.
- **FR-027**: The system MUST prevent generating duplicate invoices for the same
  grave and the same half-year.
- **FR-028**: The grave overview MUST list graves not yet invoiced for the current
  half-year first. A grave whose cooperative flag was unticked is listed like any
  other, as open until it is invoiced.
- **FR-024a**: The system MUST offer a list of the cooperative graves of its
  own, with each grave's number, field, site name, cemetery, contract number,
  recipients and term, ordered by grave number, from which a grave opens in the
  editor and a new cooperative grave can be created. The list offers a search
  per column (FR-068c): text fields for the grave number, the site name, the
  field number, the start and end month (as shown, `MM/yyyy`), the contract
  number and the recipients (names and addresses of all of the grave's
  recipients), and a select for the cemetery, filtered in the browser, folding
  case including umlauts. It lists only current and future graves: those with no
  end, or an end in the current half-year or later, and not deleted (FR-018e);
  ended and deleted graves are kept out of it. A grave's detail page opened from
  this list MUST keep the list marked in the menu and lead back to it through
  its breadcrumb, as one opened from the grave overview does for that.
- **FR-024b**: The system MUST offer a page "Inaktive Gräber" with four panels:
  "Beendete Gräber", "Gelöschte Gräber", "Beendete Genossenschaftsgräber" and
  "Gelöschte Genossenschaftsgräber". A grave is listed in exactly one panel or
  none: a deleted grave (FR-018e) in the panel of deleted graves, whether it has
  ended or not; a grave that is not deleted and whose end lies before the first
  month of the current half-year in the panel of ended graves; each in the
  cooperative panel when the grave is cooperative. Each panel shows number, site
  name, cemetery, term (and for cooperative graves the contract number, for deleted
  ones the day of deletion) and offers a text search of its own. A grave opens
  from it in its detail page, which MUST keep the page marked in the menu and lead
  back to it through its breadcrumb. Each panel MUST fold away and open again
  from its heading, keeping its search; the browser remembers which panels are
  folded.
- **FR-024c**: The app MUST open on the grave overview: the root path `/` and
  every unknown path lead there. The navigation MUST list "Gräber" first, then
  "Rechnungen", "Angebote" and "Genossenschaftsgräber", followed by the other
  sections.
- **FR-029**: Users MUST be able to select a half-year to view graves invoiced in
  past or future half-years.
- **FR-029a**: The grave overview MUST show each grave's cemetery, as it shows
  its site name, and the grave's detail page MUST name it.
- **FR-029b**: The grave overview MUST show each grave's recipients in a column
  of their own: the name of a grave's only recipient, and for two to four
  recipients a button "{n} Empfänger" that opens a popover with all their names,
  one per line.

**Non-grave invoices**

- **FR-030**: Users MUST be able to generate invoices that are not tied to a grave.
- **FR-031**: A non-grave invoice MUST be bound to exactly one recipient.
- **FR-032**: A non-grave invoice MUST support one or more items, selected by
  number, each with a count and an optional price.

**Invoice revisions**

- **FR-033**: Users MUST be able to edit a generated invoice. A grave invoice
  MUST NOT be edited on its own; it MUST be edited only through its grave (see
  FR-034a).
- **FR-034**: Editing a non-grave invoice MUST create a new revision; the
  previously generated version MUST be preserved unchanged.
- **FR-034a**: Editing a grave invoice MUST create a new revision for every
  recipient of that grave and half-year, billing each of them the edited lines
  in full, the same way generation bills them.
- **FR-034b**: The edit MUST start from the amounts as they were invoiced for
  that half-year, not from the grave's current configuration.
- **FR-034c**: Revising a grave invoice MAY swap the recipient of any invoice of
  the half-year for another recipient with an address who is not already among
  them; the number of recipients and the split stay, and the grave's own
  recipients are not changed.
- **FR-035**: The invoice number of a revision MUST clearly indicate that it is a
  new revision of an existing invoice.
- **FR-036**: Invoices MUST NOT be deletable.

**Documents and copies**

- **FR-037**: The system MUST generate, for every invoice (grave and non-grave),
  a normal invoice document and a copy document in the same generation step.
- **FR-037a**: The head of an invoice document MUST show, beside the recipient's
  address, the invoice number, the customer number (the recipient's number), the
  grave number as "Laufweg-Nr." on grave invoices only, the date and the page
  ("1 von 2"). A value that is not known for an invoice MUST be left out.
  Continuation pages MUST carry a single line with the invoice number, the
  customer number and the page.
- **FR-037b**: A grave invoice MUST show, in bold above its lines, the site name
  ("GRABSTÄTTE") and the field number with the position's short form
  ("FELD-GRAB-NR", e.g. "27 dGr.a"; kinds without an abbreviation are spelled
  out, "27 Rasengrab außen"). A line whose values are missing MUST be left out.
- **FR-037c**: The line table MUST have the columns item number, description,
  count, unit price, total and VAT rate ("19 %"). A line whose price includes VAT
  MUST read "7 % Incl." and print the gross unit price and gross total: the
  gross as it was entered, and count times that gross.
- **FR-037d**: The ending text MUST follow the lines. At the foot of the last page
  a VAT block MUST show, per VAT rate, the net and the VAT, followed by the net
  amount, the VAT and the gross amount. The block MUST NOT be split across pages.
- **FR-037e**: On a grave invoice with several recipients the VAT block MUST bill
  the recipient's share, and one line above it MUST give the net sum of the whole
  grave and the recipient's percentage; the lines themselves stay in full.
- **FR-037f**: A line of an ordinary invoice or a quote that was entered VAT-included
  MUST be gross-led: the entered gross per unit is stored with the line and bills
  exactly. With the count and the VAT rate in per cent, the line's gross is
  `lineGross = count × GrossUnitPrice`, its VAT is
  `lineVat = round(lineGross × rate / (100 + rate), 2)` rounded half away from
  zero, and its net is `lineNet = lineGross − lineVat`. The VAT block, the
  totals the lists show and the PDF MUST all follow from these figures, so a line
  priced 75,00 € at 19 % bills 75,00 € with 11,97 € VAT, never 75,01 €. A line
  entered net is calculated as before.
- **FR-038**: The copy document MUST carry the configured stamp word diagonally
  across the page.
- **FR-039**: The stamp MUST appear on every page of a multi-page copy.
- **FR-040**: The stamp MUST be clearly visible while keeping the invoice content
  legible.
- **FR-041**: A change to the stamp word MUST apply only to copies generated
  after the change; existing copies MUST remain unchanged.
- **FR-042**: The normal invoice and the copy MUST be distinguishable in the user
  interface.
- **FR-043**: Generating the document pair MUST be all-or-nothing: either both
  documents are created completely or neither is.
- **FR-044**: Both grave invoices and non-grave invoices MUST receive the same
  normal-plus-copy treatment.

**Downloads**

- **FR-045**: Users MUST be able to bulk-download the normal documents of the
  paid grave invoices of a half-year as a ZIP, leaving out the invoices of
  deleted graves (FR-018e). The grave overview MUST offer it as the button
  "Bezahlte Rechnungen (ZIP)", which opens a dialog to choose the year and the
  half; the dialog starts at the overview's half-year. The archive MUST be
  named `bezahlte-rechnungen-2027-1.zip`. A half-year with no paid grave
  invoice MUST be refused with the code `NoPaidGraveInvoices`, which the page
  reports while the dialog stays open.
- **FR-045a**: Users MUST be able to print all grave invoices of the selected
  half-year, latest revisions only and leaving out the invoices of deleted graves
  (FR-018e), from the grave overview as one PDF that opens in a new browser tab:
  the stored normal documents unchanged, one after the other ordered by file
  name, with no blank pages between them. The API MUST serve it as inline `application/pdf`
  named `Grabrechnungen-2027-1.pdf` from `GET odata/GraveInvoicesPdf?year=&half=`.
  A missing or invalid year or half MUST be refused with the code
  `InvalidHalfYear`, a half-year without documents with `NoGraveInvoices`.
- **FR-046**: Bulk download of normal invoices MUST NOT include copies.
- **FR-047**: A copy MUST be downloadable individually wherever an invoice is
  listed or shown; copies MUST NOT be downloadable in bulk.
- **FR-048**: Downloading a single invoice MUST deliver only the normal document;
  the copy MUST be downloadable via its own action.

**Import and export**

- **FR-049**: The system MUST provide a downloadable ZIP archive containing
  exactly four CSV files with header rows: recipients, invoice items, graves, and
  a mapping file.
- **FR-050**: The recipients CSV MUST capture a recipient number, a name, an
  address and an optional e-mail address. A file without the `Email` column
  (header included) is read as having no e-mail addresses.
- **FR-051**: The items CSV MUST capture item number, text, VAT rate, an
  optional price and an optional quarter, in that order. The quarter is written
  as `Spring`, `Summer`, `Autumn` or `Winter` or left empty; any other value is
  a problem. An archive whose items CSV lacks the `Quarter` column is refused.
- **FR-052**: The graves CSV MUST capture the grave number, field number, site
  name, cemetery, position, start month and an optional end month, in seven
  columns, plus an eighth marking a cooperative grave (FR-020) and a ninth with
  its contract number:
  `GraveNumber,FieldNumber,SiteName,Cemetery,Position,StartDate,EndDate,Cooperative,ContractNumber`.
  `Cooperative` is read as a yes/no value (`true`/`false`, `ja`/`nein`,
  `1`/`0`; empty is false); a value that is none of these is a
  problem naming the row and the value. `ContractNumber` is required for a
  cooperative grave (a row without one is a problem naming the grave) and
  ignored for any other. Either or both of the last two columns may be left out
  of the file with their headers, as `Email` and `UnitPrice` may: a file without
  them reads as ordinary graves.
  Months are written as YYYY-MM. The cemetery is required and names one kept in
  the settings (FR-002a), matched ignoring case; one that is not there is a
  problem naming the row and the value. The import MUST NOT create cemeteries.
  An archive whose graves CSV lacks the `Cemetery` column is refused.
- **FR-053**: The mapping CSV MUST link each grave to its invoicing items (item
  identifier with count and an optional net unit price for this grave) and to its
  recipients (recipient number, the other two columns empty), covering both link
  types: `Type,GraveNumber,Reference,Count,UnitPrice`. A link's unit price is
  billed instead of the item's price, exactly as one set in the grave editor; a
  file without the `UnitPrice` column (header included) bills every item at its
  own price. Grave prices are always net, so the template has no VAT-included
  flag. An archive prepared while there was one still imports: it carries a
  `PriceIncludesVat` column between `Count` and `UnitPrice`, whose false or
  empty value is ignored and whose true value is a problem naming the row.
- **FR-054**: The system MUST validate an archive before importing any data.
- **FR-055**: Validation MUST check that all four CSV files are present.
- **FR-056**: Validation MUST check that each CSV file has a correct header row.
- **FR-057**: Validation MUST check each row for missing or invalid required
  fields.
- **FR-058**: Validation MUST check cross-file consistency: every invoice item
  and recipient referenced in the mapping CSV MUST be defined in the items or
  recipients CSV file.
- **FR-058a**: Validation MUST refuse a grave that could not be billed: a link
  to an item without a price of its own or on the link, or prices that do not divide across the grave's recipients even after a
  rounding correction (FR-021a; the first failing invoice of a grave is reported
  with its label), a grave with item links but none billed all year, or more
  than four recipients (FR-020). A grave without recipient links, or without
  item links, imports: it is completed in the editor before its first invoice,
  and the checks that need what is missing (the split across recipients, the
  all-year item) wait until it is there.
  A grave marked cooperative in its `Cooperative` column is exempt from all of
  these but the cap of four recipients: it needs no recipient, no all-year item and no prices, and stores
  no rounding corrections.
  A price that merely needs a correction is accepted; the correction is stored
  with the grave without a confirmation. The archive is refused as a
  whole, so nothing imports that the dialog would have refused to save.
- **FR-059**: Validation MUST report each problem with the affected file, the row,
  and a human-readable reason.
- **FR-060**: The system MUST NOT import any data when validation reports one or
  more errors (all-or-nothing).
- **FR-061**: The system MUST create recipients, invoice items, and graves from a
  valid archive, linking each grave's items and recipients via the mapping CSV.
- **FR-062**: After a successful import, the system MUST show a summary of the
  imported data (counts per file) and, when graves needed rounding corrections,
  how many ("Gräber mit Rundungsanpassungen: {n}").

**Progress and language**

- **FR-063**: During a long-running task (import or batch generation), the user
  interface MUST show a progress indicator and MUST block interaction with the
  affected interface until the task completes.
- **FR-064**: All user-visible text — the user interface and the generated
  documents — MUST be German.

**Invoice lists and detail pages**

- **FR-065**: A bulk download MUST contain only the latest revision of each
  invoice.
- **FR-066**: Invoice lists MUST show the latest revision of each invoice;
  earlier revisions MUST remain visible on the invoice's detail page.
- **FR-067**: The system MUST provide detail pages for an invoice, a grave, and
  a grave invoice, each showing every revision of the invoices it covers.
- **FR-068**: The invoice list MUST offer a text search per column (FR-068c): the
  invoice number (a search for the base number finds every revision), the
  recipient (name and address), the invoice date (as shown, `dd.MM.yyyy`) and
  the invoice total (gross; matched as an amount, FR-068b).
  These searches MUST be answered by the server, which pages the list.
- **FR-068a**: The invoice list, the grave overview, the list of cooperative
  graves, the recipient list and the item list MUST show 10 entries per page.
  The pages MUST be cut from the list as filtered, and a changed column search
  MUST start on the first page. Every other table that lists records (the
  panels of "Inaktive Gräber", the VAT rates and cemeteries in the settings, a
  grave's invoices and an import's problems) MUST show 10 entries per page as
  well, its paginator appearing once there is a second page; a panel's search
  starts on its first page.
  The paginator MUST stay visible at the lower edge of the window while the
  rows of a page scroll.
- **FR-068b**: Every search (each column's search in the four lists, and the
  item and recipient pickers) MUST take its term as words separated by
  whitespace and leave the entries that hold every one of them, in any order and
  ignoring case. The four lists' column searches MUST ignore the case of umlauts
  too ("ö" finds "Ö"); the pickers fold the case of A–Z only. The words MAY be
  found in different fields of those the search looks in: "Hanna Bauer" MUST
  find a recipient named "Bauer Hanna", and a name typed together with a street
  the recipient who lives there. A search for an amount (the invoice list's
  total, the item list's price) MUST find it as shown ("1.234,56 €"), without
  the "€", without the thousands separator ("1234,56") and with a point for the
  decimal comma ("1234.56", "12.50"); "12,5" MUST find 12,50.
- **FR-068c**: The invoice list, the grave overview, the item list and the
  recipient list MUST each offer a search per column instead of a single search
  field; the grave overview is the exception for its text columns, which its one
  search field searches (FR-024), while its selects follow this requirement.
  Every column that holds data has its own: a text field, or a select
  for a column of fixed values, "Alle" being its empty choice; columns that hold
  only buttons have none. All searches that are filled MUST apply together.
  On a screen wide enough to show every column of the list (the grave overview
  from 1536 px, so Beginn and Ende stay hidden below it), the searches MUST sit
  in a row directly under the column headers. On a narrower screen the list
  MUST show a "Filter" button with the number of active searches instead, which
  opens a sheet from the bottom with a labelled field for every searchable
  column, hidden columns included, and a button to clear them all. The active
  searches MUST also show as chips above the list, each removable on its own.
  The row and the sheet MUST edit the same searches, applied as the user types.
- **FR-068d**: The column searches MUST live in the URL query of the list, so
  that leaving for a detail page and coming back, reloading, or sharing the
  link shows the same filtered list; a breadcrumb back to the list MUST lead to
  it as it was left. On the grave overview the selected
  half-year MUST live in the URL query too, though it is no column search:
  clearing the searches leaves it alone.

**Payment status**

- **FR-069**: Users MUST be able to mark any invoice, including a grave invoice,
  as paid, and to take that mark back.
- **FR-070**: The system MUST record the day an invoice was marked paid. The user
  interface MUST show only whether an invoice is paid, never that day.
- **FR-071**: Marking an invoice paid MUST apply to the individual invoice. Each
  recipient of a grave's half-year MUST be markable independently. The
  invoices of a deleted grave (FR-018e) MUST NOT be marked paid, nor taken back
  as unpaid, nor revised: the system MUST refuse with `GraveDeleted` until the
  grave is restored.
- **FR-072**: Taking a payment mark back MUST require a confirmation.
- **FR-073**: The system MUST refuse to revise an invoice that is marked paid.
- **FR-074**: The system MUST refuse to edit a grave invoice while any recipient
  of that grave and half-year is marked paid, and MUST name those recipients.
- **FR-075**: Only the latest revision of an invoice MUST be markable as paid.
- **FR-076**: The invoice list MUST offer a payment status search (FR-068c): all
  invoices, only unpaid ones, or only paid ones.
- **FR-077**: The grave overview MUST show, for the selected half-year, whether a
  grave's invoices are unpaid, partly paid or paid; for a half-year with no
  invoice at all, this MUST show nothing, since the invoicing-status column
  beside it already reports that. The overview's payment status search
  (FR-068c) MUST be able to narrow the list to the graves that still have an
  unpaid invoice in that half-year; outside the search (FR-024), where it means
  an unpaid invoice of any half-year.
- **FR-077a**: Each row of the grave overview MUST offer to mark the grave's
  unpaid invoices paid — those of every half-year, not just the selected one;
  the action MUST be unavailable while the grave has none. A single unpaid
  invoice MUST be marked only after a confirmation naming its number, half-year
  and amount. Several MUST open a dialog that lists them grouped by recipient,
  each with its half-year, number and amount, a subtotal per recipient and the
  total of what is ticked; nothing MUST be ticked when it opens, a recipient's
  box MUST tick all of that recipient's invoices, and each invoice MUST be
  tickable on its own. What is ticked MUST be marked paid all together or not
  at all.

**Backup and restore**

- **FR-078**: The system MUST offer, on the import/export page, a download of
  the whole instance as one backup: a ZIP archive holding a copy of the
  database, with the invoices, revisions, payments, PDF documents, deleted
  graves, invoice runs and settings in it, and a manifest naming the application
  version, the newest migration and the time it was taken.
- **FR-079**: The backup file MUST be named
  `rechnungen-sicherung-YYYY-MM-DD-HHmm.zip`, in local time (Europe/Berlin).
- **FR-080**: The backup MUST be a consistent copy, taken while the application
  runs, and MUST NOT be a plain copy of a database file that is in use.
- **FR-081**: The system MUST refuse to download a backup, to take an upload and
  to restore one while any job is queued or running, with `JobAlreadyRunning`.
- **FR-082**: Restoring MUST be two steps. First the upload (up to 2 GB, not held
  in memory) MUST be checked without changing any data, and the system MUST
  answer with a summary: when the backup was taken, the application version,
  and the numbers of graves, recipients, invoices and quotes (distinct chains,
  0 for a backup from before quotes existed). Then the user MUST confirm
  explicitly, in a dialog that states that all data of this instance is
  replaced, whose accept button says so ("Alle Daten ersetzen") and whose
  default action is to cancel.
- **FR-083**: When this instance holds invoices or quotes newer than the newest
  of each in the backup, the confirmation MUST say so in a warning of its own:
  those invoices and quotes are lost, and their numbers will be issued again.
- **FR-084**: A staged upload MUST be discarded when the user cancels, and
  otherwise once it is older than one hour, at the next upload or application
  start.
- **FR-085**: The system MUST refuse a file that is not a backup, including one
  that is not a ZIP archive at all (`BackupInvalid`), and a backup that cannot be
  read, fails SQLite's integrity check or holds a queued or running job
  (`BackupDamaged`), and MUST leave the instance unchanged. An upload without the
  multipart field `file` MUST be refused with `ArchiveRequired`; a token that is
  unknown or expired with `BackupTokenUnknown`. A download whose copy turns out
  to hold a queued or running job MUST be refused with `JobAlreadyRunning`.
- **FR-086**: A backup from an older application version MUST be accepted and
  migrated to the running version as part of the restore. A backup that holds a
  migration the running version does not know MUST be refused with
  `BackupFromNewerVersion`.
- **FR-087**: Restoring MUST replace all data of the instance with the backup's.
  The replaced database MUST be kept next to the database file as
  `<database file name>.before-restore-yyyyMMdd-HHmmss`, with its `-wal` and
  `-shm` files, and the application MUST NOT delete it.
- **FR-088**: When any step fails after the replaced database was moved aside,
  the system MUST put it back, so the instance is unchanged, and refuse with
  `RestoreFailed`. When putting it back fails too, the system MUST answer
  `RestoreRollbackFailed` (500), MUST keep refusing every other request with
  `RestoreInProgress` until the instance has been repaired by hand as the
  README describes, and MUST leave a marker `<database file name>.restore-incomplete`
  naming the safety copy beside the database. While that marker exists, the
  application MUST refuse to start, before it opens or migrates the database.
- **FR-089**: While a restore is in progress, the system MUST NOT start a job
  and MUST NOT let another request read or write the database: such a request is
  refused with `RestoreInProgress` (503).
- **FR-090**: The restore MUST run behind the blocking progress indicator
  (User Story 13). After it succeeds, the page MUST show "Die Sicherung
  ist eingespielt." and reload once the message is dismissed, so nothing shown
  comes from the replaced data.
- **FR-091**: Every response under `/odata` MUST carry the data generation in an
  `X-Data-Generation` header; the generation is stored in the database and
  renewed by every restore. A write that sends an outdated generation MUST be
  refused with `DataReplaced` (409), asking the user to reload. A write that
  sends none is allowed.

**Quotes**

- **FR-092**: Users MUST be able to create a quote for one recipient with one or
  more lines, entered and validated exactly like a non-grave invoice (FR-030 –
  FR-032, FR-008, FR-014). Quotes MUST NOT exist for graves.
- **FR-093**: Quotes MUST be numbered apart from invoices: `A<year>-<sequence>`
  with four digits (`A2026-0001`), counted per year from 1, the year being the
  local year the quote was created in. A quote number MUST never be given twice.
  A quote MUST NOT take or reserve an invoice number.
- **FR-094**: A quote version MUST store what it prints — the recipient's name,
  address and number, the lines with item number, description, count, net price,
  VAT rate, VAT-included flag and, on a line entered VAT-included, the entered
  gross price (FR-037f), and the ending text — so a later change to a
  recipient, an item or the settings never alters it.
- **FR-095**: Editing a quote MUST create a new version with the revision marker
  of invoices (`A2026-0001-R1`, FR-035), continuing the revision numbers of the
  whole quote whichever version was edited, and keeping the year of the original
  quote. Every earlier version and its PDF MUST be preserved unchanged.
- **FR-096**: A quote MUST be printed as the invoice document (FR-037a –
  FR-037d) with `**** ANGEBOT ****` in place of the invoice heading, and
  "Angebot <number>" as the PDF's title and on continuation pages. The VAT
  block, the letterhead and the footer MUST read as on an invoice; the ending
  text is the quotes' own from the settings (FR-002). The date MUST be the day the version was created.
- **FR-097**: A quote version MUST have one PDF only, with no stamped copy, named
  after its number (`A2026-0001.pdf`). It MUST open in the browser like an
  invoice's normal document.
- **FR-098**: A quote MUST be open, declined or converted, as a whole whichever
  version is addressed. Only an open quote MUST be editable, declinable or
  convertible (FR-100); only a declined quote MUST be reopenable. Declining and
  reopening MUST change every version at once and leave the versions and their
  PDFs as they are.
- **FR-099**: Users MUST be able to delete a quote that is open or declined; all
  its versions, lines and PDFs MUST then be removed. A converted quote MUST NOT
  be deletable. A deleted quote's number MUST NOT be given again (FR-093).
- **FR-100**: Users MUST be able to convert an open quote into an invoice, from
  whichever version is addressed, with no editor in between. The invoice MUST be
  an ordinary new non-grave invoice (FR-030): the next free invoice number at
  that moment, of that year whatever year the quote was created in, that day's
  date, the current invoice ending text (FR-002) and stamp word, both documents (FR-037), and
  the recipient's values as they are now. Its lines MUST be the
  latest version's lines as quoted — the same items, item numbers,
  descriptions, counts, net prices, VAT rates, VAT-included flags, entered gross
  prices (FR-037f) and comments
  (FR-101e) — even where an item has changed since, and its free text above the
  lines MUST be the latest version's (FR-101d). In the same transaction every version of the
  quote MUST become converted, so a quote is converted at most once, also when
  two conversions arrive at the same time. A refused conversion (the quote not
  open, the recipient's address missing) MUST create no invoice and use no
  invoice number.
- **FR-101**: A converted quote MUST record the invoice it became, and that
  invoice and every later revision of it MUST record the quote it came from.
  The invoice MUST otherwise stay an ordinary invoice: it MUST be revisable
  (FR-035) and markable as paid (FR-070) as any other, neither of which changes
  the quote, and its documents MUST NOT mention the quote.
- **FR-101a**: The system MUST list quotes for the user interface, each version
  stamped with the net, VAT and gross total as its PDF prints them and, once
  converted, the number the invoice was first given. The list MUST offer the
  same per-column searches as the invoice list (FR-068, FR-068b): the quote
  number (a search for the base number finds every version), the recipient, the
  date as shown and the total, answered by the server and combinable with
  filtering on the state and on the latest version. No read of invoices — the
  list, a single invoice, marking paid, revising — MUST ever find a quote, nor
  the quote list an invoice.
- **FR-101b**: The user interface MUST offer a page "Angebote", reached from the
  menu directly below "Rechnungen", built like the invoice list: one row per
  quote showing its latest version — the number with the revision badge, the
  recipient, the date, the gross total and the state (Offen, Abgelehnt,
  Umgewandelt) — every state unless filtered, newest first, 10 per page
  (FR-068a), with a search per column (FR-068c) and the state as a select
  ("Alle", Offen, Abgelehnt, Umgewandelt), kept in the URL query (FR-068d). A
  converted row MUST show the number of its invoice, linking to it. "Neues
  Angebot" MUST open the invoice editor for a quote. Each row MUST offer what
  its state allows: every quote its details and "Angebot herunterladen"; an
  open one also editing, "In Rechnung umwandeln", "Ablehnen" and "Angebot
  löschen"; a declined one "Wieder öffnen" and "Angebot löschen". Deleting and
  converting MUST ask first; converting names the quote and says that an
  invoice with the next invoice number is created and cannot be deleted, runs
  behind the blocking progress indicator and then opens the new invoice.
- **FR-101c**: Each quote MUST have a detail page (`/quotes/<id>`), built like an
  invoice's (FR-067): the quote's number, its state, the recipient, and every
  version, newest first, each with its lines, totals and one download,
  "Angebot herunterladen" (FR-097). It MUST offer the same actions as the
  quote's row (FR-101b), asking first in the same way; deleting returns to the
  list. A converted quote's page MUST show "Umgewandelt in Rechnung <number>",
  linking to the invoice. The detail page of an invoice converted from a quote
  MUST show "Aus Angebot <number>", linking to the quote's page.

#### Free text and line comments

- **FR-101d**: When creating or editing an ordinary invoice or a quote, users
  MUST be able to enter an optional multi-line free text ("Text über den
  Positionen"). The document MUST print it above the first line, below the
  column heads, starting where the item descriptions start rather than under
  the item numbers, with its line breaks. Editing opens on the edited
  version's text; each version keeps the text it was created with, so a later
  revision never alters an earlier version or its PDF.
- **FR-101e**: In the same editors, every line MUST take an optional multi-line
  comment, entered with that line rather than kept on the item. The document
  MUST print it under the line's description, in the description column only,
  set a little smaller than the description, with its line breaks. Editing
  opens on the edited version's comments; each version keeps its own.
- **FR-101f**: Grave invoices MUST carry neither a free text nor line comments:
  the grave editors offer no such fields, and a grave invoice revision ignores
  any that are sent. For FR-101d and FR-101e, a text consisting only of spaces
  and blank lines MUST be kept as no text, and the spaces and blank lines
  around a text MUST be dropped. Invoices and quotes created before these
  fields existed MUST print as before.

**Work lists**

- **FR-102**: The system MUST offer a care list for a year and a planting list
  for a quarter of a year. The care list MUST hold every grave whose term has at
  least one month in the year, cooperative graves included. The planting list
  MUST hold every grave that has at least one service of the quarter and whose
  term has at least one month in the quarter, the rule invoicing uses; a
  cooperative grave is on it if it carries such a service. Deleted graves MUST
  be on neither. A cemetery without a grave on the list MUST get no page, and a
  list without any grave MUST NOT be produced: the request is refused with the
  code `NoGravesOnList`.
- **FR-103**: A care service is an item without a quarter; an extra service is an
  item with a quarter. The care list MUST come in three variants: graves only;
  graves with their care services; graves with their care services and those
  extra services whose quarter has at least one month of the grave's term in the
  year. The planting list MUST show the grave's items of its quarter. Services
  MUST stand in the order they were linked to the grave.
- **FR-104**: The amount of a service MUST be its count times the unit price
  including VAT, with two decimals. The unit price is the grave's own price or,
  without one, the item's default price; both are net, and the net price is
  turned into a gross with the item's VAT rate, rounded to the cent. The price
  is the one entered on the grave: per half-year
  for a care service, not doubled to a yearly amount, and per occurrence for a
  seasonal service. Rounding corrections and partial half-years MUST NOT be
  applied. A service without any price MUST print a dash instead of an amount.
- **FR-105**: The care list MUST print, per grave, its number, site name,
  position, start month, end month and, on a cooperative grave, its contract
  number. The graves-only variant MUST use two columns, the left filling before
  the right; the other variants MUST use one column with an indented line per
  service, whose amount is headed as per half-year, and the all-services variant
  MUST name the quarter of an extra service. A grave with no service to list
  MUST still get its detail line. A service line consists of count, item number,
  description, the quarter (on the all-services variant only) and amount.
- **FR-106**: The planting list MUST print one line per extra service of the
  quarter, with its count, description and amount. The grave's details, start
  and end month and contract number MUST stand on its first line only.
- **FR-107**: Both lists MUST print start and end month as `MM/yyyy`, an open end
  as a dash, and the month in bold when it lies in the list's period: the year
  on the care list, the quarter on the planting list. The grave position MUST
  be the field number followed by the position's short form (`27 dGr.a`; a kind
  without an abbreviation is spelled out), without the label "FELD-GRAB-NR" that
  the grave invoice (FR-037b) puts before it, leaving out a part that is missing.
  Cemeteries MUST be sorted by name in German order ignoring case, graves by
  grave number with digit runs compared as numbers and then by start, so a
  handed-over grave's old term comes first. Every page MUST carry the list's
  title, the cemetery, the date it was made and its page number counted per
  cemetery. Pages MUST be A4 portrait without letterhead, logo or fold marks.
- **FR-108**: The application MUST offer a page "Listen" with a card for each
  list: year and variant for the care list, year and quarter for the planting
  list, each with a button that opens the PDF in a new browser tab and shows it
  is busy while the PDF is made; a refused list MUST NOT leave a tab open. The
  API MUST serve the lists as inline `application/pdf` named
  `Pflegeliste-2027.pdf` and `Pflanzliste-2027-Fruehling.pdf`, from
  `GET odata/CareList?year=&services=none|care|all` and
  `GET odata/PlantingList?year=&quarter=`. A year outside 2000 to 2100, or a
  missing or unknown variant or quarter, MUST be refused with the code
  `ValidationFailed`; a list without graves MUST be refused with
  `NoGravesOnList`, and the page MUST show the server's message as an error.
- **FR-109**: Graves and invoices MUST have a Verlauf: a list, newest first, of
  what was changed, when (shown in local time) and, per change, the field with
  its old and new value, resolved to what a person reads (item number and
  description, recipient number and name, money, month) as it was when the change
  was made. It MUST NOT say who made the change. It starts with the version that
  introduces it: earlier changes are not reconstructed, and an empty Verlauf says
  so. An invoice's Verlauf MUST be shared by all revisions of its chain.
- **FR-110**: A grave's Verlauf MUST record: the grave created (all initial
  values, items with count and price, recipients), created by hand-over (and, on
  the predecessor, its end month old to new), edited (each changed field, items
  added, removed or changed in count or own price, recipients added or removed,
  rounding corrections), deleted, restored, imported, grave invoices generated
  (half-year and invoice numbers), a grave invoice revised (half-year and
  numbers), and its invoices marked paid or unpaid.
- **FR-111**: An invoice's Verlauf MUST record: created (recipient, intro text,
  lines, total), created from a quote (as created, plus the quote number), revised
  (revision number, recipient old to new, intro text, lines added, removed or
  changed, total old to new) and marked paid or unpaid. A grave invoice's chain
  MUST also record its creation by generation and a recipient swapped on revision.
- **FR-112**: A change of an item's price MUST appear in the Verlauf of every
  grave whose billed price for it changes: a price increase applied (also for
  graves on the default price whose default rose), and an edit of the item's
  default price, which pins the old default as the own price of every grave that
  billed the default.
- **FR-113**: An entry MUST be written in the transaction of the change it
  describes, so that a refused or rolled-back change leaves none, and a save that
  changes nothing MUST write none. Every request and the grave invoice job MUST
  declare what it changes; a change that nothing declared MUST fail in
  development and testing, and be recorded as an unattributed entry in production
  rather than block the user's work.
- **FR-114**: The editor for a new ordinary invoice MUST warn when a line uses an
  item that at least one grave links (a deleted grave included), naming those
  items, since such work is billed through a grave every half-year. The warning
  MUST offer "Stattdessen Grab anlegen", which closes the invoice editor without
  asking and opens the editor for a new grave with the invoice's recipient and
  every line that has an item, by count and, where it was entered net, price; a
  price entered VAT-included MUST be left out, so the item's default applies.
  That grave editor MUST ask before discarding what it was handed. Quotes and
  revisions MUST NOT warn.
- **FR-115**: Saving a new ordinary invoice with such an item MUST ask first,
  saying that the invoice gets a number and can no longer be deleted, with the
  focus on Cancel. The question MUST NOT depend on the warning having loaded: the
  save MUST wait for whether graves use the items, and an answer that fails MUST
  stop the save with the error.
- **FR-116**: The invoice list MUST offer "Grab anlegen" beside "Rechnung
  erstellen".
- **FR-117**: Saving a new invoice, quote or grave (a successor from a hand-over
  included) MUST open its detail page: a cooperative grave's among the
  cooperative graves, any other grave's among the graves. Saving a revision or a
  change to a grave MUST stay where it was made.

### Key Entities _(include if feature involves data)_

- **Recipient**: A person or organization; has a recipient number, a name, and an
  address. Each generated invoice captures the recipient values used at the time
  of generation.
- **Invoice Item**: A catalogue entry identified by a number, with a text, a VAT
  rate, an optional default price and an optional quarter.
- **Grave**: Identified by a grave number (unique among graves whose terms
  overlap); has a field number, a site name, a cemetery, a position, a start month, an
  optional end month, a creation date, one or more invoicing items (with counts), and one to four recipients,
  fixed once the grave is created.
- **Invoice**: A generated document; tied either to a grave (for a half-year, one
  invoice per recipient carrying the grave's own lines in full, at the same
  amount for every recipient, together with a percentage note stating their
  share) or to a single recipient (non-grave). Carries invoice lines, VAT,
  ending text, a free text above the lines (non-grave only, FR-101d),
  generation date, and a unique invoice number. It snapshots the
  recipient's number and, on a grave invoice, the grave's number, site name, field
  number and position, as it does the recipient's name and address. Edits create new
  revisions; previous revisions are preserved and invoices cannot be deleted. An
  invoice converted from a quote, and each of its revisions, names that quote.
- **Invoice Line**: A single item on an invoice; has a count, a price per item,
  a line total and, on a non-grave invoice, an optional comment (FR-101e). On a grave invoice generated before recipients were billed
  the grave's lines directly, the stored price is one recipient's share, and
  the line also carries the price it was split from before that split; both
  are null on non-grave invoices and on grave invoices billed in the grave's
  own lines directly. Where that pre-split price is missing, the grave's line
  is instead reconstructed from the recipients' shares — a best-effort
  calculation that can be a cent or two off for very small amounts.
- **Invoice Document**: The generated PDF for an invoice revision; each revision
  has two documents — a normal document and a stamped copy.
- **Quote**: One version of an offer to a recipient, stored apart from invoices;
  has its own quote number, the recipient values, lines with their comments,
  free text and ending text it was created with, and one PDF. Edits create new versions; previous versions are
  preserved. Its lines have the shape of a non-grave invoice's lines. A quote is
  open, declined or converted as a whole; a converted quote names the invoice
  it became.
- **VAT Rate**: A globally configured percentage, assigned to invoice items and
  applied to their line totals.
- **Global Settings**: Holds the VAT rates, the four multi-line ending texts
  (invoices, quotes, graves first half-year, graves second half-year; FR-002),
  and the copy stamp word (default "Kopie").
- **Cemetery**: Kept in the settings; has a name, unique ignoring case. Graves
  refer to it; it is not part of any invoice.
- **Import Template**: A ZIP archive with four CSV files (recipients, items,
  graves, mapping), each with a header row; downloadable even when no data exists.
- **Validation Report**: A list of problems found before import, each locating the
  file, row, and reason.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A user can configure VAT rates, the ending text, and the stamp word,
  then generate a first complete invoice in under 10 minutes.
- **SC-002**: 100% of generated invoices show correct line totals (count × price
  per item) and correctly applied per-item VAT rates.
- **SC-003**: Generating grave invoices for a half-year yields exactly one invoice
  per recipient, with zero duplicates across a batch of 50 or more graves.
- **SC-004**: For graves with multiple recipients, every recipient is billed an
  identical amount, and their shares sum exactly to the net sum printed on the
  invoice. Prices that do not split that way are corrected
  (one price per block and VAT rate, by at most 1,00 €, confirmed on saving);
  a grave no correction can fix cannot be saved.
- **SC-005**: A user can locate a specific grave by number or recipient name within
  30 seconds.
- **SC-006**: A bulk download of N paid normal grave invoices for a half-year yields
  exactly N documents, never a copy and never a superseded revision.
- **SC-007**: Changing a recipient's name or address never alters previously
  generated invoices (100% immutability of historical invoices).
- **SC-008**: 100% of invoice edits preserve the previous version and produce a
  new revision whose number clearly marks it as a revision.
- **SC-009**: 100% of generated invoices produce exactly two documents: a normal
  invoice and a stamped copy.
- **SC-010**: 100% of copies show the stamp word configured at the time of
  generation, diagonally across every page, with invoice content still legible.
- **SC-011**: Changing the stamp word affects only future copies; 100% of existing
  documents remain unchanged.
- **SC-012**: Every copy is downloadable individually from the detail pages of
  the invoice it belongs to.
- **SC-013**: Users can tell the normal invoice apart from the copy at a glance
  without opening both documents.
- **SC-014**: A user can download the import template, fill it, and prepare a
  valid import archive in under 5 minutes without additional instructions.
- **SC-015**: 100% of archives with structural or content errors are rejected
  before import with an error report naming the file and row of every problem, and
  zero data is imported.
- **SC-016**: A valid archive containing 50 recipients, 20 invoice items, and 100
  graves imports completely, with all grave references resolving to the imported
  items and recipients (100% consistency).
- **SC-017**: After an import, every grave's invoicing items and recipients can be
  traced back to an entry in the imported items or recipients data.
- **SC-018**: An import or batch generation of 100 or more graves runs with a
  visible progress indicator, runs exactly once, and leaves no partial data.
- **SC-019**: Users can locate and fix every reported import error without trial
  and error, based on the file and row information in the report.

## Assumptions

- A single currency (EUR) is used for all amounts in version 1.
- A half-year is one of two periods: January 1 – June 30 and July 1 – December 31.
- A grave's term is counted in whole months, and a half-year can be invoiced only
  when at least one of its months lies inside the term.
- The "current half-year" is derived from the current date.
- A grave's net subtotals must divide evenly among its recipients; where they
  do not, one price per invoice block and VAT rate is raised by at most 1,00 €
  and the user confirms this on saving. Only a block that no line can fix within
  1,00 € is refused.
- For grave invoices generated before recipients were billed the grave's own
  lines directly, each line's stored price is one recipient's share; where the
  pre-split price is missing, it is reconstructed from the recipients' shares
  instead, which can be a cent or two off for very small amounts.
- Graves that existed before the field number, site name and position were
  introduced keep them empty until edited; the editor then requires them, and
  invoice generation does not.
- Graves that existed before the cemetery was introduced are put in one
  cemetery named "Unbekannt" when the database is upgraded, to be corrected in
  the editor; their site names, which may still name the cemetery, are left as
  they were. An empty database gets no cemetery.
- Generated documents are PDFs.
- Invoice numbers are sequential and unique; revisions are clearly marked as
  revisions.
- Version 1 assumes a single shared user; role-based permissions are out of scope.
- The user interface and the generated documents are German only.
- CSV files use comma separation with a header row and standard quoting/escaping;
  a file separated by semicolons, as Excel saves CSV in German, is read as well.
- The mapping CSV carries both link types — grave↔item (with count) and
  grave↔recipient — distinguished by a type column; the exact column syntax is
  finalized during planning.
- Version 1 import is create-only: identifiers that already exist in the
  application cause a validation error rather than an update.
- Duplicate identifiers within an archive are validation errors.
- Extra files inside the ZIP beyond the four CSVs are ignored; an empty CSV
  (header row only) is treated as "no data" for that file.
- The copy is a full duplicate of the invoice document, differing only by the
  semi-transparent diagonal stamp, which runs from one corner area of the page to
  the opposite one.
- The stamp word is a single globally configured text value.
- Normal invoices and copies are always downloaded via separate actions; no
  download mixes the two kinds.
- Error messages are shown in German.
