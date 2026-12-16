import * as THREE from 'three';
import type { ArenaBounds3D } from '../types';

/**
 * Expanded 3D Neon Rift Urban Sector bounds (48 x 36 playable floor).
 */
export const ARENA_BOUNDS: ArenaBounds3D = {
  halfX: 24,
  halfZ: 18,
  wallHeight: 6.5,
};

interface RuinTowerSpec {
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly tiltX: number;
  readonly tiltZ: number;
  readonly rotY: number;
  readonly accent: 'cyan' | 'magenta' | 'violet' | 'none';
}

/** Deterministic shattered cyber-concrete monoliths surrounding all 360° outside the perimeter. */
const RUIN_TOWERS: readonly RuinTowerSpec[] = [
  // North (-Z) skyline
  { x: -42, z: -34, w: 6.2, h: 24, d: 5.8, tiltX: 0.04, tiltZ: -0.05, rotY: 0.14, accent: 'cyan' },
  { x: -30, z: -40, w: 7.4, h: 32, d: 6.6, tiltX: -0.03, tiltZ: 0.02, rotY: -0.08, accent: 'none' },
  { x: -18, z: -36, w: 5.8, h: 28, d: 5.4, tiltX: 0.06, tiltZ: 0.04, rotY: 0.22, accent: 'magenta' },
  { x: -5, z: -44, w: 8.6, h: 38, d: 7.2, tiltX: -0.02, tiltZ: -0.03, rotY: 0.05, accent: 'cyan' },
  { x: 10, z: -38, w: 6.4, h: 29, d: 6.0, tiltX: 0.05, tiltZ: -0.04, rotY: -0.18, accent: 'violet' },
  { x: 23, z: -42, w: 7.8, h: 35, d: 6.8, tiltX: -0.04, tiltZ: 0.05, rotY: 0.12, accent: 'magenta' },
  { x: 38, z: -34, w: 6.0, h: 23, d: 5.6, tiltX: 0.03, tiltZ: 0.06, rotY: -0.25, accent: 'cyan' },

  // South (+Z) skyline
  { x: -40, z: 34, w: 6.4, h: 22, d: 6.0, tiltX: -0.05, tiltZ: -0.03, rotY: -0.2, accent: 'magenta' },
  { x: -24, z: 40, w: 7.2, h: 30, d: 6.4, tiltX: 0.04, tiltZ: 0.04, rotY: 0.16, accent: 'none' },
  { x: -8, z: 38, w: 6.0, h: 26, d: 5.8, tiltX: -0.06, tiltZ: -0.02, rotY: -0.1, accent: 'cyan' },
  { x: 9, z: 43, w: 8.0, h: 34, d: 7.0, tiltX: 0.03, tiltZ: -0.05, rotY: 0.24, accent: 'violet' },
  { x: 25, z: 38, w: 6.6, h: 27, d: 6.2, tiltX: -0.04, tiltZ: 0.03, rotY: -0.15, accent: 'magenta' },
  { x: 42, z: 32, w: 5.8, h: 21, d: 5.4, tiltX: 0.05, tiltZ: 0.05, rotY: 0.3, accent: 'cyan' },

  // West (-X) skyline
  { x: -44, z: -18, w: 6.8, h: 27, d: 6.4, tiltX: -0.03, tiltZ: 0.06, rotY: 0.18, accent: 'violet' },
  { x: -48, z: -2, w: 8.2, h: 36, d: 7.4, tiltX: 0.02, tiltZ: -0.04, rotY: -0.06, accent: 'cyan' },
  { x: -42, z: 15, w: 6.2, h: 25, d: 6.0, tiltX: 0.05, tiltZ: 0.05, rotY: 0.28, accent: 'magenta' },

  // East (+X) skyline
  { x: 44, z: -16, w: 6.6, h: 29, d: 6.2, tiltX: 0.04, tiltZ: -0.05, rotY: -0.22, accent: 'magenta' },
  { x: 48, z: 2, w: 8.4, h: 35, d: 7.2, tiltX: -0.03, tiltZ: 0.04, rotY: 0.11, accent: 'cyan' },
  { x: 42, z: 18, w: 6.0, h: 24, d: 5.8, tiltX: -0.05, tiltZ: -0.04, rotY: -0.16, accent: 'violet' },
];

interface HighwaySegmentSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly len: number;
  readonly w: number;
  readonly rotY: number;
  readonly tiltX: number;
  readonly tiltZ: number;
}

/** Fractured elevated highway overpass decks jutting outside the perimeter. */
const FRACTURED_HIGHWAYS: readonly HighwaySegmentSpec[] = [
  { x: -33, y: 7.5, z: -26, len: 18, w: 5.2, rotY: 0.42, tiltX: 0.12, tiltZ: -0.08 },
  { x: 34, y: 9.2, z: -25, len: 16, w: 5.0, rotY: -0.52, tiltX: -0.1, tiltZ: 0.11 },
  { x: -34, y: 6.8, z: 25, len: 17, w: 5.2, rotY: -0.38, tiltX: -0.14, tiltZ: -0.06 },
  { x: 35, y: 8.4, z: 26, len: 19, w: 5.4, rotY: 0.48, tiltX: 0.09, tiltZ: 0.12 },
];

