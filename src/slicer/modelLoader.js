// src/slicer/modelLoader.js
// Unified .STL and .3MF 3D model parser returning a non-indexed THREE.BufferGeometry in millimeters.

import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';

const UNIT_TO_MM = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000
};

function stripUrlQueryAndHash(fileNameOrUrl = '') {
  return String(fileNameOrUrl || '').split(/[?#]/)[0].trim();
}

export function is3mfFileName(fileNameOrUrl = '') {
  return /\.3mf$/i.test(stripUrlQueryAndHash(fileNameOrUrl));
}

function hasZipSignature(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function normalizeArchivePath(path) {
  return String(path || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function parseTransformString(str) {
  if (!str) return null;
  const parts = str.trim().split(/\s+/).map(Number);
  if (parts.length < 12 || parts.some(Number.isNaN)) return null;
  const matrix = new THREE.Matrix4();
  matrix.set(
    parts[0], parts[3], parts[6], parts[9],
    parts[1], parts[4], parts[7], parts[10],
    parts[2], parts[5], parts[8], parts[11],
    0, 0, 0, 1
  );
  return matrix;
}

function flipNonIndexedWinding(positionArray) {
  for (let i = 0; i + 8 < positionArray.length; i += 9) {
    const x1 = positionArray[i + 3];
    const y1 = positionArray[i + 4];
    const z1 = positionArray[i + 5];
    positionArray[i + 3] = positionArray[i + 6];
    positionArray[i + 4] = positionArray[i + 7];
    positionArray[i + 5] = positionArray[i + 8];
    positionArray[i + 6] = x1;
    positionArray[i + 7] = y1;
    positionArray[i + 8] = z1;
  }
}

function extractUnitScaleFromZip(zipEntries, decoder) {
  let rootKey = null;
  for (const key of Object.keys(zipEntries)) {
    const lower = key.toLowerCase();
    if (/^3d\/[^/]*\.model$/.test(lower)) {
      rootKey = key;
      break;
    }
  }
  if (!rootKey) {
    rootKey = Object.keys(zipEntries).find(k => k.toLowerCase().endsWith('.model')) || null;
  }
  if (!rootKey) return 1;

  const head = decoder.decode(zipEntries[rootKey].subarray(0, Math.min(zipEntries[rootKey].length, 2048)));
  const unitMatch = head.match(/<model\b[^>]*\bunit\s*=\s*["']([^"']+)["']/i);
  if (!unitMatch) return 1;
  const unit = unitMatch[1].trim().toLowerCase();
  return UNIT_TO_MM[unit] || 1;
}

function collectPositionsFromGroup(group) {
  group.updateMatrixWorld(true);
  const chunks = [];
  let totalFloats = 0;

  group.traverse((child) => {
    if (!child.isMesh || !child.geometry || !child.geometry.attributes?.position) return;

    const nonIndexed = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();

    try {
      nonIndexed.applyMatrix4(child.matrixWorld);
      const posAttr = nonIndexed.attributes.position;
      if (!posAttr || posAttr.count < 3) return;

      const copy = new Float32Array(posAttr.array.length);
      copy.set(posAttr.array);

      if (child.matrixWorld.determinant() < 0) {
        flipNonIndexedWinding(copy);
      }

      const validLen = Math.floor(copy.length / 9) * 9;
      if (validLen >= 9) {
        chunks.push(validLen === copy.length ? copy : copy.subarray(0, validLen));
        totalFloats += validLen;
      }
    } finally {
      nonIndexed.dispose();
    }
  });

  return { chunks, totalFloats };
}

/**
 * Fallback parser for 3MF Production Extension archives (e.g., Bambu Studio / OrcaSlicer / PrusaSlicer)
 * where <component p:path="/3D/Objects/object_1.model" objectid="1" /> references external sub-models
 * that may share numeric object IDs across files.
 */
function parse3mfProductionFallback(zipEntries, decoder) {
  if (typeof DOMParser === 'undefined') return { chunks: [], totalFloats: 0 };

  const normalizedMap = new Map();
  for (const [origKey, bytes] of Object.entries(zipEntries)) {
    const norm = normalizeArchivePath(origKey);
    if (norm.endsWith('.model')) {
      normalizedMap.set(norm, bytes);
    }
  }
  if (normalizedMap.size === 0) return { chunks: [], totalFloats: 0 };

  let rootModelPath = null;
  const relsEntry = Object.entries(zipEntries).find(([k]) => normalizeArchivePath(k) === '_rels/.rels');
  if (relsEntry) {
    const relsText = decoder.decode(relsEntry[1]);
    const relsDoc = new DOMParser().parseFromString(relsText, 'application/xml');
    const rels = relsDoc.querySelectorAll('Relationship');
    for (const rel of rels) {
      const target = normalizeArchivePath(rel.getAttribute('Target'));
      if (target.endsWith('.model') && normalizedMap.has(target)) {
        rootModelPath = target;
        break;
      }
    }
  }

  if (!rootModelPath) {
    for (const norm of normalizedMap.keys()) {
      if (/^3d\/[^/]+\.model$/.test(norm)) {
        rootModelPath = norm;
        break;
      }
    }
  }
  if (!rootModelPath) {
    rootModelPath = normalizedMap.keys().next().value;
  }

  const parsedModels = new Map();
  const parser = new DOMParser();

  for (const [normPath, bytes] of normalizedMap.entries()) {
    const xmlText = decoder.decode(bytes);
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const modelEl = doc.querySelector('model');
    if (!modelEl) continue;

    const objects = new Map();
    const objNodes = modelEl.querySelectorAll('resources > object');
    for (const objNode of objNodes) {
      const id = objNode.getAttribute('id');
      if (!id) continue;

      const meshNode = objNode.querySelector('mesh');
      if (meshNode) {
        const vertexNodes = meshNode.querySelectorAll('vertices > vertex');
        const triangleNodes = meshNode.querySelectorAll('triangles > triangle');
        const verts = new Float32Array(vertexNodes.length * 3);
        for (let i = 0; i < vertexNodes.length; i++) {
          const v = vertexNodes[i];
          verts[i * 3] = parseFloat(v.getAttribute('x')) || 0;
          verts[i * 3 + 1] = parseFloat(v.getAttribute('y')) || 0;
          verts[i * 3 + 2] = parseFloat(v.getAttribute('z')) || 0;
        }
        const pos = new Float32Array(triangleNodes.length * 9);
        let writeIdx = 0;
        for (let i = 0; i < triangleNodes.length; i++) {
          const t = triangleNodes[i];
          const v1 = parseInt(t.getAttribute('v1'), 10);
          const v2 = parseInt(t.getAttribute('v2'), 10);
          const v3 = parseInt(t.getAttribute('v3'), 10);
          if (
            Number.isNaN(v1) || Number.isNaN(v2) || Number.isNaN(v3) ||
            v1 < 0 || v2 < 0 || v3 < 0 ||
            v1 >= vertexNodes.length || v2 >= vertexNodes.length || v3 >= vertexNodes.length
          ) {
            continue;
          }
          pos[writeIdx++] = verts[v1 * 3];
          pos[writeIdx++] = verts[v1 * 3 + 1];
          pos[writeIdx++] = verts[v1 * 3 + 2];
          pos[writeIdx++] = verts[v2 * 3];
          pos[writeIdx++] = verts[v2 * 3 + 1];
          pos[writeIdx++] = verts[v2 * 3 + 2];
          pos[writeIdx++] = verts[v3 * 3];
          pos[writeIdx++] = verts[v3 * 3 + 1];
          pos[writeIdx++] = verts[v3 * 3 + 2];
        }
        objects.set(id, {
          meshPositions: writeIdx === pos.length ? pos : pos.subarray(0, writeIdx),
          components: null
        });
      } else {
        const compNodes = objNode.querySelectorAll('components > component');
        const components = [];
        for (const comp of compNodes) {
          const objId = comp.getAttribute('objectid');
          if (!objId) continue;
          const extPath =
            comp.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path') ||
            comp.getAttribute('p:path') ||
            comp.getAttribute('path');
          components.push({
            objectId: objId,
            modelPath: extPath ? normalizeArchivePath(extPath) : normPath,
            matrix: parseTransformString(comp.getAttribute('transform'))
          });
        }
        objects.set(id, { meshPositions: null, components });
      }
    }

    const buildItems = [];
    const itemNodes = modelEl.querySelectorAll('build > item');
    for (const itemNode of itemNodes) {
      const objId = itemNode.getAttribute('objectid');
      if (!objId) continue;
      const extPath =
        itemNode.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06', 'path') ||
        itemNode.getAttribute('p:path') ||
        itemNode.getAttribute('path');
      buildItems.push({
        objectId: objId,
        modelPath: extPath ? normalizeArchivePath(extPath) : normPath,
        matrix: parseTransformString(itemNode.getAttribute('transform'))
      });
    }

    parsedModels.set(normPath, { objects, buildItems });
  }

  const chunks = [];
  let totalFloats = 0;

  function emitTransformedPositions(meshPositions, matrix) {
    if (!meshPositions || meshPositions.length < 9) return;
    const out = new Float32Array(meshPositions.length);
    out.set(meshPositions);
    if (matrix) {
      const vec = new THREE.Vector3();
      for (let i = 0; i < out.length; i += 3) {
        vec.set(out[i], out[i + 1], out[i + 2]).applyMatrix4(matrix);
        out[i] = vec.x;
        out[i + 1] = vec.y;
        out[i + 2] = vec.z;
      }
      if (matrix.determinant() < 0) {
        flipNonIndexedWinding(out);
      }
    }
    chunks.push(out);
    totalFloats += out.length;
  }

  function visitObject(modelPath, objectId, parentMatrix, depth = 0) {
    if (depth > 24) return;
    const model = parsedModels.get(modelPath);
    if (!model) return;
    const obj = model.objects.get(objectId);
    if (!obj) return;

    if (obj.meshPositions) {
      emitTransformedPositions(obj.meshPositions, parentMatrix);
    }
    if (obj.components) {
      for (const comp of obj.components) {
        const nextMatrix = comp.matrix
          ? (parentMatrix ? parentMatrix.clone().multiply(comp.matrix) : comp.matrix.clone())
          : parentMatrix;
        visitObject(comp.modelPath || modelPath, comp.objectId, nextMatrix, depth + 1);
      }
    }
  }

  const rootModel = parsedModels.get(rootModelPath);
  if (rootModel && rootModel.buildItems.length > 0) {
    for (const item of rootModel.buildItems) {
      visitObject(item.modelPath || rootModelPath, item.objectId, item.matrix, 0);
    }
  }

  if (totalFloats === 0) {
    for (const model of parsedModels.values()) {
      for (const obj of model.objects.values()) {
        if (obj.meshPositions) {
          emitTransformedPositions(obj.meshPositions, null);
        }
      }
    }
  }

  return { chunks, totalFloats };
}

function combinePositionChunks(chunks, totalFloats, unitScale = 1) {
  if (!chunks || totalFloats < 9) {
    throw new Error('3MF file contains no valid 3D mesh geometry.');
  }

  const merged = new Float32Array(totalFloats);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  if (unitScale !== 1 && Number.isFinite(unitScale) && unitScale > 0) {
    geometry.scale(unitScale, unitScale, unitScale);
  }
  return geometry;
}

export function parse3mfArrayBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  let zipEntries;
  let unitScale;

  try {
    zipEntries = unzipSync(bytes);
    unitScale = extractUnitScaleFromZip(zipEntries, decoder);
  } catch (err) {
    throw new Error('Invalid or corrupted .3mf archive.', { cause: err });
  }

  let extracted = null;
  try {
    const loader = new ThreeMFLoader();
    const group = loader.parse(buffer);
    if (group) {
      extracted = collectPositionsFromGroup(group);
    }
  } catch {
    extracted = null;
  }

  if (!extracted || extracted.totalFloats < 9) {
    extracted = parse3mfProductionFallback(zipEntries, decoder);
  }

  return combinePositionChunks(extracted.chunks, extracted.totalFloats, unitScale);
}

/**
 * Parses an STL or 3MF ArrayBuffer into a single non-indexed THREE.BufferGeometry (in mm).
 */
export function parseModelArrayBuffer(buffer, fileNameOrUrl = '') {
  const bytes = new Uint8Array(buffer);
  const treatAs3mf = is3mfFileName(fileNameOrUrl) || (!fileNameOrUrl && hasZipSignature(bytes));

  if (treatAs3mf) {
    return parse3mfArrayBuffer(buffer);
  }

  const loader = new STLLoader();
  let geometry = loader.parse(buffer);
  if (geometry && geometry.index) {
    const nonIndexed = geometry.toNonIndexed();
    geometry.dispose();
    geometry = nonIndexed;
  }

  if (!geometry || !geometry.attributes?.position || geometry.attributes.position.count < 3) {
    throw new Error('STL file contains no valid 3D geometry.');
  }

  return geometry;
}
