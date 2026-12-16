import * as THREE from 'three';
import type {
  ArenaBounds3D,
  AttackTarget3D,
  InputSnapshot,
  MapResolveOut,
  Player3DState,
} from '../types';
import { PLAYER_SPAWN, resolveMapPosition, sampleFloorY } from '../world/space';

/** Pre-allocated map collision resolution output (zero per-frame allocations). */
const mapOut: MapResolveOut = {
  x: 0,
  z: 0,
  floorY: 0,
  groupId: 0,
  clampedX: false,
  clampedZ: false,
};

/** Pure geometric eyeless 3D neon cube edge length (world units). */
export const PLAYER_CUBE_SIZE = 1.0;

// Responsive 3D action physics constants
const MOVE_SPEED = 7.5;
const SPRINT_SPEED = 12.6;
const MOVE_ACCEL = 58.0;
const MOVE_DECEL = 52.0;
const TURN_SPEED = 18.0;

const DASH_SPEED = 22.0;
const DASH_DURATION = 0.14;
const DASH_ATTACK_LOCK = 0.11;
const DASH_COOLDOWN = 0.38;

const ATTACK_DURATION = 0.22;
const ATTACK_COOLDOWN = 0.24;
const ATTACK_LUNGE_SPEED = 7.2;
const ATTACK_BUFFER_TIME = 0.14;

// 4-hit combo timing & lunge profiles (index 0..3 = Hit 1..4)
const COMBO_DURATIONS: readonly number[] = [0.19, 0.19, 0.23, 0.3];
const COMBO_COOLDOWNS: readonly number[] = [0.2, 0.2, 0.24, 0.38];
const COMBO_RESET_WINDOWS: readonly number[] = [0.65, 0.65, 0.72, 0];
const COMBO_LUNGE_SPEEDS: readonly number[] = [6.8, 7.2, 9.8, 12.6];

// E-Key Basic & Enhanced Aerial Skill tuning
const SKILL_START_ENERGY = 60;
const SKILL_MAX_ENERGY = 100;
const SKILL_ENHANCED_COST = 60;
const SKILL_BASIC_COOLDOWN = 3.5;
const SHOCKWAVE_VFX_DURATION = 0.48;
const SWAP_COOLDOWN = 0.6;
const SWAP_FLASH_DURATION = 0.28;

const VELOCITY_SNAP_EPSILON = 0.02;
const YAW_SNAP_EPSILON = 0.002;

export interface PlayerVisuals3D {
  readonly root: THREE.Group;
  readonly cubeMesh: THREE.Mesh;
  readonly slashGroup: THREE.Group;
  readonly dashRing: THREE.Mesh;
  updateVisuals(p: Player3DState, alpha: number): void;
  dispose(): void;
}

/** Normalizes any angle in radians to (-PI, PI]. */
function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Spawns the eyeless 3D neon cube at Zone 0 Start Pad facing East (+X) down the exit corridor.
 * Yaw convention: dirX = Math.sin(yaw), dirZ = Math.cos(yaw).
 */
export function createPlayer3DState(): Player3DState {
  return {
    x: PLAYER_SPAWN.x,
    y: PLAYER_SPAWN.y,
    z: PLAYER_SPAWN.z,
    prevX: PLAYER_SPAWN.x,
    prevY: PLAYER_SPAWN.y,
    prevZ: PLAYER_SPAWN.z,
    groundY: PLAYER_SPAWN.y,
    zoneGroupId: PLAYER_SPAWN.zoneGroupId,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: PLAYER_SPAWN.yaw,
    prevYaw: PLAYER_SPAWN.yaw,
    cubeSize: PLAYER_CUBE_SIZE,
    activeChar: 0,
    swapCooldown: 0,
    swapFlashTimer: 0,
    swapSeq: 0,
    charEnergies: [SKILL_START_ENERGY, SKILL_START_ENERGY],
    charSkillCooldowns: [0, 0],
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: Math.sin(PLAYER_SPAWN.yaw),
    dashDirZ: Math.cos(PLAYER_SPAWN.yaw),
    dashSeq: 0,
    isSprinting: false,
    attackTimer: 0,
    attackDuration: ATTACK_DURATION,
    attackCooldown: 0,
    attackSeq: 0,
    comboStep: 0,
    comboResetTimer: 0,
    attackBufferTimer: 0,
    slashYaw: PLAYER_SPAWN.yaw,
    slashOriginX: PLAYER_SPAWN.x,
    slashOriginZ: PLAYER_SPAWN.z,
    attackIsCounter: false,
    hasAttackTarget: false,
    attackTargetX: 0,
    attackTargetZ: 0,
    energy: SKILL_START_ENERGY,
    maxEnergy: SKILL_MAX_ENERGY,
    enhancedEnergyCost: SKILL_ENHANCED_COST,
    skillCooldown: 0,
    skillCooldownMax: SKILL_BASIC_COOLDOWN,
    skillType: 'none',
    skillPhase: 'none',
    skillTimer: 0,
    skillDuration: 0,
    skillHitSeq: 0,
    skillHitKind: 'none',
    shockwaveX: PLAYER_SPAWN.x,
    shockwaveZ: PLAYER_SPAWN.z,
    shockwaveTimer: 0,
    shockwaveSeq: 0,
    invulnTimer: 0,
    hitFlashTimer: 0,
    dodgeCounterTimer: 0,
  };
}

/**
 * Advances 3D player movement, directional dash, and forward slash physics by fixed step `dt`.
 * Zero per-frame allocations.
 */