interface BillboardSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly rotY: number;
  readonly tiltZ: number;
  readonly primaryHex: number;
  readonly secondaryHex: number;
}

/** Tilted original geometric neon billboard truss frames outside the containment wall. */
const NEON_BILLBOARDS: readonly BillboardSpec[] = [
  { x: -29, y: 12.5, z: -22, w: 8.5, h: 4.2, rotY: 0.62, tiltZ: -0.16, primaryHex: 0x22f3ff, secondaryHex: 0xd946ef },
  { x: 28, y: 14.0, z: -23, w: 9.2, h: 4.5, rotY: -0.58, tiltZ: 0.14, primaryHex: 0xf43fff, secondaryHex: 0x38bdf8 },
  { x: -31, y: 11.2, z: 21, w: 8.0, h: 4.0, rotY: 2.45, tiltZ: 0.18, primaryHex: 0xa855f7, secondaryHex: 0x22f3ff },
  { x: 30, y: 13.2, z: 22, w: 8.8, h: 4.2, rotY: -2.42, tiltZ: -0.15, primaryHex: 0x22f3ff, secondaryHex: 0xff2a85 },
  { x: 0, y: 15.8, z: -31, w: 11.5, h: 4.8, rotY: 0.04, tiltZ: -0.09, primaryHex: 0x38f8ff, secondaryHex: 0xe848f5 },
  { x: 0, y: 14.8, z: 31, w: 10.5, h: 4.4, rotY: Math.PI - 0.05, tiltZ: 0.11, primaryHex: 0xe848f5, secondaryHex: 0x22f3ff },
];

/**
 * Generates crisp one-time procedural albedo & emissive textures for the 48x36 Neon Plaza floor.
 */
function createPlazaFloorTextures(
  repeatX: number,
  repeatZ: number,
): { colorMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  if (cCtx) {
    cCtx.fillStyle = '#070b18';
    cCtx.fillRect(0, 0, size, size);

    // Subtle dark composite slab sheen
    const slabGrad = cCtx.createLinearGradient(0, 0, size, size);
    slabGrad.addColorStop(0, 'rgba(22, 36, 68, 0.24)');
    slabGrad.addColorStop(0.5, 'rgba(9, 14, 32, 0.08)');
    slabGrad.addColorStop(1, 'rgba(26, 22, 62, 0.22)');
    cCtx.fillStyle = slabGrad;
    cCtx.fillRect(6, 6, size - 12, size - 12);

    // Fine quarter-tile architectural seams
    cCtx.strokeStyle = 'rgba(42, 160, 225, 0.09)';
    cCtx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      if (i === 2) continue;
      const p = (size * i) / 4;
      cCtx.beginPath();
      cCtx.moveTo(p, 0);
      cCtx.lineTo(p, size);
      cCtx.moveTo(0, p);
      cCtx.lineTo(size, p);
      cCtx.stroke();
    }

    // Half-tile subdivision grid
    cCtx.strokeStyle = 'rgba(40, 200, 245, 0.18)';
    cCtx.lineWidth = 2;
    cCtx.beginPath();
    cCtx.moveTo(size * 0.5, 0);
    cCtx.lineTo(size * 0.5, size);
    cCtx.moveTo(0, size * 0.5);
    cCtx.lineTo(size, size * 0.5);
    cCtx.stroke();

    // Primary slab border
    cCtx.strokeStyle = 'rgba(56, 226, 255, 0.42)';
    cCtx.lineWidth = 4;
    cCtx.strokeRect(2, 2, size - 4, size - 4);
  }

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d');
  if (eCtx) {
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    // Soft glowing half-tile cross
    eCtx.strokeStyle = 'rgba(0, 180, 235, 0.14)';
    eCtx.lineWidth = 2;
    eCtx.beginPath();
    eCtx.moveTo(size * 0.5, 0);
    eCtx.lineTo(size * 0.5, size);
    eCtx.moveTo(0, size * 0.5);
    eCtx.lineTo(size, size * 0.5);
    eCtx.stroke();

    // Luminous primary tile seams
    eCtx.strokeStyle = 'rgba(24, 228, 255, 0.46)';
    eCtx.lineWidth = 3;
    eCtx.strokeRect(1.5, 1.5, size - 3, size - 3);

    // Subtle corner nodes
    eCtx.fillStyle = 'rgba(170, 248, 255, 0.85)';
    eCtx.fillRect(0, 0, 8, 8);
    eCtx.fillRect(size - 8, 0, 8, 8);
    eCtx.fillRect(0, size - 8, 8, 8);
    eCtx.fillRect(size - 8, size - 8, 8, 8);

    // Tiny center cross-dot
    eCtx.fillStyle = 'rgba(190, 120, 255, 0.36)';
    eCtx.fillRect(size * 0.5 - 3, size * 0.5 - 3, 6, 6);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(repeatX, repeatZ);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(repeatX, repeatZ);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;

  return { colorMap, emissiveMap };
}

