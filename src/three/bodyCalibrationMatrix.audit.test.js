import { calibrateAvatar } from './bodyCalibration';
// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import * as THREE from 'three';

import {
  loadAuditGlb,
} from '../../scripts/lib/loadAuditGlb.js';

import {
  cloneGlbScene,
  applyMorphTargets,
  normalizeGlbAvatar,
} from './glbAvatar';

import {
  collectV3Avatar,
  validateV3Avatar,
} from './garmentBinding';

import {
  applyBodyVisibility,
} from './bodyVisibility';

import {
  measureAvatarCircumferences,
} from './bodyCircumference';

import {
  computeBodyMetrics,
} from '../utils/bodyMath';

const REGIONS = ['chest', 'waist', 'hip'];

const REPORT_DIR = resolve(
  'reports/body-calibration/matrix'
);

const round = (value) =>
  Number(value.toFixed(2));

function createProfile(
  gender,
  heightCm,
  weightKg,
  extra = {}
) {
  return {
    gender,
    heightCm,
    weightKg,
    shape: 'athletic',
    customMeasurements: null,
    ...extra,
  };
}

function createMatrix() {
  const matrix = [];

  const groups = [
    {
      gender: 'female',
      height: 155,
      weights: [35, 45, 80, 100, 150],
    },
    {
      gender: 'male',
      height: 175,
      weights: [35, 60, 80, 100, 150],
    },
  ];

  for (const group of groups) {
    for (const weight of group.weights) {
      matrix.push(createProfile(
        group.gender,
        group.height,
        weight,
        {
          id: `${group.gender}-weight-${weight}`,
          category: 'weight-progression',
        }
      ));
    }
  }

  const heightCases = [
    ['female', 173, 54],
    ['female', 173, 100],
    ['female', 173, 150],
    ['male', 185, 70],
    ['male', 185, 110],
    ['male', 185, 150],
  ];

  for (const [gender, height, weight] of heightCases) {
    matrix.push(createProfile(
      gender,
      height,
      weight,
      {
        id: `${gender}-${height}-${weight}`,
        category: 'additional-height',
      }
    ));
  }

  const customCases = [
    {
      gender: 'female',
      height: 155,
      baseline: {
        chest: 103,
        waist: 87,
        hip: 109,
      },
      expansion: {
        chest: 120,
        waist: 105,
        hip: 130,
      },
      reduction: {
        chest: 85,
        waist: 70,
        hip: 90,
      },
    },
    {
      gender: 'male',
      height: 175,
      baseline: {
        chest: 109,
        waist: 80,
        hip: 98,
      },
      expansion: {
        chest: 130,
        waist: 100,
        hip: 120,
      },
      reduction: {
        chest: 90,
        waist: 65,
        hip: 80,
      },
    },
  ];

  for (const config of customCases) {
    for (const direction of [
      'expansion',
      'reduction',
    ]) {
      for (const region of [
        ...REGIONS,
        'combined',
      ]) {
        const overrides = {
          ...config.baseline,
        };

        if (region === 'combined') {
          Object.assign(
            overrides,
            config[direction]
          );
        } else {
          overrides[region] =
            config[direction][region];
        }

        matrix.push(createProfile(
          config.gender,
          config.height,
          80,
          {
            id: `${config.gender}-${direction}-${region}`,
            category: `custom-${direction}`,
            targetRegion: region,
            customMeasurements: overrides,
          }
        ));
      }
    }
  }

  for (const [gender, height] of [
    ['female', 155],
    ['male', 175],
  ]) {
    matrix.push(createProfile(
      gender,
      height,
      80,
      {
        id: `${gender}-unmasked`,
        category: 'visibility-independence',
        maskEnabled: false,
      }
    ));

    matrix.push(createProfile(
      gender,
      height,
      80,
      {
        id: `${gender}-transformed`,
        category: 'transform-independence',
        transformed: true,
      }
    ));
  }

  return matrix;
}

