import * as THREE from 'three';
import {
  createEnemyPoolVisuals,
  ENEMY_CUBE_SIZE,
  type EnemyPoolVisuals3D,
  findNearestAliveEnemy,
} from './entities/enemy';
import {
  createPlayerVisuals,
  PLAYER_CUBE_SIZE,
  type PlayerVisuals3D,
} from './entities/player';
import type {
  Enemy3DState,
  HitFeedbackState,
  InputSnapshot,
  Player3DState,
  TimeDilationState,
} from './types';
import {
  createNeonMapVisuals,
  type NeonMapVisuals,
  PLAYER_SPAWN,
  sampleFloorY,
} from './world/space';

const NORMAL_BG_HEX = 0x050714;
const SLOW_BG_HEX = 0x111318;
const BASE_FOG_DENSITY = 0.0042;
const SLOW_FOG_EXTRA_DENSITY = 0.0022;

// Cap pixel ratio at 1.0 for maximum GPU fill-rate performance across Windows DPI scaling
const MAX_PIXEL_RATIO = 1.0;

// ZZZ-style 3rd-person behind-the-player action camera constants (strictly NO shake)
const BASE_FOV = 54;
const SLOW_FOV_TIGHTEN = 4.0;
const DEFAULT_CAMERA_DIST = 8.2;
const MIN_CAMERA_DIST = 3.2;
const MAX_CAMERA_DIST = 18.0;
const ZOOM_SENSITIVITY = 0.95;
const ZOOM_DAMP_RATE = 12.0;
const ZOOM_SETTLE_EPSILON = 0.005;
const ORBIT_DIST_SLOW_PULL = 0.55;

const MIN_FLOOR_CLEARANCE = 0.75;

const DEFAULT_PITCH = 0.26;
const LOCKON_PITCH = 0.24;
const MIN_PITCH = 0.1;
const MAX_PITCH = 0.82;

const MOUSE_SENS_X = 0.0028;
const MOUSE_SENS_Y = 0.0022;

const FOCUS_BASE_Y = 1.15;
const FOCUS_FOLLOW_XZ_RATE = 13.5;
const FOCUS_FOLLOW_Y_RATE = 10.0;
const FOCUS_SETTLE_EPSILON = 0.003;
const LOCKON_YAW_RATE = 9.5;
const LOCKON_PITCH_RATE = 6.5;
const LOCKON_ENEMY_BIAS = 0.24;
const LOCKON_MAX_RANGE = 30.0;

const SLOW_BLEND_IN_RATE = 18.0;
const SLOW_BLEND_OUT_RATE = 7.5;

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

function computePlayerFocusY(player: Player3DState): number {
  return player.groundY + (player.y - player.groundY) * 0.55 + FOCUS_BASE_Y;
}

function findLockTarget(
  enemies: readonly Enemy3DState[],
  player: Player3DState,
): Enemy3DState | null {
  const nearest = findNearestAliveEnemy(enemies, player.x, player.z);
  if (nearest === null) {
    return null;
  }
  const dx = nearest.x - player.x;
  const dz = nearest.z - player.z;
  if (dx * dx + dz * dz > LOCKON_MAX_RANGE * LOCKON_MAX_RANGE) {
    return null;
  }
  return nearest;
}

/**
 * Fullscreen 3D Three.js renderer for Neon Space.
 * Renders the 7-Zone Multi-Elevation Neon Rift, 2-character swappable player, and
 * shared-geometry 13-enemy Hollow pool with dpr <= 1.0, NoToneMapping, ZZZ-style
 * 3rd-person orbit/zoom camera, terrain-aware floor clearance, and ZERO camera shake.
 */
