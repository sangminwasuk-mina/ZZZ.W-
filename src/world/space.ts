import * as THREE from 'three';
import type { ArenaBounds3D, MapResolveOut, WalkZone3D } from '../types';

/**
 * Outer bounding extents for the expanded 1.8x 7-Zone Multi-Elevation 3D Neon Rift Map.
 */
export const ARENA_BOUNDS: ArenaBounds3D = {
  halfX: 102,
  halfZ: 62,
  wallHeight: 11,
};

/**
 * Initial player spawn in Zone 0 (Start) facing East (+X) down the exit corridor.
 */
export const PLAYER_SPAWN = {
  x: -50.4,
  y: 5.4,
  z: -39.6,
  yaw: Math.PI * 0.5,
  zoneGroupId: 0,
} as const;

/**
 * Sightline-safe 2-hop adjacency graph for O(1) on-demand Zone Culling.
 * Guarantees no sibling branch at any ㅓ / T-junction ever disappears.
 */
export const ZONE_NEIGHBORS: readonly (readonly number[])[] = [
  [0, 1, 2, 6],
  [0, 1, 2, 4, 6],
  [0, 1, 2, 3, 4],
  [2, 3, 4],
  [2, 3, 4, 5, 6],
  [2, 4, 5, 6],
  [0, 1, 4, 5, 6],
];

/**
 * Pure serializable walkable rooms, circular Boss Dome, and connecting ramps (1.8x XZ, ~1.35x Y).
 * Generous 0.9 seam overlaps ensure zero cracks or doorway snags at junctions.
 */