async function measureProfile(gltf, profile) {
  const root = cloneGlbScene(gltf);

  try {
    if (!validateV3Avatar(root)) {
      throw new Error(
        `Invalid V3 avatar: ${profile.id}`
      );
    }

    const metrics = computeBodyMetrics(profile);

    const morphs = applyMorphTargets(
      root,
      metrics
    );

    const avatar = collectV3Avatar(root);

    if (!avatar || morphs.length !== 7) {
      throw new Error(
        `Incomplete morph pipeline: ${profile.id}`
      );
    }

    applyBodyVisibility(
      avatar.body,
      profile.maskEnabled !== false
    );

    const wrapper = normalizeGlbAvatar(
      root,
      metrics.heightCm
    );

    if (profile.transformed) {
      const parent = new THREE.Group();

      parent.position.set(2, 1, -3);
      parent.rotation.set(0.2, 0.6, 0.1);
      parent.scale.set(1.2, 0.9, 1.1);

      parent.add(wrapper);

      wrapper.position.set(0.31, 0.2, -0.4);
      wrapper.rotation.y = 0.35;
      wrapper.scale.set(0.9, 1.004, 1.1);

      parent.updateMatrixWorld(true);
    }

    const calibration = calibrateAvatar(
      wrapper,
      avatar,
      metrics.measurementsCm
    );

    expect(calibration.status)
      .not.toBe('unavailable');

    expect(
      calibration.finalError.meanAbsoluteError
    ).toBeLessThanOrEqual(
      calibration.initialError.meanAbsoluteError
    );

    const report = measureAvatarCircumferences(
      wrapper,
      avatar.body
    );

    if (!report) {
      throw new Error(
        `Missing report: ${profile.id}`
      );
    }

    const measurements = {};

    for (const region of REGIONS) {
      const estimated =
        metrics.measurementsCm[region];

      const section =
        report.measurements[region];

      const geometric =
        section.circumferenceCm;

      const available =
        section.status === 'measured' &&
        Number.isFinite(geometric);

      const difference = available
        ? round(geometric - estimated)
        : null;

      measurements[region] = {
        estimated,
        geometric,
        difference,
        absoluteDifference: available
          ? round(Math.abs(difference))
          : null,
        percentageDifference: available
          ? round(difference / estimated * 100)
          : null,
        status: section.status,
        contourCount: section.contourCount,
        rejectedComponents:
          section.rejectedComponents,
      };
    }

    return {
      ...profile,
      bmi: metrics.bmi,
      measuredHeightCm: report.heightCm,
      measurements,
    };
  } finally {
    root.traverse((object) => {
      if (object.isMesh) {
        object.geometry.dispose();
      }
    });
  }
}