export class NeonRenderer3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mapVisuals: NeonMapVisuals;
  private readonly playerVisuals: PlayerVisuals3D;
  private enemyPoolVisuals: EnemyPoolVisuals3D;
  private readonly projVec = new THREE.Vector3();

  // Pre-allocated 3D neon lock-on reticle (hidden unless O lock-on is active & target in range)
  private readonly lockReticleGroup: THREE.Group;
  private readonly lockDiamondMesh: THREE.Mesh;
  private readonly lockOuterRingMesh: THREE.Mesh;
  private readonly lockCenterDotMesh: THREE.Mesh;
  private readonly lockDiamondGeo: THREE.RingGeometry;
  private readonly lockOuterRingGeo: THREE.RingGeometry;
  private readonly lockCenterDotGeo: THREE.CircleGeometry;
  private readonly lockDiamondMat: THREE.MeshBasicMaterial;
  private readonly lockOuterRingMat: THREE.MeshBasicMaterial;
  private readonly lockCenterDotMat: THREE.MeshBasicMaterial;

  // Pre-allocated colors for time-dilation atmosphere shift (zero per-frame allocations)
  private readonly normalBgColor = new THREE.Color(NORMAL_BG_HEX);
  private readonly slowBgColor = new THREE.Color(SLOW_BG_HEX);
  private readonly activeBgColor = new THREE.Color(NORMAL_BG_HEX);

  // Orbit, zoom & focus state (fixed-step damped + interpolated, zero per-frame allocations)
  private cameraYaw: number = PLAYER_SPAWN.yaw;
  private prevCameraYaw: number = PLAYER_SPAWN.yaw;
  private cameraPitch = DEFAULT_PITCH;
  private prevCameraPitch = DEFAULT_PITCH;
  private targetCameraDist = DEFAULT_CAMERA_DIST;
  private cameraDist = DEFAULT_CAMERA_DIST;
  private prevCameraDist = DEFAULT_CAMERA_DIST;
  private lockOnEnabled = false;

  private focusX: number = PLAYER_SPAWN.x;
  private focusY: number = PLAYER_SPAWN.y + FOCUS_BASE_Y;
  private focusZ: number = PLAYER_SPAWN.z;
  private prevFocusX: number = PLAYER_SPAWN.x;
  private prevFocusY: number = PLAYER_SPAWN.y + FOCUS_BASE_Y;
  private prevFocusZ: number = PLAYER_SPAWN.z;

  private slowBlend = 0;
  private prevSlowBlend = 0;
  private responsiveBaseFov = BASE_FOV;

  private lastCssW = 0;
  private lastCssH = 0;
  private lastDpr = 0;

  constructor(canvas: HTMLCanvasElement, enemies: readonly Enemy3DState[]) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.scene.background = this.activeBgColor;
    this.fog = new THREE.FogExp2(NORMAL_BG_HEX, BASE_FOG_DENSITY);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 520);

    // Allocate 7-zone instanced map, player, and 13-enemy shared pool ONCE
    this.mapVisuals = createNeonMapVisuals();
    this.scene.add(this.mapVisuals.root);

    this.playerVisuals = createPlayerVisuals(PLAYER_CUBE_SIZE);
    this.scene.add(this.playerVisuals.root);

    this.enemyPoolVisuals = createEnemyPoolVisuals(enemies);
    this.scene.add(this.enemyPoolVisuals.root);

    // Pre-allocated sleek 3D neon lock-on diamond/ring reticle
    this.lockReticleGroup = new THREE.Group();
    this.lockReticleGroup.visible = false;
    this.lockReticleGroup.renderOrder = 20;

    this.lockDiamondGeo = new THREE.RingGeometry(0.36, 0.43, 4);
    this.lockDiamondMat = new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lockDiamondMesh = new THREE.Mesh(
      this.lockDiamondGeo,
      this.lockDiamondMat,
    );
    this.lockDiamondMesh.renderOrder = 21;
    this.lockReticleGroup.add(this.lockDiamondMesh);

    this.lockOuterRingGeo = new THREE.RingGeometry(0.52, 0.56, 32);
    this.lockOuterRingMat = new THREE.MeshBasicMaterial({
      color: 0xfff4b8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lockOuterRingMesh = new THREE.Mesh(
      this.lockOuterRingGeo,
      this.lockOuterRingMat,
    );
    this.lockOuterRingMesh.renderOrder = 20;
    this.lockReticleGroup.add(this.lockOuterRingMesh);

    this.lockCenterDotGeo = new THREE.CircleGeometry(0.06, 16);
    this.lockCenterDotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lockCenterDotMesh = new THREE.Mesh(
      this.lockCenterDotGeo,
      this.lockCenterDotMat,
    );
    this.lockCenterDotMesh.renderOrder = 22;
    this.lockReticleGroup.add(this.lockCenterDotMesh);

    this.scene.add(this.lockReticleGroup);
  }

  getCameraYaw(): number {
    return this.cameraYaw;
  }

  isLockOnEnabled(): boolean {
    return this.lockOnEnabled;
  }

  toggleLockOn(): boolean {
    this.lockOnEnabled = !this.lockOnEnabled;
    return this.lockOnEnabled;
  }

  resetEnemies(enemies: readonly Enemy3DState[]): void {
    this.scene.remove(this.enemyPoolVisuals.root);
    this.enemyPoolVisuals.dispose();
    this.enemyPoolVisuals = createEnemyPoolVisuals(enemies);
    this.scene.add(this.enemyPoolVisuals.root);
    this.lockOnEnabled = false;
    this.lockReticleGroup.visible = false;
  }

  projectToScreen(
    x: number,
    y: number,
    z: number,
    out: { x: number; y: number; visible: boolean },
  ): void {
    this.projVec.set(x, y, z).project(this.camera);
    out.visible = this.projVec.z >= -1 && this.projVec.z <= 1;
    out.x = (this.projVec.x * 0.5 + 0.5) * this.lastCssW;
    out.y = (-this.projVec.y * 0.5 + 0.5) * this.lastCssH;
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const safeW = Math.max(1, cssWidth);
    const safeH = Math.max(1, cssHeight);
    const safeDpr = Math.min(Math.max(1, dpr > 0 ? dpr : 1), MAX_PIXEL_RATIO);

    if (
      safeW === this.lastCssW &&
      safeH === this.lastCssH &&
      safeDpr === this.lastDpr
    ) {
      return;
    }

    this.lastCssW = safeW;
    this.lastCssH = safeH;
    this.lastDpr = safeDpr;

    this.renderer.setPixelRatio(safeDpr);
    this.renderer.setSize(safeW, safeH, false);

    const aspect = safeW / safeH;
    this.camera.aspect = aspect;
    // Gently widen FOV on narrow/portrait viewports so 3rd-person action stays readable
    this.responsiveBaseFov =
      aspect < 1.25
        ? Math.min(68, BASE_FOV * (1.25 / Math.max(0.6, aspect)))
        : BASE_FOV;
    this.camera.fov = this.responsiveBaseFov - SLOW_FOV_TIGHTEN * this.slowBlend;
    this.camera.updateProjectionMatrix();
  }

  snapCameraToPlayer(player: Player3DState): void {
    this.cameraYaw = PLAYER_SPAWN.yaw;
    this.prevCameraYaw = PLAYER_SPAWN.yaw;
    this.cameraPitch = DEFAULT_PITCH;
    this.prevCameraPitch = DEFAULT_PITCH;
    this.targetCameraDist = DEFAULT_CAMERA_DIST;
    this.cameraDist = DEFAULT_CAMERA_DIST;
    this.prevCameraDist = DEFAULT_CAMERA_DIST;

    this.focusX = player.x;
    this.focusY = computePlayerFocusY(player);
    this.focusZ = player.z;
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
    this.prevFocusZ = this.focusZ;

    this.slowBlend = 0;
    this.prevSlowBlend = 0;
    this.mapVisuals.setDesaturation(0);
    this.mapVisuals.updateVisibleZones(player.zoneGroupId);
  }

  stepCamera(
    player: Player3DState,
    enemies: readonly Enemy3DState[],
    input: InputSnapshot,
    dt: number,
    time?: TimeDilationState,
  ): void {
    this.prevCameraYaw = this.cameraYaw;
    this.prevCameraPitch = this.cameraPitch;
    this.prevCameraDist = this.cameraDist;
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
    this.prevFocusZ = this.focusZ;

    const lockedEnemy = this.lockOnEnabled
      ? findLockTarget(enemies, player)
      : null;

    // 1. Apply Pointer Lock mouse look or O-key Lock-On tracking
    if (lockedEnemy !== null) {
      const dx = lockedEnemy.x - player.x;
      const dz = lockedEnemy.z - player.z;
      const distXZ = Math.hypot(dx, dz);
      if (distXZ > 0.35) {
        const targetYaw = Math.atan2(dx, dz);
        const yawDiff = wrapAngle(targetYaw - this.cameraYaw);
        const yawFactor = 1 - Math.exp(-LOCKON_YAW_RATE * dt);
        this.cameraYaw = wrapAngle(this.cameraYaw + yawDiff * yawFactor);
      }

      // Gently settle pitch to clean action angle while allowing minor vertical nudge
      const pitchNudge = input.lookDeltaY * MOUSE_SENS_Y * 0.45;
      const pitchFactor = 1 - Math.exp(-LOCKON_PITCH_RATE * dt);
      const nextPitch =
        this.cameraPitch +
        (LOCKON_PITCH - this.cameraPitch) * pitchFactor +
        pitchNudge;
      this.cameraPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, nextPitch));
    } else {
      if (input.lookDeltaX !== 0) {
        this.cameraYaw = wrapAngle(
          this.cameraYaw - input.lookDeltaX * MOUSE_SENS_X,
        );
      }
      if (input.lookDeltaY !== 0) {
        const nextPitch = this.cameraPitch + input.lookDeltaY * MOUSE_SENS_Y;
        this.cameraPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, nextPitch));
      }
    }

    // 2. Smooth Mouse Wheel Camera Zoom (clamped 3.2 .. 18.0)
    if (input.zoomDelta !== 0) {
      const nextTargetDist =
        this.targetCameraDist + input.zoomDelta * ZOOM_SENSITIVITY;
      this.targetCameraDist = Math.max(
        MIN_CAMERA_DIST,
        Math.min(MAX_CAMERA_DIST, nextTargetDist),
      );
    }

    const distDiff = this.targetCameraDist - this.cameraDist;
    if (Math.abs(distDiff) < ZOOM_SETTLE_EPSILON) {
      this.cameraDist = this.targetCameraDist;
    } else {
      const zoomFactor = 1 - Math.exp(-ZOOM_DAMP_RATE * dt);
      this.cameraDist += distDiff * zoomFactor;
      if (Math.abs(this.targetCameraDist - this.cameraDist) < ZOOM_SETTLE_EPSILON) {
        this.cameraDist = this.targetCameraDist;
      }
    }

    // 3. Smooth 3rd-person focus point tracking player across all elevations & ramps
    let targetFocusX = player.x;
    let targetFocusZ = player.z;
    let targetFocusY = computePlayerFocusY(player);

    if (lockedEnemy !== null) {
      targetFocusX = player.x + (lockedEnemy.x - player.x) * LOCKON_ENEMY_BIAS;
      targetFocusZ = player.z + (lockedEnemy.z - player.z) * LOCKON_ENEMY_BIAS;
      targetFocusY =
        targetFocusY * (1 - LOCKON_ENEMY_BIAS) +
        (lockedEnemy.y + FOCUS_BASE_Y) * LOCKON_ENEMY_BIAS;
    }

    const xzFactor = 1 - Math.exp(-FOCUS_FOLLOW_XZ_RATE * dt);
    const yFactor = 1 - Math.exp(-FOCUS_FOLLOW_Y_RATE * dt);

    const dxF = targetFocusX - this.focusX;
    const dzF = targetFocusZ - this.focusZ;
    if (dxF * dxF + dzF * dzF <= FOCUS_SETTLE_EPSILON * FOCUS_SETTLE_EPSILON) {
      this.focusX = targetFocusX;
      this.focusZ = targetFocusZ;
    } else {
      this.focusX += dxF * xzFactor;
      this.focusZ += dzF * xzFactor;
      const remX = targetFocusX - this.focusX;
      const remZ = targetFocusZ - this.focusZ;
      if (remX * remX + remZ * remZ <= FOCUS_SETTLE_EPSILON * FOCUS_SETTLE_EPSILON) {
        this.focusX = targetFocusX;
        this.focusZ = targetFocusZ;
      }
    }

    const dyF = targetFocusY - this.focusY;
    if (Math.abs(dyF) <= FOCUS_SETTLE_EPSILON) {
      this.focusY = targetFocusY;
    } else {
      this.focusY += dyF * yFactor;
      if (Math.abs(targetFocusY - this.focusY) <= FOCUS_SETTLE_EPSILON) {
        this.focusY = targetFocusY;
      }
    }

    // 4. Smoothly track time-dilation atmosphere & FOV tighten at full player dt
    this.prevSlowBlend = this.slowBlend;
    const targetSlow =
      time !== undefined && time.worldTimeScale < 0.98
        ? Math.min(1, Math.max(0, (1 - time.worldTimeScale) / 0.88))
        : 0;
    const rate =
      targetSlow > this.slowBlend ? SLOW_BLEND_IN_RATE : SLOW_BLEND_OUT_RATE;
    const slowFactor = 1 - Math.exp(-rate * dt);
    this.slowBlend += (targetSlow - this.slowBlend) * slowFactor;
    if (Math.abs(targetSlow - this.slowBlend) < 0.001) {
      this.slowBlend = targetSlow;
    }
  }

  isCameraSettled(player: Player3DState): boolean {
    const targetFocusX = player.x;
    const targetFocusZ = player.z;
    const targetFocusY = computePlayerFocusY(player);
    return (
      this.cameraYaw === this.prevCameraYaw &&
      this.cameraPitch === this.prevCameraPitch &&
      this.cameraDist === this.prevCameraDist &&
      Math.abs(this.cameraDist - this.targetCameraDist) < ZOOM_SETTLE_EPSILON &&
      this.focusX === this.prevFocusX &&
      this.focusY === this.prevFocusY &&
      this.focusZ === this.prevFocusZ &&
      Math.abs(this.focusX - targetFocusX) <= FOCUS_SETTLE_EPSILON &&
      Math.abs(this.focusY - targetFocusY) <= FOCUS_SETTLE_EPSILON &&
      Math.abs(this.focusZ - targetFocusZ) <= FOCUS_SETTLE_EPSILON &&
      this.slowBlend === this.prevSlowBlend &&
      this.slowBlend === 0
    );
  }

  render(
    player: Player3DState,
    enemies: readonly Enemy3DState[],
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
  ): void {
    this.mapVisuals.updateVisibleZones(player.zoneGroupId);
    this.playerVisuals.updateVisuals(player, alpha);

    // Time-freeze subtle gray desaturation on sky/fog & static map while player stays 100% vivid neon
    const slowT =
      this.prevSlowBlend + (this.slowBlend - this.prevSlowBlend) * alpha;
    this.activeBgColor.copy(this.normalBgColor).lerp(this.slowBgColor, slowT);
    this.fog.color.copy(this.activeBgColor);
    this.fog.density = BASE_FOG_DENSITY + SLOW_FOG_EXTRA_DENSITY * slowT;
    this.mapVisuals.setDesaturation(slowT * 0.78);

    const targetFov = this.responsiveBaseFov - SLOW_FOV_TIGHTEN * slowT;
    if (Math.abs(this.camera.fov - targetFov) > 1e-4) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Interpolate orbit angles, zoom distance, and focus point
    const iYaw =
      this.prevCameraYaw +
      wrapAngle(this.cameraYaw - this.prevCameraYaw) * alpha;
    const iPitch =
      this.prevCameraPitch + (this.cameraPitch - this.prevCameraPitch) * alpha;
    const iDist =
      this.prevCameraDist + (this.cameraDist - this.prevCameraDist) * alpha;
    const fx = this.prevFocusX + (this.focusX - this.prevFocusX) * alpha;
    const fy = this.prevFocusY + (this.focusY - this.prevFocusY) * alpha;
    const fz = this.prevFocusZ + (this.focusZ - this.prevFocusZ) * alpha;

    // Behind-the-player orbit position with terrain-aware floor clearance
    const orbitDist = Math.max(2.6, iDist - ORBIT_DIST_SLOW_PULL * slowT);
    const horiz = orbitDist * Math.cos(iPitch);
    const camX = fx - Math.sin(iYaw) * horiz;
    const camZ = fz - Math.cos(iYaw) * horiz;
    const rawCamY = fy + orbitDist * Math.sin(iPitch);

    const camFloorY = sampleFloorY(camX, camZ);
    const minCamY = Math.max(camFloorY, player.groundY) + MIN_FLOOR_CLEARANCE;
    const camY = Math.max(minCamY, rawCamY);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(fx, fy, fz);

    // Update enemy pool visuals AFTER camera orientation so 3D billboards face camera cleanly
    this.enemyPoolVisuals.updateVisuals(
      enemies,
      time,
      alpha,
      feedback,
      this.camera.quaternion,
    );

    // Update 3D Lock-On reticle on nearest in-range enemy when Lock-On is active
    const lockedEnemy = this.lockOnEnabled
      ? findLockTarget(enemies, player)
      : null;
    if (lockedEnemy !== null) {
      const ex = lockedEnemy.prevX + (lockedEnemy.x - lockedEnemy.prevX) * alpha;
      const ey = lockedEnemy.prevY + (lockedEnemy.y - lockedEnemy.prevY) * alpha;
      const ez = lockedEnemy.prevZ + (lockedEnemy.z - lockedEnemy.prevZ) * alpha;

      const sizeScale = lockedEnemy.cubeSize / ENEMY_CUBE_SIZE;
      this.lockReticleGroup.visible = true;
      this.lockReticleGroup.position.set(
        ex,
        ey + lockedEnemy.cubeSize * 0.52,
        ez,
      );
      this.lockReticleGroup.quaternion.copy(this.camera.quaternion);
      this.lockReticleGroup.scale.setScalar(sizeScale);

      const spin = lockedEnemy.worldClock * 1.8;
      this.lockDiamondMesh.rotation.z = spin;
      const pulse = 1 + Math.sin(lockedEnemy.worldClock * 5.2) * 0.06;
      this.lockOuterRingMesh.scale.setScalar(pulse);
    } else {
      this.lockReticleGroup.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.playerVisuals.dispose();
    this.enemyPoolVisuals.dispose();
    this.mapVisuals.dispose();

    this.lockDiamondGeo.dispose();
    this.lockDiamondMat.dispose();
    this.lockOuterRingGeo.dispose();
    this.lockOuterRingMat.dispose();
    this.lockCenterDotGeo.dispose();
    this.lockCenterDotMat.dispose();

    this.renderer.dispose();
  }
}
