import * as THREE from 'three';
import type { ArenaBounds3D, MapResolveOut, WalkZone3D } from '../types';

/**
 * Outer bounding extents for the expanded 2.25x 7-Zone Multi-Elevation 3D Neon Rift Map.
 */
export const ARENA_BOUNDS: ArenaBounds3D = {
  halfX: 128,
  halfZ: 78,
  wallHeight: 13,
};

/**
 * Initial player spawn in Zone 0 (Start) facing East (+X) down the exit corridor.
 */
export const PLAYER_SPAWN = {
  x: -63.0,
  y: 6.0,
  z: -49.5,
  yaw: Math.PI * 0.5,
  zoneGroupId: 0,
} as const;

/**
 * Sightline graph retained for metadata; all 7 zone groups remain visible with frustum culling.
 */
export const ZONE_NEIGHBORS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 2, 3, 4, 5, 6],
];

/**
 * Pure serializable walkable rooms, colossal circular Boss Dome, and connecting ramps.
 * Scaled 1.25x larger again (~2.25x original XZ, ~9-unit wide corridors, 1.125 seam overlaps).
 */
export const WALK_ZONES: readonly WalkZone3D[] = [
  // --- Zone 0: Start Room (Y = 6.0) + ㄱ-corridor East & South Ramp (6.0 -> 3.0) ---
  {
    id: 'z0_start',
    groupId: 0,
    minX: -76.5,
    maxX: -49.5,
    minZ: -63.0,
    maxZ: -36.0,
    yStart: 6.0,
    yEnd: 6.0,
    slopeAxis: 'none',
  },
  {
    id: 'z0_corr_e',
    groupId: 0,
    minX: -50.625,
    maxX: -27.0,
    minZ: -54.0,
    maxZ: -45.0,
    yStart: 6.0,
    yEnd: 6.0,
    slopeAxis: 'none',
  },
  {
    id: 'z0_ramp_s',
    groupId: 0,
    minX: -36.0,
    maxX: -27.0,
    minZ: -46.125,
    maxZ: -16.875,
    yStart: 6.0,
    yEnd: 3.0,
    slopeAxis: 'z',
  },

  // --- Zone 1: Room 1 (Y = 3.0) + ㄴ-corridor East & North Ramp (7.5 -> 3.0 along +Z) ---
  {
    id: 'z1_room',
    groupId: 1,
    minX: -45.0,
    maxX: -18.0,
    minZ: -18.0,
    maxZ: 18.0,
    yStart: 3.0,
    yEnd: 3.0,
    slopeAxis: 'none',
  },
  {
    id: 'z1_corr_e',
    groupId: 1,
    minX: -19.125,
    maxX: 9.0,
    minZ: 0.0,
    maxZ: 9.0,
    yStart: 3.0,
    yEnd: 3.0,
    slopeAxis: 'none',
  },
  {
    id: 'z1_ramp_n',
    groupId: 1,
    minX: 0.0,
    maxX: 9.0,
    minZ: -30.375,
    maxZ: 1.125,
    yStart: 7.5,
    yEnd: 3.0,
    slopeAxis: 'z',
  },

  // --- Zone 2: Top Inverted-U Overpass (Y = 7.5) ---
  {
    id: 'z2_left',
    groupId: 2,
    minX: -4.5,
    maxX: 13.5,
    minZ: -63.0,
    maxZ: -29.25,
    yStart: 7.5,
    yEnd: 7.5,
    slopeAxis: 'none',
  },
  {
    id: 'z2_top',
    groupId: 2,
    minX: -4.5,
    maxX: 72.0,
    minZ: -63.0,
    maxZ: -45.0,
    yStart: 7.5,
    yEnd: 7.5,
    slopeAxis: 'none',
  },
  {
    id: 'z2_right',
    groupId: 2,
    minX: 54.0,
    maxX: 72.0,
    minZ: -63.0,
    maxZ: -18.0,
    yStart: 7.5,
    yEnd: 7.5,
    slopeAxis: 'none',
  },

  // --- Zone 3: NE Sub Room A (Y = 9.0) ---
  {
    id: 'z3_ramp_e',
    groupId: 3,
    minX: 58.5,
    maxX: 103.5,
    minZ: -20.25,
    maxZ: -11.25,
    yStart: 7.5,
    yEnd: 9.0,
    slopeAxis: 'x',
  },
  {
    id: 'z3_corr_n',
    groupId: 3,
    minX: 94.5,
    maxX: 103.5,
    minZ: -32.625,
    maxZ: -18.0,
    yStart: 9.0,
    yEnd: 9.0,
    slopeAxis: 'none',
  },
  {
    id: 'z3_room',
    groupId: 3,
    minX: 85.5,
    maxX: 117.0,
    minZ: -56.25,
    maxZ: -31.5,
    yStart: 9.0,
    yEnd: 9.0,
    slopeAxis: 'none',
  },

  // --- Zone 4: Central South Plaza (Y = 1.5) + Zig-Zag Ramps (7.5 -> 4.5 -> 1.5) ---
  {
    id: 'z4_ramp_s1',
    groupId: 4,
    minX: 54.0,
    maxX: 63.0,
    minZ: -19.125,
    maxZ: 1.125,
    yStart: 7.5,
    yEnd: 4.5,
    slopeAxis: 'z',
  },
  {
    id: 'z4_bridge_w',
    groupId: 4,
    minX: 27.0,
    maxX: 63.0,
    minZ: 0.0,
    maxZ: 9.0,
    yStart: 4.5,
    yEnd: 4.5,
    slopeAxis: 'none',
  },
  {
    id: 'z4_ramp_s2',
    groupId: 4,
    minX: 27.0,
    maxX: 36.0,
    minZ: 7.875,
    maxZ: 37.125,
    yStart: 4.5,
    yEnd: 1.5,
    slopeAxis: 'z',
  },
  {
    id: 'z4_plaza',
    groupId: 4,
    minX: 9.0,
    maxX: 49.5,
    minZ: 36.0,
    maxZ: 63.0,
    yStart: 1.5,
    yEnd: 1.5,
    slopeAxis: 'none',
  },

  // --- Zone 5: SE Sub Room B (Y = 1.5) ---
  {
    id: 'z5_corr_e',
    groupId: 5,
    minX: 48.375,
    maxX: 79.875,
    minZ: 45.0,
    maxZ: 54.0,
    yStart: 1.5,
    yEnd: 1.5,
    slopeAxis: 'none',
  },
  {
    id: 'z5_room',
    groupId: 5,
    minX: 78.75,
    maxX: 110.25,
    minZ: 33.75,
    maxZ: 65.25,
    yStart: 1.5,
    yEnd: 1.5,
    slopeAxis: 'none',
  },

  // --- Zone 6: Boss Dome (Y = 0.0, radius = 31.5) + Long West Ramp (0.0 -> 1.5 along +X) ---
  {
    id: 'z6_ramp_w',
    groupId: 6,
    minX: -49.5,
    maxX: 10.125,
    minZ: 45.0,
    maxZ: 54.0,
    yStart: 0.0,
    yEnd: 1.5,
    slopeAxis: 'x',
  },
  {
    id: 'z6_boss_dome',
    groupId: 6,
    minX: -103.5,
    maxX: -40.5,
    minZ: 4.5,
    maxZ: 67.5,
    yStart: 0.0,
    yEnd: 0.0,
    slopeAxis: 'none',
    circleCx: -72.0,
    circleCz: 36.0,
    circleRadius: 31.5,
  },
];

