import { expect, type Page, type Request, test } from "@playwright/test";
import { createRow, ensureRow, seedGrave } from "../seed";
import { unique } from "../unique";
import {
  confirmation,
  discardEditor,
  dialog,
  drawer,
  fillNumber,
  pickItem,
  pickRecipient,
  rowAction,
  saveEditor,
  search,
  searchColumn,
  filterColumn,
  toasts,
  waitForOverlayOpen,
} from "../vue";

/** The invoice editor's recipient picker. */
const RECIPIENT = "invoiceRecipient";

/**
 * Seeds an item without a default price and a recipient, both the calling
 * test's own. Direct API calls keep the test focused on the UI flow.
 *
 * Unique per test: the grave generation (graves.spec.ts) inserts invoices in
 * bursts, every other test writes into the same stack at the same time, and a
 * stack that kept its data still holds the rows of earlier runs, so row-count
 * and first-row assertions are invalid. A recipient of the test's own makes its
 * assertions independent of all of them.
 */
async function seedMasterData(page: Page): Promise<{ recipientName: string; itemNumber: string }> {
  const run = unique();
  const recipientName = `E2E 9001 ${run}`;
  const itemNumber = `9001-${run}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await createRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "Grabpflege",
    VatRate: 7,
    DefaultPrice: null,
  });
  await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Musterstraße 1\n12345 Musterstadt",
  });
  return { recipientName, itemNumber };
}

/** Opens the editor for a new invoice and waits until it can be typed into. */
async function openNewInvoice(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Rechnung erstellen" }).click();
  await waitForOverlayOpen(page);
  // the recipient list loads with the drawer; a fresh draft starts on the newest
  await expect(page.locator(`#${RECIPIENT}`)).not.toHaveText("Empfänger wählen");
}

/** One row of the invoice list. */
function invoiceRow(page: Page, text: string) {
  return page.getByRole("row").filter({ hasText: text });
}

test("create an invoice with a mandatory price and open its document (Story 4, 8)", async ({
  page,
}) => {
  const { recipientName, itemNumber } = await seedMasterData(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  // this run's recipient name is unique: picking it cannot collide with rows
  // created by other tests, parallel workers or previous runs
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await fillNumber(editor.getByRole("spinbutton", { name: "Anzahl 1" }), "2");
  await fillNumber(editor.getByRole("spinbutton", { name: "Preis 1" }), "120");
  // the running estimate follows the lines: 2 × 120,00 net, plus 7 %
  await expect(editor).toContainText("Summe ca.: 240,00 € netto, 256,80 € brutto");
  await saveEditor(editor);

  // saving closes the editor and opens the new invoice's page; the list has a
  // row for this run's unique recipient
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await page.goto("/invoices");
  const row = invoiceRow(page, recipientName).first();
  await expect(row).toBeVisible();

  // the normal document opens in a new tab, where the browser shows it
  // instead of downloading it
  const tabPromise = page.context().waitForEvent("page");
  const documentRequest = page
    .context()
    .waitForEvent("request", (request) =>
      /\/odata\/Documents\(\d+\)\/\$value$/.test(request.url()),
    );
  await row.getByRole("button", { name: rowAction("Rechnung herunterladen") }).click();
  const tab = await tabPromise;
  // what the tab renders is up to the browser — a headless one has no PDF
  // viewer — so the assertion is on the document it navigates to
  const documentUrl = (await documentRequest).url();
  await tab.close();

  // that document is the normal PDF, served for display instead of download
  const document = await page.request.get(documentUrl);
  expect(document.headers()["content-type"]).toBe("application/pdf");
  const disposition = document.headers()["content-disposition"] ?? "";
  expect(disposition).toContain("inline");
  expect(disposition).toContain(".pdf");
  expect(disposition).not.toContain("Kopie");
});

test("the invoice editor shows the recipient's number and full address", async ({ page }) => {
  const name = `Adresse ${unique()}`;
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: name,
    Address: "Musterstraße 1\n12345 Musterstadt",
  });
  const label = `${recipient.Number} · ${name}`;
  await page.goto("/invoices");
  await openNewInvoice(page);

  // every option names the recipient by number and name, with every line of
  // the address under it: an address runs over as many lines as the user typed
  await page.locator(`#${RECIPIENT}`).click();
  const overlay = page.locator(".p-select-overlay");
  await overlay.locator("input.p-select-filter").fill(name);
  const option = overlay.getByRole("option", { name, exact: true });
  await expect(option).toContainText(label);
  await expect(option).toContainText("Musterstraße 1");
  await expect(option).toContainText("12345 Musterstadt");
  await page.locator(`#${RECIPIENT}`).click();
  await expect(overlay).toHaveCount(0);

  // the pick shows as number and name, and its full address stands under the field
  await pickRecipient(page, RECIPIENT, name);
  const editor = drawer(page);
  await expect(page.locator(`#${RECIPIENT}`)).toHaveText(label);
  const card = editor.getByTestId("recipient-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(label);
  await expect(card).toContainText("Musterstraße 1");
  await expect(card).toContainText("12345 Musterstadt");
});

test("the recipient picker offers the newest twenty and searches the rest", async ({ page }) => {
  const marker = unique();
  const earlier = `Frühere Kundin ${marker}`;
  await createRow(page, "/odata/Recipients", { Name: earlier, Address: "Altweg 1" });
  // twenty newer ones push it off the list, whatever the other tests create meanwhile
  for (let start = 0; start < 20; start += 10) {
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        createRow(page, "/odata/Recipients", {
          Name: `Neuer ${marker} ${start + i}`,
          Address: "Neuweg 1",
        }),
      ),
    );
  }
  await page.goto("/invoices");
  await openNewInvoice(page);

  await page.locator(`#${RECIPIENT}`).click();
  const overlay = page.locator(".p-select-overlay");
  await expect(overlay.getByRole("option")).toHaveCount(20);
  await expect(overlay.getByRole("option", { name: earlier })).toHaveCount(0);
  await expect(overlay).toContainText("Nur die ersten 20 Treffer");

  // the search reaches the recipients the list does not hold
  await overlay.locator("input.p-select-filter").fill(earlier);
  await overlay.getByRole("option", { name: earlier, exact: true }).click();
  await expect(page.locator(`#${RECIPIENT}`)).toContainText(earlier);
});

test("the recipient picker finds the words of a search in any order", async ({ page }) => {
  const marker = unique();
  const wanted = `Bauer Hanna ${marker}`;
  const other = `Bauer Fritz ${marker}`;
  for (const name of [wanted, other]) {
    await createRow(page, "/odata/Recipients", { Name: name, Address: "Weg 1" });
  }
  await page.goto("/invoices");
  await openNewInvoice(page);

  await page.locator(`#${RECIPIENT}`).click();
  const overlay = page.locator(".p-select-overlay");
  await overlay.locator("input.p-select-filter").fill(`Hanna Bauer ${marker}`);
  await expect(overlay.getByRole("option", { name: wanted })).toHaveCount(1);
  await expect(overlay.getByRole("option", { name: other })).toHaveCount(0);
  await overlay.getByRole("option", { name: wanted, exact: true }).click();
  await expect(page.locator(`#${RECIPIENT}`)).toContainText(wanted);
});

test("the item picker searches on the server, the words of a search in any order", async ({
  page,
}) => {
  const marker = unique();
  const wanted = `SW-${marker}`;
  const other = `SX-${marker}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await createRow(page, "/odata/InvoiceItems", {
    Number: wanted,
    Description: "Grabpflege Sommer",
    VatRate: 7,
    DefaultPrice: null,
  });
  await createRow(page, "/odata/InvoiceItems", {
    Number: other,
    Description: "Grabpflege Winter",
    VatRate: 7,
    DefaultPrice: null,
  });
  await page.goto("/invoices");
  await openNewInvoice(page);

  const picker = page.getByRole("combobox", { name: "Nummer 1" });
  await picker.click();
  const overlay = page.locator(".p-select-overlay");
  await expect(overlay).not.toHaveClass(/p-connected-overlay-enter-active/);
  // the description's word first, the number's after it
  await search(
    page,
    overlay.locator("input.p-select-filter"),
    `Sommer ${marker}`,
    (url) => url.includes("/odata/InvoiceItems") && url.includes("sommer") && url.includes(marker),
  );
  await expect(overlay.getByRole("option", { name: wanted })).toHaveCount(1);
  await expect(overlay.getByRole("option", { name: other })).toHaveCount(0);
  await overlay.getByRole("option", { name: wanted, exact: true }).click();
  await expect(picker).toContainText(wanted);
});

test("invoice without price cannot be saved (Story 4.3/edge case)", async ({ page }) => {
  const { recipientName, itemNumber } = await seedMasterData(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  await drawer(page).getByRole("button", { name: "Speichern" }).click();

  // the backend refuses the line, the editor stays open with the draft
  await expect(
    toasts(page).filter({ hasText: "Zu dieser Leistung fehlt ein Preis." }),
  ).toBeVisible();
  await expect(drawer(page).getByRole("combobox", { name: "Nummer 1" })).toContainText(itemNumber);
});

test("create invoice with an on-the-fly recipient (Story 3.2)", async ({ page }) => {
  const ts = unique();
  const quickName = `Schnell ${ts}`;
  const itemNumber = `9004-${ts}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await createRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "E2E Schnell",
    VatRate: 7,
    DefaultPrice: null,
  });

  await page.goto("/invoices");
  await openNewInvoice(page);
  await drawer(page).getByRole("button", { name: "Neuer Empfänger" }).click();
  await waitForOverlayOpen(page);

  // the quick-create dialog sits on top of the invoice editor
  const quickDialog = dialog(page, "Neuer Empfänger");
  await quickDialog.getByLabel("Name", { exact: true }).fill(quickName);
  await quickDialog.getByLabel("Adresse").fill("Blitzweg 1\n12345 Blitzstadt");
  await quickDialog.getByRole("button", { name: "Speichern" }).click();

  // the dialog closes without leaving the invoice editor, which now shows the
  // newly created recipient as selected
  await expect(quickDialog).toHaveCount(0);
  // with the number the server gave it
  await expect(page.locator(`#${RECIPIENT}`)).toHaveText(new RegExp(`^E-\\d+ · ${quickName}$`));

  await pickItem(page, 1, itemNumber);
  await fillNumber(drawer(page).getByRole("spinbutton", { name: "Preis 1" }), "120");
  await saveEditor(drawer(page));

  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByText(quickName).first()).toBeVisible();
});

