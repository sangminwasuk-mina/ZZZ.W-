import * as THREE from 'three';
import type {
  ArenaBounds3D,
  AttackTarget3D,
  CharacterId,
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
const MOVE_SPEED = 10.5;
const SPRINT_SPEED = 17.8;
const MOVE_ACCEL = 68.0;
const MOVE_DECEL = 58.0;
const TURN_SPEED = 18.0;

const DASH_SPEED = 26.5;
const DASH_DURATION = 0.14;
const DASH_ATTACK_LOCK = 0.04;
const DASH_COOLDOWN = 0.38;

const ATTACK_DURATION = 0.22;
const ATTACK_COOLDOWN = 0.24;
const ATTACK_LUNGE_SPEED = 7.2;
const ATTACK_BUFFER_TIME = 0.14;

// Char 0 (BLUE Sword): 4-hit fast combo profiles
const BLUE_COMBO_DURATIONS: readonly number[] = [0.19, 0.19, 0.23, 0.3];
const BLUE_COMBO_COOLDOWNS: readonly number[] = [0.2, 0.2, 0.24, 0.38];
const BLUE_COMBO_RESET_WINDOWS: readonly number[] = [0.65, 0.65, 0.72, 0];
const BLUE_COMBO_LUNGE_SPEEDS: readonly number[] = [6.8, 7.2, 9.8, 12.6];

// Char 1 (PURPLE Great Hammer): 3-hit heavy combo profiles (L->R, R->L, Overhead Front-Slam)
const PURPLE_COMBO_DURATIONS: readonly number[] = [0.23, 0.23, 0.34];
const PURPLE_COMBO_COOLDOWNS: readonly number[] = [0.25, 0.25, 0.42];
const PURPLE_COMBO_RESET_WINDOWS: readonly number[] = [0.74, 0.74, 0];
const PURPLE_COMBO_LUNGE_SPEEDS: readonly number[] = [7.4, 7.8, 11.4];

// E-Key Basic & Enhanced Skill tuning
const SKILL_START_ENERGY = 60;
const SKILL_MAX_ENERGY = 100;
const SKILL_ENHANCED_COST = 60;
const SKILL_BASIC_COOLDOWN = 3.5;
const SHOCKWAVE_VFX_DURATION = 0.48;

// Behind-the-player Space Swap constants (deeper entry distance & brisk sprint-in!)
const SWAP_COOLDOWN = 0.6;
const SWAP_FLASH_DURATION = 0.3;
const SWAP_GHOST_DURATION = 0.3;
const SWAP_ENTRY_DURATION = 0.22;
const SWAP_BEHIND_DIST = 5.4;
const SWAP_ENTRY_SPEED = 26.0;
const PARRY_RECOIL_DURATION = 0.24;

// Char 2 (RED Dual Pistols) burst cadence constants
const RED_NORMAL_BURST_SHOTS = 4;
const RED_NORMAL_SHOT_INTERVAL = 0.082;
const RED_NORMAL_ATTACK_COOLDOWN = 0.38;
const RED_BASIC_E_SHOTS = 8;
const RED_BASIC_E_INTERVAL = 0.068;
const RED_ENHANCED_E_SHOTS = 12;
const RED_ENHANCED_E_INTERVAL = 0.054;
const RED_HEAVY_CHARGE_DELAY = 0.08;
const RED_HEAVY_TOTAL_DURATION = 0.26;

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

let redHoldAccum = 0;

/**
 * Finds the next alive character index (charHp[c] > 0) cycling 0 -> 1 -> 2 -> 0, or -1 if none.
 */
export function findNextAliveChar(p: Player3DState): CharacterId | -1 {
  for (let offset = 1; offset <= 2; offset++) {
    const c = ((p.activeChar + offset) % 3) as CharacterId;
    if (p.charHp[c] > 0) return c;
  }
  return -1;
}

/**
 * Emits a zero-alloc Dual-Pistol shot event (alternating Left/Right muzzles, Heavy Rail, or Charged Mega Shot).
 */
function firePistolShot(
  p: Player3DState,
  target: AttackTarget3D | null | undefined,
  isHeavy: boolean,
  isCounter: boolean,
  fromSkill = false,
  isCharged = false,
  chargeRatio = 0,
): void {
  if (target && target.active) {
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1e-4 && dist <= 28.0) {
      p.yaw = Math.atan2(dx, dz);
    }
  }

  const fwdX = Math.sin(p.yaw);
  const fwdZ = Math.cos(p.yaw);
  const leftX = Math.cos(p.yaw);
  const leftZ = -Math.sin(p.yaw);

  p.shotSeq += 1;
  p.shotIsHeavy = isHeavy;
  p.shotIsCharged = isCharged;
  p.shotChargeRatio = isCharged ? chargeRatio : 0;
  p.shotIsCounter = isCounter;
  p.shotFromSkill = fromSkill;

  if (isHeavy || isCharged) {
    p.shotFromLeft = false;
    p.shotOriginX = p.x + fwdX * 0.96;
    p.shotOriginY = p.y + p.cubeSize * 0.56;
    p.shotOriginZ = p.z + fwdZ * 0.96;
    p.muzzleFlashTimer = isCharged ? 0.14 : 0.14;
  } else {
    p.shotFromLeft = !p.shotFromLeft;
    const sideOffset = p.shotFromLeft ? 0.58 : -0.58;
    p.shotOriginX = p.x + fwdX * 0.85 + leftX * sideOffset;
    p.shotOriginY = p.y + p.cubeSize * 0.54;
    p.shotOriginZ = p.z + fwdZ * 0.85 + leftZ * sideOffset;
    p.muzzleFlashTimer = 0.062;
  }
  p.shotDirX = fwdX;
  p.shotDirZ = fwdZ;
}

/**
 * Spawns the eyeless 3D neon cube at Zone 0 Start Pad facing East (+X) down the exit corridor.
 * Char 0 = Blue Sword, Char 1 = Purple Great Hammer, Char 2 = Red Dual Pistols.
 */
