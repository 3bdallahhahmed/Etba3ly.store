import assert from 'node:assert';
import fs from 'node:fs';
import * as THREE from 'three';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import {
  evaluateMathExpression,
  hasMathOperators,
  formatEditableNumber
} from '../src/utils/mathExpression.js';
import { parseOrderFiles, parsePartsFromNotes } from '../src/utils/orderFiles.js';
import { parseModelArrayBuffer, is3mfFileName } from '../src/slicer/modelLoader.js';
import { calculateMeshMetrics, estimatePrintMetrics, sliceMesh } from '../src/slicer/slicerEngine.js';

console.log('Running Unit Tests for Math Input, Multi-File Order Parsing, and 3MF Loader...\n');

// ---------------------------------------------------------------------------
// 1. Math Expression Evaluator (SolidWorks-style calculator)
// ---------------------------------------------------------------------------
{
  const cases = [
    ['5 * 2', 10],
    ['600 / 2', 300],
    ['600 * 2', 1200],
    ['45 * 2.75', 123.75],
    ['(100 + 50) * 0.8', 120],
    ['=600 / 2', 300],
    ['5x2', 10],
    ['5 x 2.5', 12.5],
    ['600 × 2', 1200],
    ['600 ÷ 4', 150],
    ['2^3 + 2', 10],
    ['2**4', 16],
    ['100 - 25.5', 74.5],
    ['100 / 3', 33.33],
    ['-10 + 50', 40],
    ['٦٠٠ / ٢', 300],
    ['45.5', 45.5],
    ['0', 0]
  ];

  for (const [expr, expected] of cases) {
    const res = evaluateMathExpression(expr, { precision: 2 });
    assert.strictEqual(res.ok, true, `Expected "${expr}" to parse cleanly, got: ${res.error}`);
    assert.strictEqual(res.value, expected, `Expected "${expr}" === ${expected}, got ${res.value}`);
  }

  // Negative result clamped to min=0 by default for prices
  const negClamped = evaluateMathExpression('10 - 50', { precision: 2 });
  assert.strictEqual(negClamped.ok, true);
  assert.strictEqual(negClamped.value, 0);

  // Explicit allowNegative preserves negative values
  const negAllowed = evaluateMathExpression('-5', { allowNegative: true, precision: 2 });
  assert.strictEqual(negAllowed.ok, true);
  assert.strictEqual(negAllowed.value, -5);

  // Division by zero & syntax errors fail cleanly without returning NaN or 0
  const divZero = evaluateMathExpression('600 / 0');
  assert.strictEqual(divZero.ok, false);
  const trailingOp = evaluateMathExpression('600 /');
  assert.strictEqual(trailingOp.ok, false);
  const alpha = evaluateMathExpression('abc');
  assert.strictEqual(alpha.ok, false);
  const emptyRes = evaluateMathExpression('   ');
  assert.strictEqual(emptyRes.ok, false);
  assert.strictEqual(emptyRes.empty, true);

  assert.strictEqual(hasMathOperators('45'), false);
  assert.strictEqual(hasMathOperators('-45'), false);
  assert.strictEqual(hasMathOperators('600 / 2'), true);
  assert.strictEqual(hasMathOperators('5x2'), true);
  assert.strictEqual(formatEditableNumber(123.75001, 2), '123.75');
  assert.strictEqual(formatEditableNumber(300.00, 2), '300');

  console.log('[PASS] Math Expression Evaluator (SolidWorks-style calculations & guards)');
}