test("editing an invoice creates a revision with -R1 number and badge (Story 9)", async ({
  page,
}) => {
  const ts = unique();
  const recipientName = `Revision ${ts}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `9005-${ts}`,
    Description: "E2E Revision",
    VatRate: 7,
    DefaultPrice: null,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Revisionsweg 1",
  });
  const invoice = await createRow(page, "/odata/CreateInvoice", {
    recipientId: recipient.Id,
    lines: [{ itemId: item.Id, count: 1, unitPrice: 100 }],
  });
  const number = invoice.InvoiceNumber as string;
  expect(number).toMatch(/^\d{4}-\d{4}$/); // freshly created: no -R suffix

  await page.goto("/invoices");
  const row = invoiceRow(page, number);
  await expect(row).toBeVisible();
  await expect(row.getByText("R1", { exact: true })).toHaveCount(0);

  await row.getByRole("button", { name: "Bearbeiten" }).click();
  await waitForOverlayOpen(page);
  const editor = drawer(page);
  // the editor opens on the invoice as it is
  await expect(page.locator(`#${RECIPIENT}`)).toHaveText(`${recipient.Number} · ${recipientName}`);
  await expect(editor.getByRole("spinbutton", { name: "Preis 1" })).toHaveValue("100,00");
  await fillNumber(editor.getByRole("spinbutton", { name: "Anzahl 1" }), "3");
  await fillNumber(editor.getByRole("spinbutton", { name: "Preis 1" }), "150");
  await saveEditor(editor);

  // The list shows the chain's number without the -R suffix and marks the
  // revision with a badge. That the revision exists under the suffixed
  // number is asserted against the API: the list does not print it.
  await expect(row.getByText("R1", { exact: true })).toBeVisible();
  const revisions = await (
    await page.request.get(`/odata/Invoices?$filter=InvoiceNumber eq '${number}-R1'`)
  ).json();
  expect(revisions.value).toHaveLength(1);
});

test("the list shows the invoice date, and marks revisions only (Story 9)", async ({ page }) => {
  const ts = unique();
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `DAT-${ts}`,
    Description: "E2E Datum",
    VatRate: 7,
    DefaultPrice: 100,
  });
  const plain = await createRow(page, "/odata/Recipients", {
    Name: `Datum Original ${ts}`,
    Address: "Musterweg 1",
  });
  const revised = await createRow(page, "/odata/Recipients", {
    Name: `Datum Revision ${ts}`,
    Address: "Musterweg 2",
  });

  await createRow(page, "/odata/CreateInvoice", {
    recipientId: plain.Id,
    lines: [{ itemId: item.Id, count: 1, unitPrice: 100 }],
  });
  const toRevise = await createRow(page, "/odata/CreateInvoice", {
    recipientId: revised.Id,
    lines: [{ itemId: item.Id, count: 1, unitPrice: 100 }],
  });
  await createRow(page, "/odata/CreateRevision", {
    invoiceId: toRevise.Id,
    recipientId: revised.Id,
    lines: [{ itemId: item.Id, count: 2, unitPrice: 100 }],
  });

  await page.goto("/invoices");

  // Cells follow the column order: invoice number (with the revision badge),
  // recipient, date, payment, actions.
  const NUMBER = 0;
  const DATE = 2;

  const original = invoiceRow(page, `Datum Original ${ts}`).first();
  await expect(original).toBeVisible();
  await expect(original.getByRole("cell").nth(DATE)).toHaveText(/^\d{1,2}\.\d{1,2}\.\d{4}$/);
  // an original carries no revision marker at all. The number cell also holds
  // the recipient's name for a phone, hidden here, so this reads what is shown.
  await expect(original.getByRole("cell").nth(NUMBER)).toHaveText(/^\d{4}-\d{4}$/, {
    useInnerText: true,
  });

  const revisionRow = invoiceRow(page, `Datum Revision ${ts}`).first();
  await expect(revisionRow).toBeVisible();
  await expect(revisionRow.getByRole("cell").nth(DATE)).toHaveText(/^\d{1,2}\.\d{1,2}\.\d{4}$/);
  await expect(revisionRow.getByRole("cell").nth(NUMBER)).toContainText("R1");
});