export function createPlayer3DState(): Player3DState {
  redHoldAccum = 0;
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
    charHp: [100, 140, 90],
    charMaxHp: [100, 140, 90],
    isDefeated: false,
    activeChar: 0,
    swapCooldown: 0,
    swapFlashTimer: 0,
    swapSeq: 0,
    swapGhostTimer: 0,
    swapGhostChar: 0,
    swapGhostX: PLAYER_SPAWN.x,
    swapGhostY: PLAYER_SPAWN.y,
    swapGhostZ: PLAYER_SPAWN.z,
    swapGhostYaw: PLAYER_SPAWN.yaw,
    swapEntryTimer: 0,
    swapEntryDirX: Math.sin(PLAYER_SPAWN.yaw),
    swapEntryDirZ: Math.cos(PLAYER_SPAWN.yaw),
    parryRushTimer: 0,
    parryTargetX: PLAYER_SPAWN.x,
    parryTargetZ: PLAYER_SPAWN.z,
    parryRecoilTimer: 0,
    parryRecoilDirX: 0,
    parryRecoilDirZ: 0,
    parrySpeedBlurTimer: 0,
    charEnergies: [SKILL_START_ENERGY, SKILL_START_ENERGY, SKILL_START_ENERGY],
    charSkillCooldowns: [0, 0, 0],
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: Math.sin(PLAYER_SPAWN.yaw),
    dashDirZ: Math.cos(PLAYER_SPAWN.yaw),
    dashSeq: 0,
    isSprinting: false,
    dashAttackPhase: 'none',
    dashAttackTimer: 0,
    dashAttackDuration: 0,
    dashAttackSubTimer: 0,
    dashAttackHitsLeft: 0,
    dashAttackHitSeq: 0,
    dashAttackHitKind: 'none',
    dashAttackSpinAngle: 0,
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
    swordAura: 0,
    auraEmpoweredSkill: false,
    auraEmpoweredNormal: false,
    hammerSmashStacks: 0,
    isChargingShot: false,
    chargeHoldTimer: 0,
    chargeRatio: 0,
    shotSeq: 0,
    shotIsHeavy: false,
    shotIsCharged: false,
    shotChargeRatio: 0,
    shotIsCounter: false,
    shotFromSkill: false,
    shotFromLeft: false,
    shotOriginX: PLAYER_SPAWN.x,
    shotOriginY: PLAYER_SPAWN.y + PLAYER_CUBE_SIZE * 0.54,
    shotOriginZ: PLAYER_SPAWN.z,
    shotDirX: Math.sin(PLAYER_SPAWN.yaw),
    shotDirZ: Math.cos(PLAYER_SPAWN.yaw),
    shotsRemaining: 0,
    shotIntervalTimer: 0,
    muzzleFlashTimer: 0,
    enhancedUsedMelee: false,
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
 * Advances 3D player movement, behind-the-player character swapping, directional dash,
 * Blue Sword (4-hit + Aerial E) & Purple Great Hammer (3-hit + Grounded E) combat.
 * Strictly zero per-frame allocations.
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

  // If all 3 characters are defeated, freeze inputs and settle smoothly
  if (p.isDefeated) {
    p.vx *= Math.max(0, 1 - 12 * dt);
    p.vz *= Math.max(0, 1 - 12 * dt);
    if (Math.hypot(p.vx, p.vz) < VELOCITY_SNAP_EPSILON) {
      p.vx = 0;
      p.vz = 0;
    }
    p.attackTimer = Math.max(0, p.attackTimer - dt);
    p.muzzleFlashTimer = Math.max(0, p.muzzleFlashTimer - dt);
    p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    return;
  }

  // Sync latest energy for active character & tick all 3 characters' cooldowns
  p.charEnergies[p.activeChar] = p.energy;
  if (p.swapCooldown > 0) p.swapCooldown = Math.max(0, p.swapCooldown - dt);
  if (p.swapFlashTimer > 0) p.swapFlashTimer = Math.max(0, p.swapFlashTimer - dt);
  if (p.swapGhostTimer > 0) p.swapGhostTimer = Math.max(0, p.swapGhostTimer - dt);
  if (p.parrySpeedBlurTimer > 0) {
    p.parrySpeedBlurTimer = Math.max(0, p.parrySpeedBlurTimer - dt);
  }
  if (p.muzzleFlashTimer > 0) p.muzzleFlashTimer = Math.max(0, p.muzzleFlashTimer - dt);
  if (p.charSkillCooldowns[0] > 0) {
    p.charSkillCooldowns[0] = Math.max(0, p.charSkillCooldowns[0] - dt);
  }
  if (p.charSkillCooldowns[1] > 0) {
    p.charSkillCooldowns[1] = Math.max(0, p.charSkillCooldowns[1] - dt);
  }
  if (p.charSkillCooldowns[2] > 0) {
    p.charSkillCooldowns[2] = Math.max(0, p.charSkillCooldowns[2] - dt);
  }
  p.skillCooldown = p.charSkillCooldowns[p.activeChar];

  // Tick cooldowns, active attack timer, shockwave, and combat feedback timers
  if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  if (p.attackTimer > 0) p.attackTimer = Math.max(0, p.attackTimer - dt);
  if (p.attackTimer <= 0 && p.skillPhase === 'none') {
    p.hasAttackTarget = false;
    p.auraEmpoweredNormal = false;
  }
  if (p.skillPhase === 'none') p.auraEmpoweredSkill = false;
  if (p.shockwaveTimer > 0) p.shockwaveTimer = Math.max(0, p.shockwaveTimer - dt);
  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  if (p.dodgeCounterTimer > 0) p.dodgeCounterTimer = Math.max(0, p.dodgeCounterTimer - dt);

  // --- Space Key: Behind-the-Player Real-Time 3-Character Swap (skips dead chars with 0 HP!) ---
  if (input.swapPressed && p.swapCooldown <= 0) {
    const nextChar = findNextAliveChar(p);
    if (nextChar !== -1) {
      // Save outgoing character afterimage state
      p.swapGhostChar = p.activeChar;
      p.swapGhostX = p.x;
      p.swapGhostY = p.y;
      p.swapGhostZ = p.z;
      p.swapGhostYaw = p.yaw;
      p.swapGhostTimer = SWAP_GHOST_DURATION;

      // Determine forward direction toward nearby target or current facing
      let fwdX = Math.sin(p.yaw);
      let fwdZ = Math.cos(p.yaw);
      if (target && target.active) {
        const tdx = target.x - p.x;
        const tdz = target.z - p.z;
        const tDist = Math.hypot(tdx, tdz);
        if (tDist > 1e-4 && tDist <= 14.0) {
          fwdX = tdx / tDist;
          fwdZ = tdz / tDist;
        }
      }

      // Save & switch to next alive character
      p.charEnergies[p.activeChar] = p.energy;
      p.charSkillCooldowns[p.activeChar] = p.skillCooldown;
      p.activeChar = nextChar;
      p.energy = p.charEnergies[p.activeChar];
      p.skillCooldown = p.charSkillCooldowns[p.activeChar];

      // Spawn incoming character ~5.4 units BEHIND outgoing position (safely clamped to walkable zones!)
      const behindX = p.x - fwdX * SWAP_BEHIND_DIST;
      const behindZ = p.z - fwdZ * SWAP_BEHIND_DIST;
      resolveMapPosition(p.x, p.z, behindX, behindZ, p.cubeSize * 0.5, mapOut);
      p.x = mapOut.x;
      p.z = mapOut.z;
      p.prevX = mapOut.x;
      p.prevZ = mapOut.z;
      p.groundY = mapOut.floorY;
      p.y = mapOut.floorY;
      p.prevY = mapOut.floorY;
      p.vy = 0;
      p.zoneGroupId = mapOut.groupId;

      const entryYaw = Math.atan2(fwdX, fwdZ);
      p.yaw = entryYaw;
      p.prevYaw = entryYaw;
      p.swapEntryTimer = SWAP_ENTRY_DURATION;
      p.swapEntryDirX = fwdX;
      p.swapEntryDirZ = fwdZ;
      p.parryRushTimer = 0;
      p.parryRecoilTimer = 0;
      p.vx = fwdX * SWAP_ENTRY_SPEED;
      p.vz = fwdZ * SWAP_ENTRY_SPEED;

      // Cleanly reset active skill / attack / dash / dash-attack / charge / pistol burst
      p.skillPhase = 'none';
      p.skillType = 'none';
      p.skillHitKind = 'none';
      p.skillTimer = 0;
      p.dashAttackPhase = 'none';
      p.dashAttackTimer = 0;
      p.dashAttackHitKind = 'none';
      p.dashAttackHitsLeft = 0;
      p.dashAttackSpinAngle = 0;
      p.auraEmpoweredSkill = false;
      p.auraEmpoweredNormal = false;
      p.isChargingShot = false;
      p.chargeHoldTimer = 0;
      p.chargeRatio = 0;
      redHoldAccum = 0;
      p.attackTimer = 0;
      p.attackCooldown = 0;
      p.comboStep = 0;
      p.comboResetTimer = 0;
      p.attackBufferTimer = 0;
      p.attackIsCounter = false;
      p.hasAttackTarget = false;
      p.shotsRemaining = 0;
      p.shotIntervalTimer = 0;
      p.enhancedUsedMelee = false;
      p.dashTimer = 0;
      p.isSprinting = false;

      p.swapCooldown = SWAP_COOLDOWN;
      p.swapFlashTimer = SWAP_FLASH_DURATION;
      p.swapSeq += 1;
      p.invulnTimer = Math.max(p.invulnTimer, 0.25);
    }
  }

  // --- E-Key Skill Trigger (0 = Blue Aerial, 1 = Purple Grounded Hammer, 2 = Red Dual Pistols; NO invincibility) ---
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
      p.dashAttackPhase = 'none';
      p.dashAttackTimer = 0;
      p.dashAttackHitKind = 'none';
      p.isChargingShot = false;
      p.chargeHoldTimer = 0;
      p.chargeRatio = 0;
      redHoldAccum = 0;
      p.swapEntryTimer = 0;
      p.parryRushTimer = 0;
      p.parryRecoilTimer = 0;
      p.skillType = triggeredType;
      p.comboStep = 0;
      p.comboResetTimer = 0;
      p.attackBufferTimer = 0;
      p.attackIsCounter = false;
      p.isSprinting = false;
      p.shotsRemaining = 0;
      p.shotIntervalTimer = 0;
      p.enhancedUsedMelee = false;

      // Blue Sword: consume 100% Sword Aura to empower E-skill (+25% range & +25% dmg)!
      if (p.activeChar === 0 && p.swordAura >= 100) {
        p.swordAura = 0;
        p.auraEmpoweredSkill = true;
      } else {
        p.auraEmpoweredSkill = false;
      }

      if (p.activeChar === 2) {
        // CHAR 2 (RED DUAL PISTOLS): Basic 8-shot burst OR Enhanced distance-conditional branch!
        let distToTarget = Infinity;
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          distToTarget = Math.hypot(dx, dz);
          if (distToTarget > 1e-4 && distToTarget <= 28.0) {
            p.yaw = Math.atan2(dx, dz);
          }
        }
        p.slashYaw = p.yaw;
        p.slashOriginX = p.x;
        p.slashOriginZ = p.z;
        p.vy = 0;

        if (triggeredType === 'basic') {
          // Basic E: Rooted 8-shot rapid burst
          p.vx = 0;
          p.vz = 0;
          p.hasAttackTarget = false;
          p.skillPhase = 'gun_burst';
          p.skillDuration = RED_BASIC_E_SHOTS * RED_BASIC_E_INTERVAL;
          p.skillTimer = p.skillDuration;
          p.skillHitKind = 'none';
          p.attackTimer = 0;
          firePistolShot(p, target, false, false, true);
          p.shotsRemaining = RED_BASIC_E_SHOTS - 1;
          p.shotIntervalTimer = RED_BASIC_E_INTERVAL;
        } else if (target && target.active && distToTarget <= 6.2) {
          // Enhanced E CLOSE Branch: gun_melee (0.18s) -> gun_backdash (0.18s) -> 12-shot gun_burst!
          p.enhancedUsedMelee = true;
          p.hasAttackTarget = true;
          p.attackTargetX = target.x;
          p.attackTargetZ = target.z;
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          if (distToTarget > 1.55) {
            const closingSpeed = Math.min(28.0, Math.max(12.0, (distToTarget - 1.35) / 0.14));
            p.vx = (dx / distToTarget) * closingSpeed;
            p.vz = (dz / distToTarget) * closingSpeed;
          } else {
            p.vx = Math.sin(p.yaw) * 3.5;
            p.vz = Math.cos(p.yaw) * 3.5;
          }
          p.skillPhase = 'gun_melee';
          p.skillDuration = 0.18;
          p.skillTimer = 0.18;
          p.skillHitSeq += 1;
          p.skillHitKind = 'gun_melee';
          p.attackDuration = 0.18;
          p.attackTimer = 0.18;
          p.attackCooldown = 0.18;
        } else {
          // Enhanced E FAR Branch: 12-shot gun_burst -> 1 massive Heavy Rail-Bullet (gun_heavy_shot)!
          p.enhancedUsedMelee = false;
          p.hasAttackTarget = false;
          p.vx = 0;
          p.vz = 0;
          p.skillPhase = 'gun_burst';
          p.skillDuration = RED_ENHANCED_E_SHOTS * RED_ENHANCED_E_INTERVAL;
          p.skillTimer = p.skillDuration;
          p.skillHitKind = 'none';
          p.attackTimer = 0;
          firePistolShot(p, target, false, false, true);
          p.shotsRemaining = RED_ENHANCED_E_SHOTS - 1;
          p.shotIntervalTimer = RED_ENHANCED_E_INTERVAL;
        }
      } else {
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
            if (dist > 1.65) {
              const closingSpeed = Math.min(24, Math.max(10.0, (dist - 1.45) / 0.14));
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

        p.slashYaw = p.yaw;
        p.slashOriginX = p.x;
        p.slashOriginZ = p.z;
        p.skillHitSeq += 1;

        if (p.activeChar === 1) {
          // PURPLE GREAT HAMMER: Grounded skills (NO player jump!)
          p.vy = 0;
          if (triggeredType === 'basic') {
            p.skillPhase = 'launch';
            p.skillDuration = 0.22;
            p.skillTimer = 0.22;
            p.skillHitKind = 'launch';
            p.attackDuration = 0.22;
            p.attackTimer = 0.22;
            p.attackCooldown = 0.22;
          } else {
            p.skillPhase = 'upper1';
            p.skillDuration = 0.18;
            p.skillTimer = 0.18;
            p.skillHitKind = 'upper1';
            p.attackDuration = 0.18;
            p.attackTimer = 0.18;
            p.attackCooldown = 0.18;
          }
        } else {
          // BLUE SWORD: Aerial Launch Skill
          p.skillPhase = 'launch';
          p.skillDuration = 0.2;
          p.skillTimer = 0.2;
          p.vy = 2.0;
          p.skillHitKind = 'launch';
          p.attackDuration = 0.2;
          p.attackTimer = 0.2;
          p.attackCooldown = 0.2;
        }
      }
    }
  }

  // --- Active Skill State Machine ---
  if (p.skillPhase !== 'none') {
    if (target && target.active) {
      p.attackTargetX = target.x;
      p.attackTargetZ = target.z;
    }

    if (p.skillPhase === 'launch') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      if (p.hasAttackTarget) {
        const dT = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
        if (dT <= 1.55) {
          p.vx *= 0.2;
          p.vz *= 0.2;
        }
      } else {
        const damp = Math.max(0, 1 - 5 * dt);
        p.vx *= damp;
        p.vz *= damp;
      }

      if (p.activeChar === 0) {
        p.y = Math.max(p.groundY, p.y + p.vy * dt);
        p.vy = Math.max(0, p.vy - 10 * dt);
      } else {
        // Purple Hammer stays firmly grounded!
        p.y = p.groundY;
        p.vy = 0;
      }

      if (p.skillTimer <= 0) {
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          if (Math.hypot(dx, dz) > 1e-4) {
            p.yaw = Math.atan2(dx, dz);
          }
        }

        if (p.activeChar === 1) {
          // Purple Hammer Basic E phase 2: Grounded overhead-to-forward vertical slam!
          p.skillPhase = 'hammer_slam';
          p.skillDuration = 0.28;
          p.skillTimer = 0.28;
          p.vy = 0;
          p.vx = Math.sin(p.yaw) * 4.5;
          p.vz = Math.cos(p.yaw) * 4.5;
          p.skillHitSeq += 1;
          p.skillHitKind = 'hammer_slam';
          p.slashYaw = p.yaw;
          p.slashOriginX = p.x;
          p.slashOriginZ = p.z;
          p.attackDuration = 0.28;
          p.attackTimer = 0.28;
        } else {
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
      }
    } else if (
      p.skillPhase === 'upper1' ||
      p.skillPhase === 'upper2' ||
      p.skillPhase === 'upper3'
    ) {
      // Purple Hammer Enhanced E: 3 consecutive grounded upward uppercut swings!
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.y = p.groundY;
      p.vy = 0;
      if (p.hasAttackTarget) {
        const dT = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
        if (dT <= 1.6) {
          p.vx *= 0.2;
          p.vz *= 0.2;
        }
      } else {
        const damp = Math.max(0, 1 - 8 * dt);
        p.vx *= damp;
        p.vz *= damp;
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
        p.skillHitSeq += 1;

        if (p.skillPhase === 'upper1') {
          p.skillPhase = 'upper2';
          p.skillDuration = 0.18;
          p.skillTimer = 0.18;
          p.skillHitKind = 'upper2';
          p.attackDuration = 0.18;
          p.attackTimer = 0.18;
          p.vx = Math.sin(p.yaw) * 3.5;
          p.vz = Math.cos(p.yaw) * 3.5;
        } else if (p.skillPhase === 'upper2') {
          p.skillPhase = 'upper3';
          p.skillDuration = 0.18;
          p.skillTimer = 0.18;
          p.skillHitKind = 'upper3';
          p.attackDuration = 0.18;
          p.attackTimer = 0.18;
          p.vx = Math.sin(p.yaw) * 3.5;
          p.vz = Math.cos(p.yaw) * 3.5;
        } else {
          // Final home-run forward smash!
          p.skillPhase = 'hammer_send';
          p.skillDuration = 0.28;
          p.skillTimer = 0.28;
          p.skillHitKind = 'hammer_send';
          p.attackDuration = 0.28;
          p.attackTimer = 0.28;
          p.vx = Math.sin(p.yaw) * 7.5;
          p.vz = Math.cos(p.yaw) * 7.5;
        }
      }
    } else if (p.skillPhase === 'hammer_slam' || p.skillPhase === 'hammer_send') {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.y = p.groundY;
      p.vy = 0;
      const damp = Math.max(0, 1 - 10 * dt);
      p.vx *= damp;
      p.vz *= damp;

      if (p.skillTimer <= 0) {
        p.skillPhase = 'none';
        p.skillType = 'none';
        p.skillHitKind = 'none';
        p.hasAttackTarget = false;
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

        if (p.skillType === 'basic') {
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
    } else if (p.skillPhase === 'gun_melee') {
      // Enhanced E Close Branch Step 1: Dash in & pistol-whip strike -> immediately backdash!
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.y = p.groundY;
      p.vy = 0;
      if (p.hasAttackTarget) {
        const dT = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
        if (dT <= 1.55) {
          p.vx *= 0.2;
          p.vz *= 0.2;
        }
      }
      if (p.skillTimer <= 0) {
        let awayX = -Math.sin(p.yaw);
        let awayZ = -Math.cos(p.yaw);
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 1e-4) {
            p.yaw = Math.atan2(dx, dz);
            awayX = -dx / d;
            awayZ = -dz / d;
          }
        }
        p.skillPhase = 'gun_backdash';
        p.skillDuration = 0.18;
        p.skillTimer = 0.18;
        p.skillHitKind = 'none';
        p.attackTimer = 0;
        p.hasAttackTarget = false;
        p.vx = awayX * 19.0;
        p.vz = awayZ * 19.0;
      }
    } else if (p.skillPhase === 'gun_backdash') {
      // Enhanced E Close Branch Step 2: Crisp backdash away from enemy -> 12-shot rapid burst!
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.y = p.groundY;
      p.vy = 0;
      if (target && target.active) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > 1e-4) p.yaw = Math.atan2(dx, dz);
      }
      if (p.skillTimer <= 0) {
        p.vx = 0;
        p.vz = 0;
        p.skillPhase = 'gun_burst';
        p.skillDuration = RED_ENHANCED_E_SHOTS * RED_ENHANCED_E_INTERVAL;
        p.skillTimer = p.skillDuration;
        firePistolShot(p, target, false, false, true);
        p.shotsRemaining = RED_ENHANCED_E_SHOTS - 1;
        p.shotIntervalTimer = RED_ENHANCED_E_INTERVAL;
      }
    } else if (p.skillPhase === 'gun_burst') {
      // Rooted rapid dual-pistol burst (8 shots for Basic E; 12 shots for Enhanced E)
      p.vx = 0;
      p.vz = 0;
      p.y = p.groundY;
      p.vy = 0;
      const interval =
        p.skillType === 'enhanced' ? RED_ENHANCED_E_INTERVAL : RED_BASIC_E_INTERVAL;
      if (p.shotsRemaining > 0) {
        p.shotIntervalTimer -= dt;
        if (p.shotIntervalTimer <= 0) {
          firePistolShot(p, target, false, false, true);
          p.shotsRemaining -= 1;
          p.shotIntervalTimer = interval;
        }
      } else {
        p.skillTimer = Math.max(0, p.skillTimer - dt);
      }

      if (p.shotsRemaining <= 0 && p.shotIntervalTimer <= interval * 0.35) {
        if (p.skillType === 'enhanced' && !p.enhancedUsedMelee) {
          // Enhanced E FAR Branch finale: brief 0.08s charge -> 1 massive Heavy Rail-Bullet!
          p.skillPhase = 'gun_heavy_shot';
          p.skillDuration = RED_HEAVY_TOTAL_DURATION;
          p.skillTimer = RED_HEAVY_TOTAL_DURATION;
          p.shotsRemaining = 1; // 1 pending heavy rail-bullet
          p.shotIntervalTimer = RED_HEAVY_CHARGE_DELAY;
        } else {
          p.skillPhase = 'none';
          p.skillType = 'none';
          p.skillHitKind = 'none';
          p.shotsRemaining = 0;
          p.shotIntervalTimer = 0;
          p.enhancedUsedMelee = false;
        }
      } else if (p.shotsRemaining <= 0) {
        p.shotIntervalTimer = Math.max(0, p.shotIntervalTimer - dt);
      }
    } else if (p.skillPhase === 'gun_heavy_shot') {
      // Enhanced E FAR Branch Step 2: 0.08s charge flash -> 1 massive Heavy Neon Rail-Bullet!
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      p.y = p.groundY;
      p.vy = 0;
      if (p.shotsRemaining > 0) {
        p.vx = 0;
        p.vz = 0;
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 1e-4 && d <= 28.0) p.yaw = Math.atan2(dx, dz);
        }
        p.shotIntervalTimer -= dt;
        if (p.shotIntervalTimer <= 0) {
          firePistolShot(p, target, true, false, true);
          p.shotsRemaining = 0;
          p.shotIntervalTimer = 0;
          // Crisp recoil kickback on heavy cannon discharge!
          p.vx = -Math.sin(p.yaw) * 4.5;
          p.vz = -Math.cos(p.yaw) * 4.5;
        }
      } else {
        const damp = Math.max(0, 1 - 14 * dt);
        p.vx *= damp;
        p.vz *= damp;
      }

      if (p.skillTimer <= 0) {
        p.skillPhase = 'none';
        p.skillType = 'none';
        p.skillHitKind = 'none';
        p.shotsRemaining = 0;
        p.shotIntervalTimer = 0;
        p.enhancedUsedMelee = false;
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

  // --- Active Character-Specific Dash Attack State Machine ---
  if (p.dashAttackPhase !== 'none') {
    p.dashAttackTimer = Math.max(0, p.dashAttackTimer - dt);
    p.y = p.groundY;
    p.vy = 0;

    if (p.dashAttackPhase === 'sword_thrust') {
      // Blue Sword: 3 rapid piercing thrusts (every 0.075s) -> overhead sword_slam!
      if (p.dashAttackHitsLeft > 0) {
        p.dashAttackSubTimer -= dt;
        if (p.dashAttackSubTimer <= 0) {
          p.dashAttackHitsLeft -= 1;
          p.dashAttackHitSeq += 1;
          p.dashAttackHitKind = 'sword_thrust';
          p.dashAttackSubTimer = 0.075;
        }
      }
      const damp = Math.max(0, 1 - 6.5 * dt);
      p.vx *= damp;
      p.vz *= damp;
      if (p.dashAttackTimer <= 0) {
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          if (Math.hypot(dx, dz) > 1e-4) p.yaw = Math.atan2(dx, dz);
        }
        p.slashYaw = p.yaw;
        p.slashOriginX = p.x;
        p.slashOriginZ = p.z;
        p.dashAttackPhase = 'sword_slam';
        p.dashAttackDuration = 0.22;
        p.dashAttackTimer = 0.22;
        p.dashAttackHitSeq += 1;
        p.dashAttackHitKind = 'sword_slam';
        p.attackDuration = 0.22;
        p.attackTimer = 0.22;
        p.vx = Math.sin(p.yaw) * 6.0;
        p.vz = Math.cos(p.yaw) * 6.0;
      }
    } else if (p.dashAttackPhase === 'sword_slam' || p.dashAttackPhase === 'hammer_upper') {
      const damp = Math.max(0, 1 - 10 * dt);
      p.vx *= damp;
      p.vz *= damp;
      if (p.dashAttackTimer <= 0) {
        p.dashAttackPhase = 'none';
        p.dashAttackHitKind = 'none';
        p.attackCooldown = 0.14;
      }
    } else if (p.dashAttackPhase === 'gun_spin') {
      // Red Dual Pistols: 3 full revolutions (Math.PI * 6) over 0.54s with 6 guaranteed AoE hit ticks!
      p.dashAttackSpinAngle += ((Math.PI * 6) / 0.54) * dt;
      const damp = Math.max(0, 1 - 6.0 * dt);
      p.vx *= damp;
      p.vz *= damp;
      if (p.dashAttackHitsLeft > 0) {
        p.dashAttackSubTimer -= dt;
        if (p.dashAttackSubTimer <= 0) {
          p.dashAttackHitsLeft -= 1;
          p.dashAttackHitSeq += 1;
          p.dashAttackHitKind = 'gun_spin';
          p.dashAttackSubTimer = 0.085;
          p.shotFromLeft = !p.shotFromLeft;
          p.muzzleFlashTimer = 0.07;
        }
      }
      if (p.dashAttackTimer <= 0) {
        p.dashAttackPhase = 'none';
        p.dashAttackHitKind = 'none';
        p.dashAttackSpinAngle = 0;
        p.attackCooldown = 0.18;
      }
    }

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
    return;
  }

  // Trigger Character-Specific Dash Attack (ONLY during active dashTimer > 0 after 0.04s lock, NOT during sprint!)
  if (
    input.attackPressed &&
    p.dashTimer > 0 &&
    p.dashTimer <= DASH_DURATION - DASH_ATTACK_LOCK &&
    p.dashAttackPhase === 'none'
  ) {
    p.dashTimer = 0;
    p.isSprinting = false;
    p.attackBufferTimer = 0;
    p.isChargingShot = false;
    p.chargeHoldTimer = 0;
    p.chargeRatio = 0;
    redHoldAccum = 0;
    p.comboStep = 0;
    p.comboResetTimer = 0;
    p.attackIsCounter = false;

    if (target && target.active) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d <= 12.0) {
        p.yaw = Math.atan2(dx, dz);
      }
    }
    p.slashYaw = p.yaw;
    p.slashOriginX = p.x;
    p.slashOriginZ = p.z;

    if (p.activeChar === 0) {
      // BLUE Sword Dash Attack: 3 rapid piercing thrusts -> overhead sword_slam!
      p.dashAttackPhase = 'sword_thrust';
      p.dashAttackDuration = 0.24;
      p.dashAttackTimer = 0.24;
      p.dashAttackHitsLeft = 2; // 1st hit now + 2 more = 3 hits
      p.dashAttackSubTimer = 0.075;
      p.dashAttackHitSeq += 1;
      p.dashAttackHitKind = 'sword_thrust';
      p.attackDuration = 0.24;
      p.attackTimer = 0.24;
      p.vx = Math.sin(p.yaw) * 15.0;
      p.vz = Math.cos(p.yaw) * 15.0;
    } else if (p.activeChar === 1) {
      // PURPLE Hammer Dash Attack: upward launch hammer_upper!
      p.dashAttackPhase = 'hammer_upper';
      p.dashAttackDuration = 0.26;
      p.dashAttackTimer = 0.26;
      p.dashAttackHitsLeft = 0;
      p.dashAttackHitSeq += 1;
      p.dashAttackHitKind = 'hammer_upper';
      p.attackDuration = 0.26;
      p.attackTimer = 0.26;
      p.vx = Math.sin(p.yaw) * 11.5;
      p.vz = Math.cos(p.yaw) * 11.5;
    } else {
      // RED Dual Pistols Dash Attack: 3-spin gun_spin (6 guaranteed AoE hit ticks within 7.5u)!
      p.dashAttackPhase = 'gun_spin';
      p.dashAttackDuration = 0.54;
      p.dashAttackTimer = 0.54;
      p.dashAttackHitsLeft = 5; // 1st tick now + 5 more = 6 ticks
      p.dashAttackSubTimer = 0.085;
      p.dashAttackSpinAngle = 0;
      p.dashAttackHitSeq += 1;
      p.dashAttackHitKind = 'gun_spin';
      p.attackTimer = 0;
      p.muzzleFlashTimer = 0.08;
      p.vx = Math.sin(p.yaw) * 8.0;
      p.vz = Math.cos(p.yaw) * 8.0;
    }
    return;
  }

  // Attack input buffer for smooth combo chaining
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

  // Trigger directional dash (Mouse Right Click / L) — STRICTLY resets combo chain & cancels pistol burst!
  if (input.dashPressed && p.dashCooldown <= 0) {
    const dirX = hasMoveInput ? inX : Math.sin(p.yaw);
    const dirZ = hasMoveInput ? inZ : Math.cos(p.yaw);
    p.dashDirX = dirX;
    p.dashDirZ = dirZ;
    p.dashTimer = DASH_DURATION;
    p.dashCooldown = DASH_COOLDOWN;
    p.dashSeq += 1;
    p.swapEntryTimer = 0;
    p.parryRushTimer = 0;
    p.parryRecoilTimer = 0;
    p.isSprinting = true;
    p.comboStep = 0;
    p.comboResetTimer = 0;
    p.attackBufferTimer = 0;
    p.shotsRemaining = 0;
    p.shotIntervalTimer = 0;
    p.isChargingShot = false;
    p.chargeHoldTimer = 0;
    p.chargeRatio = 0;
    redHoldAccum = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 0.22);
    p.yaw = Math.atan2(dirX, dirZ);
    p.vx = dirX * DASH_SPEED;
    p.vz = dirZ * DASH_SPEED;
  }

  // Advance active Normal 4-shot Dual-Pistol burst (Char 2 RED; movement locked while firing!)
  if (p.activeChar === 2 && p.shotsRemaining > 0 && p.dashTimer <= 0) {
    p.shotIntervalTimer -= dt;
    if (p.shotIntervalTimer <= 0) {
      firePistolShot(p, target, false, p.attackIsCounter);
      p.shotsRemaining -= 1;
      p.shotIntervalTimer = p.shotsRemaining > 0 ? RED_NORMAL_SHOT_INTERVAL : 0;
    }
  }

  // Sprint/Run state without attacking STRICTLY resets combo chain
  if (p.isSprinting && hasMoveInput && p.attackTimer <= 0 && p.dashTimer <= 0) {
    p.comboStep = 0;
    p.comboResetTimer = 0;
  }

  // Char 2 (RED): Hold-to-Charge Mega Shot (>= 0.20s hold -> charge up to 2.0s, auto-fire at 5.0s; quick tap -> 4-shot burst!)
  if (
    p.activeChar === 2 &&
    p.dashTimer <= 0 &&
    p.shotsRemaining <= 0 &&
    p.attackCooldown <= 0
  ) {
    if (input.attackHeld) {
      redHoldAccum += dt;
      if (!p.isChargingShot && redHoldAccum >= 0.2) {
        p.isChargingShot = true;
        p.chargeHoldTimer = 0;
        p.chargeRatio = 0;
        p.attackBufferTimer = 0;
        p.isSprinting = false;
      }
      if (p.isChargingShot) {
        p.chargeHoldTimer += dt;
        p.chargeRatio = Math.min(1, p.chargeHoldTimer / 2.0);
        if (target && target.active) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d > 1e-4 && d <= 28.0) p.yaw = Math.atan2(dx, dz);
        }
        if (p.chargeHoldTimer >= 5.0) {
          // Auto-fire at 5.0s!
          firePistolShot(p, target, false, false, false, true, p.chargeRatio);
          p.attackCooldown = 0.42;
          p.isChargingShot = false;
          p.chargeHoldTimer = 0;
          p.chargeRatio = 0;
          redHoldAccum = 0;
        }
      }
    } else if (p.isChargingShot) {
      // Release fires Charged Mega Bullet!
      firePistolShot(p, target, false, false, false, true, p.chargeRatio);
      p.attackCooldown = 0.42;
      p.isChargingShot = false;
      p.chargeHoldTimer = 0;
      p.chargeRatio = 0;
      redHoldAccum = 0;
    } else if (redHoldAccum > 0) {
      // Quick tap (< 0.20s) released -> fire rooted 4-shot burst!
      redHoldAccum = 0;
      p.attackBufferTimer = 0;
      p.isSprinting = false;
      p.swapEntryTimer = 0;
      const isCounter = p.dodgeCounterTimer > 0;
      if (isCounter) p.dodgeCounterTimer = 0;
      p.attackIsCounter = isCounter;
      p.comboStep = 0;
      p.comboResetTimer = 0;
      p.hasAttackTarget = false;
      p.attackTimer = 0;
      p.attackCooldown = RED_NORMAL_ATTACK_COOLDOWN;
      p.vx = 0;
      p.vz = 0;
      firePistolShot(p, target, false, isCounter, false);
      p.shotsRemaining = RED_NORMAL_BURST_SHOTS - 1;
      p.shotIntervalTimer = RED_NORMAL_SHOT_INTERVAL;
    }
  } else if (p.activeChar !== 2) {
    redHoldAccum = 0;
    p.isChargingShot = false;
    p.chargeHoldTimer = 0;
    p.chargeRatio = 0;
  }

  // Trigger Normal Attack (0: 4-hit Sword / 1: 3-hit Hammer; Char 2 handled by tap/hold logic above)
  if (
    p.activeChar !== 2 &&
    p.attackBufferTimer > 0 &&
    p.attackCooldown <= 0 &&
    p.shotsRemaining <= 0 &&
    p.dashTimer <= DASH_DURATION - DASH_ATTACK_LOCK
  ) {
    p.attackBufferTimer = 0;
    p.isSprinting = false;
    p.swapEntryTimer = 0;

    if (p.activeChar === 0 && p.swordAura >= 100) {
      // Blue Sword: consume 100% Sword Aura for 3.5x pull + downward slam!
      p.swordAura = 0;
      p.auraEmpoweredNormal = true;
    } else {
      p.auraEmpoweredNormal = false;
    }

    {
      const isPurple = p.activeChar === 1;
      const maxCombo = isPurple ? 3 : 4;
      let lungeSpeed = ATTACK_LUNGE_SPEED;

      if (p.dodgeCounterTimer > 0) {
        p.dodgeCounterTimer = 0;
        p.attackIsCounter = true;
        p.comboStep = 1;
        p.attackDuration = isPurple ? 0.26 : ATTACK_DURATION;
        p.attackTimer = p.attackDuration;
        p.attackCooldown = isPurple ? 0.28 : ATTACK_COOLDOWN;
        p.comboResetTimer = isPurple ? PURPLE_COMBO_RESET_WINDOWS[0] : BLUE_COMBO_RESET_WINDOWS[0];
        lungeSpeed = isPurple ? 11.5 : 10.5;
      } else {
        p.attackIsCounter = false;
        const nextStep =
          p.comboStep >= maxCombo || p.comboResetTimer <= 0 ? 1 : p.comboStep + 1;
        const idx = nextStep - 1;
        p.comboStep = nextStep;
        if (isPurple) {
          p.attackDuration = PURPLE_COMBO_DURATIONS[idx];
          p.attackTimer = PURPLE_COMBO_DURATIONS[idx];
          p.attackCooldown = PURPLE_COMBO_COOLDOWNS[idx];
          p.comboResetTimer = PURPLE_COMBO_RESET_WINDOWS[idx];
          lungeSpeed = PURPLE_COMBO_LUNGE_SPEEDS[idx];
        } else {
          p.attackDuration = BLUE_COMBO_DURATIONS[idx];
          p.attackTimer = BLUE_COMBO_DURATIONS[idx];
          p.attackCooldown = BLUE_COMBO_COOLDOWNS[idx];
          p.comboResetTimer = BLUE_COMBO_RESET_WINDOWS[idx];
          lungeSpeed = BLUE_COMBO_LUNGE_SPEEDS[idx];
        }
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

        const isFinisher = p.comboStep === maxCombo;
        const dashSlashRange = p.attackIsCounter ? 6.8 : isFinisher ? 6.2 : 5.5;
        if (dist <= dashSlashRange) {
          p.hasAttackTarget = true;
          p.attackTargetX = target.x;
          p.attackTargetZ = target.z;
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
            const closeStep = isFinisher ? 4.2 : 3.0;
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
  }

  // Update horizontal velocity & facing yaw
  if (p.parryRushTimer > 0) {
    p.parryRushTimer = Math.max(0, p.parryRushTimer - dt);
    const pdx = p.parryTargetX - p.x;
    const pdz = p.parryTargetZ - p.z;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist > 1e-4) {
      const pYaw = Math.atan2(pdx, pdz);
      p.yaw = pYaw;
      p.slashYaw = pYaw;
    }
    p.slashOriginX = p.x;
    p.slashOriginZ = p.z;
    if (pDist > 1.48) {
      const rushSpeed = Math.min(
        40.0,
        Math.max(32.0, (pDist - 1.35) / Math.max(0.035, p.parryRushTimer + dt)),
      );
      p.vx = (pdx / pDist) * rushSpeed;
      p.vz = (pdz / pDist) * rushSpeed;
    } else {
      // Arrived flush at clash point -> immediately transition into mutual backward recoil!
      p.parryRushTimer = 0;
      p.vx *= 0.15;
      p.vz *= 0.15;
    }
    if (p.parryRushTimer <= 0 && p.parryRecoilTimer <= 0 && !hasMoveInput) {
      p.vx *= 0.2;
      p.vz *= 0.2;
    }
  } else if (p.parryRecoilTimer > 0) {
    // Mutual backward recoil slide away from weapon clash impact!
    p.parryRecoilTimer = Math.max(0, p.parryRecoilTimer - dt);
    const recoilSpeed = 16.5 * Math.min(1, p.parryRecoilTimer / PARRY_RECOIL_DURATION);
    p.vx = p.parryRecoilDirX * recoilSpeed;
    p.vz = p.parryRecoilDirZ * recoilSpeed;
    if (p.parryRecoilTimer <= 0 && !hasMoveInput) {
      p.vx = 0;
      p.vz = 0;
    }
  } else if (p.swapEntryTimer > 0) {
    p.swapEntryTimer = Math.max(0, p.swapEntryTimer - dt);
    const entryRatio = p.swapEntryTimer / SWAP_ENTRY_DURATION;
    const speed = SWAP_ENTRY_SPEED * (0.35 + 0.65 * entryRatio);
    p.vx = p.swapEntryDirX * speed;
    p.vz = p.swapEntryDirZ * speed;
    if (p.swapEntryTimer <= 0 && !hasMoveInput) {
      p.vx *= 0.25;
      p.vz *= 0.25;
    }
  } else if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.vx = p.dashDirX * DASH_SPEED;
    p.vz = p.dashDirZ * DASH_SPEED;
    if (p.dashTimer <= 0) {
      if (hasMoveInput) {
        p.vx = p.dashDirX * SPRINT_SPEED;
        p.vz = p.dashDirZ * SPRINT_SPEED;
      } else {
        p.isSprinting = false;
        p.vx *= 0.42;
        p.vz *= 0.42;
      }
    }
  } else if (p.activeChar === 2 && (p.shotsRemaining > 0 || p.muzzleFlashTimer > 0)) {
    // Char 2 (RED): Movement strictly locked while firing Dual-Pistol burst!
    p.vx = 0;
    p.vz = 0;
    p.isSprinting = false;
  } else if (p.attackTimer > 0 && p.hasAttackTarget) {
    const distToTarget = Math.hypot(p.attackTargetX - p.x, p.attackTargetZ - p.z);
    if (distToTarget <= 1.5) {
      p.vx *= 0.2;
      p.vz *= 0.2;
    } else if (p.attackTimer <= p.attackDuration * 0.4) {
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
    const auraSpeedMult =
      p.activeChar === 0 ? 1 + Math.floor(p.swordAura / 2) * 0.005 : 1.0;
    const activeSpeed = p.isChargingShot
      ? MOVE_SPEED * 0.5
      : (p.isSprinting ? SPRINT_SPEED : MOVE_SPEED) * auraSpeedMult;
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

    const targetYaw = Math.atan2(inX, inZ);
    const yawDiff = wrapAngle(targetYaw - p.yaw);
    const maxTurn = TURN_SPEED * dt;
    if (Math.abs(yawDiff) <= maxTurn || Math.abs(yawDiff) <= YAW_SNAP_EPSILON) {
      p.yaw = targetYaw;
    } else {
      p.yaw = wrapAngle(p.yaw + Math.sign(yawDiff) * maxTurn);
    }
  } else {
    p.isSprinting = false;
    const speed = Math.hypot(p.vx, p.vz);
    const decelRate = p.attackTimer > p.attackDuration * 0.45 ? MOVE_DECEL * 0.6 : MOVE_DECEL;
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

  if (
    !hasMoveInput &&
    p.dashTimer <= 0 &&
    p.swapEntryTimer <= 0 &&
    p.parryRushTimer <= 0 &&
    p.parryRecoilTimer <= 0 &&
    Math.hypot(p.vx, p.vz) < VELOCITY_SNAP_EPSILON
  ) {
    p.vx = 0;
    p.vz = 0;
  }
}

/**
 * Returns true when player position, facing, swap, dash, and attack timers are fully settled.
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
    p.charSkillCooldowns[2] <= 0 &&
    p.shotsRemaining <= 0 &&
    p.muzzleFlashTimer <= 0 &&
    p.swapCooldown <= 0 &&
    p.swapFlashTimer <= 0 &&
    p.swapGhostTimer <= 0 &&
    p.swapEntryTimer <= 0 &&
    p.parryRushTimer <= 0 &&
    p.parryRecoilTimer <= 0 &&
    p.parrySpeedBlurTimer <= 0 &&
    p.dashAttackPhase === 'none' &&
    !p.isChargingShot &&
    p.shockwaveTimer <= 0 &&
    p.invulnTimer <= 0 &&
    p.hitFlashTimer <= 0 &&
    p.dodgeCounterTimer <= 0
  );
}

/**
 * Builds a tapered curved 3D crescent blade geometry in the XZ plane, centered around +Z forward.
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

  const startAngle = -arcAngle * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = startAngle + t * arcAngle;

    const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const thickness = (outerRadius - innerRadius) * (0.08 + 0.92 * widthProfile);
    const rOut = outerRadius;
    const rIn = outerRadius - thickness;

    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const yLift = (t - 0.5) * 0.08;

    const vIn = i * 2;
    const vOut = vIn + 1;

    positions[vIn * 3] = sinA * rIn;
    positions[vIn * 3 + 1] = yLift;
    positions[vIn * 3 + 2] = cosA * rIn;

    positions[vOut * 3] = sinA * rOut;
    positions[vOut * 3 + 1] = yLift;
    positions[vOut * 3 + 2] = cosA * rOut;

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
 * Generates a white radial glow disc texture tinted cleanly per character.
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
 * Creates all reusable lightweight 3D player visuals ONCE (MeshLambertMaterial / MeshBasicMaterial):
 * - Eyeless 3D neon cube (Char 0 = Blue Sword, Char 1 = Purple Great Hammer)
 * - Attached 3D Neon Sword (`swordGroup`) & 3D Neon Great Hammer (`hammerGroup`)
 * - Translucent fading `swapGhostMesh` for behind-the-player character swap
 * - Reusable crescent slash, dash/swap ring, & ground shockwave VFX
 */
export function createPlayerVisuals(cubeSize: number): PlayerVisuals3D {
  const root = new THREE.Group();
  root.name = 'Player3DRoot';

  const halfCube = cubeSize * 0.5;

  // --- 1. Pure Geometric Eyeless 3D Neon Cube (Lightweight Lambert!) ---
  const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const cubeMat = new THREE.MeshLambertMaterial({
    color: 0x0b253d,
    emissive: 0x063858,
    emissiveIntensity: 0.9,
  });
  const cubeMesh = new THREE.Mesh(cubeGeo, cubeMat);
  cubeMesh.position.y = halfCube;
  root.add(cubeMesh);

  const edgesGeo = new THREE.EdgesGeometry(cubeGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x4df9ff });
  const edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
  edgeLines.scale.setScalar(1.006);
  cubeMesh.add(edgeLines);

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

  // --- 1b. Char 0 Weapon: Sleek 3D Neon Sword (attached to cubeMesh) ---
  const swordGroup = new THREE.Group();
  swordGroup.position.set(cubeSize * 0.72, 0.06, cubeSize * 0.12);
  cubeMesh.add(swordGroup);

  const weaponDarkMat = new THREE.MeshLambertMaterial({ color: 0x11182c });
  const swordGuardMat = new THREE.MeshBasicMaterial({ color: 0x22f3ff });
  const swordBladeMat = new THREE.MeshBasicMaterial({ color: 0x67f8ff });
  const swordCoreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const swordHiltGeo = new THREE.BoxGeometry(0.08, 0.3, 0.08);
  const swordHilt = new THREE.Mesh(swordHiltGeo, weaponDarkMat);
  swordHilt.position.y = -0.18;
  swordGroup.add(swordHilt);

  const swordGuardGeo = new THREE.BoxGeometry(0.32, 0.07, 0.12);
  const swordGuard = new THREE.Mesh(swordGuardGeo, swordGuardMat);
  swordGuard.position.y = 0.0;
  swordGroup.add(swordGuard);

  const swordBladeGeo = new THREE.BoxGeometry(0.07, 1.32, 0.16);
  const swordBlade = new THREE.Mesh(swordBladeGeo, swordBladeMat);
  swordBlade.position.y = 0.68;
  swordGroup.add(swordBlade);

  const swordTipGeo = new THREE.ConeGeometry(0.1, 0.32, 4);
  const swordTip = new THREE.Mesh(swordTipGeo, swordCoreMat);
  swordTip.rotation.y = Math.PI * 0.25;
  swordTip.position.y = 1.48;
  swordGroup.add(swordTip);

  const swordEdgeGeo = new THREE.BoxGeometry(0.03, 1.3, 0.2);
  const swordEdge = new THREE.Mesh(swordEdgeGeo, swordCoreMat);
  swordEdge.position.y = 0.68;
  swordGroup.add(swordEdge);

  // --- 1c. Char 1 Weapon: Sleek 3D Neon Great Hammer (attached to cubeMesh) ---
  const hammerGroup = new THREE.Group();
  hammerGroup.position.set(cubeSize * 0.76, 0.08, cubeSize * 0.08);
  hammerGroup.visible = false;
  cubeMesh.add(hammerGroup);

  const hammerHeadMat = new THREE.MeshLambertMaterial({
    color: 0x240b3f,
    emissive: 0x7e22ce,
    emissiveIntensity: 0.95,
  });
  const hammerNeonMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
  const hammerFaceMat = new THREE.MeshBasicMaterial({ color: 0xf5d0fe });

  const hammerShaftGeo = new THREE.BoxGeometry(0.1, 1.62, 0.1);
  const hammerShaft = new THREE.Mesh(hammerShaftGeo, weaponDarkMat);
  hammerShaft.position.y = 0.56;
  hammerGroup.add(hammerShaft);

  const hammerPommelGeo = new THREE.BoxGeometry(0.16, 0.14, 0.16);
  const hammerPommel = new THREE.Mesh(hammerPommelGeo, hammerNeonMat);
  hammerPommel.position.y = -0.26;
  hammerGroup.add(hammerPommel);

  const hammerHeadGeo = new THREE.BoxGeometry(0.54, 0.5, 0.92);
  const hammerHead = new THREE.Mesh(hammerHeadGeo, hammerHeadMat);
  hammerHead.position.y = 1.42;
  hammerGroup.add(hammerHead);

  const hammerBandGeo = new THREE.BoxGeometry(0.58, 0.1, 0.96);
  const hammerBand = new THREE.Mesh(hammerBandGeo, hammerNeonMat);
  hammerBand.position.y = 1.42;
  hammerGroup.add(hammerBand);

  const hammerFaceGeo = new THREE.BoxGeometry(0.42, 0.38, 0.06);
  const hammerFaceFront = new THREE.Mesh(hammerFaceGeo, hammerFaceMat);
  hammerFaceFront.position.set(0, 1.42, 0.47);
  hammerGroup.add(hammerFaceFront);

  const hammerFaceBack = new THREE.Mesh(hammerFaceGeo, hammerFaceMat);
  hammerFaceBack.position.set(0, 1.42, -0.47);
  hammerGroup.add(hammerFaceBack);

  // --- 1c-iii. Pre-allocated 3D Neon Dual Pistols (Character 2: RED — lightweight Lambert/Basic!) ---
  const pistolsGroup = new THREE.Group();
  pistolsGroup.visible = false;
  cubeMesh.add(pistolsGroup);

  const pistolRailMat = new THREE.MeshBasicMaterial({ color: 0xff2e55 });
  const pistolTipMat = new THREE.MeshBasicMaterial({ color: 0xffe4ea });
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xff3d66,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const pistolGripGeo = new THREE.BoxGeometry(0.11, 0.28, 0.14);
  const pistolSlideGeo = new THREE.BoxGeometry(0.12, 0.13, 0.56);
  const pistolRailGeo = new THREE.BoxGeometry(0.14, 0.055, 0.52);
  const pistolTipGeo = new THREE.BoxGeometry(0.08, 0.08, 0.12);
  const muzzleOuterGeo = new THREE.OctahedronGeometry(0.22, 0);
  muzzleOuterGeo.scale(1.0, 1.0, 2.3);
  const muzzleCoreGeo = new THREE.OctahedronGeometry(0.12, 0);
  muzzleCoreGeo.scale(1.0, 1.0, 1.9);

  function buildPistolMesh(): { group: THREE.Group; muzzle: THREE.Group } {
    const pg = new THREE.Group();
    const grip = new THREE.Mesh(pistolGripGeo, weaponDarkMat);
    grip.position.set(0, -0.14, -0.12);
    grip.rotation.x = 0.26;
    pg.add(grip);

    const slide = new THREE.Mesh(pistolSlideGeo, weaponDarkMat);
    slide.position.set(0, 0.02, 0.12);
    pg.add(slide);

    const rail = new THREE.Mesh(pistolRailGeo, pistolRailMat);
    rail.position.set(0, 0.095, 0.14);
    pg.add(rail);

    const tip = new THREE.Mesh(pistolTipGeo, pistolTipMat);
    tip.position.set(0, 0.03, 0.42);
    pg.add(tip);

    const muzzle = new THREE.Group();
    muzzle.position.set(0, 0.03, 0.58);
    muzzle.visible = false;
    muzzle.add(new THREE.Mesh(muzzleOuterGeo, muzzleFlashMat));
    muzzle.add(new THREE.Mesh(muzzleCoreGeo, muzzleCoreMat));
    pg.add(muzzle);

    return { group: pg, muzzle };
  }

  const leftPistol = buildPistolMesh();
  const leftPistolGroup = leftPistol.group;
  const leftMuzzleFlash = leftPistol.muzzle;
  leftPistolGroup.position.set(cubeSize * 0.64, 0.04, cubeSize * 0.22);
  pistolsGroup.add(leftPistolGroup);

  const rightPistol = buildPistolMesh();
  const rightPistolGroup = rightPistol.group;
  const rightMuzzleFlash = rightPistol.muzzle;
  rightPistolGroup.position.set(-cubeSize * 0.64, 0.04, cubeSize * 0.22);
  pistolsGroup.add(rightPistolGroup);

  // Pre-allocated growing Charge Sphere for Red's Hold-to-Charge Mega Shot
  const chargeSphereGeo = new THREE.SphereGeometry(0.16, 12, 10);
  const chargeSphereMat = new THREE.MeshBasicMaterial({
    color: 0xff3d66,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const chargeSphereMesh = new THREE.Mesh(chargeSphereGeo, chargeSphereMat);
  chargeSphereMesh.position.set(0, 0.06, cubeSize * 0.92);
  chargeSphereMesh.visible = false;
  pistolsGroup.add(chargeSphereMesh);

  // --- 1d. Pre-allocated Swap Ghost Mesh (fading outgoing character afterimage!) ---
  const swapGhostMat = new THREE.MeshBasicMaterial({
    color: 0x22f3ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const swapGhostMesh = new THREE.Mesh(cubeGeo, swapGhostMat);
  swapGhostMesh.visible = false;
  root.add(swapGhostMesh);

  const swapGhostEdgeMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
  });
  const swapGhostEdges = new THREE.LineSegments(edgesGeo, swapGhostEdgeMat);
  swapGhostEdges.scale.setScalar(1.01);
  swapGhostMesh.add(swapGhostEdges);

  // --- 1e. Floor Contact Glow Disc ---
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
  glowDisc.position.y = 0.02;
  root.add(glowDisc);

  // --- 2. Pre-allocated 3D Neon Crescent Slash VFX ---
  const slashGroup = new THREE.Group();
  slashGroup.visible = false;
  root.add(slashGroup);

  const mainArcGeo = createCrescentArcGeometry(
    cubeSize * 0.85,
    cubeSize * 1.98,
    Math.PI * 0.82,
    24,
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

  const coreArcGeo = createCrescentArcGeometry(
    cubeSize * 1.72,
    cubeSize * 2.02,
    Math.PI * 0.72,
    20,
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

  const haloArcGeo = createCrescentArcGeometry(
    cubeSize * 0.7,
    cubeSize * 2.18,
    Math.PI * 0.88,
    20,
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

  // --- 3. Pre-allocated Expanding Dash / Swap Pulse Ring ---
  const dashRingGeo = new THREE.RingGeometry(cubeSize * 0.42, cubeSize * 0.62, 28);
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

  // --- 4. Pre-allocated 3D Neon Ground Shockwave VFX ---
  const shockwaveGroup = new THREE.Group();
  shockwaveGroup.visible = false;
  root.add(shockwaveGroup);

  const swOuterRingGeo = new THREE.RingGeometry(0.64, 1.0, 40);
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

  const swMidRingGeo = new THREE.RingGeometry(0.76, 0.96, 40);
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

  const swCoreDiscGeo = new THREE.RingGeometry(0.08, 0.92, 28);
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

  const swPillarGeo = new THREE.CylinderGeometry(0.45, 0.85, 5.4, 16, 1, true);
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

  // Pre-allocated colors (Char 0 = BLUE Sword, Char 1 = PURPLE Great Hammer — ZERO per-frame allocations!)
  const blueBodyColor = new THREE.Color(0x0b253d);
  const blueEmissiveColor = new THREE.Color(0x063858);
  const blueEdgeColor = new THREE.Color(0x4df9ff);
  const blueAuraColor = new THREE.Color(0x18e8ff);
  const blueGlowColor = new THREE.Color(0x22f3ff);

  const purpleBodyColor = new THREE.Color(0x1f0836);
  const purpleEmissiveColor = new THREE.Color(0x7e22ce);
  const purpleEdgeColor = new THREE.Color(0xd8b4fe);
  const purpleAuraColor = new THREE.Color(0xa855f7);
  const purpleGlowColor = new THREE.Color(0xa855f7);

  const redBodyColor = new THREE.Color(0x360812);
  const redEmissiveColor = new THREE.Color(0xdc2626);
  const redEdgeColor = new THREE.Color(0xff6b81);
  const redAuraColor = new THREE.Color(0xef4444);
  const redGlowColor = new THREE.Color(0xef4444);

  const hitEmissiveColor = new THREE.Color(0xff3d66);
  const hitEdgeColor = new THREE.Color(0xffd6df);
  const whiteColor = new THREE.Color(0xffffff);

  const normalCoreArcColor = new THREE.Color(0xeaffff);
  const normalHaloArcColor = new THREE.Color(0xd946ef);
  const hit3CoreArcColor = new THREE.Color(0xa6fcff);
  const hit3HaloArcColor = new THREE.Color(0x38bdf8);
  const finisherCoreArcColor = new THREE.Color(0xffffff);
  const finisherHaloArcColor = new THREE.Color(0xf43fff);
  const counterCoreArcColor = new THREE.Color(0xfff5b8);
  const counterHaloArcColor = new THREE.Color(0xffc83d);
  const purpleCoreArcColor = new THREE.Color(0xf3e8ff);
  const purpleHaloArcColor = new THREE.Color(0xc026d3);
  const purpleMainTint = new THREE.Color(0xc084fc);
  const redCoreArcColor = new THREE.Color(0xffe4ea);
  const redHaloArcColor = new THREE.Color(0xff2e55);
  const redMainTint = new THREE.Color(0xff5277);

  function updateVisuals(p: Player3DState, alpha: number): void {
    const ix = p.prevX + (p.x - p.prevX) * alpha;
    const iy = p.prevY + (p.y - p.prevY) * alpha;
    const iz = p.prevZ + (p.z - p.prevZ) * alpha;
    const iYaw = p.prevYaw + wrapAngle(p.yaw - p.prevYaw) * alpha;
    const isPurple = p.activeChar === 1;
    const isRed = p.activeChar === 2;
    const charScale = isPurple ? 1.1 : isRed ? 0.98 : 1.0;

    // Show attached 3D weapon matching active character (0=Sword, 1=Great Hammer, 2=Dual Pistols)
    swordGroup.visible = p.activeChar === 0;
    hammerGroup.visible = isPurple;
    pistolsGroup.visible = isRed;

    // Update outgoing swap ghost afterimage (supports all 3 characters!)
    if (p.swapGhostTimer > 0) {
      const gt = 1 - p.swapGhostTimer / SWAP_GHOST_DURATION;
      const ghostScale =
        (p.swapGhostChar === 1 ? 1.1 : p.swapGhostChar === 2 ? 0.98 : 1.0) * (1 - gt * 0.14);
      swapGhostMesh.visible = true;
      swapGhostMesh.position.set(
        p.swapGhostX,
        p.swapGhostY + halfCube * ghostScale,
        p.swapGhostZ,
      );
      swapGhostMesh.rotation.set(0, p.swapGhostYaw, 0);
      swapGhostMesh.scale.setScalar(ghostScale);
      swapGhostMat.color.copy(
        p.swapGhostChar === 1
          ? purpleAuraColor
          : p.swapGhostChar === 2
            ? redAuraColor
            : blueGlowColor,
      );
      swapGhostMat.opacity = (1 - gt) * 0.45;
      swapGhostEdgeMat.color.copy(
        p.swapGhostChar === 1
          ? purpleEdgeColor
          : p.swapGhostChar === 2
            ? redEdgeColor
            : blueEdgeColor,
      );
      swapGhostEdgeMat.opacity = (1 - gt) * 0.72;
    } else {
      swapGhostMesh.visible = false;
    }

    // Position cube at 3D height & keep ground glow disc flush on floor/ramp
    cubeMesh.position.set(ix, iy + halfCube * charScale, iz);
    cubeMesh.rotation.set(0, iYaw, 0);
    const heightAboveFloor = Math.max(0, iy - p.groundY);
    glowDisc.position.set(ix, p.groundY + 0.02, iz);
    const heightScale = Math.max(0.45, 1 - heightAboveFloor * 0.14) * charScale;
    glowDisc.scale.setScalar(heightScale);
    glowDiscMat.opacity = Math.max(0.2, 0.82 - heightAboveFloor * 0.18);
    glowDiscMat.color.copy(
      isPurple ? purpleGlowColor : isRed ? redGlowColor : blueGlowColor,
    );
    auraMat.color.copy(
      isPurple ? purpleAuraColor : isRed ? redAuraColor : blueAuraColor,
    );

    // Character theme colors + hit flash / parry clash / tag-in swap flash
    cubeMat.color.copy(
      isPurple ? purpleBodyColor : isRed ? redBodyColor : blueBodyColor,
    );
    if (p.hitFlashTimer > 0) {
      const flashT = Math.min(1, p.hitFlashTimer / 0.2);
      cubeMat.emissive.copy(hitEmissiveColor);
      cubeMat.emissiveIntensity = 1.4 + 1.2 * flashT;
      edgesMat.color.copy(hitEdgeColor);
    } else if (p.parryRushTimer > 0) {
      const rushNorm = Math.min(1, p.parryRushTimer / 0.14);
      cubeMat.emissive.copy(counterHaloArcColor);
      cubeMat.emissiveIntensity = 1.45 + 1.4 * rushNorm;
      edgesMat.color.copy(whiteColor);
    } else if (p.swapFlashTimer > 0) {
      const swT = Math.min(1, p.swapFlashTimer / SWAP_FLASH_DURATION);
      cubeMat.emissive.copy(
        isPurple ? purpleEdgeColor : isRed ? redEdgeColor : blueEdgeColor,
      );
      cubeMat.emissiveIntensity = 1.1 + 1.5 * swT;
      edgesMat.color.copy(whiteColor);
    } else if (isRed && p.skillPhase === 'gun_heavy_shot' && p.shotsRemaining > 0) {
      // Heavy Rail-Bullet charge glow!
      cubeMat.emissive.copy(redEdgeColor);
      cubeMat.emissiveIntensity = 1.95;
      edgesMat.color.copy(whiteColor);
    } else {
      cubeMat.emissive.copy(
        isPurple ? purpleEmissiveColor : isRed ? redEmissiveColor : blueEmissiveColor,
      );
      cubeMat.emissiveIntensity =
        p.skillPhase !== 'none' ? 1.35 : isPurple ? 0.95 : isRed ? 1.0 : 0.9;
      edgesMat.color.copy(
        isPurple ? purpleEdgeColor : isRed ? redEdgeColor : blueEdgeColor,
      );
    }

    // Kinetic stretch & ring pulse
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
      dashRingMat.color.copy(
        isPurple ? purpleEdgeColor : isRed ? redEdgeColor : blueGlowColor,
      );
      const ringScale = 0.85 + dashProgress * 1.65;
      dashRing.scale.set(ringScale, ringScale, 1);
      dashRing.position.set(
        ix - p.dashDirX * dashProgress * 0.45,
        p.groundY + 0.032,
        iz - p.dashDirZ * dashProgress * 0.45,
      );
      dashRingMat.opacity = (1 - dashProgress) * 0.82;
    } else if (p.parryRushTimer > 0) {
      const rushNorm = Math.min(1, p.parryRushTimer / 0.14);
      cubeMesh.scale.set(
        (1 - 0.18 * rushNorm) * charScale,
        (1 - 0.12 * rushNorm) * charScale,
        (1 + 0.38 * rushNorm) * charScale,
      );
      auraMat.opacity = 0.42;
      dashRing.visible = true;
      dashRingMat.color.copy(counterHaloArcColor);
      const rScale = 0.9 + (1 - rushNorm) * 2.1;
      dashRing.scale.set(rScale, rScale, 1);
      dashRing.position.set(ix, p.groundY + 0.036, iz);
      dashRingMat.opacity = rushNorm * 0.92;
    } else if (p.swapFlashTimer > 0) {
      const swProg = 1 - p.swapFlashTimer / SWAP_FLASH_DURATION;
      const stretch = p.swapEntryTimer > 0 ? 0.24 : 0;
      cubeMesh.scale.set(
        (1 - 0.12 * stretch) * charScale,
        charScale,
        (1 + stretch) * charScale,
      );
      auraMat.opacity = 0.18 + (1 - swProg) * 0.36;

      dashRing.visible = true;
      dashRingMat.color.copy(
        isPurple ? purpleEdgeColor : isRed ? redEdgeColor : blueEdgeColor,
      );
      const ringScale = 0.9 + swProg * 2.6;
      dashRing.scale.set(ringScale, ringScale, 1);
      dashRing.position.set(ix, p.groundY + 0.035, iz);
      dashRingMat.opacity = (1 - swProg) * 0.9;
    } else if (p.isSprinting) {
      cubeMesh.scale.set(0.95 * charScale, 0.96 * charScale, 1.09 * charScale);
      auraMat.opacity = 0.22;
      dashRing.visible = false;
    } else {
      cubeMesh.scale.set(charScale, charScale, charScale);
      auraMat.opacity = isPurple ? 0.18 : 0.14;
      dashRing.visible = false;
    }

    // 3D Neon Ground Shockwave VFX (Blue Enhanced Plunge)
    if (p.shockwaveTimer > 0) {
      const swNorm = Math.min(
        1,
        Math.max(0, 1 - p.shockwaveTimer / SHOCKWAVE_VFX_DURATION),
      );
      const easeOut = 1 - Math.pow(1 - swNorm, 3);
      const fade = Math.pow(Math.max(0, 1 - swNorm), 1.4);

      shockwaveGroup.visible = true;
      const swFloorY = sampleFloorY(p.shockwaveX, p.shockwaveZ);
      shockwaveGroup.position.set(
        p.shockwaveX,
        (swFloorY > -1.5 ? swFloorY : p.groundY) + 0.03,
        p.shockwaveZ,
      );

      const outerScale = 0.65 + easeOut * 5.6;
      swOuterRing.scale.set(outerScale, outerScale, 1);
      swOuterRingMat.opacity = 0.94 * fade;

      const midScale = 0.45 + easeOut * 4.7;
      swMidRing.scale.set(midScale, midScale, 1);
      swMidRingMat.opacity = 0.86 * fade;

      const coreScale = 0.4 + easeOut * 2.5;
      swCoreDisc.scale.set(coreScale, coreScale, 1);
      swCoreDiscMat.opacity = Math.pow(Math.max(0, 1 - swNorm * 1.8), 1.6) * 0.9;

      const pillarWidth = Math.max(0.05, 1.15 - easeOut * 0.95);
      swPillar.scale.set(pillarWidth, 0.8 + easeOut * 0.55, pillarWidth);
      swPillarMat.opacity = Math.pow(Math.max(0, 1 - swNorm * 1.45), 1.5) * 0.62;
    } else {
      shockwaveGroup.visible = false;
    }

    // Default idle weapon poses (animated cleanly below during attacks/skills)
    swordGroup.position.set(cubeSize * 0.72, 0.06, cubeSize * 0.12);
    swordGroup.rotation.set(0.32, 0.12, -0.22);
    hammerGroup.position.set(cubeSize * 0.76, 0.08, cubeSize * 0.06);
    hammerGroup.rotation.set(-0.35, -0.1, -0.26);

    // Dual Pistols pose, recoil kickback, charge convergence & alternating muzzle flashes
    let leftKick = 0;
    let rightKick = 0;
    let leftFlashOn = false;
    let rightFlashOn = false;
    if (isRed && p.muzzleFlashTimer > 0) {
      const mNorm = Math.min(1, p.muzzleFlashTimer / (p.shotIsHeavy ? 0.14 : 0.062));
      const fScale = p.shotIsHeavy ? 1.35 + mNorm * 1.45 : 0.65 + mNorm * 0.75;
      muzzleFlashMat.opacity = 0.95 * mNorm;
      muzzleCoreMat.opacity = 0.98 * mNorm;
      if (p.shotIsHeavy) {
        leftKick = 0.24 * mNorm;
        rightKick = 0.24 * mNorm;
        leftFlashOn = true;
        rightFlashOn = true;
      } else if (p.shotFromLeft) {
        leftKick = 0.16 * mNorm;
        leftFlashOn = true;
      } else {
        rightKick = 0.16 * mNorm;
        rightFlashOn = true;
      }
      leftMuzzleFlash.scale.setScalar(fScale);
      rightMuzzleFlash.scale.setScalar(fScale);
    }
    leftMuzzleFlash.visible = leftFlashOn;
    rightMuzzleFlash.visible = rightFlashOn;

    const heavyConverge =
      isRed && (p.skillPhase === 'gun_heavy_shot' || p.isChargingShot) ? 0.28 : 0;
    leftPistolGroup.position.set(
      cubeSize * (0.64 - heavyConverge),
      0.04,
      cubeSize * 0.22 - leftKick,
    );
    leftPistolGroup.rotation.set(-leftKick * 1.35, -heavyConverge * 0.45, 0);
    rightPistolGroup.position.set(
      -cubeSize * (0.64 - heavyConverge),
      0.04,
      cubeSize * 0.22 - rightKick,
    );
    rightPistolGroup.rotation.set(-rightKick * 1.35, heavyConverge * 0.45, 0);

    // Growing crimson-white Charge Sphere while Red holds attack
    if (isRed && p.isChargingShot) {
      chargeSphereMesh.visible = true;
      const cScale = 0.55 + p.chargeRatio * 2.25;
      chargeSphereMesh.scale.setScalar(cScale);
      chargeSphereMat.opacity = 0.55 + p.chargeRatio * 0.43;
      chargeSphereMat.color.copy(p.chargeRatio >= 0.98 ? whiteColor : redHaloArcColor);
    } else {
      chargeSphereMesh.visible = false;
    }

    // Red Dash Attack 3-Spin visual rotation
    if (p.dashAttackPhase === 'gun_spin') {
      cubeMesh.rotation.y = iYaw + p.dashAttackSpinAngle;
      leftPistolGroup.position.set(cubeSize * 0.78, 0.08, cubeSize * 0.12);
      leftPistolGroup.rotation.set(0, Math.PI * 0.5, 0);
      rightPistolGroup.position.set(-cubeSize * 0.78, 0.08, cubeSize * 0.12);
      rightPistolGroup.rotation.set(0, -Math.PI * 0.5, 0);
    }

    // Reusable 3D neon crescent slash & attached 3D Sword / Great Hammer / Dual-Pistol Melee animations
    if (p.attackTimer > 0 && p.attackDuration > 0) {
      const t = Math.min(1, Math.max(0, 1 - p.attackTimer / p.attackDuration));
      const inv = 1 - t;
      const easeOut = 1 - inv * inv * inv;
      const step = p.comboStep >= 1 ? p.comboStep : 1;
      const isSkillSlash = p.skillPhase !== 'none';
      const isEnhancedSkill = p.skillType === 'enhanced';

      let swingSign = 1;
      let sweepStart = -0.82;
      let sweepSpan = 1.54;
      let tiltX = 0;
      let tiltZ = 0.08;
      let stepScale = 1.0;
      let twistAmp = 0.26;
      let isOverheadSlam = false;
      let isUppercut = false;

      if (isRed) {
        // RED Dual-Pistol Whip (Close Enhanced E `gun_melee` OR Assist Parry Clash!)
        swingSign = p.attackIsCounter ? 1 : -1;
        sweepStart = -0.96;
        sweepSpan = 1.92;
        tiltX = 0.1;
        tiltZ = 0.2;
        stepScale = p.attackIsCounter ? 1.28 : 1.18;
        twistAmp = 0.42;
        leftPistolGroup.position.set(
          cubeSize * (0.62 - easeOut * 0.95),
          0.12,
          cubeSize * (0.25 + Math.sin(t * Math.PI) * 0.55),
        );
        leftPistolGroup.rotation.set(0.35, -0.9 + easeOut * 2.1, -0.4);
        rightPistolGroup.position.set(
          cubeSize * (-0.62 + easeOut * 0.95),
          0.12,
          cubeSize * (0.25 + Math.sin(t * Math.PI) * 0.55),
        );
        rightPistolGroup.rotation.set(0.35, 0.9 - easeOut * 2.1, 0.4);
      } else if (isPurple) {
        if (isSkillSlash && (p.skillPhase === 'launch' || p.skillPhase === 'upper1' || p.skillPhase === 'upper2' || p.skillPhase === 'upper3')) {
          // Grounded upward uppercut hammer swing!
          isUppercut = true;
          swingSign = p.skillPhase === 'upper2' ? -1 : 1;
          sweepStart = -0.92;
          sweepSpan = 1.88;
          tiltX = -1.12;
          tiltZ = 1.32;
          stepScale = p.skillPhase === 'upper3' ? 1.48 : 1.28;
          twistAmp = 0.34;
          // Hammer sweeps bottom -> high overhead!
          hammerGroup.position.set(cubeSize * 0.32, -0.15 + easeOut * 0.5, cubeSize * 0.65);
          hammerGroup.rotation.set(1.45 - easeOut * 2.85, 0, swingSign * 0.18);
        } else if (isSkillSlash && p.skillPhase === 'hammer_slam') {
          // Grounded overhead-to-forward vertical smash!
          isOverheadSlam = true;
          swingSign = 1;
          sweepStart = -1.05;
          sweepSpan = 2.15;
          tiltX = 0.15;
          tiltZ = 1.48;
          stepScale = 1.55;
          twistAmp = 0.22;
          hammerGroup.position.set(0, 0.55 - easeOut * 0.5, cubeSize * (0.25 + easeOut * 0.72));
          hammerGroup.rotation.set(-1.95 + easeOut * 3.55, 0, 0);
        } else if (isSkillSlash && p.skillPhase === 'hammer_send') {
          // Massive forward home-run horizontal smash!
          swingSign = -1;
          sweepStart = -1.24;
          sweepSpan = 2.55;
          tiltX = 0.08;
          tiltZ = 0.12;
          stepScale = 1.72;
          twistAmp = 0.52;
          hammerGroup.position.set(
            cubeSize * (0.65 - easeOut * 1.25),
            0.22,
            cubeSize * (0.35 + Math.sin(t * Math.PI) * 0.55),
          );
          hammerGroup.rotation.set(1.38, -1.3 + easeOut * 2.6, 0.25);
        } else if (p.attackIsCounter) {
          swingSign = 1;
          sweepStart = -1.02;
          sweepSpan = 2.04;
          tiltX = 0.12;
          tiltZ = 0.22;
          stepScale = 1.38;
          twistAmp = 0.38;
          hammerGroup.position.set(cubeSize * (0.6 - easeOut * 1.1), 0.18, cubeSize * 0.65);
          hammerGroup.rotation.set(1.35, -1.1 + easeOut * 2.2, 0.2);
        } else if (step === 1) {
          // Hammer Hit 1: Horizontal swing L -> R
          swingSign = 1;
          sweepStart = -0.98;
          sweepSpan = 1.94;
          tiltX = 0.04;
          tiltZ = 0.1;
          stepScale = 1.2;
          twistAmp = 0.34;
          hammerGroup.position.set(cubeSize * (-0.55 + easeOut * 1.2), 0.18, cubeSize * 0.62);
          hammerGroup.rotation.set(1.42, 1.15 - easeOut * 2.3, -0.15);
        } else if (step === 2) {
          // Hammer Hit 2: Reverse horizontal swing R -> L
          swingSign = -1;
          sweepStart = -0.98;
          sweepSpan = 1.96;
          tiltX = 0.06;
          tiltZ = 0.16;
          stepScale = 1.25;
          twistAmp = 0.36;
          hammerGroup.position.set(cubeSize * (0.65 - easeOut * 1.2), 0.2, cubeSize * 0.64);
          hammerGroup.rotation.set(1.42, -1.15 + easeOut * 2.3, 0.18);
        } else {
          // Hammer Hit 3: Overhead vertical Forward Front-Slam!
          isOverheadSlam = true;
          swingSign = 1;
          sweepStart = -1.08;
          sweepSpan = 2.22;
          tiltX = 0.12;
          tiltZ = 1.48;
          stepScale = 1.56;
          twistAmp = 0.2;
          hammerGroup.position.set(0, 0.58 - easeOut * 0.52, cubeSize * (0.2 + easeOut * 0.78));
          hammerGroup.rotation.set(-2.1 + easeOut * 3.68, 0, 0);
        }
      } else {
        // BLUE SWORD animations & slash profiles
        if (isSkillSlash && p.skillPhase === 'launch') {
          isUppercut = true;
          swingSign = 1;
          sweepStart = -0.95;
          sweepSpan = 1.95;
          tiltX = -1.05;
          tiltZ = 1.28;
          stepScale = isEnhancedSkill ? 1.42 : 1.24;
          twistAmp = 0.36;
          swordGroup.position.set(cubeSize * 0.45, -0.1 + easeOut * 0.55, cubeSize * 0.65);
          swordGroup.rotation.set(1.5 - easeOut * 2.9, 0, -0.2);
        } else if (isSkillSlash && p.skillPhase === 'diag_send') {
          swingSign = -1;
          sweepStart = -1.08;
          sweepSpan = 2.12;
          tiltX = 0.64;
          tiltZ = 0.78;
          stepScale = 1.4;
          twistAmp = 0.4;
          swordGroup.position.set(cubeSize * (0.5 - easeOut * 0.9), 0.35 - easeOut * 0.5, cubeSize * 0.7);
          swordGroup.rotation.set(-0.9 + easeOut * 2.4, -0.6 + easeOut * 1.2, 0.5);
        } else if (isSkillSlash && p.skillPhase === 'air_hit1') {
          swingSign = 1;
          sweepStart = -0.96;
          sweepSpan = 1.92;
          tiltX = 0.36;
          tiltZ = 0.68;
          stepScale = 1.3;
          twistAmp = 0.34;
          swordGroup.position.set(cubeSize * (-0.4 + easeOut * 0.9), 0.15, cubeSize * 0.68);
          swordGroup.rotation.set(1.3, 0.95 - easeOut * 1.9, -0.45);
        } else if (isSkillSlash && p.skillPhase === 'air_hit2') {
          swingSign = -1;
          sweepStart = -1.02;
          sweepSpan = 2.04;
          tiltX = -0.36;
          tiltZ = 0.68;
          stepScale = 1.38;
          twistAmp = 0.38;
          swordGroup.position.set(cubeSize * (0.5 - easeOut * 0.9), 0.2, cubeSize * 0.68);
          swordGroup.rotation.set(1.3, -0.95 + easeOut * 1.9, 0.45);
        } else if (p.attackIsCounter) {
          swingSign = (p.attackSeq & 1) === 1 ? 1 : -1;
          sweepStart = -0.94;
          sweepSpan = 1.84;
          tiltX = 0.08;
          tiltZ = 0.16;
          stepScale = 1.22;
          twistAmp = 0.32;
          swordGroup.position.set(cubeSize * 0.5 * swingSign * (easeOut * 2 - 1), 0.12, cubeSize * 0.65);
          swordGroup.rotation.set(1.35, -swingSign * (1.0 - easeOut * 2.0), 0.2);
        } else if (step === 1) {
          swingSign = 1;
          sweepStart = -0.82;
          sweepSpan = 1.54;
          tiltX = 0;
          tiltZ = 0.08;
          stepScale = 1.0;
          twistAmp = 0.24;
          swordGroup.position.set(cubeSize * (-0.45 + easeOut * 1.0), 0.12, cubeSize * 0.62);
          swordGroup.rotation.set(1.42, 1.0 - easeOut * 2.0, -0.1);
        } else if (step === 2) {
          swingSign = -1;
          sweepStart = -0.86;
          sweepSpan = 1.64;
          tiltX = 0.16;
          tiltZ = 0.34;
          stepScale = 1.06;
          twistAmp = 0.28;
          swordGroup.position.set(cubeSize * (0.55 - easeOut * 1.0), 0.18, cubeSize * 0.64);
          swordGroup.rotation.set(1.32, -1.0 + easeOut * 2.0, 0.32);
        } else if (step === 3) {
          swingSign = 1;
          sweepStart = -1.0;
          sweepSpan = 1.94;
          tiltX = -0.16;
          tiltZ = 0.28;
          stepScale = 1.24;
          twistAmp = 0.34;
          swordGroup.position.set(cubeSize * (-0.5 + easeOut * 1.05), 0.2, cubeSize * 0.68);
          swordGroup.rotation.set(1.35, 1.15 - easeOut * 2.3, -0.35);
        } else {
          swingSign = -1;
          sweepStart = -1.16;
          sweepSpan = 2.38;
          tiltX = 0.06;
          tiltZ = 0.06;
          stepScale = 1.5;
          twistAmp = 0.44;
          swordGroup.position.set(cubeSize * (0.6 - easeOut * 1.2), 0.16, cubeSize * 0.72);
          swordGroup.rotation.set(1.45, -1.35 + easeOut * 2.7, 0.12);
        }
      }

      slashGroup.visible = true;
      const anchorX = p.slashOriginX * 0.25 + ix * 0.75;
      const anchorZ = p.slashOriginZ * 0.25 + iz * 0.75;
      slashGroup.position.set(
        anchorX,
        iy + halfCube * (isOverheadSlam ? 1.3 : isUppercut ? 1.05 : 1.1),
        anchorZ,
      );

      const sweepOffset = swingSign * (sweepStart + easeOut * sweepSpan);
      slashGroup.rotation.set(tiltX, p.slashYaw + sweepOffset, swingSign * tiltZ);

      const scaleMag = (0.76 + easeOut * 0.36) * stepScale;
      slashGroup.scale.set(
        swingSign * scaleMag,
        isOverheadSlam || isSkillSlash || step === 4 ? 1.28 : 1,
        scaleMag,
      );

      const fade =
        t < 0.14 ? t / 0.14 : Math.pow(Math.max(0, 1 - (t - 0.14) / 0.86), 1.55);
      mainArcMat.opacity = (isPurple || step === 4 || isSkillSlash ? 1.0 : 0.96) * fade;
      coreArcMat.opacity =
        (p.attackIsCounter || isPurple || step === 4 || isSkillSlash ? 1.0 : 0.92) * fade;
      haloArcMat.opacity =
        (p.attackIsCounter
          ? 0.58
          : isEnhancedSkill || isOverheadSlam
            ? 0.72
            : isPurple || step === 4 || isSkillSlash
              ? 0.62
              : step === 3
                ? 0.48
                : 0.38) * fade;

      mainArcMat.color.copy(
        isPurple ? purpleMainTint : isRed ? redMainTint : whiteColor,
      );

      if (p.attackIsCounter) {
        coreArcMat.color.copy(counterCoreArcColor);
        haloArcMat.color.copy(counterHaloArcColor);
      } else if (isRed) {
        coreArcMat.color.copy(redCoreArcColor);
        haloArcMat.color.copy(redHaloArcColor);
      } else if (isPurple) {
        coreArcMat.color.copy(isOverheadSlam || isSkillSlash ? finisherCoreArcColor : purpleCoreArcColor);
        haloArcMat.color.copy(purpleHaloArcColor);
        if (isOverheadSlam || isSkillSlash) {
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

      if (p.dashTimer <= 0) {
        cubeMesh.rotation.y = iYaw + swingSign * Math.sin(t * Math.PI) * twistAmp;
        if (isOverheadSlam) {
          cubeMesh.rotation.x = Math.sin(t * Math.PI) * 0.22;
        }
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
    weaponDarkMat.dispose();
    swordGuardMat.dispose();
    swordBladeMat.dispose();
    swordCoreMat.dispose();
    swordHiltGeo.dispose();
    swordGuardGeo.dispose();
    swordBladeGeo.dispose();
    swordTipGeo.dispose();
    swordEdgeGeo.dispose();
    hammerHeadMat.dispose();
    hammerNeonMat.dispose();
    hammerFaceMat.dispose();
    hammerShaftGeo.dispose();
    hammerPommelGeo.dispose();
    hammerHeadGeo.dispose();
    hammerBandGeo.dispose();
    hammerFaceGeo.dispose();
    pistolRailMat.dispose();
    pistolTipMat.dispose();
    muzzleFlashMat.dispose();
    muzzleCoreMat.dispose();
    pistolGripGeo.dispose();
    pistolSlideGeo.dispose();
    pistolRailGeo.dispose();
    pistolTipGeo.dispose();
    muzzleOuterGeo.dispose();
    muzzleCoreGeo.dispose();
    chargeSphereGeo.dispose();
    chargeSphereMat.dispose();
    swapGhostMat.dispose();
    swapGhostEdgeMat.dispose();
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
