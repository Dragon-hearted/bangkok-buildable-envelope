import { expect, type Page } from '@playwright/test';

/** The tool's address. The landing page is at '/'. */
export const TOOL = '/app/';

export type SectionId = 'more' | 'road' | 'design-A' | 'design-B' | 'rules' | 'view';
export const SECTIONS: SectionId[] = ['more', 'road', 'design-A', 'design-B', 'rules', 'view'];

/**
 * Open or close a section (its button is data-testid="open-<id>"). On a phone the button may sit in the folded sheet,
 * or be hidden while the sheet is open (View): the sheet is folded or unfolded first.
 * Does nothing when the page has no section button at all: the UI before slice 1 shows everything.
 * slice 5 removes the no-op.
 */
async function setSection(page: Page, id: SectionId, open: boolean): Promise<void> {
  if ((await page.locator('[data-testid^="open-"]').count()) === 0) return;
  const button = page.getByTestId(`open-${id}`);
  await expect(button).toBeAttached();
  if ((await button.getAttribute('aria-expanded')) === String(open)) {
    // Open already, but out of sight in a folded sheet: unfold it, so that what is in the section can be used.
    if (!open || (await button.isVisible())) return;
    await flipSheet(page);
    return;
  }
  if (!(await button.isVisible())) await flipSheet(page);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', String(open));
}

async function flipSheet(page: Page): Promise<void> {
  const sheet = page.getByTestId('sheet-toggle');
  if (await sheet.isVisible()) await sheet.click();
}

/** Open a closed section. Harmless when it is open already. */
export const openSection = (page: Page, id: SectionId) => setSection(page, id, true);

/** Close an open section. Harmless when it is closed already. */
export const closeSection = (page: Page, id: SectionId) => setSection(page, id, false);

/** Click a demo button: in step 1 while there is no plot, under "More" once there is one. */
export async function clickDemo(page: Page, id: 'sukhumvit' | 'soi' | 'corner'): Promise<void> {
  const demo = page.getByTestId(`demo-${id}`);
  if (!(await demo.isVisible())) await openSection(page, 'more');
  await demo.click();
}