export const WALK_ZONES: readonly WalkZone3D[] = [
  // --- Zone 0: Start Room (Y = 5.4) + ㄱ-corridor East & South Ramp (5.4 -> 2.7) ---
  {
    id: 'z0_start',
    groupId: 0,
    minX: -61.2,
    maxX: -39.6,
    minZ: -50.4,
    maxZ: -28.8,
    yStart: 5.4,
    yEnd: 5.4,
    slopeAxis: 'none',
  },
  {
    id: 'z0_corr_e',
    groupId: 0,
    minX: -40.5,
    maxX: -21.6,
    minZ: -43.2,
    maxZ: -36.0,
    yStart: 5.4,
    yEnd: 5.4,
    slopeAxis: 'none',
  },
  {
    id: 'z0_ramp_s',
    groupId: 0,
    minX: -28.8,
    maxX: -21.6,
    minZ: -36.9,
    maxZ: -13.5,
    yStart: 5.4,
    yEnd: 2.7,
    slopeAxis: 'z',
  },

  // --- Zone 1: Room 1 (Y = 2.7) + ㄴ-corridor East & North Ramp (6.8 -> 2.7 along +Z) ---
  {
    id: 'z1_room',
    groupId: 1,
    minX: -36.0,
    maxX: -14.4,
    minZ: -14.4,
    maxZ: 14.4,
    yStart: 2.7,
    yEnd: 2.7,
    slopeAxis: 'none',
  },
  {
    id: 'z1_corr_e',
    groupId: 1,
    minX: -15.3,
    maxX: 7.2,
    minZ: 0.0,
    maxZ: 7.2,
    yStart: 2.7,
    yEnd: 2.7,
    slopeAxis: 'none',
  },
  {
    id: 'z1_ramp_n',
    groupId: 1,
    minX: 0.0,
    maxX: 7.2,
    minZ: -24.3,
    maxZ: 0.9,
    yStart: 6.8,
    yEnd: 2.7,
    slopeAxis: 'z',
  },

  // --- Zone 2: Top Inverted-U Overpass (Y = 6.8) ---
  {
    id: 'z2_left',
    groupId: 2,
    minX: -3.6,
    maxX: 10.8,
    minZ: -50.4,
    maxZ: -23.4,
    yStart: 6.8,
    yEnd: 6.8,
    slopeAxis: 'none',
  },
  {
    id: 'z2_top',
    groupId: 2,
    minX: -3.6,
    maxX: 57.6,
    minZ: -50.4,
    maxZ: -36.0,
    yStart: 6.8,
    yEnd: 6.8,
    slopeAxis: 'none',
  },
  {
    id: 'z2_right',
    groupId: 2,
    minX: 43.2,
    maxX: 57.6,
    minZ: -50.4,
    maxZ: -14.4,
    yStart: 6.8,
    yEnd: 6.8,
    slopeAxis: 'none',
  },

  // --- Zone 3: NE Sub Room A (Y = 8.1) ---
  {
    id: 'z3_ramp_e',
    groupId: 3,
    minX: 46.8,
    maxX: 82.8,
    minZ: -16.2,
    maxZ: -9.0,
    yStart: 6.8,
    yEnd: 8.1,
    slopeAxis: 'x',
  },
  {
    id: 'z3_corr_n',
    groupId: 3,
    minX: 75.6,
    maxX: 82.8,
    minZ: -26.1,
    maxZ: -14.4,
    yStart: 8.1,
    yEnd: 8.1,
    slopeAxis: 'none',
  },
  {
    id: 'z3_room',
    groupId: 3,
    minX: 68.4,
    maxX: 93.6,
    minZ: -45.0,
    maxZ: -25.2,
    yStart: 8.1,
    yEnd: 8.1,
    slopeAxis: 'none',
  },

  // --- Zone 4: Central South Plaza (Y = 1.4) + Zig-Zag Ramps (6.8 -> 4.1 -> 1.4) ---
  {
    id: 'z4_ramp_s1',
    groupId: 4,
    minX: 43.2,
    maxX: 50.4,
    minZ: -15.3,
    maxZ: 0.9,
    yStart: 6.8,
    yEnd: 4.1,
    slopeAxis: 'z',
  },
  {
    id: 'z4_bridge_w',
    groupId: 4,
    minX: 21.6,
    maxX: 50.4,
    minZ: 0.0,
    maxZ: 7.2,
    yStart: 4.1,
    yEnd: 4.1,
    slopeAxis: 'none',
  },
  {
    id: 'z4_ramp_s2',
    groupId: 4,
    minX: 21.6,
    maxX: 28.8,
    minZ: 6.3,
    maxZ: 29.7,
    yStart: 4.1,
    yEnd: 1.4,
    slopeAxis: 'z',
  },
  {
    id: 'z4_plaza',
    groupId: 4,
    minX: 7.2,
    maxX: 39.6,
    minZ: 28.8,
    maxZ: 50.4,
    yStart: 1.4,
    yEnd: 1.4,
    slopeAxis: 'none',
  },

  // --- Zone 5: SE Sub Room B (Y = 1.4) ---
  {
    id: 'z5_corr_e',
    groupId: 5,
    minX: 38.7,
    maxX: 63.9,
    minZ: 36.0,
    maxZ: 43.2,
    yStart: 1.4,
    yEnd: 1.4,
    slopeAxis: 'none',
  },
  {
    id: 'z5_room',
    groupId: 5,
    minX: 63.0,
    maxX: 88.2,
    minZ: 27.0,
    maxZ: 52.2,
    yStart: 1.4,
    yEnd: 1.4,
    slopeAxis: 'none',
  },

  // --- Zone 6: Boss Dome (Y = 0.0, radius = 25.2) + Long West Ramp (0.0 -> 1.4 along +X) ---
  {
    id: 'z6_ramp_w',
    groupId: 6,
    minX: -39.6,
    maxX: 8.1,
    minZ: 36.0,
    maxZ: 43.2,
    yStart: 0.0,
    yEnd: 1.4,
    slopeAxis: 'x',
  },
  {
    id: 'z6_boss_dome',
    groupId: 6,
    minX: -82.8,
    maxX: -32.4,
    minZ: 3.6,
    maxZ: 54.0,
    yStart: 0.0,
    yEnd: 0.0,
    slopeAxis: 'none',
    circleCx: -57.6,
    circleCz: 28.8,
    circleRadius: 25.2,
  },
];

export interface NeonMapVisuals {
  readonly root: THREE.Group;
  updateVisibleZones(activeZoneId: number): void;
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
 * Pre-baked bright neon cyan grid directly into albedo so MeshLambertMaterial renders ultra-fast!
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