export interface NeonMapVisuals {
  readonly root: THREE.Group;
  updateVisibleZones(activeZoneId: number): void;
  setDesaturation(amount: number): void;
  dispose(): void;
}

function isPointInsideZone(x: number, z: number, zDef: WalkZone3D): boolean {
  if (
    zDef.circleRadius !== undefined &&
    zDef.circleCx !== undefined &&
    zDef.circleCz !== undefined
  ) {
    const dx = x - zDef.circleCx;
    const dz = z - zDef.circleCz;
    return dx * dx + dz * dz <= zDef.circleRadius * zDef.circleRadius;
  }
  return x >= zDef.minX && x <= zDef.maxX && z >= zDef.minZ && z <= zDef.maxZ;
}

function evalZoneFloorY(x: number, z: number, zDef: WalkZone3D): number {
  if (zDef.slopeAxis === 'none') return zDef.yStart;
  if (zDef.slopeAxis === 'x') {
    const span = zDef.maxX - zDef.minX;
    const t = span > 1e-5 ? Math.max(0, Math.min(1, (x - zDef.minX) / span)) : 0;
    return zDef.yStart + (zDef.yEnd - zDef.yStart) * t;
  }
  const span = zDef.maxZ - zDef.minZ;
  const t = span > 1e-5 ? Math.max(0, Math.min(1, (z - zDef.minZ) / span)) : 0;
  return zDef.yStart + (zDef.yEnd - zDef.yStart) * t;
}

/**
 * Checks whether (x, z) lies inside any walkable zone and returns the index of the highest-floor zone, or -1.
 */
