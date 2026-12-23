import { expect, type Page } from '@playwright/test';

/** The tool's address. The landing page is at '/'. */
export const TOOL = '/app/';

export type SectionId = 'more' | 'road' | 'design-A' | 'design-B' | 'rules' | 'view';

/**
 * Open a closed section of the panel (its button is data-testid="open-<id>"). Harmless when it is open already.
 * Does nothing when the button does not exist: the UI before slice 1 has none, and shows everything.
 * slice 5 removes the no-op.
 */
export async function openSection(page: Page, id: SectionId): Promise<void> {
  const button = page.getByTestId(`open-${id}`);
  if ((await button.count()) === 0) return;
  if ((await button.getAttribute('aria-expanded')) === 'true') return;
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}
