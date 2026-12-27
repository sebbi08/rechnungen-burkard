import { expect, test } from "@playwright/test";
import { withGenerationLock } from "../generation-lock";
import { createRow, ensureCemetery, ensureRow, seedGrave } from "../seed";
import { unique } from "../unique";
import {
  confirmation,
  drawer,
  fillDate,
  filterColumn,
  openPopover,
  pickOption,
  saveEditor,
  searchColumn,
  waitForOverlayOpen,
} from "../vue";

// The page lists the cooperative graves and nothing else. Every test seeds
// graves of its own and narrows the list to them by their number's marker, so
// that the graves other tests leave behind do not matter.

/** Seeds a cooperative grave with no items, as the editor saves one. */
async function seedCooperative(
  page: Parameters<typeof seedGrave>[0],
  graveNumber: string,
  rest: Partial<Parameters<typeof seedGrave>[1]> = {},
): Promise<number> {
  return seedGrave(page, {
    graveNumber,
    items: [],
    recipientIds: [],
    isCooperative: true,
    ...rest,
  });
}

test("the list shows only current and future cooperative graves", async ({ page }) => {
  const marker = `GG-${unique()}`;
  const year = new Date().getFullYear();
  await seedCooperative(page, `${marker}-ended`, {
    startDate: `${year - 2}-01`,
    endDate: `${year - 1}-12`,
  });
  await seedCooperative(page, `${marker}-running`, { startDate: "2025-01", endDate: null });
  await seedCooperative(page, `${marker}-future`, { startDate: "2044-01", endDate: null });
  const deletedId = await seedCooperative(page, `${marker}-deleted`, {
    startDate: "2025-01",
    endDate: null,
  });
  // the server refuses a delete while a run is going, so wait for the lock
  await withGenerationLock(async () => {
    const deletion = await page.request.post("/odata/DeleteGrave", {
      data: { graveId: deletedId },
    });
    expect(deletion.ok()).toBe(true);
  });
  // a grave of the business is no cooperative one
  await ensureRow(page, "/odata/VatRates", { Rate: 7 });
  const item = await createRow(page, "/odata/InvoiceItems", {
    Number: `${marker}-item`,
    Description: "Grabpflege",
    VatRate: 7,
    DefaultPrice: 100,
  });
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: `Geschäft ${marker}`,
    Address: "Weg 1",
  });
  await seedGrave(page, {
    graveNumber: `${marker}-business`,
    items: [{ itemId: item.Id }],
    recipientIds: [recipient.Id],
  });

  await page.goto("/cooperative-graves");
  await expect(
    page.getByRole("heading", { level: 1, name: "Genossenschaftsgräber" }),
  ).toBeVisible();
  await searchColumn(page, "Grabnummer", marker);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: `${marker}-running` })).toHaveCount(1);
  await expect(rows.filter({ hasText: `${marker}-future` })).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Laufzeit" })).toHaveCount(0);
});

test("the list filters by column", async ({ page }) => {
  const marker = `GF-${unique()}`;
  const cemetery = `Friedhof ${marker}`;
  const cemeteryId = await ensureCemetery(page, cemetery);
  const otherCemeteryId = await ensureCemetery(page);
  const recipient = await createRow(page, "/odata/Recipients", {
    Name: `Genossen ${marker}`,
    Address: "Musterweg 5\n12345 Musterstadt",
  });
  await seedCooperative(page, `${marker}-a`, {
    fieldNumber: `F${marker}`,
    siteName: `Nord ${marker}`,
    cemeteryId,
    recipientIds: [recipient.Id],
    endDate: null,
  });
  await seedCooperative(page, `${marker}-b`, {
    fieldNumber: "9",
    siteName: "Süd",
    cemeteryId: otherCemeteryId,
    endDate: null,
  });

  await page.goto("/cooperative-graves");
  const rows = page.locator("tbody tr");
  await searchColumn(page, "Grabnummer", marker);
  await expect(rows).toHaveCount(2);

  await searchColumn(page, "Grabnummer", `${marker}-a`);
  await expect(rows).toHaveCount(1);
  await searchColumn(page, "Grabnummer", marker);
  await expect(rows).toHaveCount(2);

  await searchColumn(page, "Grabstätte", `nord ${marker}`);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-a`);
  await searchColumn(page, "Grabstätte", "");

  await searchColumn(page, "Feld-Nr.", `F${marker}`);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-a`);
  await searchColumn(page, "Feld-Nr.", "");

  await searchColumn(page, "Empfänger", `musterweg 5`);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-a`);
  await searchColumn(page, "Empfänger", "");

  await filterColumn(page, "Friedhof", cemetery);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-a`);
});