export function stepPlayer3D(
  p: Player3DState,
  input: InputSnapshot,
  _bounds: ArenaBounds3D,
  dt: number,
  target?: AttackTarget3D | null,
  cameraYaw = Math.PI,
): void {
  // Record previous state for smooth render interpolation
  p.prevX = p.x;
  p.prevY = p.y;
  p.prevZ = p.z;
  p.prevYaw = p.yaw;

  // Sync latest energy for active character & tick both characters' skill cooldowns
  p.charEnergies[p.activeChar] = p.energy;
  if (p.swapCooldown > 0) p.swapCooldown = Math.max(0, p.swapCooldown - dt);
  if (p.swapFlashTimer > 0) p.swapFlashTimer = Math.max(0, p.swapFlashTimer - dt);
  if (p.charSkillCooldowns[0] > 0) {
    p.charSkillCooldowns[0] = Math.max(0, p.charSkillCooldowns[0] - dt);
  }
  if (p.charSkillCooldowns[1] > 0) {
    p.charSkillCooldowns[1] = Math.max(0, p.charSkillCooldowns[1] - dt);
  }
  p.skillCooldown = p.charSkillCooldowns[p.activeChar];

  // Tick cooldowns, active attack timer, skill timers, and combat feedback timers (full real-time dt)
  if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  if (p.attackTimer > 0) p.attackTimer = Math.max(0, p.attackTimer - dt);
  if (p.attackTimer <= 0 && p.skillPhase === 'none') p.hasAttackTarget = false;
  if (p.shockwaveTimer > 0) p.shockwaveTimer = Math.max(0, p.shockwaveTimer - dt);
  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  if (p.dodgeCounterTimer > 0) p.dodgeCounterTimer = Math.max(0, p.dodgeCounterTimer - dt);

  // --- Space Key: Real-Time 2-Character Swap (0 = CYAN BLADE <-> 1 = AMBER BREAKER) ---
  if (input.swapPressed && p.swapCooldown <= 0) {
    p.charEnergies[p.activeChar] = p.energy;
    p.charSkillCooldowns[p.activeChar] = p.skillCooldown;

    p.activeChar = p.activeChar === 0 ? 1 : 0;
    p.energy = p.charEnergies[p.activeChar];
    p.skillCooldown = p.charSkillCooldowns[p.activeChar];

    // Cleanly cancel active skill / attack / dash & reset combo
    p.skillPhase = 'none';
    p.skillType = 'none';
    p.skillHitKind = 'none';
    p.skillTimer = 0;
    p.attackTimer = 0;
    p.attackCooldown = 0;
    p.comboStep = 0;
    p.comboResetTimer = 0;
    p.attackBufferTimer = 0;
    p.attackIsCounter = false;
    p.hasAttackTarget = false;
    p.dashTimer = 0;
    p.isSprinting = false;
    if (p.y > p.groundY) {
      p.vy = Math.min(p.vy, 0);
    }

    p.swapCooldown = SWAP_COOLDOWN;
    p.swapFlashTimer = SWAP_FLASH_DURATION;
    p.swapSeq += 1;
    p.invulnTimer = Math.max(p.invulnTimer, 0.25);

    // Crisp tag-in slide impulse toward target (or current facing direction)
    if (target && target.active) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        p.yaw = Math.atan2(dx, dz);
        const tagSpeed = dist > 2.2 ? 12.5 : 4.5;
        p.vx = (dx / dist) * tagSpeed;
        p.vz = (dz / dist) * tagSpeed;
      }
    } else {
      p.vx = Math.sin(p.yaw) * 10.5;
      p.vz = Math.cos(p.yaw) * 10.5;
    }
  }

  // --- E-Key Skill Trigger (Basic / Enhanced Skill, locked during 0.11s dash startup; STRICTLY NO invincibility) ---
  if (
    input.skillPressed &&
    p.skillPhase === 'none' &&
    p.dashTimer <= DASH_DURATION - DASH_ATTACK_LOCK
  ) {
    let triggeredType: 'none' | 'basic' | 'enhanced' = 'none';
    if (p.energy >= p.enhancedEnergyCost) {
      p.energy = Math.max(0, p.energy - p.enhancedEnergyCost);
      p.charEnergies[p.activeChar] = p.energy;
      triggeredType = 'enhanced';
    } else if (p.skillCooldown <= 0) {
      p.skillCooldown = p.skillCooldownMax;
      p.charSkillCooldowns[p.activeChar] = p.skillCooldown;
      triggeredType = 'basic';
    }

    if (triggeredType !== 'none') {
      p.dashTimer = 0;
      p.skillType = triggeredType;
      p.skillPhase = 'launch';
      p.skillDuration = 0.2;
      p.skillTimer = 0.2;
      p.comboStep = 0;
      p.comboResetTimer = 0;
      p.attackBufferTimer = 0;
      p.attackIsCounter = false;
      p.isSprinting = false;

      if (target && target.active) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-4) {
          p.yaw = Math.atan2(dx, dz);
        }
        if (dist <= 6.2) {
          p.hasAttackTarget = true;
          p.attackTargetX = target.x;
          p.attackTargetZ = target.z;
          if (dist > 1.55) {
            const closingSpeed = Math.min(24, Math.max(10.0, (dist - 1.35) / 0.14));
            p.vx = (dx / dist) * closingSpeed;
            p.vz = (dz / dist) * closingSpeed;
          } else {
            p.vx = Math.sin(p.yaw) * 3.0;
            p.vz = Math.cos(p.yaw) * 3.0;
          }
        } else {
          p.hasAttackTarget = false;
          p.vx = Math.sin(p.yaw) * 7.5;
          p.vz = Math.cos(p.yaw) * 7.5;
        }
      } else {
        p.hasAttackTarget = false;
        p.vx = Math.sin(p.yaw) * 7.5;
        p.vz = Math.cos(p.yaw) * 7.5;
      }

      p.vy = 2.0;
      p.skillHitSeq += 1;
      p.skillHitKind = 'launch';
      p.slashYaw = p.yaw;
      p.slashOriginX = p.x;
      p.slashOriginZ = p.z;
      p.attackDuration = 0.2;
      p.attackTimer = 0.2;
      p.attackCooldown = 0.2;
    }
  }

  // --- Active Skill State Machine (skips normal WASD / attack / dash while executing) ---
  if (p.skillPhase !== 'none') {
    if (target && target.active) {
      p.attackTargetX = target.x;
      p.attackTargetZ = target.z;
    }

    if (p.skillPhase === 'launch') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      if (p.hasAttackTarget) {
        const dT = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
        if (dT <= 1.45) {
          p.vx *= 0.2;
          p.vz *= 0.2;
        }
      } else {
        const damp = Math.max(0, 1 - 5 * dt);
        p.vx *= damp;
        p.vz *= damp;
      }

      p.y = Math.max(p.groundY, p.y + p.vy * dt);
      p.vy = Math.max(0, p.vy - 10 * dt);

      if (p.skillTimer <= 0) {
        const isEnh = p.skillType === 'enhanced';
        const jumpDur = isEnh ? 0.18 : 0.2;
        p.skillPhase = 'jump';
        p.skillDuration = jumpDur;
        p.skillTimer = jumpDur;
        p.vy = isEnh ? 16.5 : 14.5;

        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 1e-4) {
            p.yaw = Math.atan2(dx, dz);
          }
          if (dist > 1.35 && dist <= 6.5) {
            const closeV = Math.min(18, (dist - 1.25) / jumpDur);
            p.vx = (dx / dist) * closeV;
            p.vz = (dz / dist) * closeV;
          } else {
            p.vx *= 0.3;
            p.vz *= 0.3;
          }
        } else {
          p.vx = Math.sin(p.yaw) * 4.0;
          p.vz = Math.cos(p.yaw) * 4.0;
        }
      }
    } else if (p.skillPhase === 'jump') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.vy -= 24 * dt;
      p.y = Math.max(p.groundY, p.y + p.vy * dt);

      if (target && target.active) {
        const dT = Math.hypot(target.x - p.x, target.z - p.z);
        if (dT <= 1.35) {
          p.vx *= 0.25;
          p.vz *= 0.25;
        }
      }

      if (p.skillTimer <= 0) {
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          if (Math.hypot(dx, dz) > 1e-4) {
            p.yaw = Math.atan2(dx, dz);
          }
        }
        p.slashYaw = p.yaw;
        p.slashOriginX = p.x;
        p.slashOriginZ = p.z;

        if (p.activeChar === 1) {
          // AMBER BREAKER: Basic E leaps straight into heavy vertical plunge -> shockwave;
          // Enhanced E performs heavy mid-air cleave (air_hit1) -> colossal plunge -> shockwave!
          if (p.skillType === 'basic') {
            p.skillPhase = 'plunge';
            p.skillDuration = 0.45;
            p.skillTimer = 0.45;
            p.vx = 0;
            p.vz = 0;
            p.vy = -27.0;
            p.skillHitKind = 'none';
          } else {
            p.skillPhase = 'air_hit1';
            p.skillDuration = 0.2;
            p.skillTimer = 0.2;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.skillHitSeq += 1;
            p.skillHitKind = 'air_hit1';
            p.attackDuration = 0.2;
            p.attackTimer = 0.2;
          }
        } else if (p.skillType === 'basic') {
          p.skillPhase = 'diag_send';
          p.skillDuration = 0.24;
          p.skillTimer = 0.24;
          p.skillHitSeq += 1;
          p.skillHitKind = 'diag_send';
          p.attackDuration = 0.24;
          p.attackTimer = 0.24;
          p.vy = 1.5;
          p.vx = Math.sin(p.yaw) * 2.4;
          p.vz = Math.cos(p.yaw) * 2.4;
        } else {
          p.skillPhase = 'air_hit1';
          p.skillDuration = 0.16;
          p.skillTimer = 0.16;
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          p.skillHitSeq += 1;
          p.skillHitKind = 'air_hit1';
          p.attackDuration = 0.16;
          p.attackTimer = 0.16;
        }
      }
    } else if (p.skillPhase === 'air_hit1') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;

      if (p.skillTimer <= 0) {
        if (p.activeChar === 1) {
          // AMBER BREAKER Enhanced E: straight into colossal vertical plunge!
          p.skillPhase = 'plunge';
          p.skillDuration = 0.45;
          p.skillTimer = 0.45;
          p.vx = 0;
          p.vz = 0;
          p.vy = -30.0;
          p.skillHitKind = 'none';
        } else {
          if (target && target.active) {
            const dx = target.x - p.x;
            const dz = target.z - p.z;
            if (Math.hypot(dx, dz) > 1e-4) {
              p.yaw = Math.atan2(dx, dz);
            }
          }
          p.skillPhase = 'air_hit2';
          p.skillDuration = 0.16;
          p.skillTimer = 0.16;
          p.skillHitSeq += 1;
          p.skillHitKind = 'air_hit2';
          p.slashYaw = p.yaw;
          p.slashOriginX = p.x;
          p.slashOriginZ = p.z;
          p.attackDuration = 0.16;
          p.attackTimer = 0.16;
        }
      }
    } else if (p.skillPhase === 'air_hit2') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;

      if (p.skillTimer <= 0) {
        p.skillPhase = 'plunge';
        p.skillDuration = 0.45;
        p.skillTimer = 0.45;
        p.vx = 0;
        p.vz = 0;
        p.vy = -25.0;
        p.skillHitKind = 'none';
      }
    } else if (p.skillPhase === 'plunge') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.vx = 0;
      p.vz = 0;
      p.vy = -25.0;
      p.y += p.vy * dt;

      if (p.y <= p.groundY || p.skillTimer <= 0) {
        p.y = p.groundY;
        p.vy = 0;
        p.skillPhase = 'shockwave';
        p.skillDuration = 0.24;
        p.skillTimer = 0.24;
        p.skillHitSeq += 1;
        p.skillHitKind = 'shockwave';
        p.shockwaveX = p.x;
        p.shockwaveZ = p.z;
        p.shockwaveTimer = SHOCKWAVE_VFX_DURATION;
        p.shockwaveSeq += 1;
        p.attackTimer = 0;
      }
    } else if (p.skillPhase === 'diag_send' || p.skillPhase === 'shockwave') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      const damp = Math.max(0, 1 - 10 * dt);
      p.vx *= damp;
      p.vz *= damp;

      if (p.y > p.groundY || p.vy !== 0) {
        p.vy -= 34 * dt;
        p.y += p.vy * dt;
        if (p.y <= p.groundY) {
          p.y = p.groundY;
          p.vy = 0;
        }
      }

      if (p.skillTimer <= 0) {
        p.skillPhase = 'none';
        p.skillType = 'none';
        p.skillHitKind = 'none';
        p.hasAttackTarget = false;
      }
    }

    // Resolve XZ against 7-zone walkable map & clamp Y >= groundY
    resolveMapPosition(
      p.prevX,
      p.prevZ,
      p.x + p.vx * dt,
      p.z + p.vz * dt,
      p.cubeSize * 0.5,
      mapOut,
    );
    p.x = mapOut.x;
    p.z = mapOut.z;
    p.groundY = mapOut.floorY;
    p.zoneGroupId = mapOut.groupId;
    if (mapOut.clampedX) p.vx = 0;
    if (mapOut.clampedZ) p.vz = 0;
    if (p.y < p.groundY) {
      p.y = p.groundY;
      if (p.vy < 0) p.vy = 0;
    }
    return;
  }

  // Attack input buffer for smooth 4-hit combo chaining
  if (input.attackPressed) {
    p.attackBufferTimer = ATTACK_BUFFER_TIME;
  } else if (p.attackBufferTimer > 0) {
    p.attackBufferTimer = Math.max(0, p.attackBufferTimer - dt);
  }

  // Idle combo timeout reset (when not actively swinging)
  if (p.attackTimer <= 0) {
    if (p.comboResetTimer > 0) {
      p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
    }
    if (p.comboResetTimer <= 0) {
      p.comboStep = 0;
    }
  }

  // Normalized camera-relative XZ movement input (W = camera forward, D = camera right)
  const moveF = (input.moveForward ? 1 : 0) - (input.moveBackward ? 1 : 0);
  const moveR = (input.moveRight ? 1 : 0) - (input.moveLeft ? 1 : 0);
  const hasMoveInput = moveF !== 0 || moveR !== 0;
  let inX = 0;
  let inZ = 0;
  if (hasMoveInput) {
    const fwdX = Math.sin(cameraYaw);
    const fwdZ = Math.cos(cameraYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    inX = fwdX * moveF + rightX * moveR;
    inZ = fwdZ * moveF + rightZ * moveR;
    const len = Math.hypot(inX, inZ);
    if (len > 1e-6) {
      const invLen = 1 / len;
      inX *= invLen;
      inZ *= invLen;
    }
  }

  // Trigger directional dash (Mouse Left Click / L) — STRICTLY resets combo chain
  if (input.dashPressed && p.dashCooldown <= 0) {
    const dirX = hasMoveInput ? inX : Math.sin(p.yaw);
    const dirZ = hasMoveInput ? inZ : Math.cos(p.yaw);
    p.dashDirX = dirX;
    p.dashDirZ = dirZ;
    p.dashTimer = DASH_DURATION;
    p.dashCooldown = DASH_COOLDOWN;
    p.dashSeq += 1;
    p.isSprinting = true;
    p.comboStep = 0;
    p.comboResetTimer = 0;
    p.attackBufferTimer = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.22);
    p.yaw = Math.atan2(dirX, dirZ);
    p.vx = dirX * DASH_SPEED;
    p.vz = dirZ * DASH_SPEED;
  }

  // Sprint/Run state without attacking STRICTLY resets combo chain
  if (p.isSprinting && hasMoveInput && p.attackTimer <= 0 && p.dashTimer <= 0) {
    p.comboStep = 0;
    p.comboResetTimer = 0;
  }

  // Trigger 4-hit combo slash / magnetic dash-slash / Dodge Counter (blocked during first 0.11s of dash; buffer preserved!)
  if (
    p.attackBufferTimer > 0 &&
    p.attackCooldown <= 0 &&
    p.dashTimer <= DASH_DURATION - DASH_ATTACK_LOCK
  ) {
    p.attackBufferTimer = 0;
    p.isSprinting = false;

    let lungeSpeed = ATTACK_LUNGE_SPEED;

    const isAmber = p.activeChar === 1;
    const heavyAdd = isAmber ? 0.04 : 0;

    if (p.dodgeCounterTimer > 0) {
      p.dodgeCounterTimer = 0;
      p.attackIsCounter = true;
      p.comboStep = 1;
      p.attackDuration = ATTACK_DURATION + heavyAdd;
      p.attackTimer = ATTACK_DURATION + heavyAdd;
      p.attackCooldown = ATTACK_COOLDOWN + heavyAdd;
      p.comboResetTimer = COMBO_RESET_WINDOWS[0];
      lungeSpeed = isAmber ? 11.8 : 10.5;
    } else {
      p.attackIsCounter = false;
      const nextStep = p.comboStep >= 4 || p.comboResetTimer <= 0 ? 1 : p.comboStep + 1;
      const idx = nextStep - 1;
      p.comboStep = nextStep;
      p.attackDuration = COMBO_DURATIONS[idx] + heavyAdd;
      p.attackTimer = COMBO_DURATIONS[idx] + heavyAdd;
      p.attackCooldown = COMBO_COOLDOWNS[idx] + heavyAdd;
      p.comboResetTimer = COMBO_RESET_WINDOWS[idx];
      lungeSpeed = COMBO_LUNGE_SPEEDS[idx] * (isAmber ? 1.12 : 1.0);
    }

    p.attackSeq += 1;
    p.slashOriginX = p.x;
    p.slashOriginZ = p.z;

    if (target && target.active) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        p.yaw = Math.atan2(dx, dz);
      }

      const dashSlashRange = p.attackIsCounter ? 6.8 : p.comboStep === 4 ? 6.0 : 5.5;
      if (dist <= dashSlashRange) {
        p.hasAttackTarget = true;
        p.attackTargetX = target.x;
        p.attackTargetZ = target.z;
        // Cleanly cancel tail of dash into magnetic dash-slash / dodge counter
        if (p.dashTimer > 0) {
          p.dashTimer = 0;
        }
        if (dist > 1.55) {
          const closingSpeed = Math.min(22, Math.max(9.5, (dist - 1.35) / 0.13));
          p.vx = (dx / dist) * closingSpeed;
          p.vz = (dz / dist) * closingSpeed;
        } else {
          const fx = Math.sin(p.yaw);
          const fz = Math.cos(p.yaw);
          const closeStep = p.comboStep === 4 ? 4.2 : 3.0;
          p.vx = fx * closeStep;
          p.vz = fz * closeStep;
        }
      } else {
        p.hasAttackTarget = false;
        if (p.dashTimer <= 0) {
          p.vx = Math.sin(p.yaw) * lungeSpeed;
          p.vz = Math.cos(p.yaw) * lungeSpeed;
        }
      }
    } else {
      p.hasAttackTarget = false;
      if (p.dashTimer <= 0) {
        p.vx = Math.sin(p.yaw) * lungeSpeed;
        p.vz = Math.cos(p.yaw) * lungeSpeed;
      }
    }

    p.slashYaw = p.yaw;
  }

  // Update horizontal velocity & facing yaw
  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.vx = p.dashDirX * DASH_SPEED;
    p.vz = p.dashDirZ * DASH_SPEED;
    if (p.dashTimer <= 0) {
      if (hasMoveInput) {
        // Carry seamlessly from dash into sprint speed
        p.vx = p.dashDirX * SPRINT_SPEED;
        p.vz = p.dashDirZ * SPRINT_SPEED;
      } else {
        p.isSprinting = false;
        p.vx *= 0.42;
        p.vz *= 0.42;
      }
    }
  } else if (p.attackTimer > 0 && p.hasAttackTarget) {
    const distToTarget = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
    if (distToTarget <= 1.45) {
      // Stop cleanly right in front of enemy without clipping through
      p.vx *= 0.2;
      p.vz *= 0.2;
    } else if (p.attackTimer <= ATTACK_DURATION * 0.4) {
      const decelDelta = MOVE_DECEL * 0.7 * dt;
      const speed = Math.hypot(p.vx, p.vz);
      if (speed <= decelDelta) {
        p.vx = 0;
        p.vz = 0;
      } else {
        const ratio = (speed - decelDelta) / speed;
        p.vx *= ratio;
        p.vz *= ratio;
      }
    }
  } else if (hasMoveInput) {
    const activeSpeed = p.isSprinting ? SPRINT_SPEED : MOVE_SPEED;
    const targetVx = inX * activeSpeed;
    const targetVz = inZ * activeSpeed;
    const dvx = targetVx - p.vx;
    const dvz = targetVz - p.vz;
    const dist = Math.hypot(dvx, dvz);
    const maxDelta = MOVE_ACCEL * dt;
    if (dist <= maxDelta) {
      p.vx = targetVx;
      p.vz = targetVz;
    } else {
      const scale = maxDelta / dist;
      p.vx += dvx * scale;
      p.vz += dvz * scale;
    }

    // Smooth shortest-angle turn toward movement direction
    const targetYaw = Math.atan2(inX, inZ);
    const yawDiff = wrapAngle(targetYaw - p.yaw);
    const maxTurn = TURN_SPEED * dt;
    if (Math.abs(yawDiff) <= maxTurn || Math.abs(yawDiff) <= YAW_SNAP_EPSILON) {
      p.yaw = targetYaw;
    } else {
      p.yaw = wrapAngle(p.yaw + Math.sign(yawDiff) * maxTurn);
    }
  } else {
    // Releasing movement keys exits sprint state
    p.isSprinting = false;
    const speed = Math.hypot(p.vx, p.vz);
    const decelRate = p.attackTimer > ATTACK_DURATION * 0.45 ? MOVE_DECEL * 0.6 : MOVE_DECEL;
    const decelDelta = decelRate * dt;
    if (speed <= decelDelta || speed < VELOCITY_SNAP_EPSILON) {
      p.vx = 0;
      p.vz = 0;
    } else {
      const ratio = (speed - decelDelta) / speed;
      p.vx *= ratio;
      p.vz *= ratio;
    }
  }

  // Resolve XZ position against 7-zone multi-elevation walkable map (zero allocations)
  resolveMapPosition(
    p.prevX,
    p.prevZ,
    p.x + p.vx * dt,
    p.z + p.vz * dt,
    p.cubeSize * 0.5,
    mapOut,
  );
  p.x = mapOut.x;
  p.z = mapOut.z;
  p.groundY = mapOut.floorY;
  p.zoneGroupId = mapOut.groupId;
  if (mapOut.clampedX) p.vx = 0;
  if (mapOut.clampedZ) p.vz = 0;

  // Smooth elevation & slope grounding vs airborne gravity
  if (p.y <= p.groundY + 0.35 && p.vy <= 0) {
    p.y = p.groundY;
    p.vy = 0;
  } else {
    p.vy -= 36 * dt;
    p.y += p.vy * dt;
    if (p.y <= p.groundY) {
      p.y = p.groundY;
      p.vy = 0;
    }
  }

  // Ensure crisp settle when idle
  if (!hasMoveInput && p.dashTimer <= 0 && Math.hypot(p.vx, p.vz) < VELOCITY_SNAP_EPSILON) {
    p.vx = 0;
    p.vz = 0;
  }
}