function analyseResults(results) {
  const rows = results.flatMap((result) =>
    REGIONS.map((region) => ({
      id: result.id,
      category: result.category,
      gender: result.gender,
      heightCm: result.heightCm,
      weightKg: result.weightKg,
      region,
      ...result.measurements[region],
    }))
  );

  const valid = rows.filter(
    (row) =>
      row.status === 'measured' &&
      Number.isFinite(row.geometric) &&
      row.rejectedComponents === 0
  );

  const customResponses = [];

  for (const result of results.filter(
    (item) => item.category.startsWith('custom-')
  )) {
    const baseline = results.find(
      (item) =>
        item.id === `${result.gender}-weight-80`
    );

    const changes = {};

    for (const region of REGIONS) {
      const current =
        result.measurements[region];

      const original =
        baseline.measurements[region];

      const targetChange =
        current.estimated - original.estimated;

      const geometricChange =
        Number.isFinite(current.geometric) &&
        Number.isFinite(original.geometric)
          ? round(
              current.geometric -
              original.geometric
            )
          : null;

      changes[region] = {
        targetChange,
        geometricChange,
        responseRatio:
          targetChange !== 0 &&
          geometricChange !== null
            ? round(geometricChange / targetChange)
            : null,
        directionCorrect:
          targetChange === 0
            ? null
            : geometricChange !== null &&
              Math.sign(geometricChange) ===
              Math.sign(targetChange),
      };
    }

    customResponses.push({
      id: result.id,
      targetRegion: result.targetRegion,
      changes,
    });
  }

  const independence = [];

  for (const result of results.filter(
    (item) =>
      item.category.endsWith('independence')
  )) {
    const baseline = results.find(
      (item) =>
        item.id === `${result.gender}-weight-80`
    );

    const differences = {};

    for (const region of REGIONS) {
      const current =
        result.measurements[region].geometric;

      const original =
        baseline.measurements[region].geometric;

      differences[region] =
        Number.isFinite(current) &&
        Number.isFinite(original)
          ? round(Math.abs(current - original))
          : null;
    }

    independence.push({
      id: result.id,
      differences,
      pass: Object.values(differences).every(
        (value) =>
          value !== null && value <= 0.2
      ),
    });
  }

  return {
    configurationCount: results.length,
    measurementCount: rows.length,
    validMeasurementCount: valid.length,
    unavailableMeasurementCount:
      rows.length - valid.length,
    meanAbsoluteDifference: valid.length
      ? round(
          valid.reduce(
            (sum, row) =>
              sum + row.absoluteDifference,
            0
          ) / valid.length
        )
      : null,
    maximumAbsoluteDifference: valid.length
      ? Math.max(
          ...valid.map(
            (row) => row.absoluteDifference
          )
        )
      : null,
    customResponses,
    independence,
    rows,
  };
}

async function saveReports(results, analysis) {
  await mkdir(REPORT_DIR, {
    recursive: true,
  });

  await writeFile(
    resolve(REPORT_DIR, 'audit-results.json'),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      results,
      analysis,
    }, null, 2)
  );

  const columns = [
    'id',
    'category',
    'gender',
    'heightCm',
    'weightKg',
    'region',
    'estimated',
    'geometric',
    'difference',
    'absoluteDifference',
    'percentageDifference',
    'status',
    'contourCount',
    'rejectedComponents',
  ];

  const csv = [
    columns.join(','),
    ...analysis.rows.map((row) =>
      columns.map((column) =>
        row[column] ?? ''
      ).join(',')
    ),
  ].join('\n');

  await writeFile(
    resolve(REPORT_DIR, 'audit-results.csv'),
    csv + '\n'
  );

  const summary = [
    '# FitCheck 3D Body Measurement Audit',
    '',
    `Configurations: ${analysis.configurationCount}`,
    `Measurements: ${analysis.measurementCount}`,
    `Valid: ${analysis.validMeasurementCount}`,
    `Unavailable: ${analysis.unavailableMeasurementCount}`,
    `Mean absolute difference: ${analysis.meanAbsoluteDifference} cm`,
    `Maximum absolute difference: ${analysis.maximumAbsoluteDifference} cm`,
    '',
    '## Independence checks',
    '',
    ...analysis.independence.map(
      (item) =>
        `- ${item.id}: ${item.pass ? 'PASS' : 'FAIL'}`
    ),
    '',
    '## Custom measurement responses',
    '',
    ...analysis.customResponses.map(
      (item) =>
        `- ${item.id}: ${JSON.stringify(item.changes)}`
    ),
    '',
    '## Limitations',
    '',
    '- Geometry-only GLB loading.',
    '- Fixed approximate anatomical landmarks.',
    '- Estimated targets are not anthropometrically validated.',
    '- Visual garment quality is not assessed.',
    '- Custom response findings are diagnostic.',
  ].join('\n');

  await writeFile(
    resolve(REPORT_DIR, 'audit-summary.md'),
    summary + '\n'
  );
}

