// src/slicer/STLViewer.jsx
// Interactive 3D STL Model & Slicer Viewer for Centurai Print OS

import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { parseModelArrayBuffer } from './modelLoader.js';
import {
  autoOrientForPrinting,
  rotateModelOnBed,
  estimatePrintMetrics,
  sliceMesh,
  generateElegooGcode
} from './slicerEngine.js';

export function resolveColorHex(colorVal) {
  if (!colorVal) return 0x1e232a;
  if (typeof colorVal === 'number') return colorVal;
  const s = String(colorVal).toLowerCase().trim();
  if (s.startsWith('#')) {
    const parsed = parseInt(s.replace('#', ''), 16);
    if (!isNaN(parsed)) return parsed;
  }
  if (s.includes('white') || s.includes('marble')) return 0xf1f5f9;
  if (s.includes('black') || s.includes('carbon') || s.includes('obsidian')) return 0x1e232a;
  if (s.includes('orange') || s.includes('mclaren')) return 0xff8000;
  if (s.includes('silver') || s.includes('grey') || s.includes('gray') || s.includes('titanium')) return 0x94a3b8;
  if (s.includes('red') || s.includes('crimson')) return 0xef4444;
  if (s.includes('blue') || s.includes('sky') || s.includes('cobalt')) return 0x3b82f6;
  if (s.includes('green') || s.includes('emerald')) return 0x10b981;
  if (s.includes('yellow')) return 0xeab308;
  if (s.includes('purple')) return 0x8b5cf6;
  return 0x1e232a;
}