// ---------------------------------------------------------------------------
// 2. Multi-File Order URL & [PARTS:...] Parsing
// ---------------------------------------------------------------------------
{
  const url1 = 'https://demo.supabase.co/storage/v1/object/public/stl-files/1796061190339-0-bracket_left.stl';
  const url2 = 'https://demo.supabase.co/storage/v1/object/public/stl-files/1796061190345-1-housing_top.3mf';
  const url3 = 'https://www.printables.com/model/12345-gearbox';
  const notes = '[PARTS:bracket left.stl x2 (24.5g) | housing_top.3mf x3 (41.2g)] [DELIVERY:pickup]';

  const parts = parsePartsFromNotes(notes);
  assert.strictEqual(parts.length, 2);
  assert.strictEqual(parts[0].quantity, 2);
  assert.strictEqual(parts[1].quantity, 3);

  const parsed = parseOrderFiles(`${url1}, ${url2}, ${url3}`, notes);
  assert.strictEqual(parsed.files.length, 3, 'Must expose all 3 files/links, not only the first');
  assert.strictEqual(parsed.downloadableFiles.length, 2, 'Must detect both downloadable CAD files');

  assert.strictEqual(parsed.files[0].rawFileName, 'bracket_left.stl');
  assert.strictEqual(parsed.files[0].ext, 'STL');
  assert.strictEqual(parsed.files[0].quantity, 2);
  assert.strictEqual(parsed.files[0].weightText, '24.5g');
  assert.ok(parsed.files[0].downloadUrl.includes('download=bracket_left.stl'));

  assert.strictEqual(parsed.files[1].rawFileName, 'housing_top.3mf');
  assert.strictEqual(parsed.files[1].ext, '3MF');
  assert.strictEqual(parsed.files[1].quantity, 3);
  assert.strictEqual(parsed.files[1].weightText, '41.2g');
  assert.ok(parsed.files[1].downloadUrl.includes('download=housing_top.3mf'));

  assert.strictEqual(parsed.files[2].isStorage, false);
  assert.strictEqual(parsed.files[2].ext, 'LINK');
  assert.strictEqual(parsed.files[2].platform, 'Printables');
  assert.strictEqual(parsed.files[2].downloadUrl, url3);

  // Newline-separated URLs & ']' inside part name
  const nlParsed = parseOrderFiles(`${url1}\n${url2}`, '[PARTS:bracket [v2].stl x2 (10g) | housing_top.3mf x1]');
  assert.strictEqual(nlParsed.files.length, 2, 'Newline-separated file URLs must both be parsed');
  assert.strictEqual(nlParsed.parts.length, 2, 'Brackets inside part name must not truncate [PARTS:...]');
  assert.strictEqual(nlParsed.parts[0].name, 'bracket [v2].stl');
  assert.strictEqual(nlParsed.parts[1].name, 'housing_top.3mf');

  console.log('[PASS] Multi-File Order Parsing (all uploaded files, newline split, brackets in names, ?download= params, parts matching)');
}

// ---------------------------------------------------------------------------
// 3. Minimal XML DOMParser shim for Node.js to test ThreeMFLoader & fallback
// ---------------------------------------------------------------------------
function installMinimalXmlDomParser() {
  if (typeof globalThis.DOMParser !== 'undefined') return;

  class MiniXmlElement {
    constructor(tagName, attrs = {}, children = []) {
      this.nodeName = tagName;
      this.tagName = tagName;
      this._attrs = attrs;
      this.attributes = Object.entries(attrs).map(([name, value]) => ({ name, value, specified: true }));
      this.children = children;
      this.textContent = '';
    }
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null;
    }
    getAttributeNS(_ns, localName) {
      for (const [k, v] of Object.entries(this._attrs)) {
        if (k === localName || k.endsWith(`:${localName}`)) return v;
      }
      return null;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      const walkChain = (node, chain, idx) => {
        const direct = chain[idx].startsWith('>');
        const token = direct ? chain[idx].slice(1).trim() : chain[idx];
        const matchTag = (el) => el.tagName === token || el.tagName.endsWith(`:${token}`);

        const searchList = direct ? node.children : collectAllDescendants(node);
        for (const child of searchList) {
          if (matchTag(child)) {
            if (idx === chain.length - 1) out.push(child);
            else walkChain(child, chain, idx + 1);
          }
        }
      };

      for (const part of parts) {
        const tokens = [];
        const rawTokens = part.split(/\s+/);
        for (let i = 0; i < rawTokens.length; i++) {
          if (rawTokens[i] === '>' && i + 1 < rawTokens.length) {
            tokens.push('>' + rawTokens[++i]);
          } else {
            tokens.push(rawTokens[i]);
          }
        }
        walkChain(this, tokens, 0);
      }
      return out;
    }
  }

  function collectAllDescendants(node, acc = []) {
    for (const c of node.children) {
      acc.push(c);
      collectAllDescendants(c, acc);
    }
    return acc;
  }

  function parseXml(xml) {
    const root = new MiniXmlElement('#document');
    const stack = [root];
    const tagRe = /<(\/?)([a-zA-Z0-9:_-]+)([^>]*?)(\/?)>/g;
    let m;
    while ((m = tagRe.exec(xml)) !== null) {
      const [, isClose, tagName, attrStr, selfClose] = m;
      if (tagName.startsWith('?') || tagName.startsWith('!')) continue;
      if (isClose) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs = {};
      const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1]] = am[2] ?? am[3] ?? '';
      }
      const el = new MiniXmlElement(tagName, attrs);
      stack[stack.length - 1].children.push(el);
      if (!selfClose) stack.push(el);
    }
    return {
      documentElement: root.children[0] || root,
      querySelector: (s) => root.querySelector(s),
      querySelectorAll: (s) => root.querySelectorAll(s)
    };
  }

  globalThis.DOMParser = class {
    parseFromString(str) {
      return parseXml(str);
    }
  };
}