/** The JSON body of the request that created an invoice. */
function createInvoicePayload(request: Request): { recipientId: number } {
  return request.postDataJSON() as { recipientId: number };
}

async function seedOwnMasterData(
  page: Page,
  marker: string,
): Promise<{ itemNumber: string; recipientName: string; recipientId: number }> {
  const itemNumber = `${marker}-item`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await ensureRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "E2E",
    VatRate: 7,
    DefaultPrice: null,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: marker,
    Address: "Musterweg 1\n12345 Musterstadt",
  });
  return { itemNumber, recipientName: marker, recipientId: recipient.Id };
}

async function countInvoices(page: Page, recipientId: number): Promise<number> {
  const response = await page.request.get(
    `/odata/Invoices?$filter=RecipientId eq ${recipientId}&$select=Id`,
  );
  return ((await response.json()).value as unknown[]).length;
}

async function countInvoicesBilling(
  page: Page,
  recipientId: number,
  itemNumber: string,
): Promise<number> {
  const response = await page.request.get(
    `/odata/Invoices?$filter=RecipientId eq ${recipientId}&$select=Id&$expand=Lines($select=ItemNumber)`,
  );
  const invoices = (await response.json()).value as { Lines: { ItemNumber: string }[] }[];
  return invoices.filter((i) => i.Lines.some((l) => l.ItemNumber === itemNumber)).length;
}

async function fillLine(page: Page, itemNumber: string): Promise<void> {
  await pickItem(page, 1, itemNumber);
  await fillNumber(drawer(page).getByRole("spinbutton", { name: "Preis 1" }), "120");
}

test("the second invoice goes to the recipient the reopened editor shows", async ({ page }) => {
  const {
    itemNumber,
    recipientName,
    recipientId: ownId,
  } = await seedOwnMasterData(page, `Wieder ${unique()}`);
  await page.goto("/invoices");

  // first invoice: the recipient is picked from the list, as a user would
  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await fillLine(page, itemNumber);
  await saveEditor(drawer(page));
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await page.goto("/invoices");

  // second invoice: the editor is reopened and saved without touching the
  // recipient field. *Which* recipient it shows is not this test's business —
  // a fresh draft starts on the newest recipient, and a spec running beside
  // this one may have created one since. What must hold is that the save
  // invoices exactly the recipient on screen.
  //
  // That recipient is told by its id, not its name: another spec renames a
  // recipient that was briefly the newest (masterdata.spec.ts), and a rename
  // landing between this draft opening and the check below would make the
  // right recipient look like the wrong one. The draft's default is the first
  // entry of the list the picker loads, so the first entry of every list it
  // loads is noted, with the number and name it had then, which the field shows.
  const listed: Promise<{ Id: number; Number: string | null; Name: string } | undefined>[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (
      response.request().method() === "GET" &&
      url.pathname.endsWith("/odata/Recipients") &&
      !url.searchParams.has("$filter") &&
      !Number(url.searchParams.get("$skip"))
    ) {
      listed.push(
        response
          .json()
          .then((body) => body.value?.[0])
          .catch(() => undefined),
      );
    }
  });
  await openNewInvoice(page);
  const shown = (await page.locator(`#${RECIPIENT}`).innerText()).trim();
  expect(shown).not.toBe("");
  const onScreen = (await Promise.all(listed))
    .reverse()
    .find(
      (first) => first && (first.Number ? `${first.Number} · ${first.Name}` : first.Name) === shown,
    );
  expect(onScreen, "the recipient shown is the newest of a list the editor loaded").toBeDefined();

  await fillLine(page, itemNumber);
  // Saved for real only when the recipient shown is this test's own. If it is
  // another spec's, the save is answered here instead: an invoice written to
  // that recipient would be one more row in a list the other spec reads, which
  // fails it. What is checked holds either way -- what the save sends.
  await page.route(/\/odata\/CreateInvoice$/, (route) =>
    createInvoicePayload(route.request()).recipientId === ownId
      ? route.continue()
      : // the editor opens the invoice it is answered with; this one does not exist
        route.fulfill({ status: 201, contentType: "application/json", body: '{"Id":0}' }),
  );
  const created = page.waitForRequest((request) => request.url().endsWith("/odata/CreateInvoice"));
  await saveEditor(drawer(page));
  const { recipientId } = createInvoicePayload(await created);

  // the first frontend once sent recipient 0 here, because the fresh draft
  // never picked up the selection it showed
  expect(recipientId).toBeGreaterThan(0);
  expect(recipientId).toBe(onScreen!.Id);
  if (recipientId === ownId) {
    await expect.poll(() => countInvoices(page, recipientId)).toBe(2);
  }
});

test("a double click on save creates one invoice, not two", async ({ page }) => {
  const { itemNumber, recipientName, recipientId } = await seedOwnMasterData(
    page,
    `Doppel ${unique()}`,
  );
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await fillLine(page, itemNumber);

  // Counting the requests, not only the rows: the second request is sent
  // while the first one is still running, so a row count taken right after
  // the list refreshes can miss the invoice it is about to create.
  let created = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/odata/CreateInvoice")) {
      created++;
    }
  });

  // creating an invoice renders a PDF and takes a moment; an impatient second
  // click must not produce a second invoice (constitution VIII)
  await drawer(page).getByRole("button", { name: "Speichern" }).dblclick();
  await expect(drawer(page)).toHaveCount(0, { timeout: 30_000 });

  await expect(invoiceRow(page, recipientName)).toBeVisible();
  expect(created).toBe(1);
  // Only the invoices billing this test's own item: a fresh draft in a test
  // running beside this one starts on the newest recipient, which may be this
  // one, and an invoice it saves is no second click of this one's.
  await expect.poll(() => countInvoicesBilling(page, recipientId, itemNumber)).toBe(1);
});

test("the list shows non-grave invoices only and searches them (Story 9)", async ({ page }) => {
  const marker = `Suche ${unique()}`;
  const { itemNumber, recipientId, recipientName } = await seedOwnMasterData(page, marker);
  const item = await (
    await page.request.get(`/odata/InvoiceItems?$filter=Number eq '${itemNumber}'`)
  ).json();
  const invoice = await createRow(page, "/odata/CreateInvoice", {
    recipientId,
    lines: [{ itemId: item.value[0].Id, count: 1, unitPrice: 120 }],
  });

  // The list asks the server for non-grave invoices, latest revision only.
  // Asserting the request rather than counting rows keeps this independent of
  // the graves other specs invoice in parallel.
  const listRequest = page.waitForRequest((request) => {
    const url = decodeURIComponent(request.url());
    return (
      url.includes("/odata/Invoices") &&
      url.includes("GraveId eq null") &&
      url.includes("IsLatestRevision eq true")
    );
  });
  await page.goto("/invoices");
  await listRequest;
  await expect(invoiceRow(page, recipientName)).toBeVisible();

  // each column's search reaches the backend as its own query option
  const searched = (term: string) => (url: string) =>
    url.includes("/odata/Invoices") && url.includes(`recipient=${term}`);
  await searchColumn(page, "Empfänger", recipientName, searched(recipientName));
  await expect(invoiceRow(page, recipientName)).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);

  // clearing the field restores the list
  const all = page.waitForResponse((response) => {
    const url = decodeURIComponent(response.url());
    return url.includes("/odata/Invoices") && !url.includes("recipient=");
  });
  await page.getByRole("textbox", { name: "Empfänger durchsuchen" }).fill("");
  await all;
  await expect(invoiceRow(page, recipientName)).toBeVisible();

  // narrow it again for the row assertions below
  await searchColumn(page, "Empfänger", recipientName, searched(recipientName));
  await expect(page.locator("tbody tr")).toHaveCount(1);

  // the row actions are icon-only, named by their labels
  const row = invoiceRow(page, recipientName);
  for (const name of [
    "Details",
    "Rechnung herunterladen",
    "Kopie herunterladen",
    "Bearbeiten",
    "Als bezahlt markieren",
  ]) {
    await expect(row.getByRole("button", { name: rowAction(name) })).toBeVisible();
  }

  // details opens the revision page for that invoice
  await row.getByRole("button", { name: rowAction("Details") }).click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${invoice.RootId ?? invoice.Id}$`));
  await expect(page.getByRole("button", { name: /Original/ })).toBeVisible();
});

test("mark an invoice paid, filter by payment, and take it back (Story 4)", async ({ page }) => {
  // its own recipient and item, unique to this test: the unpaid-filter
  // assertion below would otherwise catch another test's invoice, which stays
  // unpaid
  const ts = unique();
  const recipientName = `Zahlung ${ts}`;
  const itemNumber = `9006-${ts}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await createRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "E2E Zahlung",
    VatRate: 7,
    DefaultPrice: null,
  });
  await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Zahlungsweg 1\n12345 Zahlungsstadt",
  });

  // a page holds ten invoices: the search keeps other specs' off it, and lets
  // the new one in once it is saved
  await page.goto(`/invoices?recipient=${encodeURIComponent(recipientName)}`);

  // a row of this run's own, so the assertions below cannot pick up an invoice
  // another spec or an earlier run created
  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  await fillNumber(drawer(page).getByRole("spinbutton", { name: "Anzahl 1" }), "1");
  await fillNumber(drawer(page).getByRole("spinbutton", { name: "Preis 1" }), "50");
  await saveEditor(drawer(page));
  // the new invoice opens on its page; back to the searched list
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await page.goto(`/invoices?recipient=${encodeURIComponent(recipientName)}`);

  const row = invoiceRow(page, recipientName).first();
  await expect(row).toContainText("unbezahlt");

  const marked = page.waitForResponse((response) => response.url().endsWith("/SetInvoicePaid"));
  await row.getByRole("button", { name: rowAction("Als bezahlt markieren") }).click();
  expect((await marked).ok()).toBe(true);
  await expect(row).toContainText("bezahlt");
  await expect(row).not.toContainText("unbezahlt");
  // a paid invoice cannot be revised, so its edit button is dead — and its
  // tooltip names the reason instead of staying "Bearbeiten"
  const edit = row.getByRole("button", { name: rowAction("Bearbeiten") });
  await expect(edit).toBeDisabled();
  await edit.hover();
  await expect(page.getByRole("tooltip")).toHaveText(
    "Eine bezahlte Rechnung kann nicht bearbeitet werden.",
  );

  // the unpaid filter drops it, the paid filter keeps it
  await filterColumn(page, "Zahlung", "Nur unbezahlte");
  await expect(invoiceRow(page, recipientName)).toHaveCount(0);
  await filterColumn(page, "Zahlung", "Nur bezahlte");
  await expect(invoiceRow(page, recipientName)).toHaveCount(1);
  await filterColumn(page, "Zahlung", "Alle");

  // taking the payment back asks first
  await row.getByRole("button", { name: rowAction("Zahlung zurücknehmen") }).click();
  await waitForOverlayOpen(page);
  const confirm = confirmation(page);
  await expect(confirm).toContainText("Soll die Zahlung wirklich zurückgenommen werden?");
  const unmarked = page.waitForResponse((response) => response.url().endsWith("/SetInvoicePaid"));
  await confirm.getByRole("button", { name: "Ja" }).click();
  expect((await unmarked).ok()).toBe(true);
  await expect(row).toContainText("unbezahlt");
  await expect(row.getByRole("button", { name: rowAction("Bearbeiten") })).toBeEnabled();
});

/** Seeds one invoice of one line, billed to a recipient of the given name. */
async function seedInvoice(
  page: Page,
  recipientName: string,
  itemNumber: string,
  unitPrice: number,
): Promise<{ Id: number; RootId: number }> {
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Suchweg 1\n12345 Suchstadt",
  });
  const item = await (
    await page.request.get(`/odata/InvoiceItems?$filter=Number eq '${itemNumber}'`)
  ).json();
  return createRow(page, "/odata/CreateInvoice", {
    recipientId: recipient.Id,
    lines: [{ itemId: item.value[0].Id, count: 1, unitPrice }],
  });
}

async function seedSearchItem(page: Page, marker: string): Promise<string> {
  const itemNumber = `${marker}-item`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  await ensureRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "E2E",
    VatRate: 7,
    DefaultPrice: null,
  });
  return itemNumber;
}

test("the list searches each column on its own", async ({ page }) => {
  const marker = `Spalte ${unique()}`;
  const hanna = `Hanna Bauer ${marker}`;
  const karl = `Karl Weber ${marker}`;
  const itemNumber = await seedSearchItem(page, marker);
  // 50 net is 53,50 gross at 7 %; 11,68 net is 12,50
  await seedInvoice(page, hanna, itemNumber, 50);
  const karlInvoice = await seedInvoice(page, karl, itemNumber, 11.68);

  await page.goto("/invoices");
  const answered = (key: string) => (url: string) =>
    url.includes("/odata/Invoices") && url.includes(`${key}=`);

  // both recipients carry the marker; the words may come in any order
  await searchColumn(page, "Empfänger", marker, answered("recipient"));
  await expect(invoiceRow(page, hanna)).toBeVisible();
  await expect(invoiceRow(page, karl)).toBeVisible();
  await searchColumn(page, "Empfänger", `bauer hanna ${marker}`, answered("recipient"));
  await expect(invoiceRow(page, hanna)).toBeVisible();
  await expect(invoiceRow(page, karl)).toHaveCount(0);

  // the total, in the form the list shows it
  await searchColumn(page, "Empfänger", marker, answered("recipient"));
  await expect(invoiceRow(page, karl)).toBeVisible();
  await searchColumn(page, "Betrag", "12,50", answered("total"));
  await expect(invoiceRow(page, karl)).toBeVisible();
  await expect(invoiceRow(page, hanna)).toHaveCount(0);
  await searchColumn(
    page,
    "Betrag",
    "",
    (url) => url.includes("/odata/Invoices") && !url.includes("total="),
  );

  // today's date, as the list shows it, keeps both. The app dates an invoice by
  // the day in Berlin, not the UTC day, which runs an hour or two behind it.
  const today = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());
  await searchColumn(page, "Datum", today, answered("date"));
  await expect(invoiceRow(page, hanna)).toBeVisible();
  await expect(invoiceRow(page, karl)).toBeVisible();

  // paid only: mark Karl's invoice paid, then ask for the paid ones
  await page.request.post("/odata/SetInvoicePaid", {
    data: { invoiceId: karlInvoice.Id, paid: true },
  });
  await filterColumn(page, "Zahlung", "Nur bezahlte");
  await expect(invoiceRow(page, karl)).toBeVisible();
  await expect(invoiceRow(page, hanna)).toHaveCount(0);
});

