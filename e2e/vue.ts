import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Helpers that drive the frontend's PrimeVue controls the way a user finishes
 * with them, rather than as fast as Playwright can.
 *
 * PrimeVue's Dialog moves focus to its `autofocus` field in `onAfterEnter`,
 * once its opening transition has finished — about 150ms after it appears. A
 * spec that starts typing straight away is still typing when that focus change
 * lands, and a Select it has opened in the meantime closes underneath it. Vue's
 * <Transition> marks an element that is still entering with `<name>-enter-active`
 * and removes the class in the same tick it calls `onAfterEnter`, so waiting for
 * the class to go puts the focus change before the first interaction.
 */
export async function waitForOverlayOpen(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const open = [...document.querySelectorAll(".p-dialog, .p-drawer")];
    return (
      open.length > 0 &&
      open.every(
        (element) =>
          !element.classList.contains("p-dialog-enter-active") &&
          !element.classList.contains("p-drawer-enter-active"),
      )
    );
  });
}

/** The modal dialog with this title: the item, recipient and generate dialogs
 *  and the message box. Named by its header, since a drawer and a dialog on top
 *  of it are both dialogs at once. */
export function dialog(page: Page, title: string | RegExp): Locator {
  return page.getByRole("dialog", { name: title });
}

/** The yes/no question asked before a step that discards something. */
export function confirmation(page: Page): Locator {
  return page.getByRole("alertdialog", { name: "Bitte bestätigen" });
}

/** The side drawer the invoice, grave and grave-invoice editors open in. Its
 *  header is not wired to it as a name, so it is found by its class. */
export function drawer(page: Page): Locator {
  return page.locator(".p-drawer");
}

/** Leaves an editor with something typed in it through Cancel, which asks
 *  before it discards, and says yes. */
export async function discardEditor(page: Page): Promise<void> {
  await drawer(page).getByRole("button", { name: "Abbrechen" }).click();
  await confirmation(page).getByRole("button", { name: "Ja" }).click();
  await expect(drawer(page)).toHaveCount(0);
}

/**
 * A row's action button, by what it does. Every row carries the same buttons,
 * so each one's accessible name also says which row it acts on ("Details:
 * 2026-0042") — this matches the action whichever row it belongs to.
 */
export function rowAction(name: string): RegExp {
  return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(: |$)`);
}

/** The toasts: a failed call or a failed client check shows one, and so does
 *  a saved setting. */
export function toasts(page: Page): Locator {
  return page.locator(".p-toast-message");
}

/**
 * Picks one option from a PrimeVue Select, and does not return until the pick
 * has landed.
 *
 * It is not finished when the click returns: the overlay
 * hides on a zero timeout and only then hands focus back to the field. A spec
 * that opens the next Select before that has its overlay closed again by the
 * pending focus change. So this waits for the overlay to have finished
 * entering before it types or clicks, and for it to be gone and the field to
 * show the pick before returning.
 *
 * The option list can also change under the pick. The item and recipient
 * pickers reload their lists whenever an editor opens, and on a slow machine
 * the answer arrives while the overlay is already open: it replaces the option
 * about to be clicked, and the overlay that realigns to the new list can close
 * on the scroll that brings the option within reach. Rather than guessing when
 * the list has settled, a pick that did not land is simply made again.
 *
 * `filter` types into the overlay's own filter field first, for the Selects
 * that have one (items and recipients). Options are named by their label.
 */
export async function pickOption(
  page: Page,
  select: Locator,
  option: string,
  { filter, shows = option }: { filter?: string; shows?: string } = {},
): Promise<void> {
  const overlay = page.locator(".p-select-overlay");
  // a Select ignores clicks while it shows its loading icon
  const loading = select
    .locator("xpath=ancestor-or-self::*[contains(concat(' ', @class, ' '), ' p-select ')][1]")
    .locator(".p-select-loading-icon");
  const step = { timeout: 3000 };

  await expect(async () => {
    if (!(await overlay.isVisible())) {
      await expect(loading).toHaveCount(0, step);
      await select.click(step);
    }
    await expect(overlay).toBeVisible(step);
    await expect(overlay).not.toHaveClass(/p-connected-overlay-enter-active/, step);
    if (filter !== undefined) {
      await overlay.locator("input.p-select-filter").fill(filter, step);
    }
    await overlay.getByRole("option", { name: option, exact: true }).click(step);

    await expect(overlay).toHaveCount(0, step);
    await expect(select).toContainText(shows, step);
  }).toPass({ timeout: 30_000 });
}

/** Picks an item in one line of a line editor, by its number. */
export async function pickItem(page: Page, line: number, itemNumber: string): Promise<void> {
  await pickOption(page, page.getByRole("combobox", { name: `Nummer ${line}` }), itemNumber, {
    filter: itemNumber,
  });
}

/** Picks a recipient in the picker with this input id, by name. */
export async function pickRecipient(page: Page, inputId: string, name: string): Promise<void> {
  await pickOption(page, page.locator(`#${inputId}`), name, { filter: name });
}

/**
 * Searches a list and waits for the answer, not just for the request.
 *
 * The lists debounce their search field by 300ms and keep the previous rows on
 * screen until the new ones arrive, so a row count taken straight after typing
 * is satisfied by the stale rows.
 */