/**
 * Returns true when player position, facing, dash, and attack timers are fully settled.
 */
export function isPlayer3DSettled(p: Player3DState): boolean {
  return (
    p.vx === 0 &&
    p.vy === 0 &&
    p.vz === 0 &&
    p.x === p.prevX &&
    p.y === p.groundY &&
    p.prevY === p.y &&
    p.z === p.prevZ &&
    p.yaw === p.prevYaw &&
    p.dashTimer <= 0 &&
    p.dashCooldown <= 0 &&
    !p.isSprinting &&
    p.attackTimer <= 0 &&
    p.attackCooldown <= 0 &&
    p.comboResetTimer <= 0 &&
    p.attackBufferTimer <= 0 &&
    p.skillPhase === 'none' &&
    p.skillCooldown <= 0 &&
    p.charSkillCooldowns[0] <= 0 &&
    p.charSkillCooldowns[1] <= 0 &&
    p.swapCooldown <= 0 &&
    p.swapFlashTimer <= 0 &&
    p.shockwaveTimer <= 0 &&
    p.invulnTimer <= 0 &&
    p.hitFlashTimer <= 0 &&
    p.dodgeCounterTimer <= 0
  );
}

/**
 * Builds a tapered curved 3D crescent blade geometry in the XZ plane, centered around +Z forward.
 * Allocated ONCE during `createPlayerVisuals`.
 */