describe('Full body measurement matrix', () => {
  it('audits all 36 configurations', async () => {
    const assets = {};

    for (const gender of ['female', 'male']) {
      assets[gender] = await loadAuditGlb(
        resolve(
          'public/models',
          `${gender}.glb`
        )
      );
    }

    const matrix = createMatrix();

    expect(matrix).toHaveLength(36);

    const results = [];

    for (const profile of matrix) {
      results.push(await measureProfile(
        assets[profile.gender],
        profile
      ));
    }

    const analysis = analyseResults(results);

    await saveReports(results, analysis);

    console.log(
      '\n===== AUTOMATED AUDIT SUMMARY ====='
    );

    console.log(JSON.stringify({
      configurations: analysis.configurationCount,
      measurements: analysis.measurementCount,
      valid: analysis.validMeasurementCount,
      unavailable: analysis.unavailableMeasurementCount,
      meanAbsoluteDifference:
        analysis.meanAbsoluteDifference,
      maximumAbsoluteDifference:
        analysis.maximumAbsoluteDifference,
      independence: analysis.independence,
    }, null, 2));

    console.log(
      '\n===== CUSTOM MEASUREMENT RESPONSES ====='
    );

    console.table(
      analysis.customResponses.map((item) => ({
        test: item.id,
        chestTarget:
          item.changes.chest.targetChange,
        chestActual:
          item.changes.chest.geometricChange,
        waistTarget:
          item.changes.waist.targetChange,
        waistActual:
          item.changes.waist.geometricChange,
        hipTarget:
          item.changes.hip.targetChange,
        hipActual:
          item.changes.hip.geometricChange,
      }))
    );

    console.log(
      '\nReports saved to:',
      REPORT_DIR
    );

    expect(
      analysis.measurementCount
    ).toBe(108);

    expect(
      analysis.validMeasurementCount
    ).toBe(108);

    expect(
      analysis.independence.every(
        (item) => item.pass
      )
    ).toBe(true);
  }, 120000);
});


// V8_NUMERICAL_ACCEPTANCE
describe('V8 numerical acceptance criteria', () => {
  it('satisfies the complete calibration thresholds', async () => {
    const { readFile } = await import('node:fs/promises');

    const report = JSON.parse(
      await readFile(
        'reports/body-calibration/matrix/audit-results.json',
        'utf8'
      )
    );

    const analysis = report.analysis;

    expect(report.results).toHaveLength(36);
    expect(analysis.rows).toHaveLength(108);

    expect(analysis.meanAbsoluteDifference)
      .toBeLessThanOrEqual(2);

    expect(analysis.maximumAbsoluteDifference)
      .toBeLessThanOrEqual(5);

    for (const row of analysis.rows) {
      expect(row.status).toBe('measured');

      expect(Number.isFinite(row.geometric))
        .toBe(true);

      expect(row.rejectedComponents).toBe(0);
    }

    expect(analysis.independence).toHaveLength(4);

    for (const check of analysis.independence) {
      expect(check.pass).toBe(true);
    }

    expect(analysis.customResponses).toHaveLength(16);

    let changedRegions = 0;
    let unchangedRegions = 0;

    for (const response of analysis.customResponses) {
      const regions = [];

      function collectRegions(value) {
        if (!value || typeof value !== 'object') {
          return;
        }

        if (
          Object.hasOwn(value, 'targetChange') &&
          Object.hasOwn(value, 'geometricChange')
        ) {
          regions.push(value);
          return;
        }

        for (const child of Object.values(value)) {
          collectRegions(child);
        }
      }

      collectRegions(response);

      expect(regions).toHaveLength(3);

      for (const region of regions) {
        if (region.targetChange === 0) {
          unchangedRegions++;

          expect(Math.abs(region.geometricChange))
            .toBeLessThanOrEqual(2);
        } else {
          changedRegions++;

          expect(region.directionCorrect).toBe(true);

          expect(region.responseRatio)
            .toBeGreaterThanOrEqual(0.85);

          expect(region.responseRatio)
            .toBeLessThanOrEqual(1.15);
        }
      }
    }

    expect(changedRegions).toBe(24);
    expect(unchangedRegions).toBe(24);
  });
});
