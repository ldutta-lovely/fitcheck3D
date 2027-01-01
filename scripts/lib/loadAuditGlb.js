import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

export function parseGlbChunks(input) {
  const source = Buffer.from(input);

  if (
    source.length < 20 ||
    source.readUInt32LE(0) !== GLB_MAGIC ||
    source.readUInt32LE(4) !== 2 ||
    source.readUInt32LE(8) !== source.length
  ) {
    throw new Error('Invalid GLB version 2 asset');
  }

  let document = null;
  let binary = null;
  let offset = 12;

  while (offset + 8 <= source.length) {
    const length = source.readUInt32LE(offset);
    const type = source.readUInt32LE(offset + 4);

    const start = offset + 8;
    const end = start + length;

    if (end > source.length) {
      throw new Error('Invalid GLB chunk length');
    }

    const chunk = source.subarray(start, end);

    if (type === JSON_CHUNK) {
      document = JSON.parse(
        chunk.toString('utf8').trim()
      );
    }

    if (type === BIN_CHUNK) {
      binary = chunk;
    }

    offset = end;
  }

  if (!document || !binary) {
    throw new Error('Missing GLB geometry chunks');
  }

  return { document, binary };
}

/**
 * Create an in-memory geometry-only GLB for headless audits.
 * Original model files are never modified.
 */
export function createGeometryOnlyGlb(input) {
  const { document, binary } = parseGlbChunks(input);

  for (const mesh of document.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      delete primitive.material;
    }
  }

  delete document.materials;
  delete document.textures;
  delete document.images;
  delete document.samplers;

  const isMaterialExtension = (name) =>
    name.startsWith('KHR_materials_') ||
    name === 'KHR_texture_transform' ||
    name === 'KHR_texture_basisu' ||
    name === 'EXT_texture_webp';

  for (const key of [
    'extensionsUsed',
    'extensionsRequired',
  ]) {
    if (document[key]) {
      document[key] = document[key].filter(
        (name) => !isMaterialExtension(name)
      );
    }
  }

  const json = Buffer.from(
    JSON.stringify(document),
    'utf8'
  );

  const jsonLength = Math.ceil(json.length / 4) * 4;
  const binaryLength = Math.ceil(binary.length / 4) * 4;

  const totalLength =
    12 + 8 + jsonLength + 8 + binaryLength;

  const result = Buffer.alloc(totalLength);

  result.writeUInt32LE(GLB_MAGIC, 0);
  result.writeUInt32LE(2, 4);
  result.writeUInt32LE(totalLength, 8);

  result.writeUInt32LE(jsonLength, 12);
  result.writeUInt32LE(JSON_CHUNK, 16);

  result.fill(0x20, 20, 20 + jsonLength);
  json.copy(result, 20);

  const binaryOffset = 20 + jsonLength;

  result.writeUInt32LE(binaryLength, binaryOffset);
  result.writeUInt32LE(BIN_CHUNK, binaryOffset + 4);

  binary.copy(result, binaryOffset + 8);

  return result.buffer.slice(
    result.byteOffset,
    result.byteOffset + result.byteLength
  );
}

export async function loadAuditGlb(path) {
  const original = await readFile(path);
  const buffer = createGeometryOnlyGlb(original);

  const loader = new GLTFLoader();

  return loader.parseAsync(buffer, '');
}
