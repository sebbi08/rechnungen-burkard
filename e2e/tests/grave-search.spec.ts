import { expect, type Locator, type Page, test } from "@playwright/test";
import { withGenerationLock } from "../generation-lock";
import { createRow, ensureCemetery, ensureRow, seedGrave } from "../seed";
import { unique } from "../unique";
import { confirmation, filterColumn, rowAction, searchGraves } from "../vue";

// The grave page's one search: a term with a word in it finds every grave,
// whatever half-year it is due in, and says where each one belongs.

// The half-year these tests generate, which the page does not show: the hits
// below come from the search, not from the half-year's list. Other tests
// (graves.spec.ts) generate it too; each test here counts only its own grave.
const YEAR = 2039;
const HALF = 2;

// A generation renders the documents of every grave due in its half-year, and
// waits for any other test's generation first.
test.describe.configure({ timeout: 240_000 });

// The selects sit in the overview's filter row, which comes only from
// Tailwind's 2xl on; narrower, the filter sheet stands in (layout.spec.ts).
test.use({ viewport: { width: 1536, height: 720 } });

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_HALF = new Date().getMonth() < 6 ? 1 : 2;

/** The months of one half-year, as SaveGrave takes a term. */
function halfYearTerm(year: number, half: number): { startDate: string; endDate: string } {
  return {
    startDate: `${year}-${half === 1 ? "01" : "07"}`,
    endDate: `${year}-${half === 1 ? "06" : "12"}`,
  };
}

/** A grave with one 100,00 € item at 7 % and one recipient; answers its id. */
async function seedOneGrave(
  page: Page,
  graveNumber: string,
  {
    startDate,
    endDate,
    cemeteryId,
    recipientName = `Anna ${graveNumber}`,
  }: { startDate: string; endDate: string | null; cemeteryId?: number; recipientName?: string },
): Promise<number> {
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `${graveNumber}-item`,
    Description: "Grabpflege",
    VatRate: 7,
    DefaultPrice: 100,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: recipientName,
    Address: "Musterweg 1",
  });
  return seedGrave(page, {
    graveNumber,
    cemeteryId,
    startDate,
    endDate,
    items: [{ itemId: item.Id }],
    recipientIds: [recipient.Id],
  });
}

/**
 * Generates the grave invoices of one half-year and waits for the job. Other
 * tests generate the same half-year: one that ran since this test seeded its
 * grave has invoiced it already, and the server then refuses another run.
 */
async function generateFor(page: Page, year: number, half: number): Promise<void> {
  await withGenerationLock(async () => {
    const response = await page.request.post("/odata/GenerateGraveInvoices", {
      data: { year, half },
    });
    if (response.status() === 409) {
      expect((await response.json()).error.code).toBe("GravesAlreadyInvoiced");
      return;
    }
    expect(response.status()).toBe(202);
    const job = await response.json();
    await expect
      .poll(async () => (await (await page.request.get(`/odata/Jobs(${job.Id})`)).json()).Status, {
        timeout: 90000,
      })
      .toBe("Succeeded");
  });
}

/** A grave due in YEAR/HALF alone, invoiced for it; answers its invoice's number. */
async function invoicedGrave(page: Page, graveNumber: string): Promise<string> {
  const graveId = await seedOneGrave(page, graveNumber, halfYearTerm(YEAR, HALF));
  await generateFor(page, YEAR, HALF);
  const response = await page.request.get(
    `/odata/Invoices?$filter=GraveId eq ${graveId} and IsLatestRevision eq true&$select=InvoiceNumber`,
  );
  const invoices = (await response.json()).value as { InvoiceNumber: string }[];
  expect(invoices).toHaveLength(1);
  return invoices[0].InvoiceNumber;
}

function searchField(page: Page): Locator {
  return page.getByRole("textbox", { name: "Gräber durchsuchen" });
}

/** A row's first tag: where the grave belongs, or its status when it is due. */
function placeTag(row: Locator): Locator {
  return row.locator(".p-tag").first();
}

