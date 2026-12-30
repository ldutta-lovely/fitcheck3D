import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const output = 'reports/browser-audit/weight-matrix';

await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  headless: true,
});

const results = [];
const errors = [];
const warnings = [];
const calibrations = [];
const pending = new Set();

try {
  const page = await browser.newPage({
    viewport: {
      width: 1440,
      height: 900,
    },
    deviceScaleFactor: 1,
  });

  page.setDefaultTimeout(60000);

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

    if (message.text().startsWith('V8 calibration')) {
      const task = (async () => {
        const args = await Promise.all(
          message.args().map(arg =>
            arg.jsonValue().catch(() => null)
          )
        );

        if (args[1]) {
          calibrations.push(args[1]);
        }
      })();

      pending.add(task);

      task.finally(() => pending.delete(task));
    }
  });

  async function settle() {
    await page.waitForTimeout(1800);
    await Promise.all([...pending]);
  }

  async function setRange(label, value) {
    const locator = page.locator(
      `input[type="range"][aria-label="${label}"]:visible`
    );

    assert.equal(await locator.count(), 1);

    await locator.fill(String(value));

    assert.equal(
      Number(await locator.inputValue()),
      value
    );
  }

  async function waitForCalibration(start) {
    const deadline = Date.now() + 60000;

    while (Date.now() < deadline) {
      await Promise.all([...pending]);

      if (calibrations.length > start) {
        await settle();
        return calibrations.at(-1);
      }

      await page.waitForTimeout(250);
    }

    throw new Error('Calibration event timed out');
  }

  await page.goto('http://localhost:5174/', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  await page.locator('canvas').first().waitFor({
    state: 'visible',
  });

  await waitForCalibration(0);

  const matrix = [
    {
      gender: 'female',
      button: 'Women',
      height: 155,
      weights: [35, 45, 80, 100, 150],
    },
    {
      gender: 'male',
      button: 'Men',
      height: 175,
      weights: [35, 60, 80, 100, 150],
    },
  ];

  for (const model of matrix) {
    await page.getByRole('button', {
      name: model.button,
      exact: true,
    }).click();

    await settle();

    await page.getByRole('button', {
      name: /^Athletic/,
    }).click();

    await settle();

    await setRange(
      'Height in centimeters',
      model.height
    );

    await settle();

    for (const weight of model.weights) {
      const id =
        `${model.gender}-${model.height}-${weight}`;

      const start = calibrations.length;
      const started = performance.now();

      await setRange(
        'Weight in kilograms',
        weight
      );

      const calibration =
        await waitForCalibration(start);

      const settledMs = Number(
        (performance.now() - started).toFixed(2)
      );

      const screenshots = [];

      for (const view of ['Front', 'Side', 'Back']) {
        await page.getByRole('button', {
          name: view,
          exact: true,
        }).click();

        await settle();

        const path =
          `${output}/${id}-${view.toLowerCase()}.png`;

        await page.locator('canvas').first()
          .screenshot({ path });

        screenshots.push(path);
      }

      const result = {
        id,
        gender: model.gender,
        heightCm: model.height,
        weightKg: weight,
        calibration,
        settledMs,
        screenshots,
      };

      results.push(result);

      await writeFile(
        `${output}/results.json`,
        JSON.stringify({
          results,
          errors,
          warnings,
        }, null, 2)
      );

      console.log(JSON.stringify({
        id,
        status: calibration.status,
        iterations: calibration.iterations,
        durationMs: calibration.durationMs,
        finalError: calibration.finalError,
        screenshots: screenshots.length,
      }));
    }
  }

  await Promise.all([...pending]);

  assert.equal(results.length, 10);

  assert.equal(
    results.flatMap(r => r.screenshots).length,
    30
  );

  const durations = results
    .map(r => r.calibration.durationMs)
    .sort((a, b) => a - b);

  const summary = {
    configurations: results.length,
    screenshots: 30,
    converged: results.filter(
      r => r.calibration.status === 'converged'
    ).length,
    meanCalibrationMs: Number(
      (durations.reduce((a, b) => a + b, 0)
        / durations.length).toFixed(2)
    ),
    maximumCalibrationMs: Math.max(...durations),
    p95CalibrationMs:
      durations[Math.ceil(durations.length * 0.95) - 1],
    browserErrors: errors.length,
    browserWarnings: warnings.length,
  };

  await writeFile(
    `${output}/summary.json`,
    JSON.stringify(summary, null, 2)
  );

  console.log('\n===== WEIGHT MATRIX SUMMARY =====');
  console.log(JSON.stringify(summary, null, 2));

  assert.equal(errors.length, 0);

  console.log('PASS: Automated weight matrix completed');
} finally {
  await writeFile(
    `${output}/results.json`,
    JSON.stringify({
      results,
      errors,
      warnings,
    }, null, 2)
  );

  await browser.close();
}