/**
 * Generates a crisp one-time procedural chevron corner decal texture for the 4 sector corners.
 */
function createCornerChevronTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Nested sleek cyber chevrons pointing toward (+X, +Y)
    const strokes: readonly [number, string, number][] = [
      [18, 'rgba(34, 243, 255, 0.68)', 8],
      [54, 'rgba(217, 70, 239, 0.52)', 6],
      [88, 'rgba(56, 220, 255, 0.28)', 4],
    ];
    for (let i = 0; i < strokes.length; i++) {
      const [inset, color, lw] = strokes[i];
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(inset, size - inset - 28);
      ctx.lineTo(inset, inset);
      ctx.lineTo(size - inset - 28, inset);
      ctx.stroke();
    }

    // Subtle diagonal hazard/sector hash ticks
    ctx.strokeStyle = 'rgba(34, 243, 255, 0.34)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const d = 118 + i * 24;
      ctx.beginPath();
      ctx.moveTo(d, 22);
      ctx.lineTo(d + 18, 40);
      ctx.moveTo(22, d);
      ctx.lineTo(40, d + 18);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a one-time linear fade CanvasTexture for soft additive neon light bleed strips.
 */
function createEdgeGlowTexture(r: number, g: number, b: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.58)`);
    grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.20)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a one-time radial sky-rift aperture glow texture for the overhead anomaly.
 */
function createSkyRiftGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 8, c, c, c);
    grad.addColorStop(0, 'rgba(180, 245, 255, 0.34)');
    grad.addColorStop(0.26, 'rgba(56, 225, 255, 0.22)');
    grad.addColorStop(0.55, 'rgba(192, 68, 245, 0.16)');
    grad.addColorStop(0.82, 'rgba(92, 32, 180, 0.06)');
    grad.addColorStop(1, 'rgba(10, 12, 30, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a one-time distant abyss perspective grid texture.
 */
function createVoidFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#040611';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(56, 170, 235, 0.18)';
    ctx.lineWidth = 2;
    const step = size / 8;
    for (let i = 0; i <= 8; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds an expanded, spacious, original 3D Neon Rift / Hollow-inspired Urban Sector.
 * All geometries, materials, textures, and lights are allocated ONCE (zero per-frame allocations).
 */
export function createNeonSpaceGroup(bounds: ArenaBounds3D): THREE.Group {
  const group = new THREE.Group();
  group.name = 'NeonRiftSectorWorld';

  const width = bounds.halfX * 2;
  const depth = bounds.halfZ * 2;
  const wallH = bounds.wallHeight;

  // --- Shared Neon & Structural Materials (allocated ONCE) ---
  const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x22f3ff });
  const cyanCoreMat = new THREE.MeshBasicMaterial({ color: 0xebffff });
  const magentaNeonMat = new THREE.MeshBasicMaterial({ color: 0xe848f5 });
  const violetNeonMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
  const hotPinkCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe4ff });

  const casingMat = new THREE.MeshStandardMaterial({
    color: 0x0d1228,
    roughness: 0.38,
    metalness: 0.78,
  });
  const ruinConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x080c1e,
    roughness: 0.74,
    metalness: 0.32,
  });
  const highwayDeckMat = new THREE.MeshStandardMaterial({
    color: 0x0c1126,
    roughness: 0.62,
    metalness: 0.48,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1836,
    emissive: 0x09112b,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.16,
    roughness: 0.14,
    metalness: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // --- 1. Balanced Atmospheric Lighting for 48 x 36 Space ---
  const hemiLight = new THREE.HemisphereLight(0x4f7ad8, 0x0a071c, 1.05);
  hemiLight.position.set(0, 26, 0);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xd8f3ff, 1.3);
  keyLight.position.set(16, 28, 18);
  group.add(keyLight);

  const overheadRiftLight = new THREE.PointLight(0x00e5ff, 6.5, 58, 1.35);
  overheadRiftLight.position.set(0, 12.5, 0);
  group.add(overheadRiftLight);

  const perimeterLights: readonly [number, number, number, number][] = [
    [-bounds.halfX + 1.5, 4.4, 0, 0x00e5ff],
    [bounds.halfX - 1.5, 4.4, 0, 0x00e5ff],
    [0, 4.4, -bounds.halfZ + 1.5, 0xd946ef],
    [0, 4.4, bounds.halfZ - 1.5, 0xa855f7],
  ];
  for (let i = 0; i < perimeterLights.length; i++) {
    const [lx, ly, lz, color] = perimeterLights[i];
    const light = new THREE.PointLight(color, 4.6, 38, 1.45);
    light.position.set(lx, ly, lz);
    group.add(light);
  }

  // --- 2. Expanded Neon Plaza Floor (48 x 36) + Architectural Lane & Corner Markings ---
  const { colorMap, emissiveMap } = createPlazaFloorTextures(12, 9);
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({
      map: colorMap,
      emissive: new THREE.Color(0x00d8ff),
      emissiveMap,
      emissiveIntensity: 0.68,
      roughness: 0.28,
      metalness: 0.6,
    }),
  );
  floorMesh.rotation.x = -Math.PI * 0.5;
  floorMesh.position.y = 0;
  group.add(floorMesh);

  // Suspended sub-floor obsidian platform plinth with neon under-edge trim
  const plinthMesh = new THREE.Mesh(
    new THREE.BoxGeometry(width + 2.4, 1.35, depth + 2.4),
    casingMat,
  );
  plinthMesh.position.y = -0.69;
  group.add(plinthMesh);

  const underRailXGeo = new THREE.BoxGeometry(width + 2.5, 0.08, 0.08);
  const underRailZGeo = new THREE.BoxGeometry(0.08, 0.08, depth + 2.5);
  for (let s = -1; s <= 1; s += 2) {
    const ux = new THREE.Mesh(underRailXGeo, violetNeonMat);
    ux.position.set(0, -1.2, s * (bounds.halfZ + 1.22));
    group.add(ux);

    const uz = new THREE.Mesh(underRailZGeo, cyanNeonMat);
    uz.position.set(s * (bounds.halfX + 1.22), -1.2, 0);
    group.add(uz);
  }

  // Central Plaza Rift Medallion Rings (flush on floor, wide-open walkable)
  const centerRingCyanMat = new THREE.MeshBasicMaterial({
    color: 0x22f3ff,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const centerRingMagMat = new THREE.MeshBasicMaterial({
    color: 0xd946ef,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const medRing1 = new THREE.Mesh(new THREE.RingGeometry(5.15, 5.32, 64), centerRingCyanMat);
  medRing1.rotation.x = -Math.PI * 0.5;
  medRing1.position.y = 0.012;
  group.add(medRing1);

  const medRing2 = new THREE.Mesh(new THREE.RingGeometry(6.85, 6.96, 64), centerRingMagMat);
  medRing2.rotation.x = -Math.PI * 0.5;
  medRing2.position.y = 0.012;
  group.add(medRing2);

  // Glowing urban transit lane accents radiating from center medallion to the 4 cardinal gates
  const laneXGeo = new THREE.PlaneGeometry(bounds.halfX - 7.6, 0.14);
  const laneZGeo = new THREE.PlaneGeometry(0.14, bounds.halfZ - 7.6);
  const laneOffsets: readonly number[] = [-1.9, 1.9];
  for (let i = 0; i < laneOffsets.length; i++) {
    const off = laneOffsets[i];
    for (let dir = -1; dir <= 1; dir += 2) {
      const lx = new THREE.Mesh(laneXGeo, centerRingCyanMat);
      lx.rotation.x = -Math.PI * 0.5;
      lx.position.set(dir * (7.2 + (bounds.halfX - 7.6) * 0.5), 0.013, off);
      group.add(lx);

      const lz = new THREE.Mesh(laneZGeo, centerRingMagMat);
      lz.rotation.x = -Math.PI * 0.5;
      lz.position.set(off, 0.013, dir * (7.2 + (bounds.halfZ - 7.6) * 0.5));
      group.add(lz);
    }
  }

  // Subtle sector corner chevron markings in all 4 plaza corners
  const chevronTex = createCornerChevronTexture();
  const chevronMat = new THREE.MeshBasicMaterial({
    map: chevronTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const chevronGeo = new THREE.PlaneGeometry(5.6, 5.6);
  const cornerChevrons: readonly [number, number, number][] = [
    [-bounds.halfX + 3.4, -bounds.halfZ + 3.4, 0],
    [bounds.halfX - 3.4, -bounds.halfZ + 3.4, -Math.PI * 0.5],
    [bounds.halfX - 3.4, bounds.halfZ - 3.4, Math.PI],
    [-bounds.halfX + 3.4, bounds.halfZ - 3.4, Math.PI * 0.5],
  ];
  for (let i = 0; i < cornerChevrons.length; i++) {
    const [cx, cz, rotZ] = cornerChevrons[i];
    const chev = new THREE.Mesh(chevronGeo, chevronMat);
    chev.rotation.x = -Math.PI * 0.5;
    chev.rotation.z = rotZ;
    chev.position.set(cx, 0.014, cz);
    group.add(chev);
  }

  // --- 3. Bright Cyan/Magenta Perimeter Floor Border Trim & Soft Inward Floor Bleed ---
  const trimThickness = 0.11;
  const trimHeight = 0.085;
  const horizTrimGeo = new THREE.BoxGeometry(width + trimThickness * 2, trimHeight, trimThickness);
  const horizCoreGeo = new THREE.BoxGeometry(width + trimThickness, trimHeight * 0.45, trimThickness * 0.45);
  const sideTrimGeo = new THREE.BoxGeometry(trimThickness, trimHeight, depth);
  const sideCoreGeo = new THREE.BoxGeometry(trimThickness * 0.45, trimHeight * 0.45, depth);

  for (let s = -1; s <= 1; s += 2) {
    const barZ = new THREE.Mesh(horizTrimGeo, cyanNeonMat);
    barZ.position.set(0, trimHeight * 0.5, s * bounds.halfZ);
    group.add(barZ);

    const coreZ = new THREE.Mesh(horizCoreGeo, cyanCoreMat);
    coreZ.position.set(0, trimHeight * 0.72, s * bounds.halfZ);
    group.add(coreZ);

    const barX = new THREE.Mesh(sideTrimGeo, cyanNeonMat);
    barX.position.set(s * bounds.halfX, trimHeight * 0.5, 0);
    group.add(barX);

    const coreX = new THREE.Mesh(sideCoreGeo, cyanCoreMat);
    coreX.position.set(s * bounds.halfX, trimHeight * 0.72, 0);
    group.add(coreX);
  }

  const cyanGlowTex = createEdgeGlowTexture(0, 232, 255);
  const floorBleedMat = new THREE.MeshBasicMaterial({
    map: cyanGlowTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bleedDepth = 2.0;
  const horizBleedGeo = new THREE.PlaneGeometry(width, bleedDepth);
  const sideBleedGeo = new THREE.PlaneGeometry(depth, bleedDepth);

  const backBleed = new THREE.Mesh(horizBleedGeo, floorBleedMat);
  backBleed.rotation.x = -Math.PI * 0.5;
  backBleed.position.set(0, 0.014, -bounds.halfZ + bleedDepth * 0.5);
  group.add(backBleed);

  const frontBleed = new THREE.Mesh(horizBleedGeo, floorBleedMat);
  frontBleed.rotation.x = -Math.PI * 0.5;
  frontBleed.rotation.z = Math.PI;
  frontBleed.position.set(0, 0.014, bounds.halfZ - bleedDepth * 0.5);
  group.add(frontBleed);

  const leftBleed = new THREE.Mesh(sideBleedGeo, floorBleedMat);
  leftBleed.rotation.x = -Math.PI * 0.5;
  leftBleed.rotation.z = -Math.PI * 0.5;
  leftBleed.position.set(-bounds.halfX + bleedDepth * 0.5, 0.014, 0);
  group.add(leftBleed);

  const rightBleed = new THREE.Mesh(sideBleedGeo, floorBleedMat);
  rightBleed.rotation.x = -Math.PI * 0.5;
  rightBleed.rotation.z = Math.PI * 0.5;
  rightBleed.position.set(bounds.halfX - bleedDepth * 0.5, 0.014, 0);
  group.add(rightBleed);

  // --- 4. 360° Rift Containment Perimeter (All 4 Sides Symmetrical) ---
  const cornerPillarH = wallH + 1.4;
  const cornerBodyGeo = new THREE.BoxGeometry(0.74, cornerPillarH, 0.74);
  const cornerStripGeo = new THREE.BoxGeometry(0.14, cornerPillarH - 0.3, 0.14);
  const cornerCoreGeo = new THREE.BoxGeometry(0.055, cornerPillarH - 0.35, 0.055);
  const cornerCollarGeo = new THREE.BoxGeometry(0.96, 0.24, 0.96);

  const corners: readonly [number, number][] = [
    [-bounds.halfX - 0.32, -bounds.halfZ - 0.32],
    [bounds.halfX + 0.32, -bounds.halfZ - 0.32],
    [-bounds.halfX - 0.32, bounds.halfZ + 0.32],
    [bounds.halfX + 0.32, bounds.halfZ + 0.32],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [cx, cz] = corners[i];
    const col = new THREE.Mesh(cornerBodyGeo, casingMat);
    col.position.set(cx, cornerPillarH * 0.5, cz);
    group.add(col);

    const collar = new THREE.Mesh(cornerCollarGeo, cyanNeonMat);
    collar.position.set(cx, 0.16, cz);
    group.add(collar);

    const sx = cx > 0 ? -0.34 : 0.34;
    const sz = cz > 0 ? -0.34 : 0.34;
    const strip = new THREE.Mesh(cornerStripGeo, magentaNeonMat);
    strip.position.set(cx + sx, cornerPillarH * 0.5, cz + sz);
    group.add(strip);

    const core = new THREE.Mesh(cornerCoreGeo, hotPinkCoreMat);
    core.position.set(cx + sx * 1.04, cornerPillarH * 0.5, cz + sz * 1.04);
    group.add(core);
  }

  // Intermediate sleek containment pylons on all 4 sides (forming cardinal gate portals)
  const pylonBodyGeo = new THREE.BoxGeometry(0.38, wallH + 0.35, 0.38);
  const pylonStripGeo = new THREE.BoxGeometry(0.08, wallH, 0.08);
  const zSidePylonXs: readonly number[] = [-16, -8, -4, 4, 8, 16];
  for (let s = -1; s <= 1; s += 2) {
    const pz = s * (bounds.halfZ + 0.24);
    const innerZ = s * (bounds.halfZ + 0.04);
    for (let i = 0; i < zSidePylonXs.length; i++) {
      const px = zSidePylonXs[i];
      const isGate = Math.abs(px) === 4;
      const body = new THREE.Mesh(pylonBodyGeo, casingMat);
      body.scale.y = isGate ? 1.14 : 1.0;
      body.position.set(px, (wallH + 0.35) * body.scale.y * 0.5, pz);
      group.add(body);

      const strip = new THREE.Mesh(pylonStripGeo, isGate ? cyanNeonMat : violetNeonMat);
      strip.scale.y = isGate ? 1.14 : 1.0;
      strip.position.set(px, wallH * strip.scale.y * 0.5, innerZ);
      group.add(strip);
    }
  }

  const xSidePylonZs: readonly number[] = [-10, -3.8, 3.8, 10];
  for (let s = -1; s <= 1; s += 2) {
    const px = s * (bounds.halfX + 0.24);
    const innerX = s * (bounds.halfX + 0.04);
    for (let i = 0; i < xSidePylonZs.length; i++) {
      const pz = xSidePylonZs[i];
      const isGate = Math.abs(pz) < 5;
      const body = new THREE.Mesh(pylonBodyGeo, casingMat);
      body.scale.y = isGate ? 1.14 : 1.0;
      body.position.set(px, (wallH + 0.35) * body.scale.y * 0.5, pz);
      group.add(body);

      const strip = new THREE.Mesh(pylonStripGeo, isGate ? magentaNeonMat : violetNeonMat);
      strip.scale.y = isGate ? 1.14 : 1.0;
      strip.position.set(innerX, wallH * strip.scale.y * 0.5, pz);
      group.add(strip);
    }
  }

  // Translucent dark-glass rift barriers + 3 horizontal glowing energy rails on ALL 4 walls
  const zGlassGeo = new THREE.PlaneGeometry(width, wallH);
  const xGlassGeo = new THREE.PlaneGeometry(depth, wallH);
  const zBeamGeo = new THREE.BoxGeometry(width + 0.8, 0.3, 0.38);
  const xBeamGeo = new THREE.BoxGeometry(0.38, 0.3, depth + 0.8);
  const zRailGeo = new THREE.BoxGeometry(width, 0.055, 0.055);
  const xRailGeo = new THREE.BoxGeometry(0.055, 0.055, depth);
  const railHeights: readonly [number, THREE.Material][] = [
    [1.65, cyanNeonMat],
    [3.8, violetNeonMat],
    [wallH, magentaNeonMat],
  ];

  for (let s = -1; s <= 1; s += 2) {
    const glassZ = new THREE.Mesh(zGlassGeo, glassMat);
    glassZ.position.set(0, wallH * 0.5, s * (bounds.halfZ + 0.03));
    group.add(glassZ);

    const beamZ = new THREE.Mesh(zBeamGeo, casingMat);
    beamZ.position.set(0, wallH + 0.16, s * (bounds.halfZ + 0.2));
    group.add(beamZ);

    const glassX = new THREE.Mesh(xGlassGeo, glassMat);
    glassX.rotation.y = Math.PI * 0.5;
    glassX.position.set(s * (bounds.halfX + 0.03), wallH * 0.5, 0);
    group.add(glassX);

    const beamX = new THREE.Mesh(xBeamGeo, casingMat);
    beamX.position.set(s * (bounds.halfX + 0.2), wallH + 0.16, 0);
    group.add(beamX);

    for (let r = 0; r < railHeights.length; r++) {
      const [ry, mat] = railHeights[r];
      const railZ = new THREE.Mesh(zRailGeo, mat);
      railZ.position.set(0, ry, s * (bounds.halfZ + 0.05));
      group.add(railZ);

      const railX = new THREE.Mesh(xRailGeo, mat);
      railX.position.set(s * (bounds.halfX + 0.05), ry, 0);
      group.add(railX);
    }
  }

  // --- 5. Outside-the-Perimeter Shattered Urban-Rift Ruins ---
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const accentStripGeo = new THREE.BoxGeometry(0.14, 1, 0.14);

  for (let i = 0; i < RUIN_TOWERS.length; i++) {
    const t = RUIN_TOWERS[i];
    const towerGroup = new THREE.Group();
    towerGroup.position.set(t.x, -4.0, t.z);
    towerGroup.rotation.set(t.tiltX, t.rotY, t.tiltZ);

    const mainBody = new THREE.Mesh(unitBoxGeo, ruinConcreteMat);
    mainBody.scale.set(t.w, t.h, t.d);
    mainBody.position.y = t.h * 0.5;
    towerGroup.add(mainBody);

    // Sheared stepped ruined top block
    const topCap = new THREE.Mesh(unitBoxGeo, casingMat);
    topCap.scale.set(t.w * 0.62, t.h * 0.18, t.d * 0.68);
    topCap.position.set(t.w * 0.14, t.h + t.h * 0.06, -t.d * 0.1);
    topCap.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;
    towerGroup.add(topCap);

    if (t.accent !== 'none') {
      const stripMat =
        t.accent === 'cyan'
          ? cyanNeonMat
          : t.accent === 'magenta'
            ? magentaNeonMat
            : violetNeonMat;
      // Place vertical strip facing inward toward arena center
      const toCenterLen = Math.hypot(t.x, t.z) || 1;
      const inX = -t.x / toCenterLen;
      const inZ = -t.z / toCenterLen;
      const strip = new THREE.Mesh(accentStripGeo, stripMat);
      strip.scale.set(1, t.h * 0.66, 1);
      strip.position.set(inX * (t.w * 0.52), t.h * 0.55, inZ * (t.d * 0.52));
      towerGroup.add(strip);
    }

    group.add(towerGroup);
  }

  // Fractured Elevated Highway Piers & Tilted Overpass Decks
  const pierGeo = new THREE.BoxGeometry(1.4, 14, 1.4);
  for (let i = 0; i < FRACTURED_HIGHWAYS.length; i++) {
    const h = FRACTURED_HIGHWAYS[i];
    const hwGroup = new THREE.Group();
    hwGroup.position.set(h.x, h.y, h.z);
    hwGroup.rotation.set(h.tiltX, h.rotY, h.tiltZ);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(h.len, 0.65, h.w), highwayDeckMat);
    hwGroup.add(deck);

    // Glowing highway side guardrail strips
    const edgeGeo = new THREE.BoxGeometry(h.len * 0.94, 0.1, 0.12);
    const edge1 = new THREE.Mesh(edgeGeo, i % 2 === 0 ? cyanNeonMat : magentaNeonMat);
    edge1.position.set(0, 0.4, h.w * 0.48);
    hwGroup.add(edge1);

    const edge2 = new THREE.Mesh(edgeGeo, violetNeonMat);
    edge2.position.set(0, 0.4, -h.w * 0.48);
    hwGroup.add(edge2);

    // Support piers dropping into the void
    const pier1 = new THREE.Mesh(pierGeo, ruinConcreteMat);
    pier1.position.set(-h.len * 0.28, -7.2, 0);
    hwGroup.add(pier1);

    const pier2 = new THREE.Mesh(pierGeo, ruinConcreteMat);
    pier2.position.set(h.len * 0.24, -7.2, 0);
    hwGroup.add(pier2);

    group.add(hwGroup);
  }

  // Tilted Neon Billboard Frames (original abstract geometric neon bars — zero text)
  for (let i = 0; i < NEON_BILLBOARDS.length; i++) {
    const bb = NEON_BILLBOARDS[i];
    const bbGroup = new THREE.Group();
    bbGroup.position.set(bb.x, bb.y, bb.z);
    bbGroup.rotation.set(0, bb.rotY, bb.tiltZ);

    const frameBacking = new THREE.Mesh(
      new THREE.BoxGeometry(bb.w, bb.h, 0.24),
      casingMat,
    );
    bbGroup.add(frameBacking);

    const primaryMat = new THREE.MeshBasicMaterial({ color: bb.primaryHex });
    const secondaryMat = new THREE.MeshBasicMaterial({
      color: bb.secondaryHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Outer luminous border rails
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(bb.w + 0.18, 0.14, 0.3), primaryMat);
    topBar.position.y = bb.h * 0.5;
    bbGroup.add(topBar);

    const botBar = new THREE.Mesh(new THREE.BoxGeometry(bb.w + 0.18, 0.14, 0.3), primaryMat);
    botBar.position.y = -bb.h * 0.5;
    bbGroup.add(botBar);

    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, bb.h, 0.3), primaryMat);
    leftBar.position.x = -bb.w * 0.5;
    bbGroup.add(leftBar);

    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, bb.h, 0.3), primaryMat);
    rightBar.position.x = bb.w * 0.5;
    bbGroup.add(rightBar);

    // Abstract neon geometric bars inside billboard face
    const facePanel = new THREE.Mesh(
      new THREE.PlaneGeometry(bb.w * 0.88, bb.h * 0.74),
      secondaryMat,
    );
    facePanel.position.z = 0.16;
    bbGroup.add(facePanel);

    const slashBar = new THREE.Mesh(
      new THREE.BoxGeometry(bb.w * 0.65, 0.22, 0.1),
      cyanCoreMat,
    );
    slashBar.position.set(0, 0.2, 0.22);
    slashBar.rotation.z = -0.14;
    bbGroup.add(slashBar);

    // Support mast down to the abyss
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.45, 16, 0.45), ruinConcreteMat);
    mast.position.set(0, -bb.h * 0.5 - 8, -0.15);
    bbGroup.add(mast);

    group.add(bbGroup);
  }

  // --- 6. Floating Geometric Data-Blocks & Crystal Shards Suspended Around Perimeter Sky ---
  const dataCubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const dataCubeEdgesGeo = new THREE.EdgesGeometry(dataCubeGeo);
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);

  const floatBlockMat = new THREE.MeshStandardMaterial({
    color: 0x0b132b,
    emissive: 0x081a38,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.72,
  });
  const cyanEdgeLineMat = new THREE.LineBasicMaterial({ color: 0x38f8ff });
  const magEdgeLineMat = new THREE.LineBasicMaterial({ color: 0xf43fff });
  const shardCyanMat = new THREE.MeshStandardMaterial({
    color: 0x22f3ff,
    emissive: 0x00d4ff,
    emissiveIntensity: 1.25,
    roughness: 0.15,
    metalness: 0.5,
    flatShading: true,
  });
  const shardMagMat = new THREE.MeshStandardMaterial({
    color: 0xe848f5,
    emissive: 0xd946ef,
    emissiveIntensity: 1.25,
    roughness: 0.15,
    metalness: 0.5,
    flatShading: true,
  });

  const floatingCount = 42;
  for (let i = 0; i < floatingCount; i++) {
    const angle = (i / floatingCount) * Math.PI * 2 + (i % 3) * 0.14;
    const radScale = 1.18 + ((i * 37) % 100) * 0.0082;
    const fx = Math.cos(angle) * bounds.halfX * radScale * 1.08;
    const fz = Math.sin(angle) * bounds.halfZ * radScale * 1.15;
    const fy = 4.5 + ((i * 53) % 100) * 0.21;

    if (i % 3 === 0) {
      // Floating angular crystal shard
      const shard = new THREE.Mesh(
        crystalGeo,
        i % 2 === 0 ? shardCyanMat : shardMagMat,
      );
      const s = 0.45 + ((i * 29) % 100) * 0.008;
      shard.scale.set(s * 0.55, s * 1.85, s * 0.55);
      shard.position.set(fx, fy, fz);
      shard.rotation.set((i * 0.7) % 3, (i * 1.1) % 6, (i * 0.5) % 3);
      group.add(shard);
    } else {
      // Floating wireframe-trimmed data block
      const block = new THREE.Mesh(dataCubeGeo, floatBlockMat);
      const sx = 0.75 + ((i * 19) % 100) * 0.015;
      const sy = i % 2 === 0 ? sx : sx * 0.38;
      const sz = 0.75 + ((i * 41) % 100) * 0.014;
      block.scale.set(sx, sy, sz);
      block.position.set(fx, fy, fz);
      block.rotation.set((i * 0.43) % 3, (i * 0.89) % 6, (i * 0.61) % 3);

      const wire = new THREE.LineSegments(
        dataCubeEdgesGeo,
        i % 2 === 0 ? cyanEdgeLineMat : magEdgeLineMat,
      );
      wire.scale.setScalar(1.01);
      block.add(wire);
      group.add(block);
    }
  }

  // --- 7. Overhead Neon Rift Sky Anomaly (Concentric Tilted Neon Rings at y ~ 22..28) ---
  const skyAnomalyGroup = new THREE.Group();
  skyAnomalyGroup.position.set(0, 24.5, 0);
  group.add(skyAnomalyGroup);

  // Outer magenta-violet anomaly ring
  const outerRiftRing = new THREE.Mesh(
    new THREE.TorusGeometry(18.5, 0.22, 12, 96),
    magentaNeonMat,
  );
  outerRiftRing.rotation.set(Math.PI * 0.5 + 0.24, 0.14, -0.18);
  skyAnomalyGroup.add(outerRiftRing);

  const outerRiftHalo = new THREE.Mesh(
    new THREE.TorusGeometry(18.5, 0.72, 8, 96),
    new THREE.MeshBasicMaterial({
      color: 0xd946ef,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  outerRiftHalo.rotation.copy(outerRiftRing.rotation);
  skyAnomalyGroup.add(outerRiftHalo);

  // Middle radiant cyan anomaly ring (counter-tilted)
  const midRiftRing = new THREE.Mesh(
    new THREE.TorusGeometry(13.2, 0.19, 12, 84),
    cyanNeonMat,
  );
  midRiftRing.rotation.set(Math.PI * 0.5 - 0.3, -0.22, 0.26);
  midRiftRing.position.y = 1.1;
  skyAnomalyGroup.add(midRiftRing);

  const midRiftHalo = new THREE.Mesh(
    new THREE.TorusGeometry(13.2, 0.62, 8, 84),
    new THREE.MeshBasicMaterial({
      color: 0x22f3ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  midRiftHalo.rotation.copy(midRiftRing.rotation);
  midRiftHalo.position.copy(midRiftRing.position);
  skyAnomalyGroup.add(midRiftHalo);

  // Inner white-cyan high-energy core ring
  const innerRiftRing = new THREE.Mesh(
    new THREE.TorusGeometry(7.8, 0.15, 10, 72),
    cyanCoreMat,
  );
  innerRiftRing.rotation.set(Math.PI * 0.5 + 0.42, 0.35, -0.3);
  innerRiftRing.position.y = 2.0;
  skyAnomalyGroup.add(innerRiftRing);

  // Soft overhead radial rift glow canopy
  const skyRiftTex = createSkyRiftGlowTexture();
  const skyCanopy = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 54),
    new THREE.MeshBasicMaterial({
      map: skyRiftTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  skyCanopy.rotation.x = Math.PI * 0.5;
  skyCanopy.position.y = 2.6;
  skyAnomalyGroup.add(skyCanopy);

  // --- 8. Deep Abyssal Cyber-Grid Void Plane Beneath the Suspended Sector ---
  const voidTex = createVoidFloorTexture();
  const voidFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshBasicMaterial({
      map: voidTex,
      color: 0x3b6cb8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  voidFloor.rotation.x = -Math.PI * 0.5;
  voidFloor.position.y = -4.2;
  group.add(voidFloor);

  return group;
}