test("coming back from an invoice keeps the list's filters", async ({ page }) => {
  const marker = `Zurück ${unique()}`;
  const itemNumber = await seedSearchItem(page, marker);
  // 50 net is 53,50 gross at 7 %
  await seedInvoice(page, marker, itemNumber, 50);

  // the page's clock, held below while a total is typed and a row clicked
  await page.clock.install();
  await page.goto("/invoices");
  const answered = (key: string) => (url: string) =>
    url.includes("/odata/Invoices") && url.includes(`${key}=`);
  await searchColumn(page, "Empfänger", marker, answered("recipient"));
  const row = invoiceRow(page, marker);
  await expect(row).toBeVisible();
  const details = row.getByRole("button", { name: rowAction("Details") });

  // The list takes a term once it has rested for 300 ms, and only then
  // writes it into the URL. With the clock held, the click into the invoice
  // comes before that: leaving the list has to write the total itself.
  const typeAndLeave = async (total: string) => {
    // the table's loading mask fades on timers, and would lie over the row
    await expect(page.locator(".p-datatable-mask")).toHaveCount(0);
    // a second ahead of the page's clock, not this one: a hold leaves the
    // page's clock ahead, and holding at a time it has passed fails
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 1_000);
    await page.getByRole("textbox", { name: "Betrag durchsuchen" }).fill(total);
    await details.click();
    await expect(page).toHaveURL(/\/invoices\/\d+$/);
    await page.clock.resume();
  };
  const kept = async (total: string) => {
    await expect(page.getByRole("textbox", { name: "Empfänger durchsuchen" })).toHaveValue(marker);
    await expect(page.getByRole("textbox", { name: "Betrag durchsuchen" })).toHaveValue(total);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(row).toBeVisible();
  };

  // through the browser's back button ...
  await typeAndLeave("53,50 €");
  await page.goBack();
  await kept("53,50 €");

  // ... and through the breadcrumb
  await typeAndLeave("53.50");
  await page
    .getByRole("navigation", { name: "Seitenpfad" })
    .getByRole("link", { name: "Rechnungen" })
    .click();
  await kept("53.50");
});

test("the Betrag column shows the gross total", async ({ page }) => {
  const marker = `Betrag ${unique()}`;
  const itemNumber = await seedSearchItem(page, marker);
  const invoice = await seedInvoice(page, marker, itemNumber, 50);

  await page.goto("/invoices");
  await searchColumn(page, "Empfänger", marker);
  const cell = invoiceRow(page, marker).getByRole("cell", { name: "53,50", exact: false });
  await expect(cell).toBeVisible();
  const shown = (await cell.innerText()).trim();

  await page.goto(`/invoices/${invoice.RootId ?? invoice.Id}`);
  await expect(page.getByText(shown).first()).toBeVisible();
});

/**
 * Seeds a recipient and an item that a grave of the test's own links: an item
 * graves use, which an ordinary invoice warns about.
 */