test("the list shows and searches the contract number", async ({ page }) => {
  const marker = `GC-${unique()}`;
  await seedCooperative(page, `${marker}-a`, { endDate: null, contractNumber: "V-111" });
  await seedCooperative(page, `${marker}-b`, { endDate: null, contractNumber: "V-222" });

  await page.goto("/cooperative-graves");
  await searchColumn(page, "Grabnummer", marker);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("columnheader", { name: "Vertragsnummer" })).toBeVisible();
  await expect(rows.filter({ hasText: `${marker}-a` })).toContainText("V-111");
  await expect(rows.filter({ hasText: `${marker}-b` })).toContainText("V-222");

  await searchColumn(page, "Vertragsnummer", "222");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${marker}-b`);
});

test("a new cooperative grave starts with the box ticked", async ({ page }) => {
  const marker = `GN-${unique()}`;
  const cemetery = await ensureCemetery(page);
  expect(cemetery).toBeGreaterThan(0);
  await page.goto("/cooperative-graves");
  await page.getByRole("button", { name: "Neues Genossenschaftsgrab" }).click();
  await waitForOverlayOpen(page);
  const editor = drawer(page);
  await expect(editor.getByRole("checkbox", { name: "Genossenschaftsgrab" })).toBeChecked();

  await editor.getByLabel("Grabnummer").fill(marker);
  await editor.getByLabel("Feld-Nr.").fill("27");
  await editor.getByLabel("Grabstätte").fill(`Schineller Bäcke ${marker}`);
  await pickOption(page, page.locator("#graveCemetery"), "Bergfriedhof", {
    filter: "Bergfriedhof",
  });
  await pickOption(page, page.locator("#gravePosition"), "Doppelgrab außen");
  await fillDate(page, editor.getByLabel("Beginn"), "01/2026");
  await editor.getByLabel("Vertragsnummer").fill("V-1");
  await saveEditor(editor);
  // it opens on its page, among the cooperative graves; the list has its row
  await expect(page).toHaveURL(/\/cooperative-graves\/\d+$/);
  await page.goto("/cooperative-graves");

  await searchColumn(page, "Grabnummer", marker);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText(marker);
});

test("a row opens the grave's detail page", async ({ page }) => {
  const marker = `GD-${unique()}`;
  await seedCooperative(page, marker, { endDate: null });
  await page.goto("/cooperative-graves");
  await searchColumn(page, "Grabnummer", marker);
  await page.locator("tbody tr").getByRole("link", { name: marker }).click();
  await expect(page.getByRole("heading", { level: 1, name: marker })).toBeVisible();
  await expect(page).toHaveURL(/\/cooperative-graves\/\d+$/);

  // the page stays in the section it was opened from, as a grave opened from
  // the grave overview stays under "Gräber"
  const nav = page.getByRole("navigation", { name: "Navigation" });
  await expect(
    nav.getByRole("link", { name: "Genossenschaftsgräber", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Gräber", exact: true })).not.toHaveAttribute(
    "aria-current",
    "page",
  );

  await page
    .getByRole("navigation", { name: "Seitenpfad" })
    .getByRole("link", { name: "Genossenschaftsgräber" })
    .click();
  await expect(page).toHaveURL(/\/cooperative-graves(\?.*)?$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Genossenschaftsgräber" }),
  ).toBeVisible();
});

// The test server sits behind a proxy that splits a query at a semicolon as
// well as at "&": a nested "$expand=...;$orderby=..." reached the API cut in
// two, the API refused it, and the list stayed empty although the graves were
// there. So the list asks without one, and keeps a grave's recipients in the
// order they were linked by itself.
test("the list asks without a semicolon and keeps the recipients in link order", async ({
  page,
}) => {
  const marker = `GS-${unique()}`;
  const ts = unique();
  // linked in reverse alphabetical order, so a sort by name would show
  const zeta = await createRow(page, "/odata/Recipients", {
    Name: `Zeta ${ts}`,
    Address: "Weg 1\n12345 Ort",
  });
  const alpha = await createRow(page, "/odata/Recipients", {
    Name: `Alpha ${ts}`,
    Address: "Weg 2\n12345 Ort",
  });
  await seedCooperative(page, marker, { endDate: null, recipientIds: [zeta.Id, alpha.Id] });

  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/odata/Graves")) requests.push(decodeURIComponent(request.url()));
  });
  await page.goto("/cooperative-graves");
  await searchColumn(page, "Grabnummer", marker);
  const row = page.locator("tbody tr").filter({ hasText: marker });
  await expect(row).toHaveCount(1);

  expect(requests.length).toBeGreaterThan(0);
  for (const url of requests) expect(url, url).not.toContain(";");

  const popover = await openPopover(page, row.getByRole("button", { name: "2 Empfänger" }));
  await expect(popover.getByRole("listitem")).toHaveText([`Zeta ${ts}`, `Alpha ${ts}`]);
});

test("a cooperative grave can be deleted from the list", async ({ page }) => {
  const marker = `GD-${unique()}`;
  await seedCooperative(page, marker, { startDate: "2044-01", endDate: null });

  await page.goto("/cooperative-graves");
  await searchColumn(page, "Grabnummer", marker);
  const row = page.locator("tbody tr").filter({ hasText: marker });
  await expect(row).toHaveCount(1);

  // under the generation lock: the server refuses a delete while a run is going
  await withGenerationLock(async () => {
    await row.getByRole("button", { name: `Grab löschen: ${marker}` }).click();
    await confirmation(page).getByRole("button", { name: "Ja" }).click();
    await expect(page.locator("tbody")).not.toContainText(marker);
  });
});