    // Subtle mid-tile cross lines
    ctx.strokeStyle = 'rgba(42, 200, 245, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();

    // Crisp luminous tile border
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.56)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

    // Corner intersection neon dots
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
  const segLen = 3.6;
  const edgePad = 0.52;
  const railHeight = 0.82;

  if (
    zDef.circleRadius !== undefined &&
    zDef.circleCx !== undefined &&
    zDef.circleCz !== undefined
  ) {
    // Circular Boss Dome perimeter guardrails (skip East corridor entrance!)
    const segs = 44;
    const r = zDef.circleRadius + edgePad;
    const arcChord = (2 * Math.PI * r) / segs;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const testX = zDef.circleCx + Math.cos(a) * (zDef.circleRadius + 1.5);
      const testZ = zDef.circleCz + Math.sin(a) * (zDef.circleRadius + 1.5);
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
        sx: 0.1,
        sy: 0.1,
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
          sx: 0.24,
          sy: railHeight + 0.22,
          sz: 0.24,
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
      if (findHighestZoneAt(mx, edgeZ + outDir * 1.35) >= 0) continue;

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
        sx: runLen + 0.08,
        sy: 0.1,
        sz: 0.1,
      });
      if (i % 2 === 0 || i === xCount - 1) {
        postsOut.push({
          px: mx,
          py: my + railHeight * 0.5,
          pz: edgeZ + outDir * edgePad,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 0.2,
          sy: railHeight + 0.2,
          sz: 0.2,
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
      if (findHighestZoneAt(edgeX + outDir * 1.35, mz) >= 0) continue;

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
        sx: 0.1,
        sy: 0.1,
        sz: runLen + 0.08,
      });
      if (i % 2 === 0 || i === zCount - 1) {
        postsOut.push({
          px: edgeX + outDir * edgePad,
          py: my + railHeight * 0.5,
          pz: mz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: 0.2,
          sy: railHeight + 0.2,
          sz: 0.2,
        });
      }
    }
  }
}

/**
 * Builds the ultra-lightweight 1.8x 7-Zone Multi-Elevation 3D Neon Rift Map.
 * STRICT GPU OPTIMIZATION: ZERO PointLights, zero PBR on static map (MeshLambertMaterial / MeshBasicMaterial),
 * compact 256x256 texture, InstancedMesh batching, and 2-hop Zone Culling (no overdraw planes!).
 */