async function seedGraveItem(page: Page): Promise<{ recipientName: string; itemNumber: string }> {
  const run = unique();
  const recipientName = `E2E Grabkunde ${run}`;
  const itemNumber = `9002-${run}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 19 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: itemNumber,
    Description: "Grabpflege ganzjährig",
    VatRate: 19,
    DefaultPrice: 100,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Friedhofsweg 2\n12345 Musterstadt",
  });
  await seedGrave(page, {
    graveNumber: `G-${run}`,
    items: [{ itemId: item.Id }],
    recipientIds: [recipient.Id],
  });
  return { recipientName, itemNumber };
}

const GRAVE_ITEM_WARNING = "wird für Gräber verwendet";

test("a new invoice warns about an item graves use and hands the draft to a new grave", async ({
  page,
}) => {
  const { recipientName, itemNumber } = await seedGraveItem(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  const editor = drawer(page);
  await expect(editor).not.toContainText(GRAVE_ITEM_WARNING);
  await pickItem(page, 1, itemNumber);
  await expect(editor).toContainText(GRAVE_ITEM_WARNING);
  await expect(editor).toContainText(itemNumber);

  await editor.getByRole("button", { name: "Stattdessen Grab anlegen" }).click();
  // the invoice editor makes way for the grave editor, with the draft in it.
  // Until it is gone, the invoice drawer shows the same name and item, so the
  // grave drawer is told apart by its grave number field.
  await expect(page.getByRole("button", { name: "Stattdessen Grab anlegen" })).toHaveCount(0);
  const grave = drawer(page).filter({ has: page.locator("#graveNumber") });
  await expect(grave).toBeVisible();
  await expect(drawer(page)).toHaveCount(1);
  await waitForOverlayOpen(page);
  await expect(grave.locator(".p-drawer-title")).toHaveText("Grab anlegen");
  await expect(grave).toContainText(recipientName);
  await expect(grave.getByRole("combobox", { name: "Nummer 1" })).toContainText(itemNumber);
  // nothing was saved: the draft has no invoice
  await grave.getByRole("button", { name: "Abbrechen" }).click();
  await confirmation(page).getByRole("button", { name: "Ja" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await searchColumn(page, "Empfänger", recipientName);
  await expect(invoiceRow(page, recipientName)).toHaveCount(0);
});

test("saving an invoice with a grave item asks first", async ({ page }) => {
  const { recipientName, itemNumber } = await seedGraveItem(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await expect(editor).toContainText(GRAVE_ITEM_WARNING);

  await editor.getByRole("button", { name: "Speichern" }).click();
  await expect(confirmation(page)).toContainText("nicht mehr löschen");
  await confirmation(page).getByRole("button", { name: "Abbrechen" }).click();
  // declined: the draft is still there, nothing was created
  await expect(confirmation(page)).toHaveCount(0);
  await expect(editor.getByRole("combobox", { name: "Nummer 1" })).toContainText(itemNumber);

  await editor.getByRole("button", { name: "Speichern" }).click();
  await confirmation(page).getByRole("button", { name: "Ja" }).click();
  await expect(editor).toHaveCount(0, { timeout: 30_000 });
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByText(recipientName).first()).toBeVisible();
});

test("saving asks about a grave item even before the warning has loaded", async ({ page }) => {
  const { recipientName, itemNumber } = await seedGraveItem(page);
  // the answer whether graves use the item is slow to come
  await page.route("**/odata/GraveItems**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await editor.getByRole("button", { name: "Speichern" }).click();
  await expect(confirmation(page)).toContainText("nicht mehr löschen");
  await confirmation(page).getByRole("button", { name: "Abbrechen" }).click();
  await expect(editor.getByRole("combobox", { name: "Nummer 1" })).toContainText(itemNumber);
  await discardEditor(page);
  await searchColumn(page, "Empfänger", recipientName);
  await expect(invoiceRow(page, recipientName)).toHaveCount(0);
});

test("Enter on the grave item question does not create the invoice", async ({ page }) => {
  const { recipientName, itemNumber } = await seedGraveItem(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await expect(editor).toContainText(GRAVE_ITEM_WARNING);
  await editor.getByRole("button", { name: "Speichern" }).click();
  const question = confirmation(page);
  await expect(question).toContainText("nicht mehr löschen");
  // a habitual second Enter lands on "Abbrechen", not on "Ja"
  await expect(question.getByRole("button", { name: "Abbrechen" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(question).toHaveCount(0);
  await expect(editor).toBeVisible();
  await discardEditor(page);
  await searchColumn(page, "Empfänger", recipientName);
  await expect(invoiceRow(page, recipientName)).toHaveCount(0);
});

test("an invoice with ordinary items neither warns nor asks", async ({ page }) => {
  const { recipientName, itemNumber } = await seedMasterData(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await fillNumber(editor.getByRole("spinbutton", { name: "Preis 1" }), "80");
  await expect(editor).not.toContainText(GRAVE_ITEM_WARNING);
  await saveEditor(editor);
  await expect(confirmation(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByText(recipientName).first()).toBeVisible();
});

test("the invoice list opens an empty grave editor", async ({ page }) => {
  await page.goto("/invoices");
  await page.getByRole("button", { name: "Grab anlegen" }).click();
  await waitForOverlayOpen(page);
  const grave = drawer(page);
  await expect(grave).toContainText("Grab anlegen");
  await expect(grave.locator("#graveNumber")).toHaveValue("");
});

test("a new invoice opens its detail page", async ({ page }) => {
  const { recipientName, itemNumber } = await seedMasterData(page);
  await page.goto("/invoices");

  await openNewInvoice(page);
  await pickRecipient(page, RECIPIENT, recipientName);
  await pickItem(page, 1, itemNumber);
  const editor = drawer(page);
  await fillNumber(editor.getByRole("spinbutton", { name: "Preis 1" }), "50");
  await saveEditor(editor);

  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(page.getByText(recipientName).first()).toBeVisible();
});