function createCrescentArcGeometry(
  innerRadius: number,
  outerRadius: number,
  arcAngle: number,
  segments: number,
): THREE.BufferGeometry {
  const vertexCount = (segments + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  // Arc sweeps around local +Z (angle 0 -> (0, 0, +r))
  const startAngle = -arcAngle * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments; // 0 = trailing tail, 1 = leading blade tip
    const angle = startAngle + t * arcAngle;

    // Taper thickness smoothly from razor tail to bold sweeping leading edge, pinching sharply at tip
    const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const thickness = (outerRadius - innerRadius) * (0.08 + 0.92 * widthProfile);
    const rOut = outerRadius;
    const rIn = outerRadius - thickness;

    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // Slight stylish vertical ribbon curve
    const yLift = (t - 0.5) * 0.08;

    const vIn = i * 2;
    const vOut = vIn + 1;

    positions[vIn * 3] = sinA * rIn;
    positions[vIn * 3 + 1] = yLift;
    positions[vIn * 3 + 2] = cosA * rIn;

    positions[vOut * 3] = sinA * rOut;
    positions[vOut * 3 + 1] = yLift;
    positions[vOut * 3 + 2] = cosA * rOut;

    // Vertex color gradient: violet-magenta tail -> bright neon cyan mid -> hot white leading tip
    const tailFade = Math.pow(t, 0.65);
    const leadHot = Math.pow(t, 2.6);

    const outR = (0.85 * (1 - t) + 0.12 * t + 0.88 * leadHot) * tailFade;
    const outG = (0.28 * (1 - t) + 0.95 * t + 0.05 * leadHot) * tailFade;
    const outB = (0.95 * (1 - t) + 1.0 * t) * tailFade;

    const inScale = 0.25;
    colors[vIn * 3] = outR * inScale;
    colors[vIn * 3 + 1] = outG * inScale;
    colors[vIn * 3 + 2] = outB * inScale;

    colors[vOut * 3] = Math.min(1, outR);
    colors[vOut * 3 + 1] = Math.min(1, outG);
    colors[vOut * 3 + 2] = Math.min(1, outB);

    if (i < segments) {
      const nextIn = vIn + 2;
      const nextOut = vIn + 3;
      indices.push(vIn, vOut, nextOut);
      indices.push(vIn, nextOut, nextIn);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a one-time radial glow disc texture for the subtle under-cube floor reflection.
 */
function createCubeGlowDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 4, c, c, c);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.58)');
    grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates all reusable 3D player visuals ONCE:
 * - Pure geometric eyeless 3D neon cyan cube (NO eyes, NO face, NO limbs!)
 * - Pre-allocated 3D forward neon crescent slash VFX
 * - Pre-allocated expanding dash pulse ring
 */
export function createPlayerVisuals(cubeSize: number): PlayerVisuals3D {
  const root = new THREE.Group();
  root.name = 'Player3DRoot';

  // --- 1. Pure Geometric Eyeless 3D Neon Cube ---
  const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const cubeMat = new THREE.MeshStandardMaterial({
    color: 0x0b253d,
    emissive: 0x063858,
    emissiveIntensity: 0.85,
    metalness: 0.65,
    roughness: 0.2,
  });
  const cubeMesh = new THREE.Mesh(cubeGeo, cubeMat);
  cubeMesh.position.y = cubeSize * 0.5;
  root.add(cubeMesh);

  // Crisp luminous neon cyan wireframe edge trim (pure geometric cube outline)
  const edgesGeo = new THREE.EdgesGeometry(cubeGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x4df9ff });
  const edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
  edgeLines.scale.setScalar(1.005);
  cubeMesh.add(edgeLines);

  // Soft outer additive neon aura shell around the cube
  const auraGeo = new THREE.BoxGeometry(cubeSize * 1.08, cubeSize * 1.08, cubeSize * 1.08);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0x18e8ff,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  cubeMesh.add(auraMesh);

  // Subtle cyan floor contact glow beneath the cube
  const glowDiscTex = createCubeGlowDiscTexture();
  const glowDiscGeo = new THREE.PlaneGeometry(cubeSize * 2.5, cubeSize * 2.5);
  const glowDiscMat = new THREE.MeshBasicMaterial({
    map: glowDiscTex,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowDisc = new THREE.Mesh(glowDiscGeo, glowDiscMat);
  glowDisc.rotation.x = -Math.PI * 0.5;
  glowDisc.position.y = 0.018;
  root.add(glowDisc);

  // --- 2. Pre-allocated 3D Neon Forward Crescent Slash VFX ---
  const slashGroup = new THREE.Group();
  slashGroup.visible = false;
  root.add(slashGroup);

  const mainArcGeo = createCrescentArcGeometry(
    cubeSize * 0.85,
    cubeSize * 1.98,
    Math.PI * 0.82,
    28,
  );
  const mainArcMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mainArcMesh = new THREE.Mesh(mainArcGeo, mainArcMat);
  slashGroup.add(mainArcMesh);

  // Bright hot cyan-white razor leading edge
  const coreArcGeo = createCrescentArcGeometry(
    cubeSize * 1.72,
    cubeSize * 2.02,
    Math.PI * 0.72,
    24,
  );
  const coreArcMat = new THREE.MeshBasicMaterial({
    color: 0xeaffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreArcMesh = new THREE.Mesh(coreArcGeo, coreArcMat);
  coreArcMesh.position.y = 0.015;
  slashGroup.add(coreArcMesh);

  // Outer magenta-violet energy halo behind the main arc
  const haloArcGeo = createCrescentArcGeometry(
    cubeSize * 0.7,
    cubeSize * 2.18,
    Math.PI * 0.88,
    24,
  );
  const haloArcMat = new THREE.MeshBasicMaterial({
    color: 0xd946ef,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloArcMesh = new THREE.Mesh(haloArcGeo, haloArcMat);
  haloArcMesh.position.y = -0.015;
  slashGroup.add(haloArcMesh);

  // --- 3. Pre-allocated Expanding Dash Pulse Ring ---
  const dashRingGeo = new THREE.RingGeometry(cubeSize * 0.42, cubeSize * 0.62, 32);
  const dashRingMat = new THREE.MeshBasicMaterial({
    color: 0x38f8ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const dashRing = new THREE.Mesh(dashRingGeo, dashRingMat);
  dashRing.rotation.x = -Math.PI * 0.5;
  dashRing.position.y = 0.032;
  dashRing.visible = false;
  root.add(dashRing);

  // --- 4. Pre-allocated 3D Neon Ground Shockwave VFX (Enhanced Skill floor slam) ---
  const shockwaveGroup = new THREE.Group();
  shockwaveGroup.visible = false;
  root.add(shockwaveGroup);

  const swOuterRingGeo = new THREE.RingGeometry(0.64, 1.0, 48);
  const swOuterRingMat = new THREE.MeshBasicMaterial({
    color: 0x22f3ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swOuterRing = new THREE.Mesh(swOuterRingGeo, swOuterRingMat);
  swOuterRing.rotation.x = -Math.PI * 0.5;
  swOuterRing.position.y = 0.05;
  shockwaveGroup.add(swOuterRing);

  const swMidRingGeo = new THREE.RingGeometry(0.76, 0.96, 48);
  const swMidRingMat = new THREE.MeshBasicMaterial({
    color: 0xf43fff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swMidRing = new THREE.Mesh(swMidRingGeo, swMidRingMat);
  swMidRing.rotation.x = -Math.PI * 0.5;
  swMidRing.position.y = 0.065;
  shockwaveGroup.add(swMidRing);

  const swCoreDiscGeo = new THREE.RingGeometry(0.08, 0.92, 32);
  const swCoreDiscMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swCoreDisc = new THREE.Mesh(swCoreDiscGeo, swCoreDiscMat);
  swCoreDisc.rotation.x = -Math.PI * 0.5;
  swCoreDisc.position.y = 0.08;
  shockwaveGroup.add(swCoreDisc);

  const swPillarGeo = new THREE.CylinderGeometry(0.45, 0.85, 5.4, 20, 1, true);
  const swPillarMat = new THREE.MeshBasicMaterial({
    color: 0x4df9ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swPillar = new THREE.Mesh(swPillarGeo, swPillarMat);
  swPillar.position.y = 2.7;
  shockwaveGroup.add(swPillar);

  const halfCube = cubeSize * 0.5;

  // Pre-allocated colors for Char 0 (CYAN), Char 1 (AMBER BREAKER), hit-flash, & VFX (zero allocations)
  const cyanBodyColor = new THREE.Color(0x0b253d);
  const cyanEmissiveColor = new THREE.Color(0x063858);
  const cyanEdgeColor = new THREE.Color(0x4df9ff);
  const cyanAuraColor = new THREE.Color(0x18e8ff);
  const cyanGlowColor = new THREE.Color(0x22f3ff);

  const amberBodyColor = new THREE.Color(0x2d1406);
  const amberEmissiveColor = new THREE.Color(0xff7a00);
  const amberEdgeColor = new THREE.Color(0xffc43d);
  const amberAuraColor = new THREE.Color(0xff5500);
  const amberGlowColor = new THREE.Color(0xff8c1a);

  const hitEmissiveColor = new THREE.Color(0xff3d66);
  const hitEdgeColor = new THREE.Color(0xffd6df);
  const swapFlashColor = new THREE.Color(0xffffff);

  const normalCoreArcColor = new THREE.Color(0xeaffff);
  const normalHaloArcColor = new THREE.Color(0xd946ef);
  const hit3CoreArcColor = new THREE.Color(0xa6fcff);
  const hit3HaloArcColor = new THREE.Color(0x38bdf8);
  const finisherCoreArcColor = new THREE.Color(0xffffff);
  const finisherHaloArcColor = new THREE.Color(0xf43fff);
  const counterCoreArcColor = new THREE.Color(0xfff5b8);
  const counterHaloArcColor = new THREE.Color(0xffc83d);
  const amberCoreArcColor = new THREE.Color(0xffe082);
  const amberHaloArcColor = new THREE.Color(0xff3d81);
  const amberMainTint = new THREE.Color(0xff9e1b);
  const whiteTint = new THREE.Color(0xffffff);

  function updateVisuals(p: Player3DState, alpha: number): void {
    const ix = p.prevX + (p.x - p.prevX) * alpha;
    const iy = p.prevY + (p.y - p.prevY) * alpha;
    const iz = p.prevZ + (p.z - p.prevZ) * alpha;
    const iYaw = p.prevYaw + wrapAngle(p.yaw - p.prevYaw) * alpha;
    const isAmber = p.activeChar === 1;
    const charScale = isAmber ? 1.12 : 1.0;

    // Position cube at 3D height (iy + halfCube * charScale) & keep ground glow disc flush on floor/ramp
    cubeMesh.position.set(ix, iy + halfCube * charScale, iz);
    cubeMesh.rotation.set(0, iYaw, 0);
    const heightAboveFloor = Math.max(0, iy - p.groundY);
    glowDisc.position.set(ix, p.groundY + 0.02, iz);
    const heightScale = Math.max(0.45, 1 - heightAboveFloor * 0.14) * charScale;
    glowDisc.scale.setScalar(heightScale);
    glowDiscMat.opacity = Math.max(0.2, 0.82 - heightAboveFloor * 0.18);
    glowDiscMat.color.copy(isAmber ? amberGlowColor : cyanGlowColor);
    auraMat.color.copy(isAmber ? amberAuraColor : cyanAuraColor);

    // Character theme colors + hit flash / tag-in swap flash
    cubeMat.color.copy(isAmber ? amberBodyColor : cyanBodyColor);
    if (p.hitFlashTimer > 0) {
      const flashT = Math.min(1, p.hitFlashTimer / 0.2);
      cubeMat.emissive.copy(hitEmissiveColor);
      cubeMat.emissiveIntensity = 1.4 + 1.2 * flashT;
      edgesMat.color.copy(hitEdgeColor);
    } else if (p.swapFlashTimer > 0) {
      const swT = Math.min(1, p.swapFlashTimer / SWAP_FLASH_DURATION);
      cubeMat.emissive.copy(isAmber ? amberEdgeColor : cyanEdgeColor);
      cubeMat.emissiveIntensity = 1.1 + 1.6 * swT;
      edgesMat.color.copy(swapFlashColor);
    } else {
      cubeMat.emissive.copy(isAmber ? amberEmissiveColor : cyanEmissiveColor);
      cubeMat.emissiveIntensity = p.skillPhase !== 'none' ? 1.35 : isAmber ? 0.95 : 0.85;
      edgesMat.color.copy(isAmber ? amberEdgeColor : cyanEdgeColor);
    }

    // Kinetic dash / plunge / sprint stretch & tag-in swap ring pulse (zero allocations)
    if (p.skillPhase === 'plunge') {
      cubeMesh.scale.set(0.76 * charScale, 1.42 * charScale, 0.76 * charScale);
      auraMat.opacity = 0.44;
      dashRing.visible = false;
    } else if (p.skillPhase === 'jump') {
      cubeMesh.scale.set(0.86 * charScale, 1.24 * charScale, 0.86 * charScale);
      auraMat.opacity = 0.32;
      dashRing.visible = false;
    } else if (p.dashTimer > 0) {
      const dashProgress = 1 - p.dashTimer / DASH_DURATION;
      const stretch = 1 - dashProgress;
      cubeMesh.scale.set(
        (1 - 0.16 * stretch) * charScale,
        (1 - 0.1 * stretch) * charScale,
        (1 + 0.3 * stretch) * charScale,
      );
      auraMat.opacity = 0.14 + 0.24 * stretch;

      dashRing.visible = true;
      dashRingMat.color.copy(isAmber ? amberEdgeColor : cyanGlowColor);
      const ringScale = 0.85 + dashProgress * 1.65;
      dashRing.scale.set(ringScale, ringScale, 1);
      dashRing.position.set(
        ix - p.dashDirX * dashProgress * 0.45,
        p.groundY + 0.032,
        iz - p.dashDirZ * dashProgress * 0.45,
      );
      dashRingMat.opacity = (1 - dashProgress) * 0.82;
    } else if (p.swapFlashTimer > 0) {
      const swProg = 1 - p.swapFlashTimer / SWAP_FLASH_DURATION;
      const pop = 1 + Math.sin(swProg * Math.PI) * 0.14;
      cubeMesh.scale.set(charScale * pop, charScale * pop, charScale * pop);
      auraMat.opacity = 0.18 + (1 - swProg) * 0.38;

      dashRing.visible = true;
      dashRingMat.color.copy(isAmber ? amberEdgeColor : cyanEdgeColor);
      const ringScale = 0.9 + swProg * 2.8;
      dashRing.scale.set(ringScale, ringScale, 1);
      dashRing.position.set(ix, p.groundY + 0.035, iz);
      dashRingMat.opacity = (1 - swProg) * 0.92;
    } else if (p.isSprinting) {
      cubeMesh.scale.set(0.95 * charScale, 0.96 * charScale, 1.09 * charScale);
      auraMat.opacity = 0.22;
      dashRing.visible = false;
    } else {
      cubeMesh.scale.set(charScale, charScale, charScale);
      auraMat.opacity = isAmber ? 0.18 : 0.14;
      dashRing.visible = false;
    }

    // 3D Neon Ground Shockwave VFX (color-matched to Cyan or Amber Breaker!)
    if (p.shockwaveTimer > 0) {
      const swNorm = Math.min(
        1,
        Math.max(0, 1 - p.shockwaveTimer / SHOCKWAVE_VFX_DURATION),
      );
      const easeOut = 1 - Math.pow(1 - swNorm, 3);
      const fade = Math.pow(Math.max(0, 1 - swNorm), 1.4);
      const breakerScale = isAmber ? 1.22 : 1.0;

      swOuterRingMat.color.copy(isAmber ? amberMainTint : cyanGlowColor);
      swMidRingMat.color.copy(isAmber ? amberHaloArcColor : finisherHaloArcColor);
      swPillarMat.color.copy(isAmber ? amberEdgeColor : cyanEdgeColor);

      shockwaveGroup.visible = true;
      const swFloorY = sampleFloorY(p.shockwaveX, p.shockwaveZ);
      shockwaveGroup.position.set(
        p.shockwaveX,
        (swFloorY > -1.5 ? swFloorY : p.groundY) + 0.03,
        p.shockwaveZ,
      );

      const outerScale = (0.65 + easeOut * 5.6) * breakerScale;
      swOuterRing.scale.set(outerScale, outerScale, 1);
      swOuterRingMat.opacity = 0.94 * fade;

      const midScale = (0.45 + easeOut * 4.7) * breakerScale;
      swMidRing.scale.set(midScale, midScale, 1);
      swMidRingMat.opacity = 0.86 * fade;

      const coreScale = (0.4 + easeOut * 2.5) * breakerScale;
      swCoreDisc.scale.set(coreScale, coreScale, 1);
      swCoreDiscMat.opacity = Math.pow(Math.max(0, 1 - swNorm * 1.8), 1.6) * 0.9;

      const pillarWidth = Math.max(0.05, (1.15 - easeOut * 0.95) * breakerScale);
      swPillar.scale.set(pillarWidth, 0.8 + easeOut * 0.55, pillarWidth);
      swPillarMat.opacity = Math.pow(Math.max(0, 1 - swNorm * 1.45), 1.5) * 0.62;
    } else {
      shockwaveGroup.visible = false;
    }

    // Reusable 3D neon 4-hit combo & E-Skill aerial crescent slash animation
    if (p.attackTimer > 0 && p.attackDuration > 0) {
      const t = Math.min(1, Math.max(0, 1 - p.attackTimer / p.attackDuration));
      const inv = 1 - t;
      const easeOut = 1 - inv * inv * inv;
      const step = p.comboStep >= 1 && p.comboStep <= 4 ? p.comboStep : 1;
      const isSkillSlash = p.skillPhase !== 'none';
      const isEnhancedSkill = p.skillType === 'enhanced';

      let swingSign = 1;
      let sweepStart = -0.82;
      let sweepSpan = 1.54;
      let tiltX = 0;
      let tiltZ = 0.08;
      let stepScale = 1.0;
      let twistAmp = 0.26;

      if (isSkillSlash && p.skillPhase === 'launch') {
        // Steep dramatic upward vertical rising slash!
        swingSign = 1;
        sweepStart = -0.95;
        sweepSpan = 1.95;
        tiltX = -1.05;
        tiltZ = 1.28;
        stepScale = isEnhancedSkill ? 1.42 : 1.24;
        twistAmp = 0.36;
      } else if (isSkillSlash && p.skillPhase === 'diag_send') {
        // Bold downward diagonal mid-air smash!
        swingSign = -1;
        sweepStart = -1.08;
        sweepSpan = 2.12;
        tiltX = 0.64;
        tiltZ = 0.78;
        stepScale = 1.4;
        twistAmp = 0.4;
      } else if (isSkillSlash && p.skillPhase === 'air_hit1') {
        // Aerial X-cross Slash 1
        swingSign = 1;
        sweepStart = -0.96;
        sweepSpan = 1.92;
        tiltX = 0.36;
        tiltZ = 0.68;
        stepScale = 1.3;
        twistAmp = 0.34;
      } else if (isSkillSlash && p.skillPhase === 'air_hit2') {
        // Aerial reverse X-cross Slash 2
        swingSign = -1;
        sweepStart = -1.02;
        sweepSpan = 2.04;
        tiltX = -0.36;
        tiltZ = 0.68;
        stepScale = 1.38;
        twistAmp = 0.38;
      } else if (p.attackIsCounter) {
        swingSign = (p.attackSeq & 1) === 1 ? 1 : -1;
        sweepStart = -0.94;
        sweepSpan = 1.84;
        tiltX = 0.08;
        tiltZ = 0.16;
        stepScale = 1.22;
        twistAmp = 0.32;
      } else if (step === 1) {
        // Hit 1: Fast horizontal cyan slash L -> R
        swingSign = 1;
        sweepStart = -0.82;
        sweepSpan = 1.54;
        tiltX = 0;
        tiltZ = 0.08;
        stepScale = 1.0;
        twistAmp = 0.24;
      } else if (step === 2) {
        // Hit 2: Snappy reverse diagonal slash R -> L
        swingSign = -1;
        sweepStart = -0.86;
        sweepSpan = 1.64;
        tiltX = 0.16;
        tiltZ = 0.34;
        stepScale = 1.06;
        twistAmp = 0.28;
      } else if (step === 3) {
        // Hit 3: Wide high-energy cross slash
        swingSign = 1;
        sweepStart = -1.0;
        sweepSpan = 1.94;
        tiltX = -0.16;
        tiltZ = 0.28;
        stepScale = 1.24;
        twistAmp = 0.34;
      } else {
        // Hit 4 (Finisher!): Massive wide overdrive cleave
        swingSign = -1;
        sweepStart = -1.16;
        sweepSpan = 2.38;
        tiltX = 0.06;
        tiltZ = 0.06;
        stepScale = 1.5;
        twistAmp = 0.44;
      }

      slashGroup.visible = true;
      // Anchor slightly ahead of the cube at current 3D height iy
      const anchorX = p.slashOriginX * 0.25 + ix * 0.75;
      const anchorZ = p.slashOriginZ * 0.25 + iz * 0.75;
      slashGroup.position.set(
        anchorX,
        iy + halfCube * (step === 4 || isSkillSlash ? 1.12 : 1.04),
        anchorZ,
      );

      const sweepOffset = swingSign * (sweepStart + easeOut * sweepSpan);
      slashGroup.rotation.set(tiltX, p.slashYaw + sweepOffset, swingSign * tiltZ);

      const charArcMult = isAmber ? 1.22 : 1.0;
      const scaleMag = (0.76 + easeOut * 0.36) * stepScale * charArcMult;
      slashGroup.scale.set(
        swingSign * scaleMag,
        step === 4 || isSkillSlash || isAmber ? 1.28 : 1,
        scaleMag,
      );

      // Sharp attack flash-in, clean fade-out
      const fade =
        t < 0.14 ? t / 0.14 : Math.pow(Math.max(0, 1 - (t - 0.14) / 0.86), 1.55);
      mainArcMat.opacity = (step === 4 || isSkillSlash || isAmber ? 1.0 : 0.96) * fade;
      coreArcMat.opacity =
        (p.attackIsCounter || step === 4 || isSkillSlash || isAmber ? 1.0 : 0.92) * fade;
      haloArcMat.opacity =
        (p.attackIsCounter
          ? 0.56
          : isEnhancedSkill
            ? 0.72
            : step === 4 || isSkillSlash || isAmber
              ? 0.64
              : step === 3
                ? 0.48
                : 0.38) * fade;

      mainArcMat.color.copy(isAmber ? amberMainTint : whiteTint);

      if (p.attackIsCounter) {
        coreArcMat.color.copy(counterCoreArcColor);
        haloArcMat.color.copy(counterHaloArcColor);
      } else if (isAmber) {
        coreArcMat.color.copy(step === 4 ? finisherCoreArcColor : amberCoreArcColor);
        haloArcMat.color.copy(amberHaloArcColor);
        if (step === 4 || isSkillSlash) {
          auraMat.opacity = 0.22 + 0.34 * Math.sin(t * Math.PI);
        }
      } else if (isSkillSlash && isEnhancedSkill) {
        coreArcMat.color.copy(finisherCoreArcColor);
        haloArcMat.color.copy(finisherHaloArcColor);
        auraMat.opacity = 0.2 + 0.32 * Math.sin(t * Math.PI);
      } else if (isSkillSlash) {
        coreArcMat.color.copy(hit3CoreArcColor);
        haloArcMat.color.copy(hit3HaloArcColor);
      } else if (step === 4) {
        coreArcMat.color.copy(finisherCoreArcColor);
        haloArcMat.color.copy(finisherHaloArcColor);
        auraMat.opacity = 0.14 + 0.34 * Math.sin(t * Math.PI);
      } else if (step === 3) {
        coreArcMat.color.copy(hit3CoreArcColor);
        haloArcMat.color.copy(hit3HaloArcColor);
      } else {
        coreArcMat.color.copy(normalCoreArcColor);
        haloArcMat.color.copy(normalHaloArcColor);
      }

      // Subtle kinetic cube follow-through during slash (smooth 0 -> peak -> 0 envelope)
      if (p.dashTimer <= 0) {
        cubeMesh.rotation.y = iYaw + swingSign * Math.sin(t * Math.PI) * twistAmp;
      }
    } else {
      slashGroup.visible = false;
    }
  }

  function dispose(): void {
    cubeGeo.dispose();
    cubeMat.dispose();
    edgesGeo.dispose();
    edgesMat.dispose();
    auraGeo.dispose();
    auraMat.dispose();
    glowDiscGeo.dispose();
    glowDiscMat.dispose();
    glowDiscTex.dispose();
    mainArcGeo.dispose();
    mainArcMat.dispose();
    coreArcGeo.dispose();
    coreArcMat.dispose();
    haloArcGeo.dispose();
    haloArcMat.dispose();
    dashRingGeo.dispose();
    dashRingMat.dispose();
    swOuterRingGeo.dispose();
    swOuterRingMat.dispose();
    swMidRingGeo.dispose();
    swMidRingMat.dispose();
    swCoreDiscGeo.dispose();
    swCoreDiscMat.dispose();
    swPillarGeo.dispose();
    swPillarMat.dispose();
  }

  return {
    root,
    cubeMesh,
    slashGroup,
    dashRing,
    updateVisuals,
    dispose,
  };
}