export function createNeonMapVisuals(): NeonMapVisuals {
  const root = new THREE.Group();
  root.name = 'NeonRift7ZoneMap';

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // --- 1. Ultra-Light Lighting (ZERO PointLights — only 1 Hemisphere + 1 Directional!) ---
  const hemiLight = new THREE.HemisphereLight(0x6d98f2, 0x0e0a26, 1.35);
  hemiLight.position.set(0, 48, 0);
  root.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xe2f6ff, 1.35);
  dirLight.position.set(36, 62, 28);
  root.add(dirLight);

  // --- 2. Lightweight Non-PBR Shared Materials (MeshLambertMaterial / MeshBasicMaterial) ---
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

  // --- 3. Build 7 Zone Groups (zoneGroups[0..6]) ---
  const zoneGroups: THREE.Group[] = [];
  for (let g = 0; g < 7; g++) {
    const zg = new THREE.Group();
    zg.name = `ZoneGroup_${g}`;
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
        // Grand Circular Boss Dome Floor Slab (radius 25.2, 1 draw call)
        const domeGeo = trackGeo(
          new THREE.CylinderGeometry(
            zDef.circleRadius + 0.6,
            zDef.circleRadius + 1.2,
            1.1,
            48,
          ),
        );
        const posAttr = domeGeo.getAttribute('position');
        const uvAttr = domeGeo.getAttribute('uv');
        for (let vi = 0; vi < posAttr.count; vi++) {
          uvAttr.setXY(vi, posAttr.getX(vi) * 0.2, posAttr.getZ(vi) * 0.2);
        }
        const domeMesh = new THREE.Mesh(domeGeo, sharedFloorMat);
        domeMesh.position.set(zDef.circleCx, zDef.yStart - 0.55, zDef.circleCz);
        zg.add(domeMesh);

        // Blazing Boss Arena Perimeter Ring
        const bossRingGeo = trackGeo(
          new THREE.RingGeometry(zDef.circleRadius - 0.5, zDef.circleRadius + 0.3, 64),
        );
        const bossRingMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: 0xff2a85,
            side: THREE.DoubleSide,
          }),
        );
        const bossRing = new THREE.Mesh(bossRingGeo, bossRingMat);
        bossRing.rotation.x = -Math.PI * 0.5;
        bossRing.position.set(zDef.circleCx, zDef.yStart + 0.035, zDef.circleCz);
        zg.add(bossRing);

        // Inner Boss Dome cyan accent ring (non-blended basic for zero overdraw cost)
        const innerRingGeo = trackGeo(new THREE.RingGeometry(11.6, 12.0, 48));
        const innerRingMat = trackMat(
          new THREE.MeshBasicMaterial({
            color: 0x1ea8cc,
            side: THREE.DoubleSide,
          }),
        );
        const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
        innerRing.rotation.x = -Math.PI * 0.5;
        innerRing.position.set(zDef.circleCx, zDef.yStart + 0.03, zDef.circleCz);
        zg.add(innerRing);
        continue;
      }

      // Rectangular flat slab or tilted ramp (merged into 1 zone floor mesh!)
      const pad = 0.55;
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

      const uSpan = (x1 - x0) * 0.2;
      const vSpan = (z1 - z0) * 0.2;
      const bias = g * 0.003;
      const thick = 0.8;

      // Top walkable surface
      pushQuad(
        x0, y01 + bias, z1,
        x1, y11 + bias, z1,
        x1, y10 + bias, z0,
        x0, y00 + bias, z0,
        nx, ny, nz,
        uSpan, vSpan,
      );

      // 4 crisp slab side skirts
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

      // Sleek underside support column on elevated slabs
      const avgY = (y00 + y11) * 0.5;
      if (avgY >= 2.0 && zDef.slopeAxis === 'none') {
        const pillarH = avgY + 12.0;
        const cx = (zDef.minX + zDef.maxX) * 0.5;
        const cz = (zDef.minZ + zDef.maxZ) * 0.5;
        postInstances.push({
          px: cx,
          py: avgY - thick - pillarH * 0.5,
          pz: cz,
          rx: 0,
          ry: 0,
          rz: 0,
          sx: Math.min(3.6, (zDef.maxX - zDef.minX) * 0.22),
          sy: pillarH,
          sz: Math.min(3.6, (zDef.maxZ - zDef.minZ) * 0.22),
        });
      }
    }

    if (positions.length > 0) {
      const mergedGeo = trackGeo(new THREE.BufferGeometry());
      mergedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      mergedGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      mergedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      mergedGeo.setIndex(indices);
      const floorMesh = new THREE.Mesh(mergedGeo, sharedFloorMat);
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
      zg.add(postInst);
    }
  }

  // Zone 0 Spawn Pad glowing circular ring at (-50.4, 5.43, -39.6)
  const spawnRingGeo = trackGeo(new THREE.RingGeometry(3.8, 4.35, 48));
  const spawnRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x22f3ff,
      side: THREE.DoubleSide,
    }),
  );
  const spawnRing = new THREE.Mesh(spawnRingGeo, spawnRingMat);
  spawnRing.rotation.x = -Math.PI * 0.5;
  spawnRing.position.set(PLAYER_SPAWN.x, PLAYER_SPAWN.y + 0.03, PLAYER_SPAWN.z);
  zoneGroups[0].add(spawnRing);

  // --- 4. Lightweight Shared Sky / Horizon Group (4 draw calls, ZERO full-screen overdraw!) ---
  const skyGroup = new THREE.Group();
  skyGroup.name = 'SharedSkyHorizon';
  root.add(skyGroup);

  // Iconic Overhead Boss Rift Rings scaled proportionally above Boss Dome (-57.6, 28.8)
  const bossSkyRing1Geo = trackGeo(new THREE.TorusGeometry(27.0, 0.48, 8, 64));
  const bossSkyRing1Mat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe848f5 }));
  const bossSkyRing1 = new THREE.Mesh(bossSkyRing1Geo, bossSkyRing1Mat);
  bossSkyRing1.position.set(-57.6, 30.0, 28.8);
  bossSkyRing1.rotation.set(Math.PI * 0.5 + 0.24, 0.16, -0.18);
  skyGroup.add(bossSkyRing1);

  const bossSkyRing2Geo = trackGeo(new THREE.TorusGeometry(18.5, 0.34, 8, 56));
  const bossSkyRing2Mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22f3ff }));
  const bossSkyRing2 = new THREE.Mesh(bossSkyRing2Geo, bossSkyRing2Mat);
  bossSkyRing2.position.set(-57.6, 33.0, 28.8);
  bossSkyRing2.rotation.set(Math.PI * 0.5 - 0.3, -0.22, 0.24);
  skyGroup.add(bossSkyRing2);

  // 1 InstancedMesh of 16 distant dark urban monoliths scaled for 1.8x world (MeshLambertMaterial)
  const monolithCount = 16;
  const monolithMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x080c1f,
    }),
  );
  const monolithInst = new THREE.InstancedMesh(unitBoxGeo, monolithMat, monolithCount);
  for (let i = 0; i < monolithCount; i++) {
    const a = (i / monolithCount) * Math.PI * 2 + 0.18;
    const radX = 122 + ((i * 37) % 44);
    const radZ = 86 + ((i * 41) % 38);
    const h = 42 + ((i * 53) % 46);
    const w = 10 + ((i * 19) % 10);
    dummy.position.set(Math.cos(a) * radX, h * 0.5 - 14, Math.sin(a) * radZ);
    dummy.rotation.set(((i % 3) - 1) * 0.04, a, (((i + 1) % 3) - 1) * 0.04);
    dummy.scale.set(w, h, w * 0.9);
    dummy.updateMatrix();
    monolithInst.setMatrixAt(i, dummy.matrix);
  }
  monolithInst.instanceMatrix.needsUpdate = true;
  skyGroup.add(monolithInst);

  // 1 InstancedMesh of 20 floating angular crystal shards scaled for 1.8x world (opaque MeshBasicMaterial)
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
  for (let i = 0; i < shardCount; i++) {
    const a = (i / shardCount) * Math.PI * 2 + 0.31;
    const radX = 94 + ((i * 43) % 46);
    const radZ = 66 + ((i * 29) % 38);
    const y = 16 + ((i * 31) % 28);
    const s = 1.2 + ((i * 19) % 10) * 0.2;
    dummy.position.set(Math.cos(a) * radX, y, Math.sin(a) * radZ);
    dummy.rotation.set(i * 0.5, i * 0.9, i * 0.3);
    dummy.scale.set(s * 0.5, s * 1.9, s * 0.5);
    dummy.updateMatrix();
    shardInst.setMatrixAt(i, dummy.matrix);
    shardInst.setColorAt(i, i % 3 === 0 ? colorCyan : i % 3 === 1 ? colorMag : colorViolet);
  }
  shardInst.instanceMatrix.needsUpdate = true;
  if (shardInst.instanceColor) shardInst.instanceColor.needsUpdate = true;
  skyGroup.add(shardInst);

  // --- 5. O(1) Sightline-Safe 2-Hop Zone Culling ---
  let lastActiveZoneId = -1;

  function updateVisibleZones(activeZoneId: number): void {
    const clamped = Math.max(0, Math.min(zoneGroups.length - 1, activeZoneId));
    if (clamped === lastActiveZoneId) return;
    lastActiveZoneId = clamped;

    const visibleSet = ZONE_NEIGHBORS[clamped];
    for (let g = 0; g < zoneGroups.length; g++) {
      let show = false;
      for (let j = 0; j < visibleSet.length; j++) {
        if (visibleSet[j] === g) {
          show = true;
          break;
        }
      }
      zoneGroups[g].visible = show;
    }
  }

  updateVisibleZones(PLAYER_SPAWN.zoneGroupId);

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
    dispose,
  };
}

/**
 * Legacy helper alias returning the root Three.js Group.
 */
export function createNeonSpaceGroup(_bounds: ArenaBounds3D): THREE.Group {
  return createNeonMapVisuals().root;
}