const STLViewer = forwardRef(function STLViewer({
  file,
  fileUrl,
  color = 'Black',
  infillPercent = 20,
  materialKey = 'pla',
  pricePerGram = 3.5,
  pricingSettings = null,
  layerHeight = 0.20,
  nozzleSize = 0.40,
  enableSupports = true,
  scaleFactor = 1,
  printerId = 'centauri_carbon',
  onMetricsChange,
  showSlicerControls = false,
  height = '280px',
  compact = false
}, ref) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const controlsRef = useRef(null);
  const modelGroupRef = useRef(null);
  const toolpathGroupRef = useRef(null);
  const geometryRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Loading 3D model...');
  const [loadError, setLoadError] = useState(null);
  const [viewMode, setViewMode] = useState('model'); // 'model' | 'toolpath'
  const [sliceData, setSliceData] = useState(null);
  const [liveMetrics, setLiveMetrics] = useState(null);
  const [activeLayer, setActiveLayer] = useState(1);
  const [maxLayers, setMaxLayers] = useState(1);
  const [soloLayer, setSoloLayer] = useState(false);
  const [isSlicing, setIsSlicing] = useState(false);

  // Auto-frame camera based on model size
  function autoFrameCamera(geo) {
    if (!geo || !controlsRef.current || !cameraRef.current) return;
    geo.computeBoundingBox();
    const bbox = geo.boundingBox;
    const s = Number.isFinite(Number(scaleFactor)) && Number(scaleFactor) > 0 ? Number(scaleFactor) : 1;
    const sx = Math.max(1, (bbox.max.x - bbox.min.x) * s);
    const sy = Math.max(1, (bbox.max.y - bbox.min.y) * s);
    const sz = Math.max(1, (bbox.max.z - bbox.min.z) * s);
    const modelMax = Math.max(sx, sy, sz);

    const targetY = Math.max(2, sy * 0.45);
    controlsRef.current.target.set(0, targetY, 0);

    // Position camera so both small and large models frame cleanly inside the viewport
    const dist = Math.max(24, modelMax * 1.85);
    cameraRef.current.position.set(dist * 0.72, dist * 0.65, dist * 0.82);
    cameraRef.current.near = 1;
    cameraRef.current.far = 4000;
    cameraRef.current.updateProjectionMatrix();
    controlsRef.current.update();
  }

  // Initialize Three.js Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const getH = () => {
      if (typeof height === 'number') return height;
      if (typeof height === 'string' && height.endsWith('px')) return parseInt(height, 10);
      return container.clientHeight && container.clientHeight > 50 ? container.clientHeight : 400;
    };

    const width = container.clientWidth || 300;
    const h = getH();

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0f14);
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(40, width / h, 1, 4000);
    camera.position.set(130, 120, 160);
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 + 0.05; // Bed floor clamp
    controls.minDistance = 20;
    controls.maxDistance = 1200;
    controls.target.set(0, 15, 0);
    controlsRef.current = controls;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(150, 260, 180);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x4070a0, 0.65);
    fillLight.position.set(-140, 120, -140);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight(0xff8000, 1.4, 400);
    rimLight.position.set(0, 140, -160);
    scene.add(rimLight);

    // Build Plate (Centauri Carbon 256x256mm)
    const bedGroup = new THREE.Group();
    const bedW = 256, bedD = 256;

    // PEI textured surface plate
    const bedGeo = new THREE.BoxGeometry(bedW, 2, bedD);
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      roughness: 0.85,
      metalness: 0.2
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.position.y = -1;
    bedMesh.receiveShadow = true;
    bedGroup.add(bedMesh);

    // Grid lines (25.6mm squares = 10x10 divisions on 256mm bed)
    const grid = new THREE.GridHelper(bedW, 10, 0xff8000, 0x27303d);
    grid.position.y = 0.05;
    bedGroup.add(grid);

    // Border
    const borderGeo = new THREE.BufferGeometry();
    const hw = bedW / 2, hd = bedD / 2;
    const borderPts = new Float32Array([
      -hw, 0.1, -hd,   hw, 0.1, -hd,
       hw, 0.1, -hd,   hw, 0.1,  hd,
       hw, 0.1,  hd,  -hw, 0.1,  hd,
      -hw, 0.1,  hd,  -hw, 0.1, -hd
    ]);
    borderGeo.setAttribute('position', new THREE.BufferAttribute(borderPts, 3));
    const borderLine = new THREE.LineSegments(borderGeo, new THREE.LineBasicMaterial({ color: 0xff8000, linewidth: 2 }));
    bedGroup.add(borderLine);

    scene.add(bedGroup);

    // Groups for model and toolpaths
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    const toolpathGroup = new THREE.Group();
    scene.add(toolpathGroup);
    toolpathGroupRef.current = toolpathGroup;

    // Animation Loop
    let animId;
    function animate() {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    // Handle Resize
    const resizeObserver = new ResizeObserver(() => {
      if (!container || !renderer || !camera) return;
      const newW = container.clientWidth || 300;
      const newH = getH();
      if (newW > 0 && newH > 0) {
        camera.aspect = newW / newH;
        camera.updateProjectionMatrix();
        renderer.setSize(newW, newH);
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [height]);

  // Load and Parse STL / 3MF File
  useEffect(() => {
    if (!file && !fileUrl) {
      clearModel();
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setLoadingText('Loading & orienting 3D model...');

    if (file instanceof File) {
      file.arrayBuffer()
        .then((buffer) => {
          if (cancelled) return;
          const geo = parseModelArrayBuffer(buffer, file.name);
          applyGeometry(geo);
        })
        .catch((err) => {
          console.error('Error parsing 3D model:', err);
          if (!cancelled) {
            setLoadError(err?.message || 'Could not parse 3D model preview.');
            setLoading(false);
          }
        });
    } else if (typeof fileUrl === 'string' && fileUrl.trim()) {
      fetch(fileUrl)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((buffer) => {
          if (cancelled) return;
          const geo = parseModelArrayBuffer(buffer, fileUrl);
          applyGeometry(geo);
        })
        .catch((err) => {
          console.error('Error loading remote 3D model:', err);
          if (!cancelled) {
            setLoadError(err?.message || 'Could not load 3D model from URL.');
            setLoading(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [file, fileUrl]);

  // Update mesh color when color prop changes
  useEffect(() => {
    if (modelGroupRef.current) {
      const colorHex = resolveColorHex(color);
      modelGroupRef.current.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material.color.set(colorHex);
          child.material.needsUpdate = true;
        }
      });
    }
  }, [color]);

  // Re-estimate metrics & update visual scale when settings or scaleFactor change
  useEffect(() => {
    const s = Number.isFinite(Number(scaleFactor)) && Number(scaleFactor) > 0 ? Number(scaleFactor) : 1;
    if (modelGroupRef.current) {
      modelGroupRef.current.scale.set(s, s, s);
    }
    if (!geometryRef.current) return;
    autoFrameCamera(geometryRef.current);
    const est = estimatePrintMetrics(geometryRef.current, {
      infillPercent,
      materialKey,
      pricePerGram,
      ...(pricingSettings ? { pricingSettings } : {}),
      layerHeight,
      nozzleSize: nozzleSize || (layerHeight <= 0.10 ? 0.20 : 0.40),
      enableSupports,
      scaleFactor: s,
      printerId
    });
    setLiveMetrics(est);
    if (onMetricsChange) onMetricsChange(est);
  }, [infillPercent, materialKey, pricePerGram, pricingSettings?.micro_order_weight_threshold, pricingSettings?.micro_order_flat_price, layerHeight, nozzleSize, enableSupports, scaleFactor, printerId]);

  function disposeGroupResources(group) {
    if (!group) return;
    group.traverse((child) => {
      if (child.geometry && typeof child.geometry.dispose === 'function') {
        child.geometry.dispose();
      }
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m && typeof m.dispose === 'function' && m.dispose());
        } else if (typeof child.material.dispose === 'function') {
          child.material.dispose();
        }
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  // Clear 3D model
  function clearModel() {
    disposeGroupResources(modelGroupRef.current);
    clearToolpaths();
    if (geometryRef.current && typeof geometryRef.current.dispose === 'function') {
      geometryRef.current.dispose();
    }
    geometryRef.current = null;
    setSliceData(null);
    setLiveMetrics(null);
  }

  function clearToolpaths() {
    disposeGroupResources(toolpathGroupRef.current);
  }

  // Apply geometry to scene
  function applyGeometry(geo) {
    clearModel();
    geo.computeVertexNormals();

    // Auto-orient for optimal Elegoo Centauri Carbon FDM printing (balanced adhesion & minimal supports)
    autoOrientForPrinting(geo);

    geometryRef.current = geo;

    // Ensure grounded at y = 0 and centered horizontally on 256 x 256 mm build plate
    geo.computeBoundingBox();
    const bbox = geo.boundingBox;
    const cx = (bbox.max.x + bbox.min.x) / 2;
    const cy = bbox.min.y;
    const cz = (bbox.max.z + bbox.min.z) / 2;
    geo.translate(-cx, -cy, -cz);
    geo.computeBoundingBox();

    // Material with chosen filament color aesthetic
    const mat = new THREE.MeshStandardMaterial({
      color: resolveColorHex(color),
      metalness: 0.25,
      roughness: 0.35
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const s = Number.isFinite(Number(scaleFactor)) && Number(scaleFactor) > 0 ? Number(scaleFactor) : 1;
    modelGroupRef.current.scale.set(s, s, s);
    modelGroupRef.current.add(mesh);

    // Auto-frame camera so model is prominent and clean
    autoFrameCamera(geo);

    // Estimate print metrics with supports and active settings
    const est = estimatePrintMetrics(geo, {
      infillPercent,
      materialKey,
      pricePerGram,
      ...(pricingSettings ? { pricingSettings } : {}),
      layerHeight,
      nozzleSize: nozzleSize || (layerHeight <= 0.10 ? 0.20 : 0.40),
      enableSupports,
      scaleFactor: s,
      printerId
    });
    setLiveMetrics(est);
    if (onMetricsChange) onMetricsChange(est);

    setLoading(false);
  }

  // Slice model on demand for toolpath visualization
  function handleSliceNow() {
    if (!geometryRef.current || isSlicing) return;
    setIsSlicing(true);
    setLoadingText('Slicing layers...');

    setTimeout(() => {
      try {
        const res = sliceMesh(geometryRef.current, {
          infillPercent,
          materialKey,
          pricePerGram,
          ...(pricingSettings ? { pricingSettings } : {}),
          layerHeight,
          nozzleSize: nozzleSize || (layerHeight <= 0.10 ? 0.20 : 0.40),
          enableSupports,
          printerId
        });
        setSliceData(res);
        setLiveMetrics(res);
        setMaxLayers(res.numLayers);
        setActiveLayer(res.numLayers);
        renderToolpaths(res);
        setViewMode('toolpath');
        if (modelGroupRef.current) modelGroupRef.current.visible = false;
        if (toolpathGroupRef.current) toolpathGroupRef.current.visible = true;
        if (onMetricsChange) onMetricsChange(res);
      } catch (err) {
        console.error('Slicing error:', err);
      }
      setIsSlicing(false);
    }, 50);
  }

  // Render toolpaths into Three.js lines
  function renderToolpaths(res) {
    clearToolpaths();

    const outerMat = new THREE.LineBasicMaterial({ color: 0xff8000, linewidth: 2 });
    const innerMat = new THREE.LineBasicMaterial({ color: 0xffd700, linewidth: 1 });
    const infillMat = new THREE.LineBasicMaterial({ color: 0x00d2ff, linewidth: 1 });
    const skinMat = new THREE.LineBasicMaterial({ color: 0xe0245e, linewidth: 1 });

    res.toolpathLayers.forEach((layer) => {
      const layerGroup = new THREE.Group();
      layerGroup.name = `layer_${layer.layerIndex}`;
      layerGroup.userData = { layerIndex: layer.layerIndex };

      // Outer wall
      if (layer.outerWall && layer.outerWall.length > 0) {
        const pts = [];
        layer.outerWall.forEach((seg) => {
          pts.push(new THREE.Vector3(seg[0].x, seg[0].z, seg[0].y));
          pts.push(new THREE.Vector3(seg[1].x, seg[1].z, seg[1].y));
        });
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        layerGroup.add(new THREE.LineSegments(geo, outerMat));
      }

      // Inner wall
      if (layer.innerWall && layer.innerWall.length > 0) {
        const pts = [];
        layer.innerWall.forEach((seg) => {
          pts.push(new THREE.Vector3(seg[0].x, seg[0].z, seg[0].y));
          pts.push(new THREE.Vector3(seg[1].x, seg[1].z, seg[1].y));
        });
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        layerGroup.add(new THREE.LineSegments(geo, innerMat));
      }

      // Infill
      if (layer.infill && layer.infill.length > 0) {
        const pts = [];
        layer.infill.forEach((seg) => {
          pts.push(new THREE.Vector3(seg[0].x, seg[0].z, seg[0].y));
          pts.push(new THREE.Vector3(seg[1].x, seg[1].z, seg[1].y));
        });
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        layerGroup.add(new THREE.LineSegments(geo, layer.isSolid ? skinMat : infillMat));
      }

      toolpathGroupRef.current.add(layerGroup);
    });

    filterLayers(res.numLayers, false);
  }

  // Filter layer visibility
  function filterLayers(currentL, isSolo) {
    if (!toolpathGroupRef.current) return;
    toolpathGroupRef.current.children.forEach((grp) => {
      const idx = grp.userData.layerIndex;
      if (isSolo) {
        grp.visible = idx === currentL;
      } else {
        grp.visible = idx <= currentL;
      }
    });
  }

  // Switch view mode
  function handleToggleMode(mode) {
    setViewMode(mode);
    if (mode === 'model') {
      if (modelGroupRef.current) modelGroupRef.current.visible = true;
      if (toolpathGroupRef.current) toolpathGroupRef.current.visible = false;
    } else {
      if (!sliceData) {
        handleSliceNow();
      } else {
        if (modelGroupRef.current) modelGroupRef.current.visible = false;
        if (toolpathGroupRef.current) toolpathGroupRef.current.visible = true;
      }
    }
  }

  // Update scene mesh & recalculate metrics on orientation changes
  function updateModelSceneAndMetrics(geo) {
    if (!geo) return;
    if (modelGroupRef.current) {
      while (modelGroupRef.current.children.length > 0) {
        modelGroupRef.current.remove(modelGroupRef.current.children[0]);
      }

      const hexColor = resolveColorHex(color);
      const mat = new THREE.MeshStandardMaterial({
        color: hexColor,
        roughness: 0.38,
        metalness: 0.22,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      modelGroupRef.current.add(mesh);

      const wireMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 });
      const wireGeo = new THREE.WireframeGeometry(geo);
      const wireLine = new THREE.LineSegments(wireGeo, wireMat);
      modelGroupRef.current.add(wireLine);
    }

    if (viewMode === 'toolpath') {
      setViewMode('model');
      if (toolpathGroupRef.current) toolpathGroupRef.current.visible = false;
      if (modelGroupRef.current) modelGroupRef.current.visible = true;
      setSliceData(null);
    }

    const calculated = estimatePrintMetrics(geo, {
      materialKey,
      pricePerGram,
      ...(pricingSettings ? { pricingSettings } : {}),
      infillPercent,
      layerHeight,
      nozzleSize: nozzleSize || (layerHeight <= 0.10 ? 0.20 : 0.40),
      enableSupports,
      printerId
    });

    setLiveMetrics(calculated);
    if (onMetricsChange) {
      onMetricsChange(calculated);
    }
  }

  // Tashkeel auto-print surface alignment
  function handleAutoOrient() {
    if (!geometryRef.current) return;
    autoOrientForPrinting(geometryRef.current);
    updateModelSceneAndMetrics(geometryRef.current);
    autoFrameCamera(geometryRef.current);
  }

  // Rotate model 90 degrees on bed (Tashkeel rotateX mechanism)
  function handleRotate90() {
    if (!geometryRef.current) return;
    rotateModelOnBed(geometryRef.current, 'x', -Math.PI / 2);
    updateModelSceneAndMetrics(geometryRef.current);
    autoFrameCamera(geometryRef.current);
  }

  // Reset Camera View
  function handleResetCamera() {
    if (geometryRef.current) {
      autoFrameCamera(geometryRef.current);
    } else if (controlsRef.current && cameraRef.current) {
      cameraRef.current.position.set(130, 120, 160);
      controlsRef.current.target.set(0, 15, 0);
      controlsRef.current.update();
    }
  }

  // Expose slicing & G-code methods via ref
  useImperativeHandle(ref, () => ({
    slice: handleSliceNow,
    getSliceResult: () => sliceData,
    generateGcode: (name) => sliceData ? generateElegooGcode(sliceData, name) : null,
    resetCamera: handleResetCamera,
    autoFrame: () => autoFrameCamera(geometryRef.current),
    autoOrient: handleAutoOrient,
    rotate90: handleRotate90
  }));

  const mDims = liveMetrics?.metrics;
  const modelG = liveMetrics ? Number(liveMetrics.modelWeightGrams ?? liveMetrics.weightGrams ?? 0) : 0;
  const supportG = liveMetrics && enableSupports ? Number(liveMetrics.supportWeightGrams ?? 0) : 0;
  const totalG = liveMetrics ? Number(liveMetrics.totalWeightGrams ?? (modelG + supportG)) : 0;

  return (
    <div style={{ position: 'relative', width: '100%', height, minHeight: typeof height === 'number' ? height : undefined, borderRadius: 'var(--radius-sm)', overflow: 'hidden', border: '1px solid var(--border-glass)', background: 'rgba(10, 12, 16, 0.85)' }}>
      {/* 3D Canvas Mount Point */}
      <div ref={mountRef} style={{ width: '100%', height: '100%', minHeight: '100%' }} />

      {/* Loading Overlay */}
      {(loading || isSlicing) && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(10, 12, 16, 0.8)', backdropFilter: 'blur(8px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
          <div style={{ width: 32, height: 32, border: '3px solid rgba(255, 128, 0, 0.2)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', marginBottom: 12 }} />
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{loadingText}</span>
        </div>
      )}

      {/* Parse / Load Error Overlay */}
      {!loading && !isSlicing && loadError && (
        <div role="alert" style={{ position: 'absolute', inset: 0, background: 'rgba(10, 12, 16, 0.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20, textAlign: 'center', zIndex: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#ff6b6b', marginBottom: 6 }}>3D Preview Unavailable</span>
          <span style={{ fontSize: 12, color: '#cbd5e1', maxWidth: 320 }}>{loadError}</span>
        </div>
      )}

      {/* Top Floating Controls Bar */}
      <div style={{ position: 'absolute', top: 12, left: 12, right: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', pointerEvents: 'none', zIndex: 5, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ pointerEvents: 'auto', display: 'flex', gap: 6, background: 'rgba(20, 25, 35, 0.8)', backdropFilter: 'blur(12px)', padding: '4px 8px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-glass)' }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '4px 10px', fontSize: 11, background: viewMode === 'model' ? 'var(--accent)' : 'transparent', color: viewMode === 'model' ? '#000' : 'var(--text-primary)', border: 'none', borderRadius: 'var(--radius-full)', fontWeight: 700 }}
            onClick={() => handleToggleMode('model')}
          >
            3D Model
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '4px 10px', fontSize: 11, background: viewMode === 'toolpath' ? 'var(--accent)' : 'transparent', color: viewMode === 'toolpath' ? '#000' : 'var(--text-primary)', border: 'none', borderRadius: 'var(--radius-full)', fontWeight: 700 }}
            onClick={() => handleToggleMode('toolpath')}
          >
            {sliceData ? 'Toolpath' : 'Slice Preview'}
          </button>
        </div>

        <div style={{ pointerEvents: 'auto', display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm btn-glass"
            style={{ padding: '4px 10px', fontSize: 11, borderRadius: 'var(--radius-full)' }}
            onClick={handleAutoOrient}
            title="Auto Print Surface: Place largest flat face on bed"
          >
            Auto Orient
          </button>
          <button
            type="button"
            className="btn btn-sm btn-glass"
            style={{ padding: '4px 10px', fontSize: 11, borderRadius: 'var(--radius-full)' }}
            onClick={handleRotate90}
            title="Rotate model 90 degrees around X"
          >
            Rotate 90°
          </button>
          <button
            type="button"
            className="btn btn-sm btn-glass"
            style={{ padding: '4px 10px', fontSize: 11, borderRadius: 'var(--radius-full)' }}
            onClick={handleResetCamera}
            title="Reset Camera & Center Model"
          >
            Reset View
          </button>
        </div>
      </div>

      {/* Bottom Slicer Telemetry Badge (Oriented Dimensions, Model Mass & Support Mass) */}
      {liveMetrics && mDims && viewMode === 'model' && !compact && (
        <div
          style={{
            position: 'absolute',
            bottom: 10,
            left: 10,
            right: 10,
            pointerEvents: 'none',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            padding: '6px 12px',
            borderRadius: 10,
            background: 'rgba(14, 18, 26, 0.86)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            fontSize: 11,
            color: '#cbd5e1',
            zIndex: 5
          }}
        >
          <span>
            Oriented: <strong style={{ color: '#ffffff' }}>{mDims.width} x {mDims.depth} x {mDims.height} mm</strong>
          </span>
          <span>
            Model: <strong style={{ color: '#ffffff' }}>{modelG.toFixed(1)}g</strong>
            {' | '}
            Supports: <strong style={{ color: enableSupports ? '#34d399' : '#94a3b8' }}>
              {enableSupports ? `${supportG.toFixed(1)}g` : 'Off'}
            </strong>
            {' | '}
            Total: <strong style={{ color: 'var(--accent, #ff8000)' }}>{totalG.toFixed(1)}g</strong>
          </span>
        </div>
      )}

      {/* Bottom Toolpath Layer Slider (visible when in toolpath mode) */}
      {viewMode === 'toolpath' && sliceData && (
        <div style={{ position: 'absolute', bottom: 12, left: 12, right: 12, background: 'rgba(20, 25, 35, 0.9)', backdropFilter: 'blur(16px)', padding: '8px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-glass)', display: 'flex', alignItems: 'center', gap: 12, zIndex: 5 }}>
          <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--accent)', fontWeight: 700, minWidth: 90 }}>
            Layer {activeLayer}/{maxLayers}
          </span>
          <input
            type="range"
            min={1}
            max={maxLayers}
            value={activeLayer}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setActiveLayer(val);
              filterLayers(val, soloLayer);
            }}
            style={{ flex: 1, height: 4, accentColor: 'var(--accent)', cursor: 'pointer' }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer', margin: 0, whiteSpace: 'nowrap' }}>
            <input
              type="checkbox"
              checked={soloLayer}
              onChange={(e) => {
                setSoloLayer(e.target.checked);
                filterLayers(activeLayer, e.target.checked);
              }}
              style={{ accentColor: 'var(--accent)' }}
            />
            Solo
          </label>
        </div>
      )}
    </div>
  );
});

export default STLViewer;