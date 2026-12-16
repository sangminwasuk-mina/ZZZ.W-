import * as THREE from 'three';
import type {
  ArenaBounds3D,
  Enemy3DState,
  HitFeedbackState,
  HitWeight,
  MapResolveOut,
  Player3DState,
  TimeDilationState,
} from '../types';
import { resolveMapPosition, sampleFloorY } from '../world/space';

/** Pre-allocated enemy terrain resolution output (zero per-frame allocations). */
const enemyMapOut: MapResolveOut = {
  x: 0,
  z: 0,
  floorY: 2.7,
  groupId: 1,
  clampedX: false,
  clampedZ: false,
};

/** Initial enemy spawn in 2.25x Zone 1 center (right down the first ramp from Start). */
const ENEMY_INIT_X = -31.5;
const ENEMY_INIT_Y = 3.0;
const ENEMY_INIT_Z = -8.0;

/** Module-level zero-alloc elevation, anti-stunlock poise, & swap-parry state. */
let enemyGroundY = ENEMY_INIT_Y;
let consecutiveStaggers = 0;
let poiseAttackTimer = 2.6;
let armoredWindupActive = false;
let lastProcessedSwapSeq = 0;

/** Pure geometric eyeless 3D enemy cube edge length (world units). */
export const ENEMY_CUBE_SIZE = 1.15;

// Combat & AI tuning constants
const ENEMY_MAX_HP = 120;
const COMBO_DAMAGE: readonly number[] = [12, 14, 18, 28];
const PLAYER_SLASH_KNOCKBACK = 10.5;
const PLAYER_SLASH_REACH = 2.65;

const ENEMY_CHASE_SPEED = 4.6;
const ENEMY_COMMIT_SPEED = 5.5;
const ENEMY_STRAFE_SPEED = 2.65;
const ENEMY_BACKSTEP_SPEED = 2.9;
const ENEMY_CHASE_ACCEL = 22.0;
const ENEMY_TURN_SPEED = 8.2;
const ENEMY_ATTACK_TRIGGER_DIST = 3.3;
const ENEMY_IDEAL_RANGE = 3.9;
const ENEMY_TOO_CLOSE_DIST = 2.15;
const ENEMY_FAR_DIST = 6.2;

const WINDUP_DURATION = 0.72;
const TELEGRAPH_WINDOW = 0.4;
const ATTACK_DURATION = 0.22;
const ATTACK_LUNGE_SPEED = 15.0;
const ATTACK_HIT_DIST = 2.2;
const RECOVER_DURATION = 0.65;
const ATTACK_COOLDOWN = 0.95;

const STAGGER_DURATION = 0.34;
const ARMORED_MICRO_DELAY = 0.065;
const DYING_DURATION = 0.54;
const RESPAWN_DURATION = 1.35;

const DATA_SHARD_COUNT = 28;
const IMPACT_SPARK_COUNT = 18;

// Strict Perfect Dodge tuning (tight last-moment window & real threat proximity)
const PERFECT_DODGE_RANGE = 3.15;
const PERFECT_DODGE_MIN_TELEGRAPH = 0.65; // final ~0.14s of telegraph flash
const PERFECT_DODGE_ATTACK_WINDOW = ATTACK_DURATION * 0.45; // first ~0.12s of active lunge
const PERFECT_DODGE_FRESH_DASH_MIN = 0.085; // must be a freshly pressed dash, not tail-end panic dash
const PULSE_DURATION = 0.45;

export interface EnemyVisuals3D {
  readonly root: THREE.Group;
  readonly cubeMesh: THREE.Mesh;
  readonly pulseRing: THREE.Mesh;
  updateVisuals(
    enemy: Enemy3DState,
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
  ): void;
  dispose(): void;
}

interface ShardSpec {
  readonly px: number;
  readonly py: number;
  readonly pz: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly hueOffset: number;
}

/** 12 angular crystal shards asymmetrically embedded in the enemy cube's surface & corners. */
const CRYSTAL_SHARDS: readonly ShardSpec[] = [
  { px: 0.46, py: 0.42, pz: 0.36, rx: 0.42, ry: 0.3, rz: -0.58, sx: 0.16, sy: 0.56, sz: 0.16, hueOffset: 0.0 },
  { px: -0.44, py: 0.48, pz: -0.28, rx: -0.35, ry: 0.5, rz: 0.52, sx: 0.18, sy: 0.64, sz: 0.15, hueOffset: 0.08 },
  { px: 0.12, py: 0.55, pz: -0.42, rx: -0.55, ry: 0.15, rz: -0.18, sx: 0.17, sy: 0.62, sz: 0.17, hueOffset: 0.17 },
  { px: -0.24, py: 0.54, pz: 0.38, rx: 0.48, ry: -0.2, rz: 0.28, sx: 0.14, sy: 0.48, sz: 0.15, hueOffset: 0.25 },
  { px: 0.54, py: 0.08, pz: -0.22, rx: -0.18, ry: 0.4, rz: -1.22, sx: 0.15, sy: 0.52, sz: 0.14, hueOffset: 0.33 },
  { px: -0.54, py: 0.14, pz: 0.18, rx: 0.22, ry: -0.35, rz: 1.18, sx: 0.16, sy: 0.54, sz: 0.15, hueOffset: 0.42 },
  { px: 0.32, py: -0.14, pz: 0.5, rx: 1.12, ry: 0.25, rz: -0.36, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.5 },
  { px: -0.36, py: -0.12, pz: -0.48, rx: -1.16, ry: -0.2, rz: 0.4, sx: 0.15, sy: 0.48, sz: 0.15, hueOffset: 0.58 },
  { px: 0.05, py: 0.58, pz: 0.04, rx: 0.16, ry: 0.72, rz: -0.14, sx: 0.2, sy: 0.68, sz: 0.18, hueOffset: 0.67 },
  { px: -0.48, py: -0.16, pz: 0.38, rx: 0.78, ry: -0.5, rz: 0.88, sx: 0.13, sy: 0.42, sz: 0.13, hueOffset: 0.75 },
  { px: 0.48, py: -0.18, pz: -0.38, rx: -0.76, ry: 0.48, rz: -0.92, sx: 0.14, sy: 0.45, sz: 0.14, hueOffset: 0.83 },
  { px: -0.06, py: 0.18, pz: -0.54, rx: -1.24, ry: 0.12, rz: 0.1, sx: 0.16, sy: 0.5, sz: 0.15, hueOffset: 0.92 },
];

/** Tracks last player dashSeq evaluated for perfect dodge (zero allocation). */
let lastProcessedDashSeq = 0;

/** Zero-allocation ZZZ-style tactical spacing state for the enemy. */
type TacticalStance = 'strafe' | 'hold' | 'commit';
let tacticalStance: TacticalStance = 'strafe';
let tacticalTimer = 0.65;
let strafeDir = 1;
let tacticalCounter = 0;

function resetTacticalState(): void {
  tacticalStance = 'strafe';
  tacticalTimer = 0.65;
  strafeDir = 1;
  tacticalCounter = 0;
}

function pickNextTacticalBeat(): void {
  tacticalCounter += 1;
  // Deterministic variety: alternate strafe directions & occasional brief menacing stance pause
  if ((tacticalCounter % 3) === 0) {
    tacticalStance = 'hold';
    tacticalTimer = 0.38;
  } else {
    tacticalStance = 'strafe';
    strafeDir = (tacticalCounter & 1) === 0 ? 1 : -1;
    tacticalTimer = 0.62 + (tacticalCounter % 3) * 0.16;
  }
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Forces an immediate super-armored windup so the enemy cannot be stunlocked forever.
 */
function forceArmoredWindup(
  enemy: Enemy3DState,
  dirToPX: number,
  dirToPZ: number,
): void {
  enemy.phase = 'windup';
  enemy.phaseDuration = WINDUP_DURATION;
  enemy.phaseTimer = WINDUP_DURATION;
  enemy.telegraphFlashActive = false;
  enemy.telegraphProgress = 0;
  enemy.perfectDodgedThisAttack = false;
  enemy.attackHitPlayer = false;
  enemy.attackDirX = dirToPX;
  enemy.attackDirZ = dirToPZ;
  enemy.yaw = Math.atan2(dirToPX, dirToPZ);
  enemy.attackCooldown = 0;
  armoredWindupActive = true;
  consecutiveStaggers = 0;
  poiseAttackTimer = 2.8;
  pickNextTacticalBeat();
}

/**
 * Creates initial 3D enemy state positioned in Zone 1 right down the first ramp from Start.
 */
export function createEnemy3DState(): Enemy3DState {
  lastProcessedDashSeq = 0;
  lastProcessedSwapSeq = 0;
  resolveMapPosition(
    ENEMY_INIT_X,
    ENEMY_INIT_Z,
    ENEMY_INIT_X,
    ENEMY_INIT_Z,
    ENEMY_CUBE_SIZE * 0.5,
    enemyMapOut,
  );
  const sx = enemyMapOut.x;
  const sy = enemyMapOut.floorY;
  const sz = enemyMapOut.z;
  enemyGroundY = sy;
  consecutiveStaggers = 0;
  poiseAttackTimer = 2.6;
  armoredWindupActive = false;
  resetTacticalState();
  return {
    x: sx,
    y: sy,
    z: sz,
    prevX: sx,
    prevY: sy,
    prevZ: sz,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.PI,
    prevYaw: Math.PI,
    cubeSize: ENEMY_CUBE_SIZE,
    hp: ENEMY_MAX_HP,
    maxHp: ENEMY_MAX_HP,
    phase: 'chase',
    phaseTimer: 0,
    phaseDuration: 0,
    telegraphFlashActive: false,
    telegraphProgress: 0,
    microDelayTimer: 0,
    hitFlashTimer: 0,
    lastHitByAttackSeq: 0,
    lastHitBySkillSeq: 0,
    airSuspendTimer: 0,
    attackSeq: 0,
    attackHitPlayer: false,
    perfectDodgedThisAttack: false,
    attackDirX: 0,
    attackDirZ: -1,
    attackCooldown: 0.75,
    worldClock: 0,
  };
}

/**
 * Creates initial time-dilation state (1.0 = normal world speed).
 */
export function createTimeDilationState(): TimeDilationState {
  return {
    worldTimeScale: 1.0,
    slowTimer: 0,
    slowDuration: 0,
    targetScale: 1.0,
    lastDodgeQuality: 0,
    dodgeTriggerSeq: 0,
    pulseX: 0,
    pulseZ: 0,
    pulseTimer: 0,
  };
}

/**
 * Creates initial hit-feel feedback state (hitstop + event counters, zero allocations).
 */
export function createHitFeedbackState(): HitFeedbackState {
  return {
    hitstopTimer: 0,
    hitstopDuration: 0,
    hitSeq: 0,
    hitX: 0,
    hitZ: 0,
    hitDirX: 0,
    hitDirZ: -1,
    hitWeight: 1,
    telegraphSeq: 0,
    deathStartSeq: 0,
    deathBurstSeq: 0,
    playerHitSeq: 0,
    parrySeq: 0,
  };
}

/**
 * Advances combat, perfect-dodge time dilation, enemy AI, stagger vs armored micro-delay,
 * hitstop feedback events, and enemy-player hit checks. Zero per-frame allocations.
 */
export function stepCombat3D(
  player: Player3DState,
  enemy: Enemy3DState,
  time: TimeDilationState,
  bounds: ArenaBounds3D,
  dt: number,
  feedback: HitFeedbackState,
): void {
  // --- 1. Tick Time Dilation in real-time (dt) ---
  if (time.slowTimer > 0) {
    time.slowTimer = Math.max(0, time.slowTimer - dt);
    const rampWindow = Math.min(0.28, time.slowDuration * 0.25);
    if (rampWindow > 0 && time.slowTimer < rampWindow) {
      const recoveryT = 1 - time.slowTimer / rampWindow;
      const eased = recoveryT * recoveryT;
      time.worldTimeScale = time.targetScale + (1.0 - time.targetScale) * eased;
    } else {
      time.worldTimeScale = time.targetScale;
    }
  } else if (time.worldTimeScale < 1.0) {
    time.worldTimeScale = Math.min(1.0, time.worldTimeScale + dt * 4.5);
  }

  if (time.pulseTimer > 0) {
    time.pulseTimer = Math.max(0, time.pulseTimer - dt);
  }

  const worldDt = dt * time.worldTimeScale;

  // --- 2. Record previous enemy state & tick visual/impact timers ---
  enemy.prevX = enemy.x;
  enemy.prevY = enemy.y;
  enemy.prevZ = enemy.z;
  enemy.prevYaw = enemy.yaw;
  enemy.worldClock += worldDt;

  if (enemy.hitFlashTimer > 0) {
    enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
  }

  const wasMicroDelayed = enemy.microDelayTimer > 0;
  if (enemy.microDelayTimer > 0) {
    enemy.microDelayTimer = Math.max(0, enemy.microDelayTimer - dt);
  }

  // Shared vector from player to enemy
  const dxPE = enemy.x - player.x;
  const dzPE = enemy.z - player.z;
  const distPE = Math.hypot(dxPE, dzPE);

  // --- 3. Player Slash Hit Detection (real-time so player combos freely in slow-mo!) ---
  if (
    enemy.phase !== 'respawn' &&
    enemy.phase !== 'dying' &&
    player.skillPhase === 'none' &&
    player.attackTimer > 0 &&
    enemy.lastHitByAttackSeq !== player.attackSeq
  ) {
    const slashReach = player.comboStep === 4 ? PLAYER_SLASH_REACH + 0.35 : PLAYER_SLASH_REACH;
    if (distPE <= slashReach) {
      const fx = Math.sin(player.slashYaw);
      const fz = Math.cos(player.slashYaw);
      const inArc = distPE < 0.9 || (dxPE * fx + dzPE * fz) / distPE >= 0.1;

      if (inArc) {
        enemy.lastHitByAttackSeq = player.attackSeq;
        const isAmber = player.activeChar === 1;
        const charDmgMult = isAmber ? 1.25 : 1.0;
        const charKbMult = isAmber ? 1.3 : 1.0;
        const stepIdx =
          player.comboStep >= 1 && player.comboStep <= 4 ? player.comboStep - 1 : 0;
        const isFinisher = player.comboStep === 4;
        const counterMult = player.attackIsCounter ? 1.3 : 1.0;
        const dmg = COMBO_DAMAGE[stepIdx] * counterMult * charDmgMult;
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlashTimer = isFinisher || isAmber ? 0.18 : 0.14;

        // Energy gain on normal / counter slash hit (synced with active character's pool)
        player.energy = Math.min(
          player.maxEnergy,
          player.energy + (player.attackIsCounter ? 22 : 12),
        );
        player.charEnergies[player.activeChar] = player.energy;

        const invDist = distPE > 0.001 ? 1 / distPE : 0;
        const kx = invDist > 0 ? dxPE * invDist : fx;
        const kz = invDist > 0 ? dzPE * invDist : fz;

        // Boosted Hybrid A+B hit weight & hitstop duration (heavier on Amber Breaker, NO camera shake)
        let hitWeight: HitWeight = isAmber ? 2 : 1;
        let hitstop = isAmber ? 0.048 : 0.032;
        if (enemy.hp <= 0) {
          hitWeight = 5;
          hitstop = 0.105;
          feedback.deathStartSeq += 1;
        } else if (player.attackIsCounter) {
          hitWeight = 4;
          hitstop = 0.082;
        } else if (isFinisher) {
          hitWeight = 3;
          hitstop = isAmber ? 0.098 : 0.09;
        } else if (player.comboStep === 3) {
          hitWeight = isAmber ? 3 : 2;
          hitstop = isAmber ? 0.072 : 0.055;
        }

        feedback.hitstopTimer = hitstop;
        feedback.hitstopDuration = hitstop;
        feedback.hitSeq += 1;
        feedback.hitX = player.x * 0.35 + enemy.x * 0.65;
        feedback.hitZ = player.z * 0.35 + enemy.z * 0.65;
        feedback.hitDirX = kx;
        feedback.hitDirZ = kz;
        feedback.hitWeight = hitWeight;

        if (enemy.hp <= 0) {
          // Dramatic kill: heavy knockback launch -> color-strobe glitch spasm -> data-shard explosion
          armoredWindupActive = false;
          consecutiveStaggers = 0;
          enemy.phase = 'dying';
          enemy.phaseDuration = DYING_DURATION;
          enemy.phaseTimer = DYING_DURATION;
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;
          const launchSpeed =
            (isFinisher || player.attackIsCounter ? 22.0 : 17.5) * (isAmber ? 1.15 : 1.0);
          enemy.vx = kx * launchSpeed;
          enemy.vz = kz * launchSpeed;
        } else {
          const isArmoredPreAttack =
            armoredWindupActive ||
            (enemy.phase === 'windup' && enemy.telegraphFlashActive) ||
            enemy.phase === 'attack';

          if (isArmoredPreAttack && !player.attackIsCounter) {
            // ARMORED WINDOW / ANTI-STUNLOCK POISE: do NOT cancel attack; brief micro-delay hesitation only
            enemy.microDelayTimer = ARMORED_MICRO_DELAY;
            enemy.x += kx * 0.07 * charKbMult;
            enemy.z += kz * 0.07 * charKbMult;
          } else if (isArmoredPreAttack && player.attackIsCounter) {
            // DODGE COUNTER during armored swing/windup: strong recoil pushback + 1.3x micro-delay (attack continues!)
            enemy.microDelayTimer = ARMORED_MICRO_DELAY * counterMult;
            enemy.x += kx * 0.65 * charKbMult;
            enemy.z += kz * 0.65 * charKbMult;
            enemy.vx = kx * PLAYER_SLASH_KNOCKBACK * 1.8 * charKbMult;
            enemy.vz = kz * PLAYER_SLASH_KNOCKBACK * 1.8 * charKbMult;
          } else {
            // NORMAL VULNERABLE STATE: count staggers; after 3 hits force armored counter-attack!
            consecutiveStaggers += 1;
            if (consecutiveStaggers >= 3) {
              const toPX = player.x - enemy.x;
              const toPZ = player.z - enemy.z;
              const dEP = Math.hypot(toPX, toPZ);
              const dX = dEP > 0.001 ? toPX / dEP : -kx;
              const dZ = dEP > 0.001 ? toPZ / dEP : -kz;
              forceArmoredWindup(enemy, dX, dZ);
              enemy.microDelayTimer = ARMORED_MICRO_DELAY;
              enemy.vx = kx * 2.2 * charKbMult;
              enemy.vz = kz * 2.2 * charKbMult;
            } else {
              const staggerDur =
                STAGGER_DURATION * counterMult * (isFinisher ? 1.35 : 1.0);
              const knockback =
                PLAYER_SLASH_KNOCKBACK *
                charKbMult *
                (player.attackIsCounter ? 2.15 : 1.0) *
                (isFinisher ? 1.75 : 1.0);
              enemy.phase = 'stagger';
              enemy.phaseDuration = staggerDur;
              enemy.phaseTimer = staggerDur;
              enemy.telegraphFlashActive = false;
              enemy.telegraphProgress = 0;
              enemy.microDelayTimer = 0;
              if (player.attackIsCounter) {
                enemy.x += kx * 0.45 * charKbMult;
                enemy.z += kz * 0.45 * charKbMult;
              }
              enemy.vx = kx * knockback;
              enemy.vz = kz * knockback;
            }
          }
        }
      }
    }
  }

  // --- 3b. E-Key Skill Hit Processing (launch, diag_send, air_hit1, air_hit2, shockwave) ---
  if (
    enemy.phase !== 'respawn' &&
    enemy.phase !== 'dying' &&
    player.skillHitSeq !== enemy.lastHitBySkillSeq &&
    player.skillHitKind !== 'none'
  ) {
    const kind = player.skillHitKind;
    const isAmber = player.activeChar === 1;
    const charDmgMult = isAmber ? 1.25 : 1.0;
    const charKbMult = isAmber ? 1.3 : 1.0;
    const skillReach =
      kind === 'shockwave' ? (isAmber ? 6.2 : 5.2) : isAmber ? 4.2 : 3.8;
    if (distPE <= skillReach) {
      enemy.lastHitBySkillSeq = player.skillHitSeq;
      const fx = Math.sin(player.slashYaw);
      const fz = Math.cos(player.slashYaw);
      const invDist = distPE > 0.001 ? 1 / distPE : 0;
      const kx = invDist > 0 ? dxPE * invDist : fx;
      const kz = invDist > 0 ? dzPE * invDist : fz;
      const isEnh = player.skillType === 'enhanced';

      let dmg = 14;
      let hitWeight: HitWeight = isAmber ? 3 : 2;
      let hitstop = isAmber ? 0.072 : 0.055;

      if (kind === 'launch') {
        dmg = (isEnh ? 16 : 14) * charDmgMult;
        hitWeight = isAmber ? 3 : 2;
        hitstop = isAmber ? 0.068 : 0.055;
      } else if (kind === 'diag_send') {
        dmg = 24 * charDmgMult;
        hitWeight = 3;
        hitstop = 0.09;
      } else if (kind === 'air_hit1' || kind === 'air_hit2') {
        dmg = 14 * charDmgMult;
        hitWeight = isAmber ? 3 : 2;
        hitstop = isAmber ? 0.068 : 0.052;
      } else if (kind === 'shockwave') {
        dmg = (isAmber && isEnh ? 34 : 26) * charDmgMult;
        hitWeight = 3;
        hitstop = isAmber ? 0.098 : 0.09;
      }

      enemy.hp = Math.max(0, enemy.hp - dmg);
      enemy.hitFlashTimer = 0.16;

      if (enemy.hp <= 0) {
        hitWeight = 5;
        hitstop = 0.105;
        feedback.deathStartSeq += 1;
        armoredWindupActive = false;
        consecutiveStaggers = 0;
        enemy.phase = 'dying';
        enemy.phaseDuration = DYING_DURATION;
        enemy.phaseTimer = DYING_DURATION;
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
        enemy.microDelayTimer = 0;
        enemy.airSuspendTimer = 0;
        enemy.vx = kx * 22.0 * (isAmber ? 1.15 : 1.0);
        enemy.vz = kz * 22.0 * (isAmber ? 1.15 : 1.0);
        enemy.vy = Math.max(enemy.vy, 4.5);
      } else if (armoredWindupActive) {
        // Armored poise cycle active: deal damage + micro-delay hesitation without canceling attack!
        enemy.microDelayTimer = ARMORED_MICRO_DELAY;
        enemy.x += kx * 0.1 * charKbMult;
        enemy.z += kz * 0.1 * charKbMult;
      } else {
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
        enemy.microDelayTimer = 0;
        if (kind === 'launch') {
          enemy.phase = 'airborne';
          enemy.phaseDuration = 0;
          enemy.phaseTimer = 0;
          enemy.airSuspendTimer = 0;
          enemy.y = Math.max(enemy.y, enemyGroundY + 0.2);
          enemy.vy = isEnh ? 12.8 : 11.2;
          enemy.vx = kx * 2.0 * charKbMult;
          enemy.vz = kz * 2.0 * charKbMult;
        } else if (kind === 'diag_send') {
          enemy.phase = 'airborne';
          enemy.phaseDuration = 0;
          enemy.phaseTimer = 0;
          enemy.airSuspendTimer = 0;
          enemy.vx = fx * 17.5 * charKbMult;
          enemy.vz = fz * 17.5 * charKbMult;
          enemy.vy = -9.5;
        } else if (kind === 'air_hit1' || kind === 'air_hit2') {
          enemy.phase = 'airborne';
          enemy.phaseDuration = 0;
          enemy.phaseTimer = 0;
          enemy.airSuspendTimer = 0.24;
          enemy.vy = 0;
          enemy.vx = 0;
          enemy.vz = 0;
          enemy.y = Math.max(enemy.y, player.y);
          const desiredX = player.x + fx * 1.55;
          const desiredZ = player.z + fz * 1.55;
          enemy.x = enemy.x * 0.4 + desiredX * 0.6;
          enemy.z = enemy.z * 0.4 + desiredZ * 0.6;
        } else if (kind === 'shockwave') {
          enemy.phase = 'airborne';
          enemy.phaseDuration = 0;
          enemy.phaseTimer = 0;
          enemy.airSuspendTimer = 0;
          enemy.y = Math.max(enemy.y, enemyGroundY + 0.14);
          enemy.vx = kx * 18.5 * charKbMult;
          enemy.vz = kz * 18.5 * charKbMult;
          enemy.vy = isAmber ? 8.8 : 7.2;
        }
      }

      feedback.hitstopTimer = hitstop;
      feedback.hitstopDuration = hitstop;
      feedback.hitSeq += 1;
      feedback.hitX = player.x * 0.35 + enemy.x * 0.65;
      feedback.hitZ = player.z * 0.35 + enemy.z * 0.65;
      feedback.hitDirX = kx;
      feedback.hitDirZ = kz;
      feedback.hitWeight = hitWeight;
    }
  }

  // --- 3c. Defensive Assist Parry on Space Swap during Enemy Telegraph / Attack ---
  if (player.swapSeq !== lastProcessedSwapSeq) {
    lastProcessedSwapSeq = player.swapSeq;
    const enemyAttacking =
      (enemy.phase === 'windup' && enemy.telegraphFlashActive) ||
      enemy.phase === 'attack';
    if (
      enemy.phase !== 'respawn' &&
      enemy.phase !== 'dying' &&
      enemyAttacking &&
      distPE <= 4.5
    ) {
      const invDist = distPE > 0.001 ? 1 / distPE : 0;
      const kx = invDist > 0 ? dxPE * invDist : Math.sin(player.yaw);
      const kz = invDist > 0 ? dzPE * invDist : Math.cos(player.yaw);

      // Interrupt enemy completely into heavy 0.65s stagger + pushback
      armoredWindupActive = false;
      consecutiveStaggers = 0;
      poiseAttackTimer = 3.0;
      enemy.phase = 'stagger';
      enemy.phaseDuration = 0.65;
      enemy.phaseTimer = 0.65;
      enemy.telegraphFlashActive = false;
      enemy.telegraphProgress = 0;
      enemy.microDelayTimer = 0;
      enemy.hitFlashTimer = 0.22;
      enemy.vx = kx * 16.5;
      enemy.vz = kz * 16.5;

      // Reward incoming character with +25 energy & 0.45s i-frames
      player.energy = Math.min(player.maxEnergy, player.energy + 25);
      player.charEnergies[player.activeChar] = player.energy;
      player.invulnTimer = Math.max(player.invulnTimer, 0.45);

      // Fire Assist Parry feedback (0.095s hitstop, gold-cyan sparks/shock ring, clang SFX!)
      feedback.parrySeq += 1;
      feedback.hitSeq += 1;
      feedback.hitWeight = 4;
      feedback.hitstopTimer = 0.095;
      feedback.hitstopDuration = 0.095;
      feedback.hitX = player.x * 0.4 + enemy.x * 0.6;
      feedback.hitZ = player.z * 0.4 + enemy.z * 0.6;
      feedback.hitDirX = kx;
      feedback.hitDirZ = kz;
    }
  }

  // Enhanced Skill vertical plunge co-slam: pull nearby airborne enemy straight down with player!
  if (
    player.skillPhase === 'plunge' &&
    enemy.phase === 'airborne' &&
    distPE < 3.6
  ) {
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.vy = -25.0;
    enemy.airSuspendTimer = 0;
    enemy.y = Math.max(enemyGroundY, Math.min(enemy.y, player.y + 0.15));
  }

  // Periodic anti-stunlock poise attack timer (forces armored windup periodically in combat)
  if (
    distPE <= 7.5 &&
    enemy.phase !== 'windup' &&
    enemy.phase !== 'attack' &&
    enemy.phase !== 'dying' &&
    enemy.phase !== 'respawn'
  ) {
    poiseAttackTimer = Math.max(0, poiseAttackTimer - dt);
    if (poiseAttackTimer <= 0 && distPE <= 6.5 && enemy.y <= enemyGroundY + 0.35) {
      const toPX = player.x - enemy.x;
      const toPZ = player.z - enemy.z;
      const dEP = Math.hypot(toPX, toPZ);
      const dX = dEP > 0.001 ? toPX / dEP : Math.sin(enemy.yaw);
      const dZ = dEP > 0.001 ? toPZ / dEP : Math.cos(enemy.yaw);
      forceArmoredWindup(enemy, dX, dZ);
    }
  }

  // --- 4. Strict Timing-Based Perfect Dodge Check -> World Time-Slow ---
  const inStrictWindupWindow =
    enemy.phase === 'windup' &&
    enemy.telegraphFlashActive &&
    enemy.telegraphProgress >= PERFECT_DODGE_MIN_TELEGRAPH;
  const inStrictAttackWindow =
    enemy.phase === 'attack' &&
    enemy.phaseTimer >= PERFECT_DODGE_ATTACK_WINDOW;

  if (
    enemy.phase !== 'respawn' &&
    enemy.phase !== 'dying' &&
    player.dashTimer >= PERFECT_DODGE_FRESH_DASH_MIN &&
    player.dashSeq !== lastProcessedDashSeq &&
    !enemy.perfectDodgedThisAttack &&
    (inStrictWindupWindow || inStrictAttackWindow) &&
    distPE < PERFECT_DODGE_RANGE
  ) {
    lastProcessedDashSeq = player.dashSeq;
    enemy.perfectDodgedThisAttack = true;
    player.invulnTimer = Math.max(player.invulnTimer, 0.45);

    let quality: number;
    let targetScale: number;
    let duration: number;

    if (enemy.phase === 'attack' || enemy.telegraphProgress >= 0.85) {
      // Dead-on last-frame dodge: crispest slow-mo tuned for 1 clean Dodge Counter
      const tightNorm =
        enemy.phase === 'attack'
          ? 1.0
          : Math.min(1, (enemy.telegraphProgress - 0.85) / 0.15);
      quality = 0.88 + 0.12 * tightNorm;
      targetScale = 0.13;
      duration = 0.68;
    } else {
      // Tight late-flash dodge (0.65..0.85)
      const lateNorm = Math.max(
        0,
        Math.min(1, (enemy.telegraphProgress - PERFECT_DODGE_MIN_TELEGRAPH) / 0.2),
      );
      quality = 0.6 + 0.28 * lateNorm;
      targetScale = 0.2;
      duration = 0.54;
    }

    player.dodgeCounterTimer = duration + 0.14;
    player.energy = Math.min(player.maxEnergy, player.energy + 18);
    player.charEnergies[player.activeChar] = player.energy;
    time.lastDodgeQuality = quality;
    time.targetScale = targetScale;
    time.worldTimeScale = targetScale;
    time.slowDuration = duration;
    time.slowTimer = duration;
    time.pulseX = player.x;
    time.pulseZ = player.z;
    time.pulseTimer = PULSE_DURATION;
    time.dodgeTriggerSeq += 1;
  }

  // --- 5. Enemy AI & Phases (paused during armored micro-delay hesitation) ---
  if (!wasMicroDelayed && enemy.microDelayTimer <= 0) {
    if (enemy.attackCooldown > 0) {
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - worldDt);
    }

    // Vector from enemy to player
    const toPX = player.x - enemy.x;
    const toPZ = player.z - enemy.z;
    const distEP = Math.hypot(toPX, toPZ);
    const dirToPX = distEP > 0.001 ? toPX / distEP : Math.sin(enemy.yaw);
    const dirToPZ = distEP > 0.001 ? toPZ / distEP : Math.cos(enemy.yaw);

    if (enemy.phase === 'chase') {
      enemy.telegraphFlashActive = false;
      enemy.telegraphProgress = 0;

      // Always keep facing smoothly locked onto the player (ZZZ combat duel focus)
      const targetYaw = Math.atan2(dirToPX, dirToPZ);
      const yawDiff = wrapAngle(targetYaw - enemy.yaw);
      const maxTurn = ENEMY_TURN_SPEED * worldDt;
      if (Math.abs(yawDiff) <= maxTurn) {
        enemy.yaw = targetYaw;
      } else {
        enemy.yaw = wrapAngle(enemy.yaw + Math.sign(yawDiff) * maxTurn);
      }

      // Tick tactical stance timer
      tacticalTimer = Math.max(0, tacticalTimer - worldDt);

      // Decide tactical stance: circle/hold in duel range, commit intentionally when ready to strike
      if (tacticalStance === 'commit') {
        if (enemy.attackCooldown > 0) {
          pickNextTacticalBeat();
        }
      } else if (tacticalTimer <= 0) {
        if (enemy.attackCooldown <= 0) {
          tacticalStance = 'commit';
          tacticalTimer = 1.4;
        } else {
          pickNextTacticalBeat();
        }
      }

      // Perpendicular strafe vector around player
      const perpX = -dirToPZ * strafeDir;
      const perpZ = dirToPX * strafeDir;

      let targetVx = 0;
      let targetVz = 0;

      if (tacticalStance === 'commit') {
        // Deliberate gap-closer straight into striking range
        targetVx = dirToPX * ENEMY_COMMIT_SPEED;
        targetVz = dirToPZ * ENEMY_COMMIT_SPEED;
      } else if (distEP > ENEMY_FAR_DIST) {
        // Too far: brisk diagonal approach back into duel range
        targetVx = dirToPX * ENEMY_CHASE_SPEED + perpX * (ENEMY_STRAFE_SPEED * 0.35);
        targetVz = dirToPZ * ENEMY_CHASE_SPEED + perpZ * (ENEMY_STRAFE_SPEED * 0.35);
      } else if (distEP < ENEMY_TOO_CLOSE_DIST) {
        // Player crowded too close while enemy is sizing up: backstep + sidestep
        targetVx = -dirToPX * ENEMY_BACKSTEP_SPEED + perpX * (ENEMY_STRAFE_SPEED * 0.55);
        targetVz = -dirToPZ * ENEMY_BACKSTEP_SPEED + perpZ * (ENEMY_STRAFE_SPEED * 0.55);
      } else if (tacticalStance === 'hold') {
        // Brief menacing combat pause / stance hold
        targetVx = 0;
        targetVz = 0;
      } else {
        // Mid-range ZZZ-style circling strafe while gently holding ideal duel distance
        const radialError = distEP - ENEMY_IDEAL_RANGE;
        const radialSpeed = Math.max(-1.6, Math.min(1.8, radialError * 1.1));
        targetVx = perpX * ENEMY_STRAFE_SPEED + dirToPX * radialSpeed;
        targetVz = perpZ * ENEMY_STRAFE_SPEED + dirToPZ * radialSpeed;
      }

      // Flip strafe direction if hugging an arena wall so the enemy never stalls against a corner
      const wallMargin = enemy.cubeSize * 0.5 + 0.9;
      if (
        tacticalStance === 'strafe' &&
        (Math.abs(enemy.x) > bounds.halfX - wallMargin ||
          Math.abs(enemy.z) > bounds.halfZ - wallMargin)
      ) {
        if (enemy.x * targetVx > 0 || enemy.z * targetVz > 0) {
          strafeDir = -strafeDir;
        }
      }

      const dvx = targetVx - enemy.vx;
      const dvz = targetVz - enemy.vz;
      const dvDist = Math.hypot(dvx, dvz);
      const maxDelta = ENEMY_CHASE_ACCEL * worldDt;
      if (dvDist <= maxDelta) {
        enemy.vx = targetVx;
        enemy.vz = targetVz;
      } else {
        const s = maxDelta / dvDist;
        enemy.vx += dvx * s;
        enemy.vz += dvz * s;
      }

      // Enter windup when committed and in striking range (or if player stays point-blank when cooldown ready)
      if (
        enemy.attackCooldown <= 0 &&
        ((tacticalStance === 'commit' && distEP <= ENEMY_ATTACK_TRIGGER_DIST) ||
          distEP <= ENEMY_TOO_CLOSE_DIST + 0.35)
      ) {
        enemy.phase = 'windup';
        enemy.phaseDuration = WINDUP_DURATION;
        enemy.phaseTimer = WINDUP_DURATION;
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
        enemy.perfectDodgedThisAttack = false;
        enemy.attackHitPlayer = false;
        enemy.attackDirX = dirToPX;
        enemy.attackDirZ = dirToPZ;
        pickNextTacticalBeat();
      }
    } else if (enemy.phase === 'windup') {
      const wasFlashing = enemy.telegraphFlashActive;
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);

      // Damp velocity to plant stance
      const damp = Math.max(0, 1 - 12 * worldDt);
      enemy.vx *= damp;
      enemy.vz *= damp;

      if (enemy.phaseTimer > TELEGRAPH_WINDOW) {
        // Early windup: track player before locking attack line
        const targetYaw = Math.atan2(dirToPX, dirToPZ);
        const yawDiff = wrapAngle(targetYaw - enemy.yaw);
        const maxTurn = ENEMY_TURN_SPEED * 1.15 * worldDt;
        if (Math.abs(yawDiff) <= maxTurn) {
          enemy.yaw = targetYaw;
        } else {
          enemy.yaw = wrapAngle(enemy.yaw + Math.sign(yawDiff) * maxTurn);
        }
        enemy.attackDirX = Math.sin(enemy.yaw);
        enemy.attackDirZ = Math.cos(enemy.yaw);
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
      } else {
        // Armored telegraph flash window: lock strike direction on flash start
        if (!wasFlashing) {
          enemy.yaw = Math.atan2(dirToPX, dirToPZ);
          enemy.attackDirX = Math.sin(enemy.yaw);
          enemy.attackDirZ = Math.cos(enemy.yaw);
          feedback.telegraphSeq += 1;
        }
        enemy.telegraphFlashActive = true;
        enemy.telegraphProgress = Math.min(
          1,
          Math.max(0, 1 - enemy.phaseTimer / TELEGRAPH_WINDOW),
        );
      }

      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'attack';
        enemy.phaseDuration = ATTACK_DURATION;
        enemy.phaseTimer = ATTACK_DURATION;
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 1;
        enemy.attackSeq += 1;
        enemy.attackHitPlayer = false;
        enemy.vx = enemy.attackDirX * ATTACK_LUNGE_SPEED;
        enemy.vz = enemy.attackDirZ * ATTACK_LUNGE_SPEED;
      }
    } else if (enemy.phase === 'attack') {
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);
      const t = 1 - enemy.phaseTimer / ATTACK_DURATION;
      const lungeSpeed = ATTACK_LUNGE_SPEED * (1 - 0.35 * t);
      enemy.vx = enemy.attackDirX * lungeSpeed;
      enemy.vz = enemy.attackDirZ * lungeSpeed;

      // Single hit check against player during active strike (STRICTLY cancels any active E-Skill!)
      if (
        !enemy.attackHitPlayer &&
        player.invulnTimer <= 0 &&
        distEP < ATTACK_HIT_DIST &&
        Math.abs(player.y - enemy.y) < 1.85
      ) {
        enemy.attackHitPlayer = true;
        const pushX = distEP > 0.001 ? toPX / distEP : enemy.attackDirX;
        const pushZ = distEP > 0.001 ? toPZ / distEP : enemy.attackDirZ;
        player.vx += pushX * 9.5;
        player.vz += pushZ * 9.5;
        player.hitFlashTimer = 0.2;
        player.invulnTimer = 0.45;
        // STRICT: NO invincibility on Basic or Enhanced Skill — interrupt immediately!
        if (player.skillPhase !== 'none') {
          player.skillPhase = 'none';
          player.skillType = 'none';
          player.skillHitKind = 'none';
          player.skillTimer = 0;
          player.hasAttackTarget = false;
          if (player.y > 0) {
            player.vy = Math.min(player.vy, 0);
          }
        }
        feedback.playerHitSeq += 1;
      }

      if (enemy.phaseTimer <= 0) {
        armoredWindupActive = false;
        enemy.phase = 'recover';
        enemy.phaseDuration = RECOVER_DURATION;
        enemy.phaseTimer = RECOVER_DURATION;
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
      }
    } else if (enemy.phase === 'recover') {
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);
      const damp = Math.max(0, 1 - 14 * worldDt);
      enemy.vx *= damp;
      enemy.vz *= damp;

      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'chase';
        enemy.attackCooldown = ATTACK_COOLDOWN;
      }
    } else if (enemy.phase === 'airborne') {
      const airDt = player.skillPhase === 'plunge' ? dt : worldDt;
      if (enemy.airSuspendTimer > 0) {
        enemy.airSuspendTimer = Math.max(0, enemy.airSuspendTimer - dt);
        enemy.vy = 0;
        const suspDamp = Math.max(0, 1 - 12 * dt);
        enemy.vx *= suspDamp;
        enemy.vz *= suspDamp;
      } else {
        const airDrag = Math.max(0, 1 - 1.4 * airDt);
        enemy.vx *= airDrag;
        enemy.vz *= airDrag;
        enemy.vy -= 28.0 * airDt;
        enemy.y += enemy.vy * airDt;
      }

      if (enemy.y <= enemyGroundY) {
        enemy.y = enemyGroundY;
        if (enemy.vy < -6.0 && player.skillPhase !== 'plunge') {
          // Crisp small ground bounce on hard slam / diagonal send
          enemy.vy = -enemy.vy * 0.28;
          enemy.vx *= 0.65;
          enemy.vz *= 0.65;
        } else {
          enemy.vy = 0;
          if (player.skillPhase !== 'plunge') {
            enemy.phase = 'stagger';
            enemy.phaseDuration = 0.38;
            enemy.phaseTimer = 0.38;
          }
        }
      }
    } else if (enemy.phase === 'stagger') {
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);
      const damp = Math.max(0, 1 - 10 * worldDt);
      enemy.vx *= damp;
      enemy.vz *= damp;

      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'chase';
        enemy.attackCooldown = Math.max(enemy.attackCooldown, 0.35);
      }
    } else if (enemy.phase === 'dying') {
      const dyingDt = Math.max(worldDt, dt * 0.62);
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - dyingDt);
      const skidDamp = Math.max(0, 1 - 3.6 * dyingDt);
      enemy.vx *= skidDamp;
      enemy.vz *= skidDamp;
      enemy.x += enemy.vx * dyingDt;
      enemy.z += enemy.vz * dyingDt;

      if (enemy.y > enemyGroundY || enemy.vy !== 0) {
        enemy.vy -= 28.0 * dyingDt;
        enemy.y += enemy.vy * dyingDt;
        if (enemy.y <= enemyGroundY) {
          enemy.y = enemyGroundY;
          enemy.vy = enemy.vy < -4.0 ? -enemy.vy * 0.35 : 0;
        }
      }

      if (enemy.phaseTimer <= 0) {
        enemy.phase = 'respawn';
        enemy.phaseDuration = RESPAWN_DURATION;
        enemy.phaseTimer = RESPAWN_DURATION;
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.vz = 0;
        enemy.y = enemyGroundY;
        feedback.deathBurstSeq += 1;
      }
    } else if (enemy.phase === 'respawn') {
      const respawnDt = Math.max(worldDt, dt * 0.65);
      enemy.phaseTimer = Math.max(0, enemy.phaseTimer - respawnDt);
      enemy.vx = 0;
      enemy.vy = 0;
      enemy.vz = 0;

      if (enemy.phaseTimer <= 0) {
        // Respawn cleanly ~6 units away from player inside player's current walkable zone
        const halfCube = enemy.cubeSize * 0.5;
        const candX1 = player.x + Math.sin(player.yaw) * 6.0;
        const candZ1 = player.z + Math.cos(player.yaw) * 6.0;
        resolveMapPosition(player.x, player.z, candX1, candZ1, halfCube, enemyMapOut);
        if (Math.hypot(enemyMapOut.x - player.x, enemyMapOut.z - player.z) < 2.8) {
          const candX2 = player.x - Math.sin(player.yaw) * 6.0;
          const candZ2 = player.z - Math.cos(player.yaw) * 6.0;
          resolveMapPosition(player.x, player.z, candX2, candZ2, halfCube, enemyMapOut);
        }

        const spawnX = enemyMapOut.x;
        const spawnY = enemyMapOut.floorY;
        const spawnZ = enemyMapOut.z;
        enemyGroundY = spawnY;
        enemy.x = spawnX;
        enemy.y = spawnY;
        enemy.z = spawnZ;
        enemy.prevX = spawnX;
        enemy.prevY = spawnY;
        enemy.prevZ = spawnZ;
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.vz = 0;
        enemy.yaw = Math.atan2(player.x - spawnX, player.z - spawnZ);
        enemy.prevYaw = enemy.yaw;
        enemy.hp = enemy.maxHp;
        enemy.phase = 'chase';
        enemy.phaseTimer = 0;
        enemy.phaseDuration = 0;
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;
        enemy.microDelayTimer = 0;
        enemy.airSuspendTimer = 0;
        enemy.hitFlashTimer = 0;
        enemy.attackCooldown = 0.85;
        consecutiveStaggers = 0;
        poiseAttackTimer = 2.6;
        armoredWindupActive = false;
        resetTacticalState();
      }
    }

    // Integrate enemy XZ position by worldDt (dying integrates with dyingDt above)
    if (enemy.phase !== 'dying' && enemy.phase !== 'respawn') {
      enemy.x += enemy.vx * worldDt;
      enemy.z += enemy.vz * worldDt;
    }
  }

  // Soft cube-to-cube separation when not dashing through & enemy alive (only when similar height)
  if (
    enemy.phase !== 'respawn' &&
    enemy.phase !== 'dying' &&
    player.dashTimer <= 0 &&
    Math.abs(player.y - enemy.y) < 1.15
  ) {
    const sx = enemy.x - player.x;
    const sz = enemy.z - player.z;
    const sDist = Math.hypot(sx, sz);
    const minSep = (player.cubeSize + enemy.cubeSize) * 0.56;
    if (sDist > 0.0001 && sDist < minSep) {
      const push = (minSep - sDist) * 0.5;
      const nx = sx / sDist;
      const nz = sz / sDist;
      enemy.x += nx * push;
      enemy.z += nz * push;
      player.x -= nx * push;
      player.z -= nz * push;
    }
  }

  // --- 6. Resolve enemy XZ against 7-zone multi-elevation map (bounce lightly while dying!) ---
  if (enemy.phase !== 'respawn') {
    const halfCube = enemy.cubeSize * 0.5;
    const isDying = enemy.phase === 'dying';
    resolveMapPosition(
      enemy.prevX,
      enemy.prevZ,
      enemy.x,
      enemy.z,
      halfCube,
      enemyMapOut,
    );
    enemy.x = enemyMapOut.x;
    enemy.z = enemyMapOut.z;
    enemyGroundY = enemyMapOut.floorY;

    if (enemyMapOut.clampedX) {
      enemy.vx = isDying ? -enemy.vx * 0.55 : 0;
    }
    if (enemyMapOut.clampedZ) {
      enemy.vz = isDying ? -enemy.vz * 0.55 : 0;
    }

    // Smooth elevation & ramp grounding when not airborne/dying
    if (enemy.phase !== 'airborne' && enemy.phase !== 'dying') {
      if (enemy.y <= enemyGroundY + 0.45 && enemy.vy <= 0) {
        enemy.y = enemyGroundY;
        enemy.vy = 0;
      } else {
        enemy.vy -= 28.0 * worldDt;
        enemy.y += enemy.vy * worldDt;
        if (enemy.y <= enemyGroundY) {
          enemy.y = enemyGroundY;
          enemy.vy = 0;
        }
      }
    } else if (enemy.y < enemyGroundY) {
      enemy.y = enemyGroundY;
      if (enemy.vy < 0) enemy.vy = 0;
    }
  }
}

/**
 * Builds a tapered curved 3D enemy attack slash crescent around local +Z.
 */
function createEnemyAttackArcGeometry(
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
    const thickness = (outerRadius - innerRadius) * (0.1 + 0.9 * widthProfile);
    const rOut = outerRadius;
    const rIn = outerRadius - thickness;

    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const vIn = i * 2;
    const vOut = vIn + 1;

    positions[vIn * 3] = sinA * rIn;
    positions[vIn * 3 + 1] = 0;
    positions[vIn * 3 + 2] = cosA * rIn;

    positions[vOut * 3] = sinA * rOut;
    positions[vOut * 3 + 1] = 0;
    positions[vOut * 3 + 2] = cosA * rOut;

    // Prismatic crimson-magenta -> white-gold leading edge
    const fade = Math.pow(t, 0.6);
    const hot = Math.pow(t, 2.5);
    const r = Math.min(1, (1.0) * fade);
    const g = Math.min(1, (0.16 * (1 - t) + 0.45 * t + 0.55 * hot) * fade);
    const b = Math.min(1, (0.72 * (1 - t) + 0.3 * t + 0.5 * hot) * fade);

    colors[vIn * 3] = r * 0.25;
    colors[vIn * 3 + 1] = g * 0.25;
    colors[vIn * 3 + 2] = b * 0.25;

    colors[vOut * 3] = r;
    colors[vOut * 3 + 1] = g;
    colors[vOut * 3 + 2] = b;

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
 * Creates a sharp 4-point diamond blade geometry for the cross-star telegraph flash.
 */
function createStarBladeGeometry(length: number, width: number): THREE.BufferGeometry {
  const hl = length * 0.5;
  const hw = width * 0.5;
  const positions = new Float32Array([
    0, hl, 0,
    hw, 0, 0,
    0, -hl, 0,
    -hw, 0, 0,
  ]);
  const indices = [0, 1, 2, 0, 2, 3];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a one-time radial glow disc texture for the enemy floor contact shadow/glow.
 */
function createEnemyGlowDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 4, c, c, c);
    grad.addColorStop(0, 'rgba(217, 70, 239, 0.45)');
    grad.addColorStop(0.48, 'rgba(124, 58, 237, 0.18)');
    grad.addColorStop(1, 'rgba(90, 20, 160, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates all reusable 3D visuals for the iridescent rainbow crystal cube enemy,
 * telegraph cross-star flash, enemy attack arc, minimal 3D HP strip, and time-freeze pulse ring.
 * Strictly zero per-frame allocations!
 */
export function createEnemyVisuals(cubeSize: number): EnemyVisuals3D {
  const root = new THREE.Group();
  root.name = 'Enemy3DRoot';

  const halfCube = cubeSize * 0.5;

  // --- 1. Dark Void Obsidian Cube Base (NO eyes, NO face, NO limbs!) ---
  const cubeGeo = new THREE.BoxGeometry(cubeSize, cubeSize, cubeSize);
  const cubeMat = new THREE.MeshStandardMaterial({
    color: 0x12091f,
    emissive: 0x1a092e,
    emissiveIntensity: 0.72,
    metalness: 0.78,
    roughness: 0.24,
  });
  const cubeMesh = new THREE.Mesh(cubeGeo, cubeMat);
  cubeMesh.position.y = halfCube;
  root.add(cubeMesh);

  // Dark-violet wireframe edge trim
  const edgesGeo = new THREE.EdgesGeometry(cubeGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: 0x8b5cf6 });
  const edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
  edgeLines.scale.setScalar(1.005);
  cubeMesh.add(edgeLines);

  // Ground contact violet/magenta glow disc
  const glowDiscTex = createEnemyGlowDiscTexture();
  const glowDiscGeo = new THREE.PlaneGeometry(cubeSize * 2.6, cubeSize * 2.6);
  const glowDiscMat = new THREE.MeshBasicMaterial({
    map: glowDiscTex,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowDisc = new THREE.Mesh(glowDiscGeo, glowDiscMat);
  glowDisc.rotation.x = -Math.PI * 0.5;
  glowDisc.position.y = 0.016;
  root.add(glowDisc);

  // --- 2. 12 Angular Iridescent Rainbow Crystal Shards ---
  const shardGeo = new THREE.OctahedronGeometry(1, 0);
  const shardMaterials: THREE.MeshStandardMaterial[] = [];

  for (let i = 0; i < CRYSTAL_SHARDS.length; i++) {
    const spec = CRYSTAL_SHARDS[i];
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.35,
      metalness: 0.52,
      roughness: 0.14,
      flatShading: true,
    });
    shardMaterials.push(mat);

    const shard = new THREE.Mesh(shardGeo, mat);
    shard.position.set(spec.px * cubeSize, spec.py * cubeSize, spec.pz * cubeSize);
    shard.rotation.set(spec.rx, spec.ry, spec.rz);
    shard.scale.set(spec.sx * cubeSize, spec.sy * cubeSize, spec.sz * cubeSize);
    cubeMesh.add(shard);
  }

  // --- 3. Telegraph Cross-Star Flash (+ + diagonal x + halo ring + core) ---
  const telegraphGroup = new THREE.Group();
  telegraphGroup.visible = false;
  root.add(telegraphGroup);

  const mainBladeGeo = createStarBladeGeometry(cubeSize * 3.1, cubeSize * 0.24);
  const diagBladeGeo = createStarBladeGeometry(cubeSize * 1.9, cubeSize * 0.15);
  const coreStarGeo = new THREE.OctahedronGeometry(cubeSize * 0.24, 0);
  const starRingGeo = new THREE.RingGeometry(cubeSize * 0.72, cubeSize * 0.84, 32);

  const starMainMat = new THREE.MeshBasicMaterial({
    color: 0xfff4c2,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const starAccentMat = new THREE.MeshBasicMaterial({
    color: 0xff2a85,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const starRingMat = new THREE.MeshBasicMaterial({
    color: 0xffc83d,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Tilt star plane gently toward the angled 3D action camera
  const starFace = new THREE.Group();
  starFace.rotation.x = -0.58;
  telegraphGroup.add(starFace);

  const vBlade = new THREE.Mesh(mainBladeGeo, starMainMat);
  starFace.add(vBlade);

  const hBlade = new THREE.Mesh(mainBladeGeo, starMainMat);
  hBlade.rotation.z = Math.PI * 0.5;
  starFace.add(hBlade);

  const dBlade1 = new THREE.Mesh(diagBladeGeo, starAccentMat);
  dBlade1.rotation.z = Math.PI * 0.25;
  starFace.add(dBlade1);

  const dBlade2 = new THREE.Mesh(diagBladeGeo, starAccentMat);
  dBlade2.rotation.z = -Math.PI * 0.25;
  starFace.add(dBlade2);

  const starRing = new THREE.Mesh(starRingGeo, starRingMat);
  starFace.add(starRing);

  const starCore = new THREE.Mesh(coreStarGeo, starMainMat);
  starFace.add(starCore);

  // --- 4. Enemy Attack Arc Mesh ---
  const attackArcGroup = new THREE.Group();
  attackArcGroup.visible = false;
  root.add(attackArcGroup);

  const enemyArcGeo = createEnemyAttackArcGeometry(
    cubeSize * 0.78,
    cubeSize * 1.95,
    Math.PI * 0.86,
    24,
  );
  const enemyArcMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const enemyArcMesh = new THREE.Mesh(enemyArcGeo, enemyArcMat);
  attackArcGroup.add(enemyArcMesh);

  // --- 5. Minimal Diegetic 3D HP Strip Floating Above Enemy ---
  const hpGroup = new THREE.Group();
  hpGroup.rotation.x = -0.62;
  root.add(hpGroup);

  const hpBarWidth = cubeSize * 1.25;
  const hpBarHeight = 0.095;
  const hpBgGeo = new THREE.PlaneGeometry(hpBarWidth + 0.06, hpBarHeight + 0.05);
  const hpBgMat = new THREE.MeshBasicMaterial({
    color: 0x090b18,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hpBgMesh = new THREE.Mesh(hpBgGeo, hpBgMat);
  hpGroup.add(hpBgMesh);

  const hpFillGeo = new THREE.PlaneGeometry(hpBarWidth, hpBarHeight);
  // Shift geometry so X=0 is the left edge (scaling X shrinks cleanly right-to-left)
  hpFillGeo.translate(hpBarWidth * 0.5, 0, 0);
  const hpFillMat = new THREE.MeshBasicMaterial({
    color: 0xf43f8e,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hpFillMesh = new THREE.Mesh(hpFillGeo, hpFillMat);
  hpFillMesh.position.set(-hpBarWidth * 0.5, 0, 0.006);
  hpGroup.add(hpFillMesh);

  // --- 6. Time-Freeze Pulse Ring (triggered on Perfect Dodge) ---
  const pulseRingGeo = new THREE.RingGeometry(0.68, 1.0, 48);
  const pulseRingMat = new THREE.MeshBasicMaterial({
    color: 0x67f8ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pulseRing = new THREE.Mesh(pulseRingGeo, pulseRingMat);
  pulseRing.rotation.x = -Math.PI * 0.5;
  pulseRing.position.y = 0.045;
  pulseRing.visible = false;
  root.add(pulseRing);

  const innerPulseGeo = new THREE.RingGeometry(0.86, 0.94, 48);
  const innerPulseMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerPulseMesh = new THREE.Mesh(innerPulseGeo, innerPulseMat);
  pulseRing.add(innerPulseMesh);

  // --- 7. Pre-allocated Data-Shard Explosion Pool (28 geometric 3D shards + detonation flash) ---
  const shardBurstGroup = new THREE.Group();
  shardBurstGroup.visible = false;
  root.add(shardBurstGroup);

  const dataSquareGeo = new THREE.PlaneGeometry(0.32, 0.32);
  const dataBarGeo = new THREE.BoxGeometry(0.46, 0.075, 0.075);
  const dataCubeGeo = new THREE.BoxGeometry(0.21, 0.21, 0.21);

  const burstRingGeo = new THREE.RingGeometry(0.45, 0.92, 40);
  const burstRingMat = new THREE.MeshBasicMaterial({
    color: 0xff4df2,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const burstRingMesh = new THREE.Mesh(burstRingGeo, burstRingMat);
  burstRingMesh.rotation.x = -Math.PI * 0.5;
  burstRingMesh.position.y = 0.06;
  shardBurstGroup.add(burstRingMesh);

  const burstCoreGeo = new THREE.OctahedronGeometry(0.7, 0);
  const burstCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const burstCoreMesh = new THREE.Mesh(burstCoreGeo, burstCoreMat);
  burstCoreMesh.position.y = halfCube;
  shardBurstGroup.add(burstCoreMesh);

  interface DataShardParticle {
    readonly mesh: THREE.Mesh;
    readonly mat: THREE.MeshBasicMaterial;
    readonly vx: number;
    readonly vy: number;
    readonly vz: number;
    readonly rx0: number;
    readonly ry0: number;
    readonly rz0: number;
    readonly rxRate: number;
    readonly ryRate: number;
    readonly rzRate: number;
    readonly baseScale: number;
    readonly life: number;
  }

  const shardHexPalette: readonly number[] = [
    0x22f3ff, // electric cyan
    0xff1fd4, // hot magenta
    0xffffff, // blinding white
    0xffe600, // neon yellow
    0xa855f7, // hyper violet
    0x38ff9c, // neon mint
  ];

  const dataShards: DataShardParticle[] = [];
  for (let i = 0; i < DATA_SHARD_COUNT; i++) {
    const geomKind = i % 3;
    const geom = geomKind === 0 ? dataSquareGeo : geomKind === 1 ? dataBarGeo : dataCubeGeo;
    const mat = new THREE.MeshBasicMaterial({
      color: shardHexPalette[i % shardHexPalette.length],
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    shardBurstGroup.add(mesh);

    // Deterministic spherical/radial scatter with energetic upward pop
    const angle = (i / DATA_SHARD_COUNT) * Math.PI * 2 + (i % 5) * 0.27;
    const horizSpeed = 3.2 + ((i * 37) % 100) * 0.068;
    const upSpeed = 4.6 + ((i * 53) % 100) * 0.064;
    dataShards.push({
      mesh,
      mat,
      vx: Math.cos(angle) * horizSpeed,
      vy: upSpeed,
      vz: Math.sin(angle) * horizSpeed,
      rx0: (i * 1.1) % (Math.PI * 2),
      ry0: (i * 1.7) % (Math.PI * 2),
      rz0: (i * 2.3) % (Math.PI * 2),
      rxRate: (i % 2 === 0 ? 1 : -1) * (8 + (i % 7) * 2.1),
      ryRate: (i % 3 === 0 ? 1 : -1) * (7 + (i % 5) * 2.4),
      rzRate: (i % 2 === 1 ? 1 : -1) * (9 + (i % 6) * 1.9),
      baseScale: 0.72 + ((i * 29) % 100) * 0.008,
      life: 0.74 + ((i * 41) % 100) * 0.0048,
    });
  }

  // --- 8. Pre-allocated 3D Neon Impact Sparks (18 needle shards) & Slash Cut Flash ---
  const impactSparksGroup = new THREE.Group();
  root.add(impactSparksGroup);

  // Elongated diamond/needle geometry aligned along local +Z
  const sparkNeedleGeo = new THREE.OctahedronGeometry(1, 0);
  sparkNeedleGeo.scale(0.045, 0.045, 0.34);

  interface ImpactSparkSlot {
    readonly mesh: THREE.Mesh;
    readonly mat: THREE.MeshBasicMaterial;
    active: boolean;
    age: number;
    life: number;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    lenScale: number;
    widthScale: number;
  }

  const impactSparks: ImpactSparkSlot[] = [];
  for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38f8ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sparkNeedleGeo, mat);
    mesh.visible = false;
    impactSparksGroup.add(mesh);
    impactSparks.push({
      mesh,
      mat,
      active: false,
      age: 0,
      life: 0.25,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      lenScale: 1,
      widthScale: 1,
    });
  }

  // Sharp glowing Slash Cut Flash cross-cut plane at contact point
  const cutFlashGroup = new THREE.Group();
  cutFlashGroup.visible = false;
  root.add(cutFlashGroup);

  const cutFlashFace = new THREE.Group();
  cutFlashFace.rotation.x = -0.52;
  cutFlashGroup.add(cutFlashFace);

  const cutPrimaryGeo = createStarBladeGeometry(2.65, 0.26);
  const cutSecondaryGeo = createStarBladeGeometry(1.25, 0.16);
  const cutCoreGeo = new THREE.OctahedronGeometry(0.26, 0);

  const cutPrimaryMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cutAccentMat = new THREE.MeshBasicMaterial({
    color: 0x22f3ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const cutPrimaryMesh = new THREE.Mesh(cutPrimaryGeo, cutPrimaryMat);
  cutFlashFace.add(cutPrimaryMesh);

  const cutSecondaryMesh = new THREE.Mesh(cutSecondaryGeo, cutAccentMat);
  cutSecondaryMesh.rotation.z = Math.PI * 0.5;
  cutFlashFace.add(cutSecondaryMesh);

  const cutCoreMesh = new THREE.Mesh(cutCoreGeo, cutPrimaryMat);
  cutFlashFace.add(cutCoreMesh);

  // Pre-allocated 3D Neon Impact Shock Ring (snaps outward rapidly on every hit!)
  const impactRingGeo = new THREE.RingGeometry(0.45, 0.72, 32);
  const impactRingMat = new THREE.MeshBasicMaterial({
    color: 0x22f3ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const impactRingMesh = new THREE.Mesh(impactRingGeo, impactRingMat);
  impactRingMesh.rotation.x = -0.52;
  impactRingMesh.visible = false;
  root.add(impactRingMesh);

  // Pre-allocated color palettes per HitWeight (1..5) — ZERO per-frame allocations
  const sparkColorCyan = new THREE.Color(0x22f3ff);
  const sparkColorWhite = new THREE.Color(0xffffff);
  const sparkColorSky = new THREE.Color(0x38bdf8);
  const sparkColorMagenta = new THREE.Color(0xff2ef5);
  const sparkColorGold = new THREE.Color(0xffd23f);
  const sparkColorGoldWhite = new THREE.Color(0xfff5b8);

  let lastSparkHitSeq = 0;
  let cutFlashTimer = 0;
  let cutFlashDuration = 0.14;
  let cutFlashBaseScale = 1.0;
  let cutFlashAngle = 0.45;
  let impactRingTimer = 0;
  const impactRingDuration = 0.16;
  let impactRingBaseScale = 1.0;
  let sparkFloorY = 0;
  let lastRenderTimeSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;

  let wasRespawning = false;
  let burstOriginX = 0;
  let burstOriginY = 0;
  let burstOriginZ = 0;

  // Pre-allocated colors & high-voltage glitch strobe palette (zero per-frame allocations)
  const baseBodyColor = new THREE.Color(0x12091f);
  const baseBodyEmissive = new THREE.Color(0x1a092e);
  const hitBodyEmissive = new THREE.Color(0xffeff8);
  const baseEdgeColor = new THREE.Color(0x8b5cf6);
  const armoredEdgeColor = new THREE.Color(0xffc83d);
  const hitEdgeColor = new THREE.Color(0xffffff);
  const strobePalette: readonly THREE.Color[] = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xff00b8),
    new THREE.Color(0x00f6ff),
    new THREE.Color(0xfff000),
    new THREE.Color(0x9d00ff),
    new THREE.Color(0xff1a4b),
  ];

  function triggerImpactBurst(fb: HitFeedbackState, hitHeightY: number): void {
    const w = fb.hitWeight;
    const baseYaw = Math.atan2(fb.hitDirX, fb.hitDirZ);
    const sparkCount = w === 1 ? 9 : w === 2 ? 13 : IMPACT_SPARK_COUNT;
    const spreadRad =
      w === 1 ? 0.78 : w === 2 ? 1.02 : w === 3 ? 1.38 : w === 4 ? 1.3 : 1.85;
    const minSpeed = w === 1 ? 5.6 : w === 2 ? 7.4 : w === 3 ? 9.8 : w === 4 ? 9.2 : 11.2;
    const speedSpan = w === 1 ? 4.8 : w === 2 ? 6.6 : w === 3 ? 9.4 : w === 4 ? 8.8 : 11.2;
    const lenBase = w === 1 ? 0.85 : w === 2 ? 1.08 : w === 3 ? 1.48 : w === 4 ? 1.38 : 1.65;
    const widthBase = w === 1 ? 0.85 : w === 2 ? 1.0 : w === 3 ? 1.32 : w === 4 ? 1.25 : 1.45;
    const lifeBase = w === 1 ? 0.17 : w === 2 ? 0.21 : w === 3 ? 0.28 : w === 4 ? 0.26 : 0.34;

    const seed = fb.hitSeq * 73;

    for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
      const slot = impactSparks[i];
      if (i >= sparkCount) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      const frac = sparkCount > 1 ? i / (sparkCount - 1) - 0.5 : 0;
      const jitter = (((i * 37 + seed) % 100) * 0.01 - 0.5) * 0.34;
      const yaw = baseYaw + frac * spreadRad * 2 + jitter;
      const speedNorm = ((i * 53 + seed) % 100) * 0.01;
      const speed = minSpeed + speedSpan * speedNorm;
      const upSpeed = 1.8 + (((i * 29 + seed) % 100) * 0.01) * (w >= 3 ? 6.4 : 4.2);

      slot.active = true;
      slot.age = 0;
      slot.life = lifeBase + (((i * 41 + seed) % 100) * 0.01) * 0.11;
      slot.x = fb.hitX;
      slot.y = 0.65 + hitHeightY + (((i * 19 + seed) % 100) * 0.01 - 0.5) * 0.22;
      slot.z = fb.hitZ;
      slot.vx = Math.sin(yaw) * speed;
      slot.vy = upSpeed;
      slot.vz = Math.cos(yaw) * speed;
      slot.lenScale = lenBase * (0.72 + speedNorm * 0.65);
      slot.widthScale = widthBase * (0.75 + (((i * 13 + seed) % 100) * 0.01) * 0.45);

      // Color-coded sparks by HitWeight
      if (w === 1) {
        slot.mat.color.copy(i % 3 === 0 ? sparkColorWhite : sparkColorCyan);
      } else if (w === 2) {
        slot.mat.color.copy(
          i % 3 === 0 ? sparkColorWhite : i % 2 === 0 ? sparkColorSky : sparkColorCyan,
        );
      } else if (w === 3) {
        slot.mat.color.copy(
          i % 3 === 0 ? sparkColorWhite : i % 2 === 0 ? sparkColorMagenta : sparkColorSky,
        );
      } else if (w === 4) {
        slot.mat.color.copy(
          i % 3 === 0 ? sparkColorWhite : i % 2 === 0 ? sparkColorGold : sparkColorGoldWhite,
        );
      } else {
        slot.mat.color.copy(
          i % 3 === 0 ? sparkColorWhite : i % 2 === 0 ? sparkColorMagenta : sparkColorCyan,
        );
      }
      slot.mat.opacity = 1;
      slot.mesh.visible = true;
    }

    // Trigger Slash Cut Flash & 3D Neon Impact Shock Ring at contact point (including mid-air height!)
    const hitFloor = sampleFloorY(fb.hitX, fb.hitZ);
    sparkFloorY = hitFloor > -1.5 ? hitFloor : 0;

    cutFlashDuration = w >= 3 ? 0.17 : 0.14;
    cutFlashTimer = cutFlashDuration;
    cutFlashBaseScale =
      w === 1 ? 1.04 : w === 2 ? 1.28 : w === 3 ? 1.75 : w === 4 ? 1.65 : 2.08;
    cutFlashAngle = (fb.hitSeq & 1) === 1 ? 0.48 : -0.52;
    cutFlashGroup.position.set(fb.hitX, 0.65 + hitHeightY, fb.hitZ);
    cutFlashGroup.visible = true;

    impactRingTimer = impactRingDuration;
    impactRingBaseScale =
      w === 1 ? 1.0 : w === 2 ? 1.3 : w === 3 ? 1.85 : w === 4 ? 1.75 : 2.25;
    impactRingMesh.position.set(fb.hitX, 0.65 + hitHeightY, fb.hitZ);
    impactRingMesh.visible = true;

    if (w === 4) {
      cutPrimaryMat.color.copy(sparkColorGoldWhite);
      cutAccentMat.color.copy(sparkColorGold);
      impactRingMat.color.copy(sparkColorGold);
    } else if (w === 5) {
      cutPrimaryMat.color.copy(sparkColorWhite);
      cutAccentMat.color.copy(sparkColorMagenta);
      impactRingMat.color.copy(sparkColorMagenta);
    } else if (w === 3) {
      cutPrimaryMat.color.copy(sparkColorWhite);
      cutAccentMat.color.copy(sparkColorMagenta);
      impactRingMat.color.copy(sparkColorMagenta);
    } else if (w === 2) {
      cutPrimaryMat.color.copy(sparkColorWhite);
      cutAccentMat.color.copy(sparkColorSky);
      impactRingMat.color.copy(sparkColorSky);
    } else {
      cutPrimaryMat.color.copy(sparkColorWhite);
      cutAccentMat.color.copy(sparkColorCyan);
      impactRingMat.color.copy(sparkColorCyan);
    }
  }

  function updateVisuals(
    enemy: Enemy3DState,
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
  ): void {
    // Real-time VFX delta so sparks & cut-flash burst vividly even during hitstop!
    const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : lastRenderTimeSec;
    const vfxDt = Math.min(0.05, Math.max(0, nowSec - lastRenderTimeSec));
    lastRenderTimeSec = nowSec;

    const ix = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
    const iy = enemy.prevY + (enemy.y - enemy.prevY) * alpha;
    const iz = enemy.prevZ + (enemy.z - enemy.prevZ) * alpha;
    const iYaw = enemy.prevYaw + wrapAngle(enemy.yaw - enemy.prevYaw) * alpha;

    // Trigger new Impact Sparks + Slash Cut Flash on hitSeq increment
    if (feedback && feedback.hitSeq !== lastSparkHitSeq) {
      lastSparkHitSeq = feedback.hitSeq;
      triggerImpactBurst(feedback, iy);
    }

    // Advance 3D Neon Impact Sparks in real-time
    for (let i = 0; i < IMPACT_SPARK_COUNT; i++) {
      const s = impactSparks[i];
      if (!s.active) continue;
      s.age += vfxDt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }

      const drag = Math.max(0, 1 - 3.2 * vfxDt);
      s.vx *= drag;
      s.vz *= drag;
      s.vy -= 18.0 * vfxDt;
      s.x += s.vx * vfxDt;
      s.y += s.vy * vfxDt;
      s.z += s.vz * vfxDt;
      if (s.y < sparkFloorY + 0.04) {
        s.y = sparkFloorY + 0.04;
        if (s.vy < 0) s.vy = -s.vy * 0.42;
      }

      const lifeNorm = s.age / s.life;
      const horizSpeed = Math.hypot(s.vx, s.vz);
      const yaw = Math.atan2(s.vx, s.vz);
      const pitch = -Math.atan2(s.vy, Math.max(0.001, horizSpeed));

      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.rotation.set(pitch, yaw, 0, 'YXZ');
      const taper = 1 - lifeNorm * 0.72;
      s.mesh.scale.set(
        s.widthScale * taper,
        s.widthScale * taper,
        s.lenScale * (0.45 + 0.85 * (1 - lifeNorm)),
      );
      s.mat.opacity = Math.pow(Math.max(0, 1 - lifeNorm), 1.35);
    }

    // Advance Slash Cut Flash in real-time (blazing during hitstop, snaps thin & fades cleanly)
    if (cutFlashTimer > 0) {
      cutFlashTimer = Math.max(0, cutFlashTimer - vfxDt);
      const t = 1 - cutFlashTimer / cutFlashDuration;
      const pop = t < 0.22 ? 0.55 + (t / 0.22) * 0.65 : 1.2 - (t - 0.22) * 0.22;
      const pinch = t < 0.25 ? 1.0 : Math.max(0.05, 1 - (t - 0.25) / 0.75);
      const fade = Math.pow(Math.max(0, 1 - t), 1.45);

      cutFlashGroup.visible = cutFlashTimer > 0;
      cutFlashFace.rotation.z = cutFlashAngle + t * 0.12;
      cutPrimaryMesh.scale.set(cutFlashBaseScale * pinch, cutFlashBaseScale * pop, 1);
      cutSecondaryMesh.scale.set(
        cutFlashBaseScale * pinch * 0.9,
        cutFlashBaseScale * pop * 0.9,
        1,
      );
      cutCoreMesh.scale.setScalar(cutFlashBaseScale * Math.max(0.05, 1 - t));
      cutPrimaryMat.opacity = 0.98 * fade;
      cutAccentMat.opacity = 0.9 * fade;
    } else {
      cutFlashGroup.visible = false;
    }

    // Advance 3D Neon Impact Shock Ring in real-time (0.16s rapid snap-out)
    if (impactRingTimer > 0) {
      impactRingTimer = Math.max(0, impactRingTimer - vfxDt);
      const rt = 1 - impactRingTimer / impactRingDuration;
      const rEase = 1 - Math.pow(1 - rt, 3);
      const rScale = (0.45 + rEase * 1.85) * impactRingBaseScale;
      impactRingMesh.visible = impactRingTimer > 0;
      impactRingMesh.scale.setScalar(rScale);
      impactRingMat.opacity = Math.pow(Math.max(0, 1 - rt), 1.4) * 0.94;
    } else {
      impactRingMesh.visible = false;
    }

    // --- Time-Freeze Pulse Ring (independent of enemy phase) ---
    if (time.pulseTimer > 0) {
      const pNorm = Math.min(1, Math.max(0, 1 - time.pulseTimer / PULSE_DURATION));
      const easeOut = 1 - Math.pow(1 - pNorm, 3);
      const pulseFloor = sampleFloorY(time.pulseX, time.pulseZ);
      pulseRing.visible = true;
      pulseRing.position.set(
        time.pulseX,
        (pulseFloor > -1.5 ? pulseFloor : 0) + 0.045,
        time.pulseZ,
      );
      const ringScale = 0.65 + easeOut * 11.8;
      pulseRing.scale.set(ringScale, ringScale, 1);
      const fade = Math.pow(1 - pNorm, 1.45);
      pulseRingMat.opacity = 0.88 * fade;
      innerPulseMat.opacity = 0.95 * fade;
    } else {
      pulseRing.visible = false;
    }

    // --- Respawn phase: Data-Shard Explosion! ---
    if (enemy.phase === 'respawn') {
      if (!wasRespawning) {
        wasRespawning = true;
        burstOriginX = enemy.x;
        const bFloor = sampleFloorY(enemy.x, enemy.z);
        burstOriginY = bFloor > -1.5 ? bFloor : 0;
        burstOriginZ = enemy.z;
      }

      cubeMesh.visible = false;
      glowDisc.visible = false;
      hpGroup.visible = false;
      telegraphGroup.visible = false;
      attackArcGroup.visible = false;

      const burstElapsed = Math.max(0, enemy.phaseDuration - enemy.phaseTimer);
      shardBurstGroup.visible = true;
      shardBurstGroup.position.set(burstOriginX, burstOriginY, burstOriginZ);

      // Initial detonation shockwave ring & bright core flash (0..0.32s)
      if (burstElapsed < 0.32) {
        const bt = burstElapsed / 0.32;
        const bEase = 1 - Math.pow(1 - bt, 3);
        burstRingMesh.visible = true;
        const rScale = 0.55 + bEase * 4.9;
        burstRingMesh.scale.set(rScale, rScale, 1);
        burstRingMat.opacity = (1 - bt) * 0.92;

        burstCoreMesh.visible = true;
        const cScale = 0.75 + bEase * 1.9;
        burstCoreMesh.scale.setScalar(cScale);
        burstCoreMesh.rotation.set(bt * 4, bt * 6, 0);
        burstCoreMat.opacity = Math.pow(1 - bt, 1.8) * 0.95;
      } else {
        burstRingMesh.visible = false;
        burstCoreMesh.visible = false;
      }

      // Analytic 3D data-shard trajectories with floor bounce, fast tumble & digital shrink/fade
      const gravity = 22.0;
      const startY = halfCube * 0.95;
      const floorY = 0.08;

      for (let i = 0; i < dataShards.length; i++) {
        const s = dataShards[i];
        if (burstElapsed >= s.life) {
          s.mesh.visible = false;
          continue;
        }
        s.mesh.visible = true;
        const t = burstElapsed;
        const lifeNorm = t / s.life;

        // Solve first floor bounce analytically
        const disc = s.vy * s.vy + 2 * gravity * (startY - floorY);
        const tHit = (s.vy + Math.sqrt(disc)) / gravity;

        let py: number;
        let px: number;
        let pz: number;
        if (t <= tHit) {
          py = startY + s.vy * t - 0.5 * gravity * t * t;
          px = s.vx * t;
          pz = s.vz * t;
        } else {
          const dtAfter = t - tHit;
          const vImpact = gravity * tHit - s.vy;
          const vBounce = vImpact * 0.48;
          py = Math.max(floorY, floorY + vBounce * dtAfter - 0.5 * gravity * dtAfter * dtAfter);
          px = s.vx * tHit + s.vx * 0.62 * dtAfter;
          pz = s.vz * tHit + s.vz * 0.62 * dtAfter;
        }

        s.mesh.position.set(px, py, pz);
        s.mesh.rotation.set(
          s.rx0 + s.rxRate * t,
          s.ry0 + s.ryRate * t,
          s.rz0 + s.rzRate * t,
        );

        const shrink = lifeNorm < 0.62 ? 1.0 : Math.max(0.01, 1 - (lifeNorm - 0.62) / 0.38);
        s.mesh.scale.setScalar(s.baseScale * shrink);
        s.mat.opacity = Math.pow(Math.max(0, 1 - lifeNorm), 1.35);
      }
      return;
    }

    wasRespawning = false;
    shardBurstGroup.visible = false;

    // --- Dying phase: Heavy Knockback Skid + Violent Color-Strobe Glitch Spasm ---
    if (enemy.phase === 'dying') {
      cubeMesh.visible = true;
      glowDisc.visible = true;
      hpGroup.visible = false;
      telegraphGroup.visible = false;
      attackArcGroup.visible = false;

      const dyingElapsed = Math.max(0, enemy.phaseDuration - enemy.phaseTimer);
      const dyingT =
        enemy.phaseDuration > 0 ? Math.min(1, dyingElapsed / enemy.phaseDuration) : 1;

      const amp = 0.08 + 0.24 * dyingT;
      const jx = (Math.sin(dyingElapsed * 173) + Math.cos(dyingElapsed * 293) * 0.6) * amp;
      const jy = Math.abs(Math.sin(dyingElapsed * 137)) * (0.14 + 0.24 * dyingT);
      const jz = (Math.cos(dyingElapsed * 197) + Math.sin(dyingElapsed * 251) * 0.6) * amp;

      cubeMesh.position.set(ix + jx, iy + halfCube + jy, iz + jz);
      cubeMesh.rotation.set(
        Math.sin(dyingElapsed * 95) * 0.38 * (0.35 + dyingT),
        iYaw + dyingElapsed * 9.5,
        Math.cos(dyingElapsed * 113) * 0.38 * (0.35 + dyingT),
      );
      cubeMesh.scale.set(
        1 + Math.sin(dyingElapsed * 160) * 0.38 * (0.3 + dyingT),
        1 + Math.cos(dyingElapsed * 190) * 0.42 * (0.3 + dyingT),
        1 + Math.sin(dyingElapsed * 145 + 1.4) * 0.38 * (0.3 + dyingT),
      );
      const dyingFloor = sampleFloorY(ix, iz);
      const dyingGround = dyingFloor > -1.5 ? dyingFloor : 0;
      const dyingAbove = Math.max(0, iy - dyingGround);
      glowDisc.position.set(ix, dyingGround + 0.02, iz);
      glowDisc.scale.setScalar(Math.max(0.45, 1 - dyingAbove * 0.14));
      glowDiscMat.opacity = Math.max(0.2, 0.75 - dyingAbove * 0.16);

      // Rapid hyper-vivid neon color strobe across body, edges, & all 12 crystal shards
      const strobeIdx = Math.floor(dyingElapsed * 42) % strobePalette.length;
      cubeMat.color.copy(strobePalette[(strobeIdx + 1) % strobePalette.length]);
      cubeMat.emissive.copy(strobePalette[strobeIdx]);
      cubeMat.emissiveIntensity = 2.6 + 2.0 * dyingT;
      edgesMat.color.copy(strobePalette[(strobeIdx + 2) % strobePalette.length]);

      for (let i = 0; i < shardMaterials.length; i++) {
        const mat = shardMaterials[i];
        const sColor = strobePalette[(strobeIdx + i) % strobePalette.length];
        mat.color.copy(sColor);
        mat.emissive.copy(sColor);
        mat.emissiveIntensity = 3.2;
      }
      return;
    }

    cubeMesh.visible = true;
    glowDisc.visible = true;
    hpGroup.visible = true;

    // Tactile micro-delay shudder + Hybrid A+B hitstop vibration & squash recoil
    let jitterX = 0;
    let jitterZ = 0;
    let squashAmp = 0;

    if (enemy.microDelayTimer > 0) {
      const jPhase = enemy.microDelayTimer * 180;
      jitterX += Math.sin(jPhase) * 0.065;
      jitterZ += Math.cos(jPhase * 1.3) * 0.065;
    }

    if (feedback && (feedback.hitstopTimer > 0 || enemy.hitFlashTimer > 0)) {
      const w = feedback.hitWeight;
      const weightAmp = w === 1 ? 0.68 : w === 2 ? 0.95 : w === 3 ? 1.55 : w === 4 ? 1.45 : 1.8;
      const inHitstop = feedback.hitstopTimer > 0;
      const decay = inHitstop
        ? 1.0
        : Math.min(1, enemy.hitFlashTimer / 0.14) * 0.65;

      // Rapid bold micro-vibration perpendicular to impact vector
      const perpX = -feedback.hitDirZ;
      const perpZ = feedback.hitDirX;
      const vibWave = Math.sin(nowSec * 165) * (inHitstop ? 0.15 : 0.085) * weightAmp * decay;
      jitterX += perpX * vibWave;
      jitterZ += perpZ * vibWave;

      // Bolder squash/stretch recoil amplitude along impact axis
      squashAmp = 0.18 * weightAmp * decay;
    }

    const curFloor = sampleFloorY(ix, iz);
    const curGround = curFloor > -1.5 ? curFloor : 0;
    const heightAboveGround = Math.max(0, iy - curGround);

    cubeMesh.position.set(ix + jitterX, iy + halfCube, iz + jitterZ);
    cubeMesh.rotation.set(0, iYaw, 0);
    glowDisc.position.set(ix, curGround + 0.02, iz);
    glowDisc.scale.setScalar(Math.max(0.45, 1 - heightAboveGround * 0.14));
    glowDiscMat.opacity = Math.max(0.2, 0.75 - heightAboveGround * 0.16);

    // Kinetic deformation by phase + hit squash/stretch recoil
    let sx = 1;
    let sy = 1;
    let sz = 1;
    if (enemy.phase === 'airborne') {
      cubeMesh.rotation.x = Math.max(-0.55, Math.min(0.55, -enemy.vy * 0.04));
      cubeMesh.rotation.z = Math.sin(enemy.worldClock * 11) * 0.22;
      sx = 0.94;
      sy = 1.08;
      sz = 0.94;
    } else if (enemy.phase === 'windup') {
      const p = enemy.telegraphFlashActive ? 0.5 + 0.5 * enemy.telegraphProgress : 0.35;
      sx = 1 + 0.08 * p;
      sy = 1 - 0.1 * p;
      sz = 1 + 0.08 * p;
    } else if (enemy.phase === 'attack') {
      sx = 0.88;
      sy = 0.92;
      sz = 1.24;
    } else if (enemy.phase === 'stagger') {
      const st = enemy.phaseDuration > 0 ? enemy.phaseTimer / enemy.phaseDuration : 0;
      sx = 1 + 0.08 * st;
      sy = 1 - 0.06 * st;
      sz = 1 - 0.08 * st;
      cubeMesh.rotation.z = Math.sin(st * Math.PI * 3) * 0.14 * st;
    }

    if (squashAmp > 0) {
      sx *= 1 + squashAmp * 0.85;
      sy *= 1 + squashAmp * 0.55;
      sz *= Math.max(0.62, 1 - squashAmp * 1.15);
    }
    cubeMesh.scale.set(sx, sy, sz);

    // --- Hit-flash & Iridescent Rainbow Shimmer (driven by enemy.worldClock!) ---
    const isHitFlashing = enemy.hitFlashTimer > 0;
    const hueBase = (enemy.worldClock * 0.38) % 1;

    if (isHitFlashing) {
      cubeMat.color.copy(baseBodyColor);
      cubeMat.emissive.copy(hitBodyEmissive);
      cubeMat.emissiveIntensity = 1.9;
      edgesMat.color.copy(hitEdgeColor);
    } else {
      cubeMat.color.copy(baseBodyColor);
      cubeMat.emissive.copy(baseBodyEmissive);
      cubeMat.emissiveIntensity = enemy.telegraphFlashActive || armoredWindupActive ? 1.15 : 0.72;
      edgesMat.color.copy(
        enemy.telegraphFlashActive || armoredWindupActive ? armoredEdgeColor : baseEdgeColor,
      );
    }

    for (let i = 0; i < shardMaterials.length; i++) {
      const mat = shardMaterials[i];
      if (isHitFlashing) {
        mat.color.setRGB(1, 1, 1);
        mat.emissive.setRGB(1, 0.92, 0.98);
        mat.emissiveIntensity = 2.4;
      } else {
        const hue = (hueBase + CRYSTAL_SHARDS[i].hueOffset) % 1;
        const emHue = (hue + 0.09) % 1;
        mat.color.setHSL(hue, 0.95, 0.58);
        mat.emissive.setHSL(emHue, 1.0, 0.52);
        mat.emissiveIntensity = enemy.telegraphFlashActive ? 1.85 : 1.35;
      }
    }

    // --- Telegraph Cross-Star Flash ---
    if (enemy.telegraphFlashActive) {
      const p = enemy.telegraphProgress;
      telegraphGroup.visible = true;
      telegraphGroup.position.set(ix, iy + cubeSize * 1.08, iz);

      // Sharp dramatic flash-in, tight intensify toward strike moment (p -> 1)
      const flareScale = p < 0.22 ? 0.35 + (p / 0.22) * 0.95 : 1.3 - (p - 0.22) * 0.35;
      const pulse = 1 + Math.sin(p * Math.PI * 3) * 0.12;
      starFace.scale.setScalar(flareScale * pulse);
      starFace.rotation.z = p * 0.65;

      // Ring contracts inward toward the strike moment for super intuitive dodge timing!
      const ringScale = 1.65 - p * 1.15;
      starRing.scale.setScalar(Math.max(0.3, ringScale));

      const flashAlpha = p < 0.12 ? p / 0.12 : 1.0;
      starMainMat.opacity = 0.96 * flashAlpha;
      starAccentMat.opacity = (0.75 + 0.25 * p) * flashAlpha;
      starRingMat.opacity = (0.55 + 0.45 * p) * flashAlpha;
    } else {
      telegraphGroup.visible = false;
    }

    // --- Enemy Attack Arc VFX ---
    if (enemy.phase === 'attack' && enemy.phaseDuration > 0) {
      const t = Math.min(1, Math.max(0, 1 - enemy.phaseTimer / enemy.phaseDuration));
      const inv = 1 - t;
      const easeOut = 1 - inv * inv * inv;

      attackArcGroup.visible = true;
      attackArcGroup.position.set(ix, iy + halfCube * 1.05, iz);
      attackArcGroup.rotation.set(0, iYaw + (-0.75 + easeOut * 1.5), 0.08);
      const arcScale = 0.8 + easeOut * 0.35;
      attackArcGroup.scale.set(arcScale, 1, arcScale);
      enemyArcMat.opacity = 0.95 * (1 - t * 0.8);
    } else {
      attackArcGroup.visible = false;
    }

    // --- Minimal Diegetic 3D HP Strip ---
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    hpGroup.position.set(ix, iy + cubeSize + 0.72, iz);
    hpFillMesh.scale.x = Math.max(0.001, hpRatio);
    hpFillMesh.visible = hpRatio > 0;
  }

  function dispose(): void {
    cubeGeo.dispose();
    cubeMat.dispose();
    edgesGeo.dispose();
    edgesMat.dispose();
    glowDiscGeo.dispose();
    glowDiscMat.dispose();
    glowDiscTex.dispose();
    shardGeo.dispose();
    for (let i = 0; i < shardMaterials.length; i++) {
      shardMaterials[i].dispose();
    }
    mainBladeGeo.dispose();
    diagBladeGeo.dispose();
    coreStarGeo.dispose();
    starRingGeo.dispose();
    starMainMat.dispose();
    starAccentMat.dispose();
    starRingMat.dispose();
    enemyArcGeo.dispose();
    enemyArcMat.dispose();
    hpBgGeo.dispose();
    hpBgMat.dispose();
    hpFillGeo.dispose();
    hpFillMat.dispose();
    pulseRingGeo.dispose();
    pulseRingMat.dispose();
    innerPulseGeo.dispose();
    innerPulseMat.dispose();
    dataSquareGeo.dispose();
    dataBarGeo.dispose();
    dataCubeGeo.dispose();
    burstRingGeo.dispose();
    burstRingMat.dispose();
    burstCoreGeo.dispose();
    burstCoreMat.dispose();
    for (let i = 0; i < dataShards.length; i++) {
      dataShards[i].mat.dispose();
    }
    sparkNeedleGeo.dispose();
    for (let i = 0; i < impactSparks.length; i++) {
      impactSparks[i].mat.dispose();
    }
    cutPrimaryGeo.dispose();
    cutSecondaryGeo.dispose();
    cutCoreGeo.dispose();
    cutPrimaryMat.dispose();
    cutAccentMat.dispose();
    impactRingGeo.dispose();
    impactRingMat.dispose();
  }

  return {
    root,
    cubeMesh,
    pulseRing,
    updateVisuals,
    dispose,
  };
}