test("an invoice number from another half-year finds its grave and marks it paid", async ({
  page,
}) => {
  const marker = `SR-${unique()}`;
  const number = await invoicedGrave(page, marker);

  // today's half-year, in which the grave is not due
  await page.goto("/graves");
  await searchGraves(page, number);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(marker);
  await expect(rows).toContainText(`Rechnung ${number} · H${HALF} ${YEAR} · offen`);
  await expect(placeTag(rows)).toHaveText("nicht fällig");
  await expect(rows).toContainText("1 offen");

  await rows.getByRole("button", { name: rowAction("Als bezahlt markieren") }).click();
  const question = confirmation(page);
  await expect(question).toContainText(number);
  await question.getByRole("button", { name: "Ja" }).click();
  await expect(question).toHaveCount(0);

  await expect(rows).toContainText(`Rechnung ${number} · H${HALF} ${YEAR} · bezahlt`);
  await expect(rows).not.toContainText("offen");
  // the next number is typed over the one just searched
  const field = searchField(page);
  await expect(field).toBeFocused();
  await expect
    .poll(() =>
      field.evaluate(
        (el: HTMLInputElement) => el.selectionStart === 0 && el.selectionEnd === el.value.length,
      ),
    )
    .toBe(true);
  await expect(field).toHaveValue(number);
});

test("a pasted reference finds the invoice", async ({ page }) => {
  const marker = `SP-${unique()}`;
  const number = await invoicedGrave(page, marker);

  await page.goto("/graves");
  // as a bank statement's reference line reads
  await searchGraves(page, `Rg.-Nr. ${number} Grabpflege`);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(marker);
  await expect(rows).toContainText(`Rechnung ${number} · H${HALF} ${YEAR} · offen`);
});

test("graves from every place are found with where they belong", async ({ page }) => {
  const marker = `SE-${unique()}`;
  const nextYear = CURRENT_YEAR + 1;
  // due in today's half-year, which the page shows
  await seedOneGrave(page, `${marker}-due`, halfYearTerm(CURRENT_YEAR, CURRENT_HALF));
  // due years ahead, where no test generates
  await seedOneGrave(page, `${marker}-later`, halfYearTerm(2044, 1));
  // ended before today's half-year began
  await seedOneGrave(page, `${marker}-ended`, {
    startDate: `${CURRENT_YEAR - 2}-01`,
    endDate: `${CURRENT_YEAR - 1}-12`,
  });
  const deletedId = await seedOneGrave(page, `${marker}-deleted`, halfYearTerm(2044, 1));
  // the server refuses a delete while a generation is running
  await withGenerationLock(async () => {
    const deletion = await page.request.post("/odata/DeleteGrave", {
      data: { graveId: deletedId },
    });
    expect(deletion.ok()).toBe(true);
  });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `${marker}-cooperative-item`,
    Description: "Grabpflege",
    VatRate: 7,
    DefaultPrice: 100,
  });
  await seedGrave(page, {
    graveNumber: `${marker}-cooperative`,
    startDate: `${CURRENT_YEAR - 1}-01`,
    endDate: `${nextYear}-12`,
    items: [{ itemId: item.Id }],
    recipientIds: [],
    isCooperative: true,
  });

  await page.goto("/graves");
  await searchGraves(page, marker);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(5);
  const row = (suffix: string) => rows.filter({ hasText: `${marker}-${suffix}` });
  // due: the half-year's own status, open unless a generation of today's
  // half-year has run since it was seeded
  await expect(placeTag(row("due"))).toHaveText(/^(offen|erstellt)$/);
  await expect(placeTag(row("later"))).toHaveText("nicht fällig");
  await expect(placeTag(row("ended"))).toHaveText(`beendet 12/${CURRENT_YEAR - 1}`);
  await expect(placeTag(row("cooperative"))).toHaveText("Genossenschaft");
  await expect(placeTag(row("deleted"))).toHaveText(/^gelöscht \d{2}\.\d{2}\.\d{4}$/);
  // a deleted grave is shown, not worked on
  await expect(row("deleted").getByRole("button", { name: rowAction("Bearbeiten") })).toHaveCount(
    0,
  );
});

