import * as THREE from 'three';
import {
  createEnemyVisuals,
  ENEMY_CUBE_SIZE,
  type EnemyVisuals3D,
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
import { ARENA_BOUNDS, createNeonSpaceGroup } from './world/space';

const NORMAL_BG_HEX = 0x050714;
const SLOW_BG_HEX = 0x041022;
const BASE_FOG_DENSITY = 0.012;
const SLOW_FOG_EXTRA_DENSITY = 0.004;

// ZZZ-style 3rd-person behind-the-player action camera constants (strictly NO shake)
const BASE_FOV = 54;
const SLOW_FOV_TIGHTEN = 4.0;
const DEFAULT_CAMERA_DIST = 7.0;
const MIN_CAMERA_DIST = 3.2;
const MAX_CAMERA_DIST = 13.5;
const ZOOM_SENSITIVITY = 0.85;
const ZOOM_DAMP_RATE = 12.0;
const ZOOM_SETTLE_EPSILON = 0.005;
const ORBIT_DIST_SLOW_PULL = 0.55;

const MIN_CAM_Y = 0.75;
const WALL_MARGIN = 0.55;
const MIN_PULLBACK_T = 0.22;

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

const SLOW_BLEND_IN_RATE = 18.0;
const SLOW_BLEND_OUT_RATE = 7.5;

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Fullscreen 3D Three.js renderer for Neon Space.
 * ZZZ-style 3rd-person behind-player orbit camera with Pointer Lock 360° look,
 * smooth mouse-wheel zoom, arena wall collision pullback, optional O-key lock-on reticle,
 * and ZERO camera shake. All geometries/materials/meshes allocated ONCE; zero per-frame allocations.
 */
export class NeonRenderer3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldGroup: THREE.Group;
  private readonly playerVisuals: PlayerVisuals3D;
  private readonly enemyVisuals: EnemyVisuals3D;

  // Pre-allocated 3D neon lock-on reticle (hidden unless O lock-on is active & enemy alive)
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
  private cameraYaw = Math.PI;
  private prevCameraYaw = Math.PI;
  private cameraPitch = DEFAULT_PITCH;
  private prevCameraPitch = DEFAULT_PITCH;
  private targetCameraDist = DEFAULT_CAMERA_DIST;
  private cameraDist = DEFAULT_CAMERA_DIST;
  private prevCameraDist = DEFAULT_CAMERA_DIST;
  private lockOnEnabled = false;

  private focusX = 0;
  private focusY = FOCUS_BASE_Y;
  private focusZ = 0;
  private prevFocusX = 0;
  private prevFocusY = FOCUS_BASE_Y;
  private prevFocusZ = 0;

  private slowBlend = 0;
  private prevSlowBlend = 0;
  private responsiveBaseFov = BASE_FOV;

  private lastCssW = 0;
  private lastCssH = 0;
  private lastDpr = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = this.activeBgColor;
    this.fog = new THREE.FogExp2(NORMAL_BG_HEX, BASE_FOG_DENSITY);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 220);

    // Allocate world, player, and enemy (including pulse ring) hierarchies ONCE
    this.worldGroup = createNeonSpaceGroup(ARENA_BOUNDS);
    this.scene.add(this.worldGroup);

    this.playerVisuals = createPlayerVisuals(PLAYER_CUBE_SIZE);
    this.scene.add(this.playerVisuals.root);

    this.enemyVisuals = createEnemyVisuals(ENEMY_CUBE_SIZE);
    this.enemyVisuals.root.visible = false;
    this.scene.add(this.enemyVisuals.root);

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

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    const safeW = Math.max(1, cssWidth);
    const safeH = Math.max(1, cssHeight);
    const safeDpr = Math.min(Math.max(1, dpr > 0 ? dpr : 1), 2);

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
    this.cameraYaw = Math.PI;
    this.prevCameraYaw = Math.PI;
    this.cameraPitch = DEFAULT_PITCH;
    this.prevCameraPitch = DEFAULT_PITCH;
    this.targetCameraDist = DEFAULT_CAMERA_DIST;
    this.cameraDist = DEFAULT_CAMERA_DIST;
    this.prevCameraDist = DEFAULT_CAMERA_DIST;

    this.focusX = player.x;
    this.focusY = player.y * 0.55 + FOCUS_BASE_Y;
    this.focusZ = player.z;
    this.prevFocusX = this.focusX;
    this.prevFocusY = this.focusY;
    this.prevFocusZ = this.focusZ;

    this.slowBlend = 0;
    this.prevSlowBlend = 0;
  }

  stepCamera(
    player: Player3DState,
    enemy: Enemy3DState | null,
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

    const enemyAlive =
      enemy !== null && enemy.phase !== 'respawn' && enemy.phase !== 'dying';

    // 1. Apply Pointer Lock mouse look or O-key Lock-On tracking
    if (this.lockOnEnabled && enemyAlive) {
      const dx = enemy.x - player.x;
      const dz = enemy.z - player.z;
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

    // 2. Smooth Mouse Wheel Camera Zoom (clamped 3.2 .. 13.5)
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

    // 3. Smooth 3rd-person focus point tracking player (shifted slightly toward enemy on Lock-On)
    let targetFocusX = player.x;
    let targetFocusZ = player.z;
    let targetFocusY = player.y * 0.55 + FOCUS_BASE_Y;

    if (this.lockOnEnabled && enemyAlive) {
      targetFocusX = player.x + (enemy.x - player.x) * LOCKON_ENEMY_BIAS;
      targetFocusZ = player.z + (enemy.z - player.z) * LOCKON_ENEMY_BIAS;
      targetFocusY = player.y * 0.55 + enemy.y * 0.25 + FOCUS_BASE_Y;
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
    const targetFocusY = player.y * 0.55 + FOCUS_BASE_Y;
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
    enemy: Enemy3DState | null,
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
  ): void {
    this.playerVisuals.updateVisuals(player, alpha);

    if (enemy !== null) {
      this.enemyVisuals.root.visible = true;
      this.enemyVisuals.updateVisuals(enemy, time, alpha, feedback);
    } else {
      this.enemyVisuals.root.visible = false;
    }

    // Time-freeze electric cyan-indigo background/fog shift & smooth FOV tighten (NO hit shake!)
    const slowT =
      this.prevSlowBlend + (this.slowBlend - this.prevSlowBlend) * alpha;
    this.activeBgColor.copy(this.normalBgColor).lerp(this.slowBgColor, slowT);
    this.fog.color.copy(this.activeBgColor);
    this.fog.density = BASE_FOG_DENSITY + SLOW_FOG_EXTRA_DENSITY * slowT;
    this.renderer.toneMappingExposure = 1.15 + 0.1 * slowT;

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

    // Compute desired behind-the-player orbit offset
    const orbitDist = Math.max(2.6, iDist - ORBIT_DIST_SLOW_PULL * slowT);
    const horiz = orbitDist * Math.cos(iPitch);
    const offX = -Math.sin(iYaw) * horiz;
    const offZ = -Math.cos(iYaw) * horiz;
    const offY = orbitDist * Math.sin(iPitch);

    // Arena wall collision pullback: clip ray from focus to desired camera against chamber walls
    const limX = ARENA_BOUNDS.halfX - WALL_MARGIN;
    const limZ = ARENA_BOUNDS.halfZ - WALL_MARGIN;
    let tHit = 1.0;

    if (fx + offX > limX && offX > 1e-5) {
      const t = (limX - fx) / offX;
      if (t < tHit) tHit = t;
    } else if (fx + offX < -limX && offX < -1e-5) {
      const t = (-limX - fx) / offX;
      if (t < tHit) tHit = t;
    }

    if (fz + offZ > limZ && offZ > 1e-5) {
      const t = (limZ - fz) / offZ;
      if (t < tHit) tHit = t;
    } else if (fz + offZ < -limZ && offZ < -1e-5) {
      const t = (-limZ - fz) / offZ;
      if (t < tHit) tHit = t;
    }

    if (tHit < MIN_PULLBACK_T) {
      tHit = MIN_PULLBACK_T;
    }

    const camX = Math.max(-limX, Math.min(limX, fx + offX * tHit));
    const camZ = Math.max(-limZ, Math.min(limZ, fz + offZ * tHit));
    const camY = Math.max(MIN_CAM_Y, fy + offY * tHit);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(fx, fy, fz);

    // Update 3D Lock-On reticle on enemy when Lock-On is active and enemy exists
    const enemyAlive =
      enemy !== null && enemy.phase !== 'respawn' && enemy.phase !== 'dying';
    if (this.lockOnEnabled && enemyAlive) {
      const ex = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
      const ey = enemy.prevY + (enemy.y - enemy.prevY) * alpha;
      const ez = enemy.prevZ + (enemy.z - enemy.prevZ) * alpha;

      this.lockReticleGroup.visible = true;
      this.lockReticleGroup.position.set(ex, ey + enemy.cubeSize * 0.52, ez);
      this.lockReticleGroup.quaternion.copy(this.camera.quaternion);

      const spin = enemy.worldClock * 1.8;
      this.lockDiamondMesh.rotation.z = spin;
      const pulse = 1 + Math.sin(enemy.worldClock * 5.2) * 0.06;
      this.lockOuterRingMesh.scale.setScalar(pulse);
    } else {
      this.lockReticleGroup.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.playerVisuals.dispose();
    this.enemyVisuals.dispose();

    this.lockDiamondGeo.dispose();
    this.lockDiamondMat.dispose();
    this.lockOuterRingGeo.dispose();
    this.lockOuterRingMat.dispose();
    this.lockCenterDotGeo.dispose();
    this.lockCenterDotMat.dispose();

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    this.worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mat = obj.material;
        if (Array.isArray(mat)) {
          for (let i = 0; i < mat.length; i++) {
            const m = mat[i];
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              disposeMaterialTextures(m);
              m.dispose();
            }
          }
        } else if (mat && !disposedMats.has(mat)) {
          disposedMats.add(mat);
          disposeMaterialTextures(mat);
          mat.dispose();
        }
      }
    });

    this.renderer.dispose();
  }
}

function disposeMaterialTextures(mat: THREE.Material): void {
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.map?.dispose();
    mat.emissiveMap?.dispose();
  } else if (mat instanceof THREE.MeshBasicMaterial) {
    mat.map?.dispose();
  }
}
