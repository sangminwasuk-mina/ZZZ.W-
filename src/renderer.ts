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
  Player3DState,
  TimeDilationState,
} from './types';
import { ARENA_BOUNDS, createNeonSpaceGroup } from './world/space';

const NORMAL_BG_HEX = 0x050714;
const SLOW_BG_HEX = 0x041022;
const BASE_FOG_DENSITY = 0.021;
const SLOW_FOG_EXTRA_DENSITY = 0.004;

// Angled 3D action camera framing constants
const BASE_FOV = 46;
const SLOW_FOV_TIGHTEN = 4.0;
const CAM_HEIGHT = 10.8;
const CAM_OFFSET_Z = 14.4;
const CAM_LOOK_Y = 0.45;
const CAM_LOOK_Z_OFFSET = -0.6;

// Subtle bounded follow ratio so the neon chamber stays dramatically framed
const CAM_FOLLOW_X = 0.42;
const CAM_FOLLOW_Z = 0.36;
const CAM_DAMP_RATE = 8.5;
const CAM_SETTLE_EPSILON = 0.002;
const SLOW_BLEND_IN_RATE = 18.0;
const SLOW_BLEND_OUT_RATE = 7.5;

/**
 * Fullscreen 3D Three.js renderer for Neon Space.
 * Allocates scene, chamber world, lighting, player, enemy, and VFX meshes ONCE.
 * Zero per-frame allocations in `stepCamera` and `render`.
 */
export class NeonRenderer3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldGroup: THREE.Group;
  private readonly playerVisuals: PlayerVisuals3D;
  private readonly enemyVisuals: EnemyVisuals3D;

  // Pre-allocated colors for time-dilation atmosphere shift (zero per-frame allocations)
  private readonly normalBgColor = new THREE.Color(NORMAL_BG_HEX);
  private readonly slowBgColor = new THREE.Color(SLOW_BG_HEX);
  private readonly activeBgColor = new THREE.Color(NORMAL_BG_HEX);

  // Pre-allocated camera & time-dilation visual state (fixed-step damped + interpolated)
  private camFocusX = 0;
  private camFocusZ = 0;
  private prevCamFocusX = 0;
  private prevCamFocusZ = 0;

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

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 160);

    // Allocate world, player, and enemy (including pulse ring) hierarchies ONCE
    this.worldGroup = createNeonSpaceGroup(ARENA_BOUNDS);
    this.scene.add(this.worldGroup);

    this.playerVisuals = createPlayerVisuals(PLAYER_CUBE_SIZE);
    this.scene.add(this.playerVisuals.root);

    this.enemyVisuals = createEnemyVisuals(ENEMY_CUBE_SIZE);
    this.scene.add(this.enemyVisuals.root);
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
    // Gently widen FOV on narrow/portrait viewports so the chamber stays framed
    this.responsiveBaseFov =
      aspect < 1.25
        ? Math.min(62, BASE_FOV * (1.25 / Math.max(0.55, aspect)))
        : BASE_FOV;
    this.camera.fov = this.responsiveBaseFov - SLOW_FOV_TIGHTEN * this.slowBlend;
    this.camera.updateProjectionMatrix();
  }

  snapCameraToPlayer(player: Player3DState): void {
    const tx = player.x * CAM_FOLLOW_X;
    const tz = player.z * CAM_FOLLOW_Z;
    this.camFocusX = tx;
    this.camFocusZ = tz;
    this.prevCamFocusX = tx;
    this.prevCamFocusZ = tz;
    this.slowBlend = 0;
    this.prevSlowBlend = 0;
  }

  stepCamera(
    player: Player3DState,
    dt: number,
    time?: TimeDilationState,
  ): void {
    this.prevCamFocusX = this.camFocusX;
    this.prevCamFocusZ = this.camFocusZ;

    const targetX = player.x * CAM_FOLLOW_X;
    const targetZ = player.z * CAM_FOLLOW_Z;
    const dx = targetX - this.camFocusX;
    const dz = targetZ - this.camFocusZ;

    if (dx * dx + dz * dz <= CAM_SETTLE_EPSILON * CAM_SETTLE_EPSILON) {
      this.camFocusX = targetX;
      this.camFocusZ = targetZ;
    } else {
      const factor = 1 - Math.exp(-CAM_DAMP_RATE * dt);
      this.camFocusX += dx * factor;
      this.camFocusZ += dz * factor;

      const remX = targetX - this.camFocusX;
      const remZ = targetZ - this.camFocusZ;
      if (remX * remX + remZ * remZ <= CAM_SETTLE_EPSILON * CAM_SETTLE_EPSILON) {
        this.camFocusX = targetX;
        this.camFocusZ = targetZ;
      }
    }

    // Smoothly track time-dilation atmosphere & FOV punch at full player dt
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
    const targetX = player.x * CAM_FOLLOW_X;
    const targetZ = player.z * CAM_FOLLOW_Z;
    return (
      this.camFocusX === this.prevCamFocusX &&
      this.camFocusZ === this.prevCamFocusZ &&
      this.slowBlend === this.prevSlowBlend &&
      Math.abs(this.camFocusX - targetX) <= 1e-6 &&
      Math.abs(this.camFocusZ - targetZ) <= 1e-6
    );
  }

  render(
    player: Player3DState,
    enemy: Enemy3DState,
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
  ): void {
    this.playerVisuals.updateVisuals(player, alpha);
    this.enemyVisuals.updateVisuals(enemy, time, alpha, feedback);

    // Apply time-freeze electric cyan-indigo background/fog shift & crisp FOV tighten
    const slowT = this.prevSlowBlend + (this.slowBlend - this.prevSlowBlend) * alpha;
    this.activeBgColor.copy(this.normalBgColor).lerp(this.slowBgColor, slowT);
    this.fog.color.copy(this.activeBgColor);
    this.fog.density = BASE_FOG_DENSITY + SLOW_FOG_EXTRA_DENSITY * slowT;
    this.renderer.toneMappingExposure = 1.15 + 0.1 * slowT;

    const targetFov = this.responsiveBaseFov - SLOW_FOV_TIGHTEN * slowT;
    if (Math.abs(this.camera.fov - targetFov) > 1e-4) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const fx = this.prevCamFocusX + (this.camFocusX - this.prevCamFocusX) * alpha;
    const fz = this.prevCamFocusZ + (this.camFocusZ - this.prevCamFocusZ) * alpha;

    this.camera.position.set(fx, CAM_HEIGHT, fz + CAM_OFFSET_Z);
    this.camera.lookAt(fx * 0.88, CAM_LOOK_Y, fz + CAM_LOOK_Z_OFFSET);

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.playerVisuals.dispose();
    this.enemyVisuals.dispose();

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
