/**
 * Conservative fabric contour smoothing.
 *
 * Smooths angular and vertical radial transitions
 * while preserving the original sampled envelope.
 */

function validateSections(sections) {
  if (!Array.isArray(sections) || sections.length < 2) {
    throw new Error('At least two sections are required');
  }

  const segments = sections[0].radii?.length;

  if (!Number.isInteger(segments) || segments < 8) {
    throw new Error('Invalid radial segment count');
  }

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];

    if (
      !Number.isFinite(section.y) ||
      !Number.isFinite(section.centerX) ||
      !Number.isFinite(section.centerZ)
    ) {
      throw new Error('Invalid section coordinates');
    }

    if (i > 0 && section.y <= sections[i - 1].y) {
      throw new Error('Sections must be strictly ascending');
    }

    if (
      !Array.isArray(section.radii) ||
      section.radii.length !== segments ||
      section.radii.some(
        radius => !Number.isFinite(radius) || radius <= 0
      )
    ) {
      throw new Error('Invalid section radii');
    }
  }

  return segments;
}

export function smoothFabricContours(
  sections,
  {
    angularPasses = 3,
    verticalPasses = 4,
    strength = 0.5,
    maxExpansion = 0.025,
  } = {}
) {
  const segments = validateSections(sections);

  for (const passes of [angularPasses, verticalPasses]) {
    if (
      !Number.isInteger(passes) ||
      passes < 0 ||
      passes > 20
    ) {
      throw new Error('Invalid smoothing pass count');
    }
  }

  if (
    !Number.isFinite(strength) ||
    strength < 0 ||
    strength > 1 ||
    !Number.isFinite(maxExpansion) ||
    maxExpansion < 0
  ) {
    throw new Error('Invalid smoothing parameters');
  }

  const original = sections.map(
    section => [...section.radii]
  );

  let current = original.map(row => [...row]);

  const constrain = (value, row, col) =>
    Math.max(
      original[row][col],
      Math.min(
        original[row][col] + maxExpansion,
        value
      )
    );

  // Circular angular smoothing.
  for (let pass = 0; pass < angularPasses; pass++) {
    current = current.map((row, rowIndex) =>
      row.map((radius, col) => {
        const previous =
          row[(col - 1 + segments) % segments];

        const next =
          row[(col + 1) % segments];

        const average = (previous + next) / 2;

        return constrain(
          radius + strength * (average - radius),
          rowIndex,
          col
        );
      })
    );
  }

  // Vertical smoothing between consecutive rings.
  // Preserve the angular-smoothed end rings.
  for (let pass = 0; pass < verticalPasses; pass++) {
    const previous = current;

    current = previous.map((row, rowIndex) => {
      if (
        rowIndex === 0 ||
        rowIndex === previous.length - 1
      ) {
        return [...row];
      }

      const lowerY = sections[rowIndex - 1].y;
      const upperY = sections[rowIndex + 1].y;

      const fraction =
        (sections[rowIndex].y - lowerY) /
        (upperY - lowerY);

      return row.map((radius, col) => {
        const lower = previous[rowIndex - 1][col];
        const upper = previous[rowIndex + 1][col];

        const interpolated =
          lower + (upper - lower) * fraction;

        return constrain(
          radius + strength * (interpolated - radius),
          rowIndex,
          col
        );
      });
    });
  }

  return sections.map((section, index) => ({
    ...section,
    radii: current[index],
    radiusX: Math.max(
      section.radiusX || 0,
      current[index][0],
      current[index][Math.floor(segments / 2)]
    ),
    radiusZ: Math.max(
      section.radiusZ || 0,
      current[index][Math.floor(segments / 4)],
      current[index][Math.floor(segments * 3 / 4)]
    ),
  }));
}

export function measureContourRoughness(sections) {
  const segments = validateSections(sections);

  let angular = 0;
  let vertical = 0;

  for (let row = 0; row < sections.length; row++) {
    const radii = sections[row].radii;

    for (let col = 0; col < segments; col++) {
      const previous =
        radii[(col - 1 + segments) % segments];

      const next =
        radii[(col + 1) % segments];

      angular += Math.abs(
        previous - 2 * radii[col] + next
      );

      if (row > 0 && row < sections.length - 1) {
        const lower = sections[row - 1];
        const upper = sections[row + 1];

        const fraction =
          (sections[row].y - lower.y) /
          (upper.y - lower.y);

        const expected =
          lower.radii[col] +
          (upper.radii[col] - lower.radii[col]) *
          fraction;

        vertical += Math.abs(
          radii[col] - expected
        );
      }
    }
  }

  return {
    angular,
    vertical,
    total: angular + vertical,
  };
}