function createBox3mfBuffer({ unit = 'millimeter', size = 10, productionSplit = false } = {}) {
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  const vertsXml = `
    <vertex x="0" y="0" z="0" />
    <vertex x="${size}" y="0" z="0" />
    <vertex x="${size}" y="${size}" z="0" />
    <vertex x="0" y="${size}" z="0" />
    <vertex x="0" y="0" z="${size}" />
    <vertex x="${size}" y="0" z="${size}" />
    <vertex x="${size}" y="${size}" z="${size}" />
    <vertex x="0" y="${size}" z="${size}" />
  `;
  const trisXml = `
    <triangle v1="0" v2="2" v3="1" />
    <triangle v1="0" v2="3" v3="2" />
    <triangle v1="4" v2="5" v3="6" />
    <triangle v1="4" v2="6" v3="7" />
    <triangle v1="0" v2="1" v3="5" />
    <triangle v1="0" v2="5" v3="4" />
    <triangle v1="1" v2="2" v3="6" />
    <triangle v1="1" v2="6" v3="5" />
    <triangle v1="2" v2="3" v3="7" />
    <triangle v1="2" v2="7" v3="6" />
    <triangle v1="3" v2="0" v3="4" />
    <triangle v1="3" v2="4" v3="7" />
  `;

  if (!productionSplit) {
    const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="${unit}" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>${vertsXml}</vertices>
        <triangles>${trisXml}</triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1" />
  </build>
</model>`;

    return zipSync({
      '_rels/.rels': strToU8(relsXml),
      '3D/3dmodel.model': strToU8(modelXml)
    }).buffer;
  }

  // Simulate Bambu Studio / OrcaSlicer Production Extension with external sub-model p:path
  const rootModelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
  <resources>
    <object id="1" type="model">
      <components>
        <component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0" />
      </components>
    </object>
  </resources>
  <build>
    <item objectid="1" />
  </build>
</model>`;

  const subModelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>${vertsXml}</vertices>
        <triangles>${trisXml}</triangles>
      </mesh>
    </object>
  </resources>
</model>`;

  return zipSync({
    '_rels/.rels': strToU8(relsXml),
    '3D/3dmodel.model': strToU8(rootModelXml),
    '3D/Objects/object_1.model': strToU8(subModelXml)
  }).buffer;
}

// ---------------------------------------------------------------------------
// 4. 3MF Parsing & Volume / Dimension Verification
// ---------------------------------------------------------------------------
{
  installMinimalXmlDomParser();

  assert.strictEqual(is3mfFileName('part.3mf'), true);
  assert.strictEqual(is3mfFileName('https://example.com/123-part.3mf?download=part.3mf'), true);
  assert.strictEqual(is3mfFileName('part.stl'), false);

  // Standard 20mm cube 3MF
  const mmBuf = createBox3mfBuffer({ unit: 'millimeter', size: 20 });
  const mmGeo = parseModelArrayBuffer(mmBuf, 'cube_20mm.3mf');
  const mmMetrics = calculateMeshMetrics(mmGeo);
  assert.strictEqual(mmMetrics.triangles, 12, 'Cube 3MF must have 12 triangles');
  assert.ok(Math.abs(mmMetrics.volumeCm3 - 8.0) < 0.01, `20mm cube volume should be 8.0 cm3, got ${mmMetrics.volumeCm3}`);
  assert.ok(Math.abs(mmMetrics.width - 20) < 0.1);

  // Centimeter unit 3MF (2cm cube -> 20mm -> 8 cm3)
  const cmBuf = createBox3mfBuffer({ unit: 'centimeter', size: 2 });
  const cmGeo = parseModelArrayBuffer(cmBuf, 'cube_2cm.3mf');
  const cmMetrics = calculateMeshMetrics(cmGeo);
  assert.ok(Math.abs(cmMetrics.volumeCm3 - 8.0) < 0.01, `2cm cube volume should scale to 8.0 cm3, got ${cmMetrics.volumeCm3}`);

  // Production Extension 3MF (Bambu / Orca style sub-models)
  const prodBuf = createBox3mfBuffer({ unit: 'millimeter', size: 10, productionSplit: true });
  const prodGeo = parseModelArrayBuffer(prodBuf, 'bambu_plate.3mf');
  const prodMetrics = calculateMeshMetrics(prodGeo);
  assert.strictEqual(prodMetrics.triangles, 12);
  assert.ok(Math.abs(prodMetrics.volumeCm3 - 1.0) < 0.01, `10mm Bambu 3MF cube volume should be 1.0 cm3, got ${prodMetrics.volumeCm3}`);

  // Binary STL sanity check (10mm cube)
  const stlBuf = new ArrayBuffer(84 + 12 * 50);
  const view = new DataView(stlBuf);
  view.setUint32(80, 12, true);
  const v = [
    [0,0,0],[10,0,0],[10,10,0],[0,10,0],
    [0,0,10],[10,0,10],[10,10,10],[0,10,10]
  ];
  const tris = [
    [0,2,1],[0,3,2],[4,5,6],[4,6,7],
    [0,1,5],[0,5,4],[1,2,6],[1,6,5],
    [2,3,7],[2,7,6],[3,0,4],[3,4,7]
  ];
  tris.forEach((t, idx) => {
    let off = 84 + idx * 50 + 12; // skip normal
    for (const vi of t) {
      view.setFloat32(off, v[vi][0], true);
      view.setFloat32(off + 4, v[vi][1], true);
      view.setFloat32(off + 8, v[vi][2], true);
      off += 12;
    }
  });
  const stlGeo = parseModelArrayBuffer(stlBuf, 'cube_10mm.stl');
  const stlMetrics = calculateMeshMetrics(stlGeo);
  assert.ok(Math.abs(stlMetrics.volumeCm3 - 1.0) < 0.01);

  // Two Production Extension sub-models BOTH using objectid="1" via p:path (no collision overwrite)
  const relsXmlMulti = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;
  const boxVerts20 = `
    <vertex x="0" y="0" z="0" /><vertex x="20" y="0" z="0" />
    <vertex x="20" y="20" z="0" /><vertex x="0" y="20" z="0" />
    <vertex x="0" y="0" z="20" /><vertex x="20" y="0" z="20" />
    <vertex x="20" y="20" z="20" /><vertex x="0" y="20" z="20" />`;
  const boxTris = `
    <triangle v1="0" v2="2" v3="1" /><triangle v1="0" v2="3" v3="2" />
    <triangle v1="4" v2="5" v3="6" /><triangle v1="4" v2="6" v3="7" />
    <triangle v1="0" v2="1" v3="5" /><triangle v1="0" v2="5" v3="4" />
    <triangle v1="1" v2="2" v3="6" /><triangle v1="1" v2="6" v3="5" />
    <triangle v1="2" v2="3" v3="7" /><triangle v1="2" v2="7" v3="6" />
    <triangle v1="3" v2="0" v3="4" /><triangle v1="3" v2="4" v3="7" />`;
  const rootMultiXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
  <resources>
    <object id="10" type="model">
      <components>
        <component p:path="/3D/Objects/object_a.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0" />
      </components>
    </object>
    <object id="20" type="model">
      <components>
        <component p:path="/3D/Objects/object_b.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 40 0 0" />
      </components>
    </object>
  </resources>
  <build>
    <item objectid="10" />
    <item objectid="20" />
  </build>
</model>`;
  const subObjXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <resources><object id="1" type="model"><mesh><vertices>${boxVerts20}</vertices><triangles>${boxTris}</triangles></mesh></object></resources>
</model>`;
  const multiSubBuf = zipSync({
    '_rels/.rels': strToU8(relsXmlMulti),
    '3D/3dmodel.model': strToU8(rootMultiXml),
    '3D/Objects/object_a.model': strToU8(subObjXml),
    '3D/Objects/object_b.model': strToU8(subObjXml)
  }).buffer;
  const multiSubGeo = parseModelArrayBuffer(multiSubBuf, 'collision_test.3mf');
  const multiSubMetrics = calculateMeshMetrics(multiSubGeo);
  assert.strictEqual(multiSubMetrics.triangles, 24, 'Both sub-models must be preserved without objectid="1" overwrite');
  assert.ok(Math.abs(multiSubMetrics.width - 60) < 0.1, `Expected merged X span 60mm, got ${multiSubMetrics.width}`);
  assert.ok(Math.abs(multiSubMetrics.depth - 20) < 0.1, `Expected Y span 20mm, got ${multiSubMetrics.depth}`);
  assert.ok(Math.abs(multiSubMetrics.height - 20) < 0.1, `Expected Z height 20mm, got ${multiSubMetrics.height}`);

  // ZIP magic bytes auto-detection when filename lacks .3mf extension
  const misnamedGeo = parseModelArrayBuffer(mmBuf, 'misnamed_upload.stl');
  const misnamedMetrics = calculateMeshMetrics(misnamedGeo);
  assert.strictEqual(misnamedMetrics.triangles, 12);
  assert.ok(Math.abs(misnamedMetrics.volumeCm3 - 8.0) < 0.01);

  console.log('[PASS] 3MF & STL Model Loader (mm, cm scaling, Bambu Production Extension, duplicate objectid p:path, ZIP sniffing, binary STL)');

  // Real multi-plate ElegooSlicer/OrcaSlicer .3mf + large STL slicing benchmark (if local sample files exist)
  const sample3mfPath = 'C:\\Users\\USER\\Downloads\\@Yousef_Mejahid\\P1_Base1.3mf';
  if (fs.existsSync(sample3mfPath)) {
    const raw3mf = fs.readFileSync(sample3mfPath);
    const p1Geo = parseModelArrayBuffer(raw3mf.buffer.slice(raw3mf.byteOffset, raw3mf.byteOffset + raw3mf.byteLength), 'P1_Base1.3mf');
    assert.strictEqual(p1Geo.userData?.isMultiPlate, true, 'P1_Base1.3mf should be detected as multi-plate 3MF');
    const p1Est = estimatePrintMetrics(p1Geo);
    assert.strictEqual(p1Est.isMultiPlate, true);
    assert.strictEqual(p1Est.fitsBed, true, 'Multi-plate items each fit within 256mm bed');
    console.log(`[PASS] Real sample P1_Base1.3mf (plates=${p1Est.plateCount}, fitsBed=${p1Est.fitsBed}, weight=${p1Est.weightGrams}g)`);
  }

  const sampleStlPath = 'C:\\Users\\USER\\Downloads\\@Yousef_Mejahid\\P1_Base1.stl';
  if (fs.existsSync(sampleStlPath)) {
    const rawStl = fs.readFileSync(sampleStlPath);
    const p1StlGeo = parseModelArrayBuffer(rawStl.buffer.slice(rawStl.byteOffset, rawStl.byteOffset + rawStl.byteLength), 'P1_Base1.stl');
    const t0 = performance.now();
    const sliced = sliceMesh(p1StlGeo, { layerHeight: 0.2, infillPercent: 15, nozzleSize: 0.4 });
    const elapsedMs = performance.now() - t0;
    assert.ok(Array.isArray(sliced?.toolpathLayers) && sliced.toolpathLayers.length > 0, 'sliceMesh should generate toolpath layers');
    assert.ok(elapsedMs < 3000, `sliceMesh took ${elapsedMs.toFixed(0)}ms, expected < 3000ms`);
    console.log(`[PASS] Real sample P1_Base1.stl sliceMesh benchmark (${sliced.toolpathLayers.length} layers in ${elapsedMs.toFixed(0)}ms)`);
  }
}

console.log('\nAll unit tests passed successfully.');
