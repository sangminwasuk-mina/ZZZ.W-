import * as THREE from 'three';
import type { ArenaBounds3D } from '../types';

/**
 * Playable 3D neon chamber bounds centered around origin (0, 0, 0).
 */
export const ARENA_BOUNDS: ArenaBounds3D = {
  halfX: 11,
  halfZ: 8,
  wallHeight: 4.5,
};

interface MonolithSpec {
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly accent: 'cyan' | 'magenta' | 'none';
}

/** Deterministic distant cyber-neon skyline monoliths outside the chamber. */
const DISTANT_MONOLITHS: readonly MonolithSpec[] = [
  { x: -24, z: -22, w: 3.6, h: 14, d: 3.6, accent: 'cyan' },
  { x: -17, z: -25, w: 4.2, h: 20, d: 4.0, accent: 'none' },
  { x: -10, z: -23, w: 3.4, h: 17, d: 3.4, accent: 'magenta' },
  { x: -3, z: -27, w: 5.0, h: 23, d: 4.2, accent: 'cyan' },
  { x: 5, z: -24, w: 3.8, h: 18, d: 3.6, accent: 'none' },
  { x: 12, z: -26, w: 4.4, h: 21, d: 4.0, accent: 'magenta' },
  { x: 19, z: -22, w: 3.6, h: 15, d: 3.6, accent: 'cyan' },
  { x: 26, z: -24, w: 4.0, h: 13, d: 3.8, accent: 'none' },
  { x: -26, z: -10, w: 3.5, h: 12, d: 3.5, accent: 'magenta' },
  { x: -28, z: 0, w: 4.0, h: 10, d: 4.0, accent: 'none' },
  { x: 26, z: -10, w: 3.5, h: 13, d: 3.5, accent: 'cyan' },
  { x: 28, z: 1, w: 4.0, h: 10, d: 4.0, accent: 'none' },
];

/**
 * Generates a crisp one-time procedural dark neon grid CanvasTexture for the chamber floor.
 */
