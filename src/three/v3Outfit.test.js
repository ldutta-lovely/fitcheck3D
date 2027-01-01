import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  resolveV3OutfitItems,
  buildV3Outfit,
} from './v3Outfit';

const top = {
  id: 'test-top',
  slot: 'top',
  color: '#ff0000',
};

const bottom = {
  id: 'test-bottom',
  slot: 'bottom',
};

const dress = {
  id: 'test-dress',
  slot: 'dress',
};

function createFixture() {
  const body = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial()
  );

  body.name = 'FitCheck_Female_V3_Body';

  body.geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      1, 1, 0,
    ], 3)
  );

  body.geometry.setAttribute(
    '_fitcheck_visible',
    new THREE.Float32BufferAttribute(
      [1, 1, 1, 0], 1
    )
  );

  body.geometry.setIndex([
    0, 1, 2,
    1, 3, 2,
  ]);

  const garment = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial()
  );

  const wrapper = new THREE.Group();
  wrapper.add(body, garment);

  const buildShell = vi.fn(() => {
    const group = new THREE.Group();

    group.add(new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial()
    ));

    return group;
  });

  return {
    avatar: { body, garment },
    wrapper,
    metrics: {},
    fitPref: 'regular',
    selection: {
      activeOutfitMode: 'separates',
      topItem: top,
      bottomItem: bottom,
    },
    buildShell,
  };
}

describe('V3 outfit selection', () => {
  it('selects both separates', () => {
    expect(resolveV3OutfitItems({
      activeOutfitMode: 'separates',
      topItem: top,
      bottomItem: bottom,
    })).toEqual([bottom, top]);
  });

  it('selects only the dress in dress mode', () => {
    expect(resolveV3OutfitItems({
      activeOutfitMode: 'dress',
      topItem: top,
      bottomItem: bottom,
      dressItem: dress,
    })).toEqual([dress]);
  });

  it('preserves native clothing in Base Form', () => {
    expect(resolveV3OutfitItems({
      showBaseBody: true,
      topItem: top,
      bottomItem: bottom,
    })).toEqual([]);
  });

  it('preserves native clothing for incomplete separates', () => {
    expect(resolveV3OutfitItems({
      activeOutfitMode: 'separates',
      topItem: top,
    })).toEqual([]);
  });
});

describe('V3 catalog rendering', () => {
  it('replaces the native outfit with catalog separates', () => {
    const fixture = createFixture();
    const result = buildV3Outfit(fixture);

    expect(result.children).toHaveLength(2);
    expect(fixture.avatar.garment.visible).toBe(false);
    expect(fixture.avatar.body.geometry.index.count).toBe(6);
    expect(result.userData.fitCheckItemIds)
      .toEqual(['test-bottom', 'test-top']);
  });

  it('restores full topology before shell generation', () => {
    const fixture = createFixture();
    const originalBuilder = fixture.buildShell;

    fixture.buildShell = (...args) => {
      expect(
        fixture.avatar.body.geometry.index.count
      ).toBe(6);

      return originalBuilder(...args);
    };

    buildV3Outfit(fixture);

    expect(originalBuilder).toHaveBeenCalledTimes(2);
  });

  it('forwards selected garment customization', () => {
    const fixture = createFixture();

    buildV3Outfit(fixture);

    expect(fixture.buildShell).toHaveBeenCalledWith(
      fixture.wrapper,
      top,
      fixture.metrics,
      fixture.fitPref,
      {
        bottomItem: fixture.selection.bottomItem,
        bottomShell: fixture.buildShell.mock.results[0].value,
      }
    );
  });

  it('renders a dress without separates', () => {
    const fixture = createFixture();

    fixture.selection.activeOutfitMode = 'dress';
    fixture.selection.dressItem = dress;

    const result = buildV3Outfit(fixture);

    expect(result.children).toHaveLength(1);
    expect(fixture.buildShell).toHaveBeenCalledTimes(1);
    expect(fixture.avatar.garment.visible).toBe(false);
  });

  it('retains native clothing in Base Form', () => {
    const fixture = createFixture();

    fixture.selection.showBaseBody = true;

    const result = buildV3Outfit(fixture);

    expect(result.children).toHaveLength(0);
    expect(fixture.avatar.garment.visible).toBe(true);
    expect(fixture.avatar.body.geometry.index.count).toBe(3);
    expect(fixture.buildShell).not.toHaveBeenCalled();
  });

  it('restores native clothing when generation fails', () => {
    const fixture = createFixture();

    fixture.buildShell = () => {
      throw new Error('Test generation failure');
    };

    const warning = vi.spyOn(console, 'warn')
      .mockImplementation(() => {});

    try {
      const result = buildV3Outfit(fixture);

      expect(result.children).toHaveLength(0);
      expect(result.userData.fitCheckOutfitMode)
        .toBe('fallback');
      expect(fixture.avatar.garment.visible).toBe(true);
      expect(fixture.avatar.body.geometry.index.count).toBe(3);
    } finally {
      warning.mockRestore();
    }
  });

  it('rejects empty replacement geometry', () => {
    const fixture = createFixture();

    fixture.buildShell = () => new THREE.Group();

    const warning = vi.spyOn(console, 'warn')
      .mockImplementation(() => {});

    try {
      const result = buildV3Outfit(fixture);

      expect(result.children).toHaveLength(0);
      expect(fixture.avatar.garment.visible).toBe(true);
      expect(fixture.avatar.body.geometry.index.count).toBe(3);
    } finally {
      warning.mockRestore();
    }
  });
});
