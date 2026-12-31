import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

async function checkWrap(page, first, last) {
  await first.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
}

async function checkStudio(page, width) {
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(nav).toBeVisible({ timeout: 30_000 });
  await expect(nav.getByRole('button', { name: '3D Studio' })).toHaveAttribute('aria-current', 'page');

  const main = page.getByRole('main');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  assert.ok((await skip.boundingBox()).width > 1, 'the skip link must be visible on keyboard focus');
  await page.keyboard.press('Enter');
  await expect(main).toBeFocused();
  await page.keyboard.press('Tab');
  const firstControl = main.getByRole('button', { name: width < 1024 ? 'Body' : 'ft / kg', exact: true });
  await expect(firstControl).toBeFocused();

  const preview = main.getByRole('region', { name: '3D fitting preview' });
  const camera = preview.getByRole('group', { name: 'Camera and fit controls' });
  const front = camera.getByRole('button', { name: 'Front', exact: true });
  const side = camera.getByRole('button', { name: 'Side', exact: true });
  await front.focus();
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(side).toBeFocused();
  await page.keyboard.press('Space');
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  await expect(front).toHaveAttribute('aria-pressed', 'false');
  const baseForm = camera.getByRole('button', { name: 'Base Form', exact: true });
  await baseForm.press('Space');
  await expect(baseForm).toHaveAttribute('aria-pressed', 'true');
  await baseForm.press('Space');

  if (width >= 1024) return;

  const bodyTrigger = main.getByRole('button', { name: 'Body', exact: true });
  await bodyTrigger.press('Enter');
  const body = page.getByRole('dialog', { name: 'Body Profile' });
  const bodyClose = body.getByRole('button', { name: 'Close drawer' });
  await expect(bodyClose).toBeFocused();
  const resetMesh = body.getByRole('button', { name: 'Reset 3D base mesh', exact: true });
  const lastBodyControl = body.locator('input[type="file"]').or(resetMesh).last();
  await checkWrap(page, body.getByRole('button', { name: 'ft / kg', exact: true }), lastBodyControl);
  const height = body.getByRole('slider', { name: 'Height', exact: true });
  await expect(height).toHaveAttribute('aria-valuetext', /feet .* inches/);
  const originalHeight = Number(await height.inputValue());
  await height.press('ArrowRight');
  await expect(height).toHaveValue(String(originalHeight + 1));
  await page.keyboard.press('Escape');
  await expect(body).toBeHidden();
  await expect(bodyTrigger).toBeFocused();

  const outfitTrigger = main.getByRole('button', { name: 'Outfit & Buy', exact: true });
  await outfitTrigger.press('Space');
  const outfit = page.getByRole('dialog', { name: 'Outfit and Buy' });
  await expect(outfit.getByRole('button', { name: 'Close drawer' })).toBeFocused();
  await checkWrap(page, outfit.getByRole('button', { name: 'Top+Bottom' }), outfit.getByRole('button', { name: 'Swap Pieces' }));
  const save = outfit.getByRole('button', { name: 'Save Look' });
  await save.press('Enter');
  const remove = outfit.getByRole('button', { name: /Delete saved look/ });
  await remove.press('Enter');
  await expect(remove).toBeHidden();
  await expect(save).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(outfit).toBeHidden();
  await expect(outfitTrigger).toBeFocused();
}

async function checkPartner(page) {
  const trigger = page.getByRole('button', { name: 'Partner Console' });
  const dialog = page.getByRole('dialog', { name: 'Affiliate & Partner Console' });
  const close = dialog.getByRole('button', { name: 'Close Partner Console' });
  const tabs = dialog.getByRole('tablist', { name: 'Partner Console sections' });
  const earnings = tabs.getByRole('tab', { name: 'Clicks & Commission Est.' });
  const settings = tabs.getByRole('tab', { name: 'Affiliate IDs & Deep-Links' });
  const clear = dialog.getByRole('button', { name: 'Clear affiliate click log' });
  const commission = dialog.getByRole('checkbox', { name: 'Show commission estimates on product cards', exact: true });

  await trigger.press('Enter');
  await expect(close).toBeFocused();
  await checkWrap(page, close, clear);
  await page.keyboard.press('Tab');
  await expect(earnings).toBeFocused();
  await expect(earnings).toHaveAttribute('aria-selected', 'true');
  await expect(settings).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('ArrowRight');
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute('aria-selected', 'true');
  await expect(earnings).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(earnings).toBeFocused();
  await page.keyboard.press('End');
  await expect(settings).toBeFocused();
  await page.keyboard.press('Home');
  await expect(earnings).toBeFocused();
  await expect(commission).toHaveAccessibleDescription(/catalog margins/);
  await clear.press('Enter');
  await expect(clear).toBeHidden();
  await expect(commission).toBeFocused();
  await checkWrap(page, close, commission);

  await earnings.press('End');
  const panel = dialog.getByRole('tabpanel', { name: 'Affiliate IDs & Deep-Links' });
  await expect(settings).toHaveAttribute('aria-controls', await panel.getAttribute('id'));
  await expect(panel).toBeVisible();
  await expect(dialog.getByRole('tabpanel', { name: 'Clicks & Commission Est.' })).toBeHidden();
  const amazonTag = panel.getByRole('textbox', { name: 'Amazon Associates Tag' });
  await page.keyboard.press('Tab');
  await expect(panel).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(amazonTag).toBeFocused();
  await expect(panel.getByRole('textbox', { name: 'Generic Fallback Template (other stores)' })).toHaveAccessibleDescription(/placeholder for the destination URL/);
  await expect(panel.getByRole('checkbox', { name: 'Prefer Mobile App Deep-Link Hints', exact: true })).toHaveAccessibleDescription(/Preserves attribution/);
  await checkWrap(page, close, panel.getByRole('button', { name: 'Save Tracking IDs' }));

  const savedTag = await amazonTag.inputValue();
  await amazonTag.fill('discarded-test-21');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(close).toBeFocused();
  await earnings.press('End');
  await expect(amazonTag).toHaveValue(savedTag);
  await amazonTag.fill('keyboard-test-21');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await earnings.press('End');
  await expect(amazonTag).toHaveValue('keyboard-test-21');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
try {
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 360, height: 640 }]) {
      const page = await browser.newPage({ viewport });
      try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await checkStudio(page, viewport.width);
        await checkPartner(page);
        assert.deepEqual(errors, []);
        console.log(`PASS ${viewport.width} × ${viewport.height}: keyboard navigation, labels, dialog focus, and Escape`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
