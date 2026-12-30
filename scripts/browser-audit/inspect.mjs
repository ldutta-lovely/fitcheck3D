import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

const browser = await chromium.launch({
  headless: true,
});

try {
  const page = await browser.newPage({
    viewport: {
      width: 1440,
      height: 900,
    },
    deviceScaleFactor: 1,
  });

  const errors = [];
  const warnings = [];
  const diagnostics = [];

  page.on('pageerror', error => {
    errors.push(error.message);
  });

  page.on('console', message => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }

    if (message.type() === 'warning') {
      warnings.push(message.text());
    }

    if (
      /calibration|circumference|geometric report/i
        .test(message.text())
    ) {
      diagnostics.push(message.text());
    }
  });

  await page.goto('http://localhost:5174/', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  await page.locator('canvas').first().waitFor({
    state: 'visible',
    timeout: 60000,
  });

  await page.waitForTimeout(8000);

  const controls = await page.evaluate(() => {
    return Array.from(
      document.querySelectorAll(
        'button, input, select'
      )
    )
      .filter(element =>
        element.getBoundingClientRect().width > 0 &&
        element.getBoundingClientRect().height > 0
      )
      .map(element => ({
        tag: element.tagName.toLowerCase(),
        type: element.type || null,
        text: element.textContent.trim(),
        label: element.getAttribute('aria-label'),
        title: element.getAttribute('title'),
        value: element.value || null,
        min: element.min || null,
        max: element.max || null,
        pressed: element.getAttribute('aria-pressed'),
      }));
  });

  const report = {
    title: await page.title(),
    url: page.url(),
    canvasCount: await page.locator('canvas').count(),
    controls,
    errors,
    warnings,
    diagnostics,
  };

  await page.screenshot({
    path: 'reports/browser-audit/initial-render.png',
  });

  await writeFile(
    'reports/browser-audit/inspection.json',
    JSON.stringify(report, null, 2)
  );

  console.log(JSON.stringify(report, null, 2));

  console.log('PASS: Browser inspection completed');
} finally {
  await browser.close();
}