function findHighestZoneAt(x: number, z: number): number {
  let bestIdx = -1;
  let bestY = -Infinity;
  for (let i = 0; i < WALK_ZONES.length; i++) {
    const zDef = WALK_ZONES[i];
    if (isPointInsideZone(x, z, zDef)) {
      const fy = evalZoneFloorY(x, z, zDef);
      if (fy > bestY) {
        bestY = fy;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

/**
 * Fast floor height lookup for camera clearance and floor VFX. Zero allocations.
 * Returns -2.0 when over open abyss outside walkable platforms.
 */
export function sampleFloorY(x: number, z: number): number {
  const idx = findHighestZoneAt(x, z);
  if (idx >= 0) {
    return evalZoneFloorY(x, z, WALK_ZONES[idx]);
  }
  return -2.0;
}

/**
 * Resolves movement (prevX, prevZ) -> (nextX, nextZ) strictly inside the union of all walkable
 * zones with clean wall sliding, circular Boss Dome gliding, and exact ramp elevation lookup.
 * Zero per-frame allocations (writes directly into `out`).
 */
export function resolveMapPosition(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  _radius: number,
  out: MapResolveOut,
): void {
  // 1. Direct target valid?
  let idx = findHighestZoneAt(nextX, nextZ);
  if (idx >= 0) {
    const zDef = WALK_ZONES[idx];
    out.x = nextX;
    out.z = nextZ;
    out.floorY = evalZoneFloorY(nextX, nextZ, zDef);
    out.groupId = zDef.groupId;
    out.clampedX = false;
    out.clampedZ = false;
    return;
  }

  // 2. Smooth wall slide along X axis (keep prevZ)
  idx = findHighestZoneAt(nextX, prevZ);
  if (idx >= 0) {
    const zDef = WALK_ZONES[idx];
    out.x = nextX;
    out.z = prevZ;
    out.floorY = evalZoneFloorY(nextX, prevZ, zDef);
    out.groupId = zDef.groupId;
    out.clampedX = false;
    out.clampedZ = true;
    return;
  }

  // 3. Smooth wall slide along Z axis (keep prevX)
  idx = findHighestZoneAt(prevX, nextZ);
  if (idx >= 0) {
    const zDef = WALK_ZONES[idx];
    out.x = prevX;
    out.z = nextZ;
    out.floorY = evalZoneFloorY(prevX, nextZ, zDef);
    out.groupId = zDef.groupId;
    out.clampedX = true;
    out.clampedZ = false;
    return;
  }

  // 4. Smooth tangential slide along circular Boss Dome perimeter if coming from Boss Dome
  for (let i = 0; i < WALK_ZONES.length; i++) {
    const zDef = WALK_ZONES[i];
    if (
      zDef.circleRadius !== undefined &&
      zDef.circleCx !== undefined &&
      zDef.circleCz !== undefined &&
      isPointInsideZone(prevX, prevZ, zDef)
    ) {
      const dx = nextX - zDef.circleCx;
      const dz = nextZ - zDef.circleCz;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        const cx = zDef.circleCx + (dx / dist) * (zDef.circleRadius - 0.01);
        const cz = zDef.circleCz + (dz / dist) * (zDef.circleRadius - 0.01);
        out.x = cx;
        out.z = cz;
        out.floorY = zDef.yStart;
        out.groupId = zDef.groupId;
        out.clampedX = true;
        out.clampedZ = true;
        return;
      }
    }
  }

  // 5. Stay at previous valid point if valid
  idx = findHighestZoneAt(prevX, prevZ);
  if (idx >= 0) {
    const zDef = WALK_ZONES[idx];
    out.x = prevX;
    out.z = prevZ;
    out.floorY = evalZoneFloorY(prevX, prevZ, zDef);
    out.groupId = zDef.groupId;
    out.clampedX = true;
    out.clampedZ = true;
    return;
  }

  // 6. Safety fallback: clamp to nearest WalkZone3D
  let nearestX: number = PLAYER_SPAWN.x;
  let nearestZ: number = PLAYER_SPAWN.z;
  let nearestDistSq = Infinity;
  let nearestIdx = 0;

  for (let i = 0; i < WALK_ZONES.length; i++) {
    const zDef = WALK_ZONES[i];
    let cx: number;
    let cz: number;
    if (
      zDef.circleRadius !== undefined &&
      zDef.circleCx !== undefined &&
      zDef.circleCz !== undefined
    ) {
      const dx = nextX - zDef.circleCx;
      const dz = nextZ - zDef.circleCz;
      const dist = Math.hypot(dx, dz);
      if (dist > zDef.circleRadius && dist > 1e-4) {
        cx = zDef.circleCx + (dx / dist) * (zDef.circleRadius - 0.01);
        cz = zDef.circleCz + (dz / dist) * (zDef.circleRadius - 0.01);
      } else {
        cx = nextX;
        cz = nextZ;
      }
    } else {
      cx = Math.max(zDef.minX, Math.min(zDef.maxX, nextX));
      cz = Math.max(zDef.minZ, Math.min(zDef.maxZ, nextZ));
    }
    const ddx = nextX - cx;
    const ddz = nextZ - cz;
    const dSq = ddx * ddx + ddz * ddz;
    if (dSq < nearestDistSq) {
      nearestDistSq = dSq;
      nearestX = cx;
      nearestZ = cz;
      nearestIdx = i;
    }
  }

  const bestZone = WALK_ZONES[nearestIdx];
  out.x = nearestX;
  out.z = nearestZ;
  out.floorY = evalZoneFloorY(nearestX, nearestZ, bestZone);
  out.groupId = bestZone.groupId;
  out.clampedX = true;
  out.clampedZ = true;
}

/**
 * Generates ONE compact 256x256 procedural dark neon-grid CanvasTexture shared across all zones.
 */
function createSharedFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090f22';
    ctx.fillRect(0, 0, size, size);

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, 'rgba(26, 46, 86, 0.28)');
    grad.addColorStop(1, 'rgba(30, 22, 68, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(4, 4, size - 8, size - 8);

    ctx.strokeStyle = 'rgba(42, 200, 245, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 232, 255, 0.56)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

    ctx.fillStyle = 'rgba(180, 250, 255, 0.85)';
    ctx.fillRect(0, 0, 5, 5);
    ctx.fillRect(size - 5, 0, 5, 5);
    ctx.fillRect(0, size - 5, 5, 5);
    ctx.fillRect(size - 5, size - 5, 5, 5);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

interface InstanceTransform {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
}

/**
 * Collects sleek boundary guardrail bars & posts strictly along EXPOSED cliff edges
 * (automatically skips open doorways/seams where another WalkZone3D meets the edge!).
 */
function collectExposedRailSegments(
  zDef: WalkZone3D,
  railsOut: InstanceTransform[],
  postsOut: InstanceTransform[],
): void {
  const segLen = 4.5;
  const edgePad = 0.58;
  const railHeight = 0.88;

  if (
    zDef.circleRadius !== undefined &&
    zDef.circleCx !== undefined &&
    zDef.circleCz !== undefined
  ) {
    // Circular Boss Dome perimeter guardrails (skip East corridor entrance!)
    const segs = 48;
    const r = zDef.circleRadius + edgePad;
    const arcChord = (2 * Math.PI * r) / segs;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const testX = zDef.circleCx + Math.cos(a) * (zDef.circleRadius + 1.8);
      const testZ = zDef.circleCz + Math.sin(a) * (zDef.circleRadius + 1.8);
      if (findHighestZoneAt(testX, testZ) >= 0) continue;

      const px = zDef.circleCx + Math.cos(a) * r;
      const pz = zDef.circleCz + Math.sin(a) * r;
      railsOut.push({
        px,
        py: zDef.yStart + railHeight,
        pz,
        rx: 0,
        ry: -a,
        rz: 0,
        sx: 0.11,
        sy: 0.11,
        sz: arcChord * 1.03,
      });
      if (i % 2 === 0) {
        postsOut.push({
          px,
          py: zDef.yStart + railHeight * 0.5,
          pz,
          rx: 0,
          ry: -a,
          rz: 0,
          sx: 0.26,
          sy: railHeight + 0.24,
          sz: 0.26,
        });
      }
    }
    return;
  }

  const w = zDef.maxX - zDef.minX;
  const d = zDef.maxZ - zDef.minZ;

  // North (minZ) and South (maxZ) edges running along X
  const xCount = Math.max(1, Math.round(w / segLen));
  const dx = w / xCount;
  for (let side = 0; side < 2; side++) {
    const isMinZ = side === 0;
    const edgeZ = isMinZ ? zDef.minZ : zDef.maxZ;
    const outDir = isMinZ ? -1 : 1;
    for (let i = 0; i < xCount; i++) {
      const x0 = zDef.minX + i * dx;
      const x1 = x0 + dx;
      const mx = (x0 + x1) * 0.5;
      if (findHighestZoneAt(mx, edgeZ + outDir * 1.65) >= 0) continue;

      const y0 = evalZoneFloorY(x0, edgeZ, zDef);
      const y1 = evalZoneFloorY(x1, edgeZ, zDef);
      const my = (y0 + y1) * 0.5;
      const slopeAngle = Math.atan2(y1 - y0, dx);
      const runLen = Math.hypot(dx, y1 - y0);

      railsOut.push({
        px: mx,
        py: my + railHeight,
        pz: edgeZ + outDir * edgePad,
        rx: 0,
        ry: 0,
        rz: slopeAngle,
        sx: runLen + 0.1,
        sy: 0.11,
        sz: 0.11,
      });
      if (i % 2 === 0 || i === xCount - 1) {
        postsOut.push({
          px: mx,
          py: my + railHeight * 0.5,
          pz: edgeZ + outDir * edgePad,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 0.22,
          sy: railHeight + 0.22,
          sz: 0.22,
        });
      }
    }
  }

  // West (minX) and East (maxX) edges running along Z
  const zCount = Math.max(1, Math.round(d / segLen));
  const dz = d / zCount;
  for (let side = 0; side < 2; side++) {
    const isMinX = side === 0;
    const edgeX = isMinX ? zDef.minX : zDef.maxX;
    const outDir = isMinX ? -1 : 1;
    for (let i = 0; i < zCount; i++) {
      const z0 = zDef.minZ + i * dz;
      const z1 = z0 + dz;
      const mz = (z0 + z1) * 0.5;
      if (findHighestZoneAt(edgeX + outDir * 1.65, mz) >= 0) continue;

      const y0 = evalZoneFloorY(edgeX, z0, zDef);
      const y1 = evalZoneFloorY(edgeX, z1, zDef);
      const my = (y0 + y1) * 0.5;
      const slopeAngle = -Math.atan2(y1 - y0, dz);
      const runLen = Math.hypot(dz, y1 - y0);

      railsOut.push({
        px: edgeX + outDir * edgePad,
        py: my + railHeight,
        pz: mz,
        rx: slopeAngle,
        ry: 0,
        rz: 0,
        sx: 0.11,
        sy: 0.11,
        sz: runLen + 0.1,
      });
      if (i % 2 === 0 || i === zCount - 1) {
        postsOut.push({
          px: edgeX + outDir * edgePad,
          py: my + railHeight * 0.5,
          pz: mz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 0.22,
          sy: railHeight + 0.22,
          sz: 0.22,
        });
      }
    }
  }
}

/**
 * Builds the ultra-lightweight 2.25x 7-Zone Multi-Elevation 3D Neon Rift Map.
 * All 7 zone groups stay permanently visible (`visible = true`) with per-mesh Three.js frustum
 * culling, ZERO PointLights, lightweight Lambert/Basic shaders, and InstancedMesh batching.
 */
export function createNeonMapVisuals(): NeonMapVisuals {
  const root = new THREE.Group();
  root.name = 'NeonRift7ZoneMap';

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  interface DesatEntry {
    readonly mat: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;
    readonly baseColor: THREE.Color;
    readonly grayColor: THREE.Color;
    readonly baseEmissive: THREE.Color | null;
    readonly grayEmissive: THREE.Color | null;
  }

  const desatEntries: DesatEntry[] = [];
  const toCoolGray = (c: THREE.Color): THREE.Color => {
    const luma = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
    return new THREE.Color(luma * 0.94, luma * 0.98, Math.min(1, luma * 1.06));
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    if (m instanceof THREE.MeshBasicMaterial || m instanceof THREE.MeshLambertMaterial) {
      const baseColor = m.color.clone();
      const grayColor = toCoolGray(baseColor);
      const hasEmissive = m instanceof THREE.MeshLambertMaterial;
      const baseEmissive = hasEmissive ? m.emissive.clone() : null;
      const grayEmissive = baseEmissive ? toCoolGray(baseEmissive) : null;
      desatEntries.push({
        mat: m,
        baseColor,
        grayColor,
        baseEmissive,
        grayEmissive,
      });
    }
    return m;
  };

  // --- 1. Ultra-Light Lighting (ZERO PointLights — only 1 Hemisphere + 1 Directional!) ---
  const hemiLight = new THREE.HemisphereLight(0x6d98f2, 0x0e0a26, 1.35);
  hemiLight.position.set(0, 60, 0);
  root.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xe2f6ff, 1.35);
  dirLight.position.set(45, 76, 35);
  root.add(dirLight);

  // --- 2. Lightweight Non-PBR Shared Materials ---
  const floorMap = createSharedFloorTexture();
  disposableTexs.push(floorMap);

  const sharedFloorMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: floorMap,
      emissive: new THREE.Color(0x062038),
      emissiveIntensity: 0.55,
    }),
  );

  const sharedPostMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x101733,
    }),
  );

  const zoneRailColors: readonly number[] = [
    0x22f3ff, // Zone 0: Start (cyan)
    0x38bdf8, // Zone 1: Room 1 (sky cyan)
    0xa855f7, // Zone 2: Top Overpass (violet)
    0xf43fff, // Zone 3: NE Sub Room A (magenta)
    0x22f3ff, // Zone 4: Central South Plaza (cyan)
    0x38ff9c, // Zone 5: SE Sub Room B (neon mint-cyan)
    0xff2a85, // Zone 6: Boss Dome (crimson-magenta)
  ];

  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const dummy = new THREE.Object3D();

  // --- 3. Build 7 Permanently-Visible Zone Groups (Frustum-Culled per Mesh!) ---
  const zoneGroups: THREE.Group[] = [];
  for (let g = 0; g < 7; g++) {
    const zg = new THREE.Group();
    zg.name = `ZoneGroup_${g}`;
    zg.visible = true;
    zoneGroups.push(zg);
    root.add(zg);
  }

  for (let g = 0; g < 7; g++) {
    const zg = zoneGroups[g];
    const railInstances: InstanceTransform[] = [];
    const postInstances: InstanceTransform[] = [];

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    const pushQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number,
      uSpan: number, vSpan: number,
    ): void => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uvs.push(0, 0, uSpan, 0, uSpan, vSpan, 0, vSpan);
      indices.push(
        vertOffset, vertOffset + 1, vertOffset + 2,
        vertOffset, vertOffset + 2, vertOffset + 3,
      );
      vertOffset += 4;
    };

    for (let i = 0; i < WALK_ZONES.length; i++) {
      const zDef = WALK_ZONES[i];
      if (zDef.groupId !== g) continue;

      collectExposedRailSegments(zDef, railInstances, postInstances);

      if (
        zDef.circleRadius !== undefined &&
        zDef.circleCx !== undefined &&
        zDef.circleCz !== undefined
      ) {
        // Colossal Circular Boss Dome Floor Slab (radius 31.5)
        const domeGeo = trackGeo(
          new THREE.CylinderGeometry(
            zDef.circleRadius + 0.7,
            zDef.circleRadius + 1.4,
            1.25,
            48,
          ),
        );
        const posAttr = domeGeo.getAttribute('position');
        const uvAttr = domeGeo.getAttribute('uv');
        for (let vi = 0; vi < posAttr.count; vi++) {
          uvAttr.setXY(vi, posAttr.getX(vi) * 0.18, posAttr.getZ(vi) * 0.18);
        }
        const domeMesh = new THREE.Mesh(domeGeo, sharedFloorMat);
        domeMesh.position.set(zDef.circleCx, zDef.yStart - 0.625, zDef.circleCz);
        domeMesh.frustumCulled = true;
        zg.add(domeMesh);

        const bossRingGeo = trackGeo(
          new THREE.RingGeometry(zDef.circleRadius - 0.6, zDef.circleRadius + 0.35, 64),
        );
        const bossRingMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xff2a85,
            side: THREE.DoubleSide,
          }),
        );
        const bossRing = new THREE.Mesh(bossRingGeo, bossRingMat);
        bossRing.rotation.x = -Math.PI * 0.5;
        bossRing.position.set(zDef.circleCx, zDef.yStart + 0.04, zDef.circleCz);
        bossRing.frustumCulled = true;
        zg.add(bossRing);

        const innerRingGeo = trackGeo(new THREE.RingGeometry(14.5, 15.0, 48));
        const innerRingMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x1ea8cc,
            side: THREE.DoubleSide,
          }),
        );
        const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
        innerRing.rotation.x = -Math.PI * 0.5;
        innerRing.position.set(zDef.circleCx, zDef.yStart + 0.035, zDef.circleCz);
        innerRing.frustumCulled = true;
        zg.add(innerRing);
        continue;
      }

      // Rectangular flat slab or tilted ramp (merged into 1 zone floor mesh)
      const pad = 0.65;
      const x0 = zDef.minX - pad;
      const x1 = zDef.maxX + pad;
      const z0 = zDef.minZ - pad;
      const z1 = zDef.maxZ + pad;

      const y00 = evalZoneFloorY(zDef.minX, zDef.minZ, zDef);
      const y10 = evalZoneFloorY(zDef.maxX, zDef.minZ, zDef);
      const y11 = evalZoneFloorY(zDef.maxX, zDef.maxZ, zDef);
      const y01 = evalZoneFloorY(zDef.minX, zDef.maxZ, zDef);

      const ux = x1 - x0;
      const uy = y10 - y00;
      const vz = z1 - z0;
      const vy = y01 - y00;
      let nx = -uy * vz;
      let ny = ux * vz;
      let nz = -ux * vy;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const uSpan = (x1 - x0) * 0.18;
      const vSpan = (z1 - z0) * 0.18;
      const bias = g * 0.004;
      const thick = 0.95;

      pushQuad(
        x0, y01 + bias, z1,
        x1, y11 + bias, z1,
        x1, y10 + bias, z0,
        x0, y00 + bias, z0,
        nx, ny, nz,
        uSpan, vSpan,
      );

      pushQuad(
        x0, y01 - thick, z1,
        x1, y11 - thick, z1,
        x1, y11 + bias, z1,
        x0, y01 + bias, z1,
        0, 0, 1,
        uSpan, 0.2,
      );
      pushQuad(
        x1, y10 - thick, z0,
        x0, y00 - thick, z0,
        x0, y00 + bias, z0,
        x1, y10 + bias, z0,
        0, 0, -1,
        uSpan, 0.2,
      );
      pushQuad(
        x0, y00 - thick, z0,
        x0, y01 - thick, z1,
        x0, y01 + bias, z1,
        x0, y00 + bias, z0,
        -1, 0, 0,
        vSpan, 0.2,
      );
      pushQuad(
        x1, y11 - thick, z1,
        x1, y10 - thick, z0,
        x1, y10 + bias, z0,
        x1, y11 + bias, z1,
        1, 0, 0,
        vSpan, 0.2,
      );

      const avgY = (y00 + y11) * 0.5;
      if (avgY >= 2.0 && zDef.slopeAxis === 'none') {
        const pillarH = avgY + 14.0;
        const cx = (zDef.minX + zDef.maxX) * 0.5;
        const cz = (zDef.minZ + zDef.maxZ) * 0.5;
        postInstances.push({
          px: cx,
          py: avgY - thick - pillarH * 0.5,
          pz: cz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: Math.min(4.4, (zDef.maxX - zDef.minX) * 0.2),
          sy: pillarH,
          sz: Math.min(4.4, (zDef.maxZ - zDef.minZ) * 0.2),
        });
      }
    }

    if (positions.length > 0) {
      const mergedGeo = trackGeo(new THREE.BufferGeometry());
      mergedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      mergedGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      mergedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      mergedGeo.setIndex(indices);
      mergedGeo.computeBoundingSphere();
      const floorMesh = new THREE.Mesh(mergedGeo, sharedFloorMat);
      floorMesh.frustumCulled = true;
      zg.add(floorMesh);
    }

    if (railInstances.length > 0) {
      const railMat = trackMat(new THREE.MeshBasicMaterial({ color: zoneRailColors[g] }));
      const railInst = new THREE.InstancedMesh(unitBoxGeo, railMat, railInstances.length);
      for (let i = 0; i < railInstances.length; i++) {
        const r = railInstances[i];
        dummy.position.set(r.px, r.py, r.pz);
        dummy.rotation.set(r.rx, r.ry, r.rz);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        railInst.setMatrixAt(i, dummy.matrix);
      }
      railInst.instanceMatrix.needsUpdate = true;
      railInst.computeBoundingSphere();
      railInst.frustumCulled = true;
      zg.add(railInst);
    }

    if (postInstances.length > 0) {
      const postInst = new THREE.InstancedMesh(unitBoxGeo, sharedPostMat, postInstances.length);
      for (let i = 0; i < postInstances.length; i++) {
        const p = postInstances[i];
        dummy.position.set(p.px, p.py, p.pz);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        postInst.setMatrixAt(i, dummy.matrix);
      }
      postInst.instanceMatrix.needsUpdate = true;
      postInst.computeBoundingSphere();
      postInst.frustumCulled = true;
      zg.add(postInst);
    }
  }

  // Zone 0 Spawn Pad glowing circular ring at (-63.0, 6.03, -49.5)
  const spawnRingGeo = trackGeo(new THREE.RingGeometry(4.4, 5.0, 48));
  const spawnRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22f3ff,
      side: THREE.DoubleSide,
    }),
  );
  const spawnRing = new THREE.Mesh(spawnRingGeo, spawnRingMat);
  spawnRing.rotation.x = -Math.PI * 0.5;
  spawnRing.position.set(PLAYER_SPAWN.x, PLAYER_SPAWN.y + 0.035, PLAYER_SPAWN.z);
  spawnRing.frustumCulled = true;
  zoneGroups[0].add(spawnRing);

  // --- 4. Lightweight Shared Sky / Horizon Group (4 draw calls) ---
  const skyGroup = new THREE.Group();
  skyGroup.name = 'SharedSkyHorizon';
  root.add(skyGroup);

  // Overhead Boss Rift Rings scaled proportionally above Boss Dome (-72.0, 36.0)
  const bossSkyRing1Geo = trackGeo(new THREE.TorusGeometry(33.5, 0.58, 8, 64));
  const bossSkyRing1Mat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe848f5 }));
  const bossSkyRing1 = new THREE.Mesh(bossSkyRing1Geo, bossSkyRing1Mat);
  bossSkyRing1.position.set(-72.0, 36.0, 36.0);
  bossSkyRing1.rotation.set(Math.PI * 0.5 + 0.24, 0.16, -0.18);
  bossSkyRing1.frustumCulled = true;
  skyGroup.add(bossSkyRing1);

  const bossSkyRing2Geo = trackGeo(new THREE.TorusGeometry(23.0, 0.42, 8, 56));
  const bossSkyRing2Mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22f3ff }));
  const bossSkyRing2 = new THREE.Mesh(bossSkyRing2Geo, bossSkyRing2Mat);
  bossSkyRing2.position.set(-72.0, 40.0, 36.0);
  bossSkyRing2.rotation.set(Math.PI * 0.5 - 0.3, -0.22, 0.24);
  bossSkyRing2.frustumCulled = true;
  skyGroup.add(bossSkyRing2);

  // 1 InstancedMesh of 16 distant dark urban monoliths scaled for 2.25x world
  const monolithCount = 16;
  const monolithMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x080c1f,
    }),
  );
  const monolithInst = new THREE.InstancedMesh(unitBoxGeo, monolithMat, monolithCount);
  for (let i = 0; i < monolithCount; i++) {
    const a = (i / monolithCount) * Math.PI * 2 + 0.18;
    const radX = 152 + ((i * 37) % 52);
    const radZ = 108 + ((i * 41) % 44);
    const h = 50 + ((i * 53) % 54);
    const w = 12 + ((i * 19) % 12);
    dummy.position.set(Math.cos(a) * radX, h * 0.5 - 16, Math.sin(a) * radZ);
    dummy.rotation.set(((i % 3) - 1) * 0.04, a, (((i + 1) % 3) - 1) * 0.04);
    dummy.scale.set(w, h, w * 0.9);
    dummy.updateMatrix();
    monolithInst.setMatrixAt(i, dummy.matrix);
  }
  monolithInst.instanceMatrix.needsUpdate = true;
  monolithInst.computeBoundingSphere();
  monolithInst.frustumCulled = true;
  skyGroup.add(monolithInst);

  // 1 InstancedMesh of 20 floating angular crystal shards
  const shardCount = 20;
  const shardGeo = trackGeo(new THREE.OctahedronGeometry(1, 0));
  const shardMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }),
  );
  const shardInst = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  const colorCyan = new THREE.Color(0x22f3ff);
  const colorMag = new THREE.Color(0xe848f5);
  const colorViolet = new THREE.Color(0xa855f7);
  const grayCyan = toCoolGray(colorCyan);
  const grayMag = toCoolGray(colorMag);
  const grayViolet = toCoolGray(colorViolet);
  const tmpShardColor = new THREE.Color();
  const floorBaseWhite = new THREE.Color(0xffffff);
  const floorDesatSlate = new THREE.Color(0x7c8594);

  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * Math.PI * 2 + 0.31;
    const radX = 118 + ((i * 43) % 54);
    const radZ = 82 + ((i * 29) % 44);
    const y = 18 + ((i * 31) % 32);
    const s = 1.45 + ((i * 19) % 10) * 0.22;
    dummy.position.set(Math.cos(a) * radX, y, Math.sin(a) * radZ);
    dummy.rotation.set(i * 0.5, i * 0.9, i * 0.3);
    dummy.scale.set(s * 0.5, s * 1.9, s * 0.5);
    dummy.updateMatrix();
    shardInst.setMatrixAt(i, dummy.matrix);
    shardInst.setColorAt(i, i % 3 === 0 ? colorCyan : i % 3 === 1 ? colorMag : colorViolet);
  }
  shardInst.instanceMatrix.needsUpdate = true;
  if (shardInst.instanceColor) shardInst.instanceColor.needsUpdate = true;
  shardInst.computeBoundingSphere();
  shardInst.frustumCulled = true;
  skyGroup.add(shardInst);

  // Zero-alloc in-place world desaturation for Perfect Dodge slow-mo (player stays 100% vivid neon!)
  let lastDesatAmount = 0;
  function setDesaturation(amount: number): void {
    const clamped = amount <= 0 ? 0 : amount >= 1 ? 1 : amount;
    if (Math.abs(clamped - lastDesatAmount) < 0.004) return;
    lastDesatAmount = clamped;

    for (let i = 0; i < desatEntries.length; i++) {
      const entry = desatEntries[i];
      if (entry.mat === sharedFloorMat) {
        entry.mat.color.lerpColors(floorBaseWhite, floorDesatSlate, clamped);
      } else {
        entry.mat.color.lerpColors(entry.baseColor, entry.grayColor, clamped);
      }
      if (
        entry.mat instanceof THREE.MeshLambertMaterial &&
        entry.baseEmissive &&
        entry.grayEmissive
      ) {
        entry.mat.emissive.lerpColors(entry.baseEmissive, entry.grayEmissive, clamped);
      }
    }

    for (let i = 0; i < shardCount; i++) {
      const mod = i % 3;
      const baseC = mod === 0 ? colorCyan : mod === 1 ? colorMag : colorViolet;
      const grayC = mod === 0 ? grayCyan : mod === 1 ? grayMag : grayViolet;
      tmpShardColor.lerpColors(baseC, grayC, clamped);
      shardInst.setColorAt(i, tmpShardColor);
    }
    if (shardInst.instanceColor) shardInst.instanceColor.needsUpdate = true;
  }

  // Permanently keep ALL 7 zone groups visible (relying on built-in per-mesh frustum culling)
  function updateVisibleZones(_activeZoneId: number): void {
    // Intentional O(1) no-op: all 7 zone groups stay visible to eliminate floor pop-out 100%.
  }

  function dispose(): void {
    for (let i = 0; i < disposableGeos.length; i++) {
      disposableGeos[i].dispose();
    }
    for (let i = 0; i < disposableMats.length; i++) {
      disposableMats[i].dispose();
    }
    for (let i = 0; i < disposableTexs.length; i++) {
      disposableTexs[i].dispose();
    }
  }

  return {
    root,
    updateVisibleZones,
    setDesaturation,
    dispose,
  };
}

/**
 * Legacy helper alias returning the root Three.js Group.
 */
export function createNeonSpaceGroup(_bounds: ArenaBounds3D): THREE.Group {
  return createNeonMapVisuals().root;
}