function createFloorGridTextures(
  repeatX: number,
  repeatZ: number,
): { colorMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 512;

  // Base obsidian albedo + subtle panel grid
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  if (cCtx) {
    cCtx.fillStyle = '#070b1a';
    cCtx.fillRect(0, 0, size, size);

    // Subtle interior panel shading
    const panelGrad = cCtx.createLinearGradient(0, 0, size, size);
    panelGrad.addColorStop(0, 'rgba(18, 32, 62, 0.24)');
    panelGrad.addColorStop(0.5, 'rgba(8, 13, 30, 0.08)');
    panelGrad.addColorStop(1, 'rgba(20, 26, 56, 0.22)');
    cCtx.fillStyle = panelGrad;
    cCtx.fillRect(8, 8, size - 16, size - 16);

    // Secondary half-tile subdivision lines
    cCtx.strokeStyle = 'rgba(34, 190, 235, 0.14)';
    cCtx.lineWidth = 2;
    cCtx.beginPath();
    cCtx.moveTo(size * 0.5, 0);
    cCtx.lineTo(size * 0.5, size);
    cCtx.moveTo(0, size * 0.5);
    cCtx.lineTo(size, size * 0.5);
    cCtx.stroke();

    // Primary crisp tile border lines
    cCtx.strokeStyle = 'rgba(42, 224, 255, 0.42)';
    cCtx.lineWidth = 4;
    cCtx.strokeRect(2, 2, size - 4, size - 4);
  }

  // Companion emissive map so grid lines emit a restrained neon cyan sheen
  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d');
  if (eCtx) {
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    // Subtle mid cross
    eCtx.strokeStyle = 'rgba(0, 175, 225, 0.14)';
    eCtx.lineWidth = 2;
    eCtx.beginPath();
    eCtx.moveTo(size * 0.5, 0);
    eCtx.lineTo(size * 0.5, size);
    eCtx.moveTo(0, size * 0.5);
    eCtx.lineTo(size, size * 0.5);
    eCtx.stroke();

    // Soft glowing primary tile edge
    eCtx.strokeStyle = 'rgba(20, 225, 255, 0.52)';
    eCtx.lineWidth = 3;
    eCtx.strokeRect(1.5, 1.5, size - 3, size - 3);

    // Crisp corner intersection micro-nodes
    eCtx.fillStyle = 'rgba(155, 248, 255, 0.85)';
    eCtx.fillRect(0, 0, 8, 8);
    eCtx.fillRect(size - 8, 0, 8, 8);
    eCtx.fillRect(0, size - 8, 8, 8);
    eCtx.fillRect(size - 8, size - 8, 8, 8);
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
 * Generates a one-time distant abyss perspective grid fading radially into midnight-indigo.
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

    ctx.strokeStyle = 'rgba(56, 170, 235, 0.16)';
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
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds ONE sleek, atmospheric, original 3D neon chamber + dark midnight-indigo backdrop.
 * All geometries, materials, textures, and lights are allocated ONCE.
 */
export function createNeonSpaceGroup(bounds: ArenaBounds3D): THREE.Group {
  const group = new THREE.Group();
  group.name = 'NeonSpaceWorld';

  const width = bounds.halfX * 2;
  const depth = bounds.halfZ * 2;
  const wallH = bounds.wallHeight;

  // --- 1. Atmospheric Chamber & Rim Lighting (allocated once) ---
  const hemiLight = new THREE.HemisphereLight(0x4570c8, 0x09071a, 0.95);
  hemiLight.position.set(0, 18, 0);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xd4f2ff, 1.25);
  keyLight.position.set(9, 18, 12);
  group.add(keyLight);

  const centerCyanLight = new THREE.PointLight(0x00e5ff, 4.0, 28, 1.4);
  centerCyanLight.position.set(0, 4.6, 0);
  group.add(centerCyanLight);

  const leftMagentaLight = new THREE.PointLight(0xd946ef, 3.6, 22, 1.5);
  leftMagentaLight.position.set(-bounds.halfX + 0.8, 2.8, -bounds.halfZ + 0.8);
  group.add(leftMagentaLight);

  const rightMagentaLight = new THREE.PointLight(0xa855f7, 3.6, 22, 1.5);
  rightMagentaLight.position.set(bounds.halfX - 0.8, 2.8, -bounds.halfZ + 0.8);
  group.add(rightMagentaLight);

  // --- 2. Crisp Dark Neon Grid Floor ---
  const { colorMap, emissiveMap } = createFloorGridTextures(bounds.halfX, bounds.halfZ);
  const floorGeo = new THREE.PlaneGeometry(width, depth);
  const floorMat = new THREE.MeshStandardMaterial({
    map: colorMap,
    emissive: new THREE.Color(0x00d8ff),
    emissiveMap,
    emissiveIntensity: 0.72,
    roughness: 0.3,
    metalness: 0.58,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI * 0.5;
  floorMesh.position.y = 0;
  group.add(floorMesh);

  // Dark obsidian structural sub-floor plinth beneath the chamber
  const plinthGeo = new THREE.BoxGeometry(width + 1.2, 0.44, depth + 1.2);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x080c1d,
    roughness: 0.5,
    metalness: 0.75,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.y = -0.23;
  group.add(plinthMesh);

  // --- 3. Glowing Cyan Floor Perimeter Trims & Soft Floor Bleed ---
  const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x22f3ff });
  const cyanCoreMat = new THREE.MeshBasicMaterial({ color: 0xe8ffff });
  const trimThickness = 0.085;
  const trimHeight = 0.07;

  const horizTrimGeo = new THREE.BoxGeometry(width + trimThickness * 2, trimHeight, trimThickness);
  const horizCoreGeo = new THREE.BoxGeometry(width + trimThickness, trimHeight * 0.45, trimThickness * 0.45);
  const sideTrimGeo = new THREE.BoxGeometry(trimThickness, trimHeight, depth);
  const sideCoreGeo = new THREE.BoxGeometry(trimThickness * 0.45, trimHeight * 0.45, depth);

  const zEdges: readonly number[] = [-bounds.halfZ, bounds.halfZ];
  for (let i = 0; i < zEdges.length; i++) {
    const zPos = zEdges[i];
    const bar = new THREE.Mesh(horizTrimGeo, cyanNeonMat);
    bar.position.set(0, trimHeight * 0.5, zPos);
    group.add(bar);

    const core = new THREE.Mesh(horizCoreGeo, cyanCoreMat);
    core.position.set(0, trimHeight * 0.72, zPos);
    group.add(core);
  }

  const xEdges: readonly number[] = [-bounds.halfX, bounds.halfX];
  for (let i = 0; i < xEdges.length; i++) {
    const xPos = xEdges[i];
    const bar = new THREE.Mesh(sideTrimGeo, cyanNeonMat);
    bar.position.set(xPos, trimHeight * 0.5, 0);
    group.add(bar);

    const core = new THREE.Mesh(sideCoreGeo, cyanCoreMat);
    core.position.set(xPos, trimHeight * 0.72, 0);
    group.add(core);
  }

  // Soft additive inward floor glow strips along the 4 edges (zero post-processing needed)
  const cyanGlowTex = createEdgeGlowTexture(0, 232, 255);
  const floorBleedMat = new THREE.MeshBasicMaterial({
    map: cyanGlowTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bleedDepth = 1.45;
  const horizBleedGeo = new THREE.PlaneGeometry(width, bleedDepth);
  const sideBleedGeo = new THREE.PlaneGeometry(depth, bleedDepth);

  // Back edge bleed (+Z inward)
  const backBleed = new THREE.Mesh(horizBleedGeo, floorBleedMat);
  backBleed.rotation.x = -Math.PI * 0.5;
  backBleed.position.set(0, 0.012, -bounds.halfZ + bleedDepth * 0.5);
  group.add(backBleed);

  // Front edge bleed (-Z inward)
  const frontBleed = new THREE.Mesh(horizBleedGeo, floorBleedMat);
  frontBleed.rotation.x = -Math.PI * 0.5;
  frontBleed.rotation.z = Math.PI;
  frontBleed.position.set(0, 0.012, bounds.halfZ - bleedDepth * 0.5);
  group.add(frontBleed);

  // Left edge bleed (+X inward)
  const leftBleed = new THREE.Mesh(sideBleedGeo, floorBleedMat);
  leftBleed.rotation.x = -Math.PI * 0.5;
  leftBleed.rotation.z = -Math.PI * 0.5;
  leftBleed.position.set(-bounds.halfX + bleedDepth * 0.5, 0.012, 0);
  group.add(leftBleed);

  // Right edge bleed (-X inward)
  const rightBleed = new THREE.Mesh(sideBleedGeo, floorBleedMat);
  rightBleed.rotation.x = -Math.PI * 0.5;
  rightBleed.rotation.z = Math.PI * 0.5;
  rightBleed.position.set(bounds.halfX - bleedDepth * 0.5, 0.012, 0);
  group.add(rightBleed);

  // --- 4. Vertical Magenta / Violet Neon Corner & Wall Pillars ---
  const casingMat = new THREE.MeshStandardMaterial({
    color: 0x0d1126,
    roughness: 0.38,
    metalness: 0.78,
  });
  const magentaNeonMat = new THREE.MeshBasicMaterial({ color: 0xe848f5 });
  const violetNeonMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
  const hotPinkCoreMat = new THREE.MeshBasicMaterial({ color: 0xffdfff });

  const cornerBodyGeo = new THREE.BoxGeometry(0.46, wallH + 0.25, 0.46);
  const cornerGlowStripGeo = new THREE.BoxGeometry(0.11, wallH - 0.1, 0.11);
  const cornerHotCoreGeo = new THREE.BoxGeometry(0.045, wallH - 0.14, 0.045);

  const corners: readonly [number, number][] = [
    [-bounds.halfX - 0.16, -bounds.halfZ - 0.16],
    [bounds.halfX + 0.16, -bounds.halfZ - 0.16],
    [-bounds.halfX - 0.16, bounds.halfZ + 0.16],
    [bounds.halfX + 0.16, bounds.halfZ + 0.16],
  ];

  for (let i = 0; i < corners.length; i++) {
    const [cx, cz] = corners[i];
    const isFront = cz > 0;
    const pillarScaleY = isFront ? 0.42 : 1.0; // Front corners sleeker so angled camera has open sightlines
    const h = (wallH + 0.25) * pillarScaleY;

    const pillar = new THREE.Mesh(cornerBodyGeo, casingMat);
    pillar.scale.y = pillarScaleY;
    pillar.position.set(cx, h * 0.5, cz);
    group.add(pillar);

    // Inner-facing luminous magenta vertical strip
    const sx = cx > 0 ? -0.21 : 0.21;
    const sz = cz > 0 ? -0.21 : 0.21;
    const strip = new THREE.Mesh(cornerGlowStripGeo, magentaNeonMat);
    strip.scale.y = pillarScaleY;
    strip.position.set(cx + sx, h * 0.5, cz + sz);
    group.add(strip);

    const core = new THREE.Mesh(cornerHotCoreGeo, hotPinkCoreMat);
    core.scale.y = pillarScaleY;
    core.position.set(cx + sx * 1.05, h * 0.5, cz + sz * 1.05);
    group.add(core);
  }

  // Secondary vertical wall ribs along back wall and side walls
  const ribBodyGeo = new THREE.BoxGeometry(0.24, wallH, 0.24);
  const ribStripGeo = new THREE.BoxGeometry(0.06, wallH - 0.2, 0.06);

  const backRibXs: readonly number[] = [-bounds.halfX * 0.5, 0, bounds.halfX * 0.5];
  for (let i = 0; i < backRibXs.length; i++) {
    const rx = backRibXs[i];
    const rib = new THREE.Mesh(ribBodyGeo, casingMat);
    rib.position.set(rx, wallH * 0.5, -bounds.halfZ - 0.14);
    group.add(rib);

    const strip = new THREE.Mesh(ribStripGeo, violetNeonMat);
    strip.position.set(rx, wallH * 0.5, -bounds.halfZ - 0.01);
    group.add(strip);
  }

  const sideRibZs: readonly number[] = [-bounds.halfZ * 0.35, bounds.halfZ * 0.35];
  for (let i = 0; i < sideRibZs.length; i++) {
    const rz = sideRibZs[i];
    for (let s = 0; s < 2; s++) {
      const sign = s === 0 ? -1 : 1;
      const rib = new THREE.Mesh(ribBodyGeo, casingMat);
      rib.position.set(sign * (bounds.halfX + 0.14), wallH * 0.5, rz);
      group.add(rib);

      const strip = new THREE.Mesh(ribStripGeo, violetNeonMat);
      strip.position.set(sign * (bounds.halfX + 0.01), wallH * 0.5, rz);
      group.add(strip);
    }
  }

  // --- 5. Translucent Dark Obsidian Glass Walls & Upper Structural Header Beams ---
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1630,
    emissive: 0x090f28,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.22,
    roughness: 0.15,
    metalness: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Back wall glass
  const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(width, wallH), glassMat);
  backGlass.position.set(0, wallH * 0.5, -bounds.halfZ - 0.02);
  group.add(backGlass);

  // Left & right side wall glass
  const sideGlassGeo = new THREE.PlaneGeometry(depth, wallH);
  const leftGlass = new THREE.Mesh(sideGlassGeo, glassMat);
  leftGlass.rotation.y = Math.PI * 0.5;
  leftGlass.position.set(-bounds.halfX - 0.02, wallH * 0.5, 0);
  group.add(leftGlass);

  const rightGlass = new THREE.Mesh(sideGlassGeo, glassMat);
  rightGlass.rotation.y = -Math.PI * 0.5;
  rightGlass.position.set(bounds.halfX + 0.02, wallH * 0.5, 0);
  group.add(rightGlass);

  // Front edge sleek low translucent barrier (keeps camera sightline 100% open)
  const frontLipH = 0.48;
  const frontLip = new THREE.Mesh(new THREE.PlaneGeometry(width, frontLipH), glassMat);
  frontLip.position.set(0, frontLipH * 0.5, bounds.halfZ + 0.02);
  group.add(frontLip);

  // Upper dark structural beams + thin violet neon top rails along back & sides
  const backBeam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.24, 0.32), casingMat);
  backBeam.position.set(0, wallH + 0.12, -bounds.halfZ - 0.14);
  group.add(backBeam);

  const backTopRail = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.055, 0.055), violetNeonMat);
  backTopRail.position.set(0, wallH, -bounds.halfZ - 0.02);
  group.add(backTopRail);

  const sideBeamGeo = new THREE.BoxGeometry(0.32, 0.24, depth + 0.3);
  const sideTopRailGeo = new THREE.BoxGeometry(0.055, 0.055, depth + 0.1);
  for (let s = 0; s < 2; s++) {
    const sign = s === 0 ? -1 : 1;
    const beam = new THREE.Mesh(sideBeamGeo, casingMat);
    beam.position.set(sign * (bounds.halfX + 0.14), wallH + 0.12, 0);
    group.add(beam);

    const rail = new THREE.Mesh(sideTopRailGeo, violetNeonMat);
    rail.position.set(sign * (bounds.halfX + 0.02), wallH, 0);
    group.add(rail);
  }

  // --- 6. Distant Midnight-Indigo Neon Void Floor & Cyber-Skyline Silhouettes ---
  const voidTex = createVoidFloorTexture();
  const voidFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 150),
    new THREE.MeshBasicMaterial({
      map: voidTex,
      color: 0x3b6cb8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  voidFloor.rotation.x = -Math.PI * 0.5;
  voidFloor.position.y = -0.85;
  group.add(voidFloor);

  // Subtle ambient horizon glow backdrop ribbons behind the chamber
  const magentaGlowTex = createEdgeGlowTexture(217, 70, 239);
  const horizonGlowMat = new THREE.MeshBasicMaterial({
    map: magentaGlowTex,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const horizonGlowPlane = new THREE.Mesh(new THREE.PlaneGeometry(76, 16), horizonGlowMat);
  horizonGlowPlane.rotation.z = Math.PI;
  horizonGlowPlane.position.set(0, 7.2, -29);
  group.add(horizonGlowPlane);

  const monolithMat = new THREE.MeshStandardMaterial({
    color: 0x070a1b,
    roughness: 0.72,
    metalness: 0.35,
  });
  const monolithGeo = new THREE.BoxGeometry(1, 1, 1);
  const accentStripGeo = new THREE.BoxGeometry(0.1, 1, 0.1);

  for (let i = 0; i < DISTANT_MONOLITHS.length; i++) {
    const m = DISTANT_MONOLITHS[i];
    const tower = new THREE.Mesh(monolithGeo, monolithMat);
    tower.scale.set(m.w, m.h, m.d);
    tower.position.set(m.x, m.h * 0.5 - 1.2, m.z);
    group.add(tower);

    if (m.accent !== 'none') {
      const stripMat = m.accent === 'cyan' ? cyanNeonMat : magentaNeonMat;
      const strip = new THREE.Mesh(accentStripGeo, stripMat);
      strip.scale.set(1, m.h * 0.62, 1);
      strip.position.set(m.x, m.h * 0.44 - 0.6, m.z + m.d * 0.5 + 0.04);
      group.add(strip);
    }
  }

  return group;
}