test("an ordinary invoice and an unknown number are named", async ({ page }) => {
  const marker = `SN-${unique()}`;
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `${marker}-item`,
    Description: "Grabpflege",
    VatRate: 7,
    DefaultPrice: 100,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: `Anna ${marker}`,
    Address: "Musterweg 1",
  });
  const invoice = await createRow(page, "/odata/CreateInvoice", {
    recipientId: recipient.Id,
    lines: [{ itemId: item.Id, count: 1, unitPrice: null }],
  });
  const number = invoice.InvoiceNumber as string;
  // a year no invoice is numbered in
  const unknown = "1999-9999";

  await page.goto("/graves");
  await searchGraves(page, `${number} ${unknown}`);
  await expect(page.getByText(`Rechnung ${number} ist keine Grabrechnung.`)).toBeVisible();
  await expect(page.getByText(`Rechnung ${unknown} nicht gefunden.`)).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Keine Daten");

  await page.getByRole("link", { name: "Zur Rechnung" }).click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${invoice.RootId ?? invoice.Id}$`));
});

test("the selects narrow the hits", async ({ page }) => {
  const marker = `SS-${unique()}`;
  // invoiced for the half-year shown below
  await invoicedGrave(page, `${marker}-invoiced`);
  // not due in it, and without an invoice: years ahead, where no test generates
  await seedOneGrave(page, `${marker}-later`, halfYearTerm(2044, 1));

  await page.goto(`/graves?period=${YEAR}-${HALF}`);
  await searchGraves(page, marker);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);

  // the status is the shown half-year's: a grave not due in it has none
  await filterColumn(page, "Status", "erstellt");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-invoiced`);
  await filterColumn(page, "Status", "offen");
  await expect(page.getByRole("table")).toContainText("Keine Daten");
  await filterColumn(page, "Status", "Alle");
  await expect(rows).toHaveCount(2);

  // unpaid: a grave with an open invoice, in whichever half-year
  await filterColumn(page, "Zahlung", "Nur unbezahlte");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-invoiced`);
  await expect(rows).toContainText("1 offen");
});

test("a term of punctuation shows the half-year list", async ({ page }) => {
  const marker = `SM-${unique()}`;
  // a cemetery of its own: picked, it narrows the half-year's list to the
  // grave due in it, where a search would find the other one too
  const cemeteryId = await ensureCemetery(page, `Satzzeichenfriedhof ${unique()}`);
  await seedOneGrave(page, `${marker}-due`, {
    ...halfYearTerm(CURRENT_YEAR, CURRENT_HALF),
    cemeteryId,
  });
  await seedOneGrave(page, `${marker}-later`, { ...halfYearTerm(2044, 1), cemeteryId });

  const searched: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/odata/GraveSearch")) {
      searched.push(request.url());
    }
  });
  await page.goto(`/graves?cemetery=${cemeteryId}`);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-due`);

  await searchGraves(page, " - ");
  // taken as the search term once it has settled, and kept in the address
  await expect(page).toHaveURL(/[?&]q=-(&|$)/);
  await expect(searchField(page)).toHaveValue(" - ");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-due`);
  await expect(page.locator("tbody")).not.toContainText("nicht fällig");
  expect(searched).toEqual([]);
});

test("coming back from a grave keeps the search", async ({ page }) => {
  const marker = `SB-${unique()}`;
  const recipientName = `Rückweg ${marker}`;
  // not due in today's half-year: a hit of the search alone
  await seedOneGrave(page, marker, { ...halfYearTerm(2044, 1), recipientName });

  await page.goto("/graves");
  await searchGraves(page, recipientName);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(marker);
  await expect(placeTag(rows)).toHaveText("nicht fällig");

  await rows.getByRole("link", { name: marker, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: marker })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Seitenpfad" })
    .getByRole("link", { name: "Gräber" })
    .click();

  await expect(searchField(page)).toHaveValue(recipientName);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(marker);
  await expect(placeTag(rows)).toHaveText("nicht fällig");
});