export async function search(
  page: Page,
  field: Locator,
  term: string,
  answer: (url: string) => boolean,
): Promise<void> {
  // a query option's value spells its spaces as "+"
  const answered = page.waitForResponse((response) => {
    const url = response.url().replace(/\+/g, " ");
    try {
      return answer(decodeURIComponent(url));
    } catch {
      // a malformed escape belongs to some other request
      return false;
    }
  });
  await field.fill(term);
  await answered;
}

/**
 * Searches the grave page through its one field, "Gräber durchsuchen". A term
 * with a word in it switches the page to the search over every grave, so this
 * waits for that answer; a term without one -- empty, or only the punctuation
 * the search drops -- asks the server nothing, and is only typed.
 */
export async function searchGraves(page: Page, term: string): Promise<void> {
  const field = page.getByRole("textbox", { name: "Gräber durchsuchen" });
  // the page's own test for a word (searchMode in GravesPage.vue)
  if (!/\S/.test(term.replace(/[-.,;:()]/g, ""))) {
    await field.fill(term);
    return;
  }
  // the page sends the term trimmed; the "&" keeps "X" from matching "X-00"
  await search(page, field, term, (url) => url.includes(`/odata/GraveSearch?term=${term.trim()}&`));
}

/**
 * Searches one column of a list through its filter row cell (or, on a phone,
 * the filter sheet's field), named "{header} durchsuchen". Given `answer`, it
 * waits for the response to the search like `search` does; without it the
 * caller waits for what the search leaves on screen.
 */
export async function searchColumn(
  page: Page,
  header: string,
  term: string,
  answer?: (url: string) => boolean,
): Promise<void> {
  const field = page.getByRole("textbox", { name: `${header} durchsuchen` });
  if (answer === undefined) {
    await field.fill(term);
  } else {
    await search(page, field, term, answer);
  }
}

/** Picks an option of a column's filter select, named "{header} filtern". */
export async function filterColumn(page: Page, header: string, option: string): Promise<void> {
  await pickOption(page, page.getByRole("combobox", { name: `${header} filtern` }), option);
}

/**
 * Opens a PrimeVue Popover with the button that toggles it (and says so in
 * `aria-expanded`), and answers the popover once it has finished opening.
 *
 * A Popover closes when anything around its button scrolls, and the click
 * itself may scroll: a table wider than its card is scrolled sideways to bring
 * the button into view, and that scroll event can land after the popover has
 * opened. So it clicks again until the popover stays open.
 */
export async function openPopover(page: Page, button: Locator): Promise<Locator> {
  const popover = page.locator(".p-popover");
  const step = { timeout: 3000 };
  await expect(async () => {
    if ((await button.getAttribute("aria-expanded")) !== "true") {
      await button.click(step);
    }
    await expect(popover).toBeVisible(step);
    await expect(popover).not.toHaveClass(/p-popover-enter-active/, step);
    await expect(button).toHaveAttribute("aria-expanded", "true", step);
  }).toPass({ timeout: 30_000 });
  return popover;
}

/**
 * Saves the editor in a drawer and waits for it to close. Saving an invoice
 * renders its documents behind the blocking overlay before the drawer closes,
 * which on a slow machine takes longer than an assertion's default wait.
 */
export async function saveEditor(editor: Locator): Promise<void> {
  await editor.getByRole("button", { name: "Speichern" }).click();
  await expect(editor).toHaveCount(0, { timeout: 30_000 });
}

/**
 * Types into a PrimeVue InputNumber. The field formats and hands its value on
 * when it loses focus, not while it is typed into — a total that depends on it
 * only follows once the field is left — so this leaves it, as a user moving on
 * to the next field does.
 */
export async function fillNumber(field: Locator, value: string): Promise<void> {
  await field.fill(value);
  await field.blur();
}

/**
 * Types a date into a DatePicker. The field takes the typed text as it goes,
 * but the calendar it opens stays over the fields beneath it until something
 * closes it; Escape does, without touching the value -- once the calendar is
 * open. Pressed before, the Escape is the editor's, which closes (or, with
 * something typed, asks to discard) the whole editor instead. The calendar
 * opens on focus, which a field that already has it does not get again, and
 * on a click, which it does: so the field is clicked first.
 */
export async function fillDate(page: Page, field: Locator, date: string): Promise<void> {
  await field.click();
  await expect(page.locator(".p-datepicker-panel")).toBeVisible();
  await field.fill(date);
  await field.press("Escape");
  await expect(page.locator(".p-datepicker-panel")).toHaveCount(0);
  await expect(field).toHaveValue(date);
}

/**
 * Types a year into a year-view DatePicker, closing its calendar like
 * `fillDate` does.
 */
export async function fillYear(page: Page, field: Locator, year: string): Promise<void> {
  await field.click();
  await expect(page.locator(".p-datepicker-panel")).toBeVisible();
  await field.fill(year);
  await field.press("Escape");
  await expect(page.locator(".p-datepicker-panel")).toHaveCount(0);
  await expect(field).toHaveValue(year);
}
