import * as THREE from 'three';
import type {
  ArenaBounds3D,
  DamagePopupEvent,
  DamagePopupKind,
  Enemy3DState,
  EnemyKind,
  HitFeedbackState,
  HitWeight,
  MapResolveOut,
  Player3DState,
  TimeDilationState,
} from '../types';
import { resolveMapPosition, sampleFloorY } from '../world/space';
import { findNextAliveChar } from './player';

/** Pre-allocated terrain resolution output (zero per-frame allocations). */
const enemyMapOut: MapResolveOut = {
  x: 0,
  z: 0,
  floorY: 0,
  groupId: 1,
  clampedX: false,
  clampedZ: false,
};

/** Default regular enemy cube edge length (world units). */
export const ENEMY_CUBE_SIZE = 1.15;

// Combat & AI tuning constants
const BLUE_COMBO_DAMAGE: readonly number[] = [12, 14, 18, 28];
const PURPLE_COMBO_DAMAGE: readonly number[] = [16, 18, 32];
const PLAYER_SLASH_KNOCKBACK = 10.5;
const PLAYER_SLASH_REACH = 2.75;

const ENEMY_CHASE_SPEED = 5.4;
const ENEMY_COMMIT_SPEED = 6.6;
const ENEMY_STRAFE_SPEED = 3.35;
const ENEMY_BACKSTEP_SPEED = 3.1;
const ENEMY_CHASE_ACCEL = 25.0;
const ENEMY_TURN_SPEED = 9.0;
const ENEMY_ATTACK_TRIGGER_DIST = 3.55;
const ENEMY_IDEAL_RANGE = 3.7;
const ENEMY_TOO_CLOSE_DIST = 2.05;
const ENEMY_FAR_DIST = 6.0;
const ENEMY_ACTIVE_DIST = 38.0;

const WINDUP_DURATION = 0.72;
const SHOOTER_WINDUP_DURATION = 0.85;
const BRUISER_WINDUP_DURATION = 0.84;
const STRIKER_WINDUP_DURATION = 0.58;
const TELEGRAPH_WINDOW = 0.4;
const ATTACK_DURATION = 0.22;
const ATTACK_LUNGE_SPEED = 15.0;
const ATTACK_HIT_DIST = 2.25;
const BRUISER_CHARGE_DURATION = 0.42;
const BRUISER_CHARGE_SPEED = 19.5;
const BRUISER_SLAM_DURATION = 0.28;
const BRUISER_SLAM_RADIUS = 3.8;
const STRIKER_FLURRY_DURATION = 0.19;
const STRIKER_FLURRY_SPEED = 18.5;
const BOLT_SPEED = 21.0;
const BOLT_MAX_LIFE = 2.2;
const MAX_BOLTS = 8;
const RECOVER_DURATION = 0.52;
const ATTACK_COOLDOWN = 0.56;

const STAGGER_DURATION = 0.34;
const ARMORED_MICRO_DELAY = 0.065;
const DYING_DURATION = 0.54;
const DEAD_BURST_DURATION = 1.25;

const DATA_SHARD_COUNT = 28;
const IMPACT_SPARK_COUNT = 18;

// Strict Perfect Dodge & Assist Parry shared timing window
const PERFECT_DODGE_RANGE = 3.25;
const ASSIST_PARRY_RANGE = 4.6;
const BOLT_PARRY_RANGE = 3.8;
const BOLT_DODGE_RANGE = 3.0;
const PERFECT_DODGE_MIN_TELEGRAPH = 0.65; // final ~0.14s of telegraph flash
const PERFECT_DODGE_FRESH_DASH_MIN = 0.085;
const PULSE_DURATION = 0.45;

export interface EnemyPoolVisuals3D {
  readonly root: THREE.Group;
  updateVisuals(
    enemies: readonly Enemy3DState[],
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
    cameraQuat?: THREE.Quaternion,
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

/** 10 angular iridescent crystal spikes embedded asymmetrically on the enemy cube. */
const CRYSTAL_SHARDS: readonly ShardSpec[] = [
  { px: 0.46, py: 0.42, pz: 0.36, rx: 0.42, ry: 0.3, rz: -0.58, sx: 0.16, sy: 0.56, sz: 0.16, hueOffset: 0.0 },
  { px: -0.44, py: 0.48, pz: -0.28, rx: -0.35, ry: 0.5, rz: 0.52, sx: 0.18, sy: 0.64, sz: 0.15, hueOffset: 0.1 },
  { px: 0.12, py: 0.55, pz: -0.42, rx: -0.55, ry: 0.15, rz: -0.18, sx: 0.17, sy: 0.62, sz: 0.17, hueOffset: 0.2 },
  { px: -0.24, py: 0.54, pz: 0.38, rx: 0.48, ry: -0.2, rz: 0.28, sx: 0.14, sy: 0.48, sz: 0.15, hueOffset: 0.3 },
  { px: 0.54, py: 0.08, pz: -0.22, rx: -0.18, ry: 0.4, rz: -1.22, sx: 0.15, sy: 0.52, sz: 0.14, hueOffset: 0.4 },
  { px: -0.54, py: 0.14, pz: 0.18, rx: 0.22, ry: -0.35, rz: 1.18, sx: 0.16, sy: 0.54, sz: 0.15, hueOffset: 0.5 },
  { px: 0.32, py: -0.14, pz: 0.5, rx: 1.12, ry: 0.25, rz: -0.36, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.6 },
  { px: -0.36, py: -0.12, pz: -0.48, rx: -1.16, ry: -0.2, rz: 0.4, sx: 0.15, sy: 0.48, sz: 0.15, hueOffset: 0.7 },
  { px: 0.05, py: 0.58, pz: 0.04, rx: 0.16, ry: 0.72, rz: -0.14, sx: 0.2, sy: 0.68, sz: 0.18, hueOffset: 0.8 },
  { px: -0.06, py: 0.18, pz: -0.54, rx: -1.24, ry: 0.12, rz: 0.1, sx: 0.16, sy: 0.5, sz: 0.15, hueOffset: 0.9 },
];

/** 6 waist-ring iridescent crystal shards for grounded Shooter prism. */
const SHOOTER_SHARDS: readonly ShardSpec[] = [
  { px: 0.56, py: 0.08, pz: 0.0, rx: 0.0, ry: 0.0, rz: -1.32, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.0 },
  { px: 0.28, py: 0.08, pz: 0.48, rx: 1.15, ry: 0.4, rz: -0.68, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.16 },
  { px: -0.28, py: 0.08, pz: 0.48, rx: 1.15, ry: -0.4, rz: 0.68, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.33 },
  { px: -0.56, py: 0.08, pz: 0.0, rx: 0.0, ry: 0.0, rz: 1.32, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.5 },
  { px: -0.28, py: 0.08, pz: -0.48, rx: -1.15, ry: 0.4, rz: 0.68, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.66 },
  { px: 0.28, py: 0.08, pz: -0.48, rx: -1.15, ry: -0.4, rz: -0.68, sx: 0.14, sy: 0.44, sz: 0.14, hueOffset: 0.83 },
];

/** 8 jagged shoulder & back-ridge crystal shards for armored Bruiser monolith. */
const BRUISER_SHARDS: readonly ShardSpec[] = [
  { px: 0.0, py: 0.74, pz: -0.18, rx: -0.35, ry: 0.0, rz: 0.0, sx: 0.24, sy: 0.72, sz: 0.22, hueOffset: 0.0 },
  { px: 0.42, py: 0.7, pz: -0.16, rx: -0.3, ry: 0.2, rz: -0.42, sx: 0.22, sy: 0.66, sz: 0.2, hueOffset: 0.12 },
  { px: -0.42, py: 0.7, pz: -0.16, rx: -0.3, ry: -0.2, rz: 0.42, sx: 0.22, sy: 0.66, sz: 0.2, hueOffset: 0.25 },
  { px: 0.64, py: 0.46, pz: 0.08, rx: 0.18, ry: 0.3, rz: -0.95, sx: 0.2, sy: 0.58, sz: 0.2, hueOffset: 0.38 },
  { px: -0.64, py: 0.46, pz: 0.08, rx: 0.18, ry: -0.3, rz: 0.95, sx: 0.2, sy: 0.58, sz: 0.2, hueOffset: 0.52 },
  { px: 0.24, py: 0.45, pz: -0.48, rx: -1.05, ry: 0.15, rz: -0.25, sx: 0.19, sy: 0.62, sz: 0.18, hueOffset: 0.65 },
  { px: -0.24, py: 0.45, pz: -0.48, rx: -1.05, ry: -0.15, rz: 0.25, sx: 0.19, sy: 0.62, sz: 0.18, hueOffset: 0.78 },
  { px: 0.0, py: 0.18, pz: -0.52, rx: -1.28, ry: 0.0, rz: 0.0, sx: 0.21, sy: 0.64, sz: 0.19, hueOffset: 0.9 },
];

/** 6 swept-back iridescent wing shards for fast Striker wedge. */
const STRIKER_SHARDS: readonly ShardSpec[] = [
  { px: 0.42, py: -0.05, pz: -0.22, rx: -0.85, ry: 0.25, rz: -0.82, sx: 0.13, sy: 0.66, sz: 0.12, hueOffset: 0.0 },
  { px: -0.42, py: -0.05, pz: -0.22, rx: -0.85, ry: -0.25, rz: 0.82, sx: 0.13, sy: 0.66, sz: 0.12, hueOffset: 0.18 },
  { px: 0.34, py: 0.18, pz: -0.28, rx: -0.95, ry: 0.18, rz: -0.62, sx: 0.12, sy: 0.54, sz: 0.11, hueOffset: 0.36 },
  { px: -0.34, py: 0.18, pz: -0.28, rx: -0.95, ry: -0.18, rz: 0.62, sx: 0.12, sy: 0.54, sz: 0.11, hueOffset: 0.54 },
  { px: 0.0, py: 0.38, pz: -0.24, rx: -0.9, ry: 0.0, rz: 0.0, sx: 0.14, sy: 0.52, sz: 0.12, hueOffset: 0.72 },
  { px: 0.0, py: -0.22, pz: -0.42, rx: -1.35, ry: 0.0, rz: 0.0, sx: 0.12, sy: 0.48, sz: 0.11, hueOffset: 0.88 },
];

interface HollowSpawnSpec {
  readonly zoneId: number;
  readonly kind: EnemyKind;
  readonly x: number;
  readonly z: number;
  readonly cubeSize: number;
  readonly maxHp: number;
  readonly isBoss: boolean;
}

/** 15 enemies across 4 archetypes placed in Zones 1–6 (~3x boosted HP; Zone 0 Start stays safe!). */
const HOLLOW_SPAWNS: readonly HollowSpawnSpec[] = [
  // Zone 1 (1번 광장, Y=3.0): 1 cube + 1 striker
  { zoneId: 1, kind: 'cube', x: -34.0, z: -6.0, cubeSize: 1.15, maxHp: 340, isBoss: false },
  { zoneId: 1, kind: 'striker', x: -25.0, z: 8.0, cubeSize: 1.05, maxHp: 240, isBoss: false },
  // Zone 2 (상단 U자 고가, Y=7.5): 1 cube + 1 shooter + 1 striker
  { zoneId: 2, kind: 'cube', x: 4.5, z: -42.0, cubeSize: 1.15, maxHp: 340, isBoss: false },
  { zoneId: 2, kind: 'shooter', x: 34.0, z: -54.0, cubeSize: 1.1, maxHp: 260, isBoss: false },
  { zoneId: 2, kind: 'striker', x: 63.0, z: -34.0, cubeSize: 1.05, maxHp: 240, isBoss: false },
  // Zone 3 (우상단 서브 방 A, Y=9.0): 1 bruiser + 1 shooter
  { zoneId: 3, kind: 'bruiser', x: 96.0, z: -40.0, cubeSize: 1.45, maxHp: 620, isBoss: false },
  { zoneId: 3, kind: 'shooter', x: 108.0, z: -48.0, cubeSize: 1.1, maxHp: 260, isBoss: false },
  // Zone 4 (중앙 하단 광장, Y=1.5): 1 cube + 1 shooter + 1 striker
  { zoneId: 4, kind: 'cube', x: 18.0, z: 46.0, cubeSize: 1.15, maxHp: 340, isBoss: false },
  { zoneId: 4, kind: 'shooter', x: 40.0, z: 54.0, cubeSize: 1.1, maxHp: 260, isBoss: false },
  { zoneId: 4, kind: 'striker', x: 26.0, z: 42.0, cubeSize: 1.05, maxHp: 240, isBoss: false },
  // Zone 5 (우하단 서브 방 B, Y=1.5): 1 bruiser + 1 striker
  { zoneId: 5, kind: 'bruiser', x: 94.5, z: 49.5, cubeSize: 1.45, maxHp: 620, isBoss: false },
  { zoneId: 5, kind: 'striker', x: 102.0, z: 41.0, cubeSize: 1.05, maxHp: 240, isBoss: false },
  // Zone 6 (보스 돔 아레나, Y=0.0): Dedicated 《침식 크레인 코어》 Boss (1800 HP) + 1 shooter + 1 bruiser
  { zoneId: 6, kind: 'crane_boss', x: -76.0, z: 36.0, cubeSize: 2.2, maxHp: 1800, isBoss: true },
  { zoneId: 6, kind: 'shooter', x: -62.0, z: 24.0, cubeSize: 1.1, maxHp: 260, isBoss: false },
  { zoneId: 6, kind: 'bruiser', x: -62.0, z: 48.0, cubeSize: 1.45, maxHp: 620, isBoss: false },
];

const MAX_PLAYER_BULLETS = 20;
const PLAYER_BULLET_SPEED = 38.0;
const PLAYER_HEAVY_BULLET_SPEED = 46.0;
const PLAYER_BULLET_RANGE = 26.0;

/** Pre-allocated reusable pool of 20 normal + 1 giant heavy/charged Red Dual-Pistol bullets. */
interface PlayerBulletState {
  active: boolean;
  isHeavy: boolean;
  isCharged: boolean;
  chargeRatio: number;
  isCounter: boolean;
  fromSkill: boolean;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vz: number;
  dirX: number;
  dirZ: number;
  yaw: number;
  distLeft: number;
}

const PLAYER_BULLET_POOL: PlayerBulletState[] = [];
for (let i = 0; i < MAX_PLAYER_BULLETS; i++) {
  PLAYER_BULLET_POOL.push({
    active: false,
    isHeavy: false,
    isCharged: false,
    chargeRatio: 0,
    isCounter: false,
    fromSkill: false,
    x: 0,
    y: 0,
    z: 0,
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    vx: 0,
    vz: 0,
    dirX: 0,
    dirZ: -1,
    yaw: 0,
    distLeft: 0,
  });
}

const HEAVY_RAIL_BULLET: PlayerBulletState = {
  active: false,
  isHeavy: true,
  isCharged: false,
  chargeRatio: 0,
  isCounter: false,
  fromSkill: false,
  x: 0,
  y: 0,
  z: 0,
  prevX: 0,
  prevY: 0,
  prevZ: 0,
  vx: 0,
  vz: 0,
  dirX: 0,
  dirZ: -1,
  yaw: 0,
  distLeft: 0,
};

function resetPlayerBulletPool(): void {
  for (let i = 0; i < MAX_PLAYER_BULLETS; i++) {
    PLAYER_BULLET_POOL[i].active = false;
    PLAYER_BULLET_POOL[i].distLeft = 0;
  }
  HEAVY_RAIL_BULLET.active = false;
  HEAVY_RAIL_BULLET.distLeft = 0;
}

function spawnPlayerBullet(
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  isHeavy: boolean,
  isCounter: boolean,
  fromSkill: boolean,
  isCharged: boolean,
  chargeRatio: number,
): void {
  const useBigSlot = isHeavy || isCharged;
  let slot: PlayerBulletState;
  if (useBigSlot) {
    slot = HEAVY_RAIL_BULLET;
  } else {
    slot = PLAYER_BULLET_POOL[0];
    let foundFree = false;
    for (let i = 0; i < MAX_PLAYER_BULLETS; i++) {
      if (!PLAYER_BULLET_POOL[i].active) {
        slot = PLAYER_BULLET_POOL[i];
        foundFree = true;
        break;
      }
    }
    if (!foundFree) {
      let minDist = PLAYER_BULLET_POOL[0].distLeft;
      for (let i = 1; i < MAX_PLAYER_BULLETS; i++) {
        if (PLAYER_BULLET_POOL[i].distLeft < minDist) {
          minDist = PLAYER_BULLET_POOL[i].distLeft;
          slot = PLAYER_BULLET_POOL[i];
        }
      }
    }
  }

  const speed = useBigSlot ? PLAYER_HEAVY_BULLET_SPEED : PLAYER_BULLET_SPEED;
  slot.active = true;
  slot.isHeavy = isHeavy;
  slot.isCharged = isCharged;
  slot.chargeRatio = chargeRatio;
  slot.isCounter = isCounter;
  slot.fromSkill = fromSkill;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.prevX = x;
  slot.prevY = y;
  slot.prevZ = z;
  slot.dirX = dirX;
  slot.dirZ = dirZ;
  slot.vx = dirX * speed;
  slot.vz = dirZ * speed;
  slot.yaw = Math.atan2(dirX, dirZ);
  slot.distLeft = PLAYER_BULLET_RANGE;
}

/** Pre-allocated reusable pool of 8 Shooter neon energy bolts (zero per-frame allocations). */
interface EnemyBoltState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vz: number;
  yaw: number;
  life: number;
  perfectDodged: boolean;
}

const BOLT_POOL: EnemyBoltState[] = [];
for (let i = 0; i < MAX_BOLTS; i++) {
  BOLT_POOL.push({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    life: 0,
    perfectDodged: false,
  });
}

function resetBoltPool(): void {
  for (let i = 0; i < MAX_BOLTS; i++) {
    BOLT_POOL[i].active = false;
    BOLT_POOL[i].life = 0;
  }
}

function spawnEnemyBolt(
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
): void {
  let slot = BOLT_POOL[0];
  let foundFree = false;
  for (let i = 0; i < MAX_BOLTS; i++) {
    if (!BOLT_POOL[i].active) {
      slot = BOLT_POOL[i];
      foundFree = true;
      break;
    }
  }
  if (!foundFree) {
    // Steal oldest bolt slot
    let minLife = BOLT_POOL[0].life;
    for (let i = 1; i < MAX_BOLTS; i++) {
      if (BOLT_POOL[i].life < minLife) {
        minLife = BOLT_POOL[i].life;
        slot = BOLT_POOL[i];
      }
    }
  }
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.prevX = x;
  slot.prevY = y;
  slot.prevZ = z;
  slot.vx = dirX * BOLT_SPEED;
  slot.vz = dirZ * BOLT_SPEED;
  slot.yaw = Math.atan2(dirX, dirZ);
  slot.life = BOLT_MAX_LIFE;
  slot.perfectDodged = false;
}

/** Shared pre-allocated state for Bruiser Ground-Slam AoE shockwave visual. */
const bruiserSlamVfx = {
  timer: 0,
  duration: 0.38,
  x: 0,
  y: 0,
  z: 0,
};

let lastProcessedDashSeq = 0;
let lastProcessedSwapSeq = 0;
let lastProcessedShotSeq = 0;

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

function isEnemyAlive(e: Enemy3DState): boolean {
  return (
    e.phase !== 'dying' &&
    e.phase !== 'dead_burst' &&
    e.phase !== 'dead' &&
    e.phase !== 'respawn'
  );
}

function pickNextEnemyTacticalBeat(e: Enemy3DState): void {
  e.tacticalCounter += 1;
  const mod = e.tacticalCounter % 5;
  if (mod === 0 || mod === 3) {
    e.tacticalStance = 2; // commit
    e.tacticalTimer = 0.34 + (e.tacticalCounter % 3) * 0.08;
  } else if (mod === 2) {
    e.tacticalStance = 1; // hold
    e.tacticalTimer = 0.28 + (e.tacticalCounter % 2) * 0.09;
  } else {
    e.tacticalStance = 0; // strafe
    e.strafeDir = (e.tacticalCounter & 1) === 0 ? 1 : -1;
    e.tacticalTimer = 0.36 + (e.tacticalCounter % 3) * 0.08;
  }
}

function getWindupDurationForKind(kind: EnemyKind): number {
  if (kind === 'shooter') return SHOOTER_WINDUP_DURATION;
  if (kind === 'bruiser') return BRUISER_WINDUP_DURATION;
  if (kind === 'striker') return STRIKER_WINDUP_DURATION;
  if (kind === 'crane_boss') return 0.88;
  return WINDUP_DURATION;
}

function forceArmoredWindup(
  e: Enemy3DState,
  dirToPX: number,
  dirToPZ: number,
): void {
  const dur = getWindupDurationForKind(e.kind);
  e.phase = 'windup';
  e.phaseDuration = dur;
  e.phaseTimer = dur;
  e.telegraphFlashActive = false;
  e.telegraphProgress = 0;
  e.perfectDodgedThisAttack = false;
  e.attackHitPlayer = false;
  e.attackBlocked = false;
  e.comboStrikesLeft = e.kind === 'striker' ? 1 : 0;
  e.attackDirX = dirToPX;
  e.attackDirZ = dirToPZ;
  e.yaw = Math.atan2(dirToPX, dirToPZ);
  e.attackCooldown = 0;
  e.armoredWindupActive = true;
  e.consecutiveStaggers = 0;
  e.poiseAttackTimer = 2.8;
  pickNextEnemyTacticalBeat(e);
}

function createSingleEnemy(id: number, spec: HollowSpawnSpec): Enemy3DState {
  resolveMapPosition(
    spec.x,
    spec.z,
    spec.x,
    spec.z,
    spec.cubeSize * 0.5,
    enemyMapOut,
  );
  const sx = enemyMapOut.x;
  const sy = enemyMapOut.floorY;
  const sz = enemyMapOut.z;
  return {
    id,
    kind: spec.kind,
    homeZoneId: spec.zoneId,
    isBoss: spec.isBoss,
    x: sx,
    y: sy,
    z: sz,
    prevX: sx,
    prevY: sy,
    prevZ: sz,
    groundY: sy,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: (id * 1.1) % (Math.PI * 2) - Math.PI,
    prevYaw: (id * 1.1) % (Math.PI * 2) - Math.PI,
    cubeSize: spec.cubeSize,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    phase: 'chase',
    phaseTimer: 0,
    phaseDuration: 0,
    stunTimer: 0,
    telegraphFlashActive: false,
    telegraphProgress: 0,
    microDelayTimer: 0,
    consecutiveStaggers: 0,
    poiseAttackTimer: 2.6 + (id % 3) * 0.3,
    armoredWindupActive: false,
    tacticalStance: (id % 3) as 0 | 1 | 2,
    tacticalTimer: 0.42 + (id % 4) * 0.08,
    strafeDir: id % 2 === 0 ? 1 : -1,
    tacticalCounter: id,
    hitFlashTimer: 0,
    lastHitByAttackSeq: 0,
    lastHitBySkillSeq: 0,
    lastHitByDashSeq: 0,
    airSuspendTimer: 0,
    attackSeq: 0,
    attackHitPlayer: false,
    attackBlocked: false,
    comboStrikesLeft: 0,
    attackVariant: spec.kind === 'crane_boss' ? 0 : id % 2,
    bossBoomAngle: 0,
    bossBoomLift: 0,
    perfectDodgedThisAttack: false,
    attackDirX: 0,
    attackDirZ: 1,
    attackCooldown: 0.75 + (id % 3) * 0.25,
    worldClock: id * 0.7,
  };
}

/**
 * Spawns all 15 Hollow enemies across 4 archetypes in Zones 1–6 (Zone 0 Start stays safe!).
 */
export function createHollowEnemies(): Enemy3DState[] {
  lastProcessedDashSeq = 0;
  lastProcessedSwapSeq = 0;
  lastProcessedShotSeq = 0;
  resetBoltPool();
  resetPlayerBulletPool();
  bruiserSlamVfx.timer = 0;
  const list: Enemy3DState[] = [];
  for (let i = 0; i < HOLLOW_SPAWNS.length; i++) {
    list.push(createSingleEnemy(i, HOLLOW_SPAWNS[i]));
  }
  return list;
}

/**
 * Legacy helper spawning a single Zone 1 enemy.
 */
export function createEnemy3DState(): Enemy3DState {
  lastProcessedDashSeq = 0;
  lastProcessedSwapSeq = 0;
  lastProcessedShotSeq = 0;
  resetBoltPool();
  resetPlayerBulletPool();
  bruiserSlamVfx.timer = 0;
  return createSingleEnemy(0, HOLLOW_SPAWNS[0]);
}

/**
 * Finds the nearest alive enemy to (x, z), ignoring dying / dead_burst / dead enemies.
 * Zero allocations.
 */
export function findNearestAliveEnemy(
  enemies: readonly Enemy3DState[],
  x: number,
  z: number,
): Enemy3DState | null {
  let best: Enemy3DState | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!isEnemyAlive(e)) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = e;
    }
  }
  return best;
}

/**
 * Returns the count of alive enemies (excluding dying / dead_burst / dead).
 */
export function countAliveEnemies(enemies: readonly Enemy3DState[]): number {
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (isEnemyAlive(enemies[i])) count += 1;
  }
  return count;
}

/**
 * Returns the Zone 6 Boss enemy (or null if none).
 */
export function findBossEnemy(enemies: readonly Enemy3DState[]): Enemy3DState | null {
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].isBoss) return enemies[i];
  }
  return null;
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
const DAMAGE_EVENT_RING_SIZE = 16;

export function createHitFeedbackState(): HitFeedbackState {
  const damageEvents: DamagePopupEvent[] = [];
  for (let i = 0; i < DAMAGE_EVENT_RING_SIZE; i++) {
    damageEvents.push({ seq: 0, x: 0, y: 0, z: 0, amount: 0, kind: 'normal' });
  }
  return {
    hitstopTimer: 0,
    hitstopDuration: 0,
    hitSeq: 0,
    hitX: 0,
    hitY: 0,
    hitZ: 0,
    hitDirX: 0,
    hitDirZ: -1,
    hitWeight: 1,
    telegraphSeq: 0,
    deathStartSeq: 0,
    deathBurstSeq: 0,
    playerHitSeq: 0,
    parrySeq: 0,
    stunSeq: 0,
    megaSmashSeq: 0,
    defeatSeq: 0,
    damageEvents,
    damageEventSeq: 0,
  };
}

/** Writes a damage popup event into the pre-allocated 16-slot ring buffer (zero allocations). */
function pushDamagePopup(
  fb: HitFeedbackState,
  x: number,
  y: number,
  z: number,
  amount: number,
  kind: DamagePopupKind,
): void {
  fb.damageEventSeq += 1;
  const slot = fb.damageEvents[(fb.damageEventSeq - 1) % DAMAGE_EVENT_RING_SIZE];
  slot.seq = fb.damageEventSeq;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.amount = Math.max(1, Math.round(amount));
  slot.kind = kind;
}

/** Applies damage to the active player character, auto-swaps on 0 HP, or triggers full party defeat. */
function applyDamageToPlayer(
  player: Player3DState,
  dmg: number,
  pushX: number,
  pushZ: number,
  kb: number,
  feedback: HitFeedbackState,
): void {
  if (player.isDefeated) return;
  const cur = player.activeChar;
  player.charHp[cur] = Math.max(0, player.charHp[cur] - dmg);
  pushDamagePopup(feedback, player.x, player.y + player.cubeSize + 0.5, player.z, dmg, 'player');

  player.vx += pushX * kb;
  player.vz += pushZ * kb;
  player.hitFlashTimer = 0.22;
  player.invulnTimer = 0.45;
  feedback.playerHitSeq += 1;

  if (player.skillPhase !== 'none') {
    player.skillPhase = 'none';
    player.skillType = 'none';
    player.skillHitKind = 'none';
    player.skillTimer = 0;
    player.hasAttackTarget = false;
    if (player.y > player.groundY) {
      player.vy = Math.min(player.vy, 0);
    }
  }

  if (player.charHp[cur] <= 0) {
    // Active character KO'd: cancel active actions & auto-swap to next alive character, or defeat!
    player.dashTimer = 0;
    player.dashAttackPhase = 'none';
    player.dashAttackTimer = 0;
    player.dashAttackHitKind = 'none';
    player.isChargingShot = false;
    player.chargeHoldTimer = 0;
    player.chargeRatio = 0;
    player.shotsRemaining = 0;
    player.shotIntervalTimer = 0;
    player.attackTimer = 0;

    const nextChar = findNextAliveChar(player);
    if (nextChar !== -1) {
      player.charEnergies[cur] = player.energy;
      player.charSkillCooldowns[cur] = player.skillCooldown;
      player.activeChar = nextChar;
      player.energy = player.charEnergies[nextChar];
      player.skillCooldown = player.charSkillCooldowns[nextChar];
      player.swapFlashTimer = 0.3;
      player.swapSeq += 1;
      player.invulnTimer = 0.85;
    } else {
      player.isDefeated = true;
      feedback.defeatSeq += 1;
    }
  }
}

/**
 * Advances combat across all 13 Hollow enemies:
 * - Strict-timing Defensive Assist Parry on Space Swap (exact same strict window as Perfect Dodge!)
 * - Blue Sword 4-hit + Aerial E & Purple Hammer 3-hit + Grounded E hit processing
 * - Anti-stunlock poise cycle, NO respawn (dying -> dead_burst -> dead permanently)
 * - Distance culling (> 38 units idles cheaply at 0 velocity)
 * Zero per-frame allocations!
 */
export function stepEnemiesCombat3D(
  player: Player3DState,
  enemies: readonly Enemy3DState[],
  time: TimeDilationState,
  _bounds: ArenaBounds3D,
  dt: number,
  feedback: HitFeedbackState,
): void {
  // --- 1. Tick Time Dilation ONCE in real-time (dt) ---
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

  if (bruiserSlamVfx.timer > 0) {
    bruiserSlamVfx.timer = Math.max(0, bruiserSlamVfx.timer - dt);
  }

  const worldDt = dt * time.worldTimeScale;

  // --- 2. Strict-Timing Real Weapon-Clash Offset Parry on Space Swap (Melee + Bolts!) ---
  // Uses the EXACT SAME strict timing window as Perfect Dodge!
  if (player.swapSeq !== lastProcessedSwapSeq) {
    lastProcessedSwapSeq = player.swapSeq;
    let parryTarget: Enemy3DState | null = null;
    let parryDistSq = Infinity;

    // Evaluate distance from outgoing swap position (where player was when pressing Space!)
    const refX = player.swapGhostTimer > 0 ? player.swapGhostX : player.x;
    const refZ = player.swapGhostTimer > 0 ? player.swapGhostZ : player.z;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!isEnemyAlive(e)) continue;
      const inStrictWindup =
        e.phase === 'windup' &&
        e.telegraphFlashActive &&
        e.telegraphProgress >= PERFECT_DODGE_MIN_TELEGRAPH;
      const inStrictAttack =
        e.phase === 'attack' &&
        !e.attackBlocked &&
        e.phaseDuration > 0 &&
        e.phaseTimer >= e.phaseDuration * 0.45;
      if (!inStrictWindup && !inStrictAttack) continue;

      const dx = e.x - refX;
      const dz = e.z - refZ;
      const maxRange =
        ASSIST_PARRY_RANGE +
        (e.cubeSize - ENEMY_CUBE_SIZE) * 0.65 +
        (e.kind === 'bruiser' ? 0.65 : 0);
      const dSq = dx * dx + dz * dz;
      if (dSq <= maxRange * maxRange && dSq < parryDistSq) {
        parryDistSq = dSq;
        parryTarget = e;
      }
    }

    if (parryTarget !== null) {
      const e = parryTarget;
      const dx = e.x - refX;
      const dz = e.z - refZ;
      const d = Math.hypot(dx, dz);
      const dirX = d > 0.001 ? dx / d : Math.sin(player.yaw);
      const dirZ = d > 0.001 ? dz / d : Math.cos(player.yaw);

      // Spawn incoming character 5.2 units back from enemy along approach vector (clamped cleanly!) for dramatic Weapon-Clash Rush!
      const rushStartDist = 5.2;
      const startX = e.x - dirX * rushStartDist;
      const startZ = e.z - dirZ * rushStartDist;
      resolveMapPosition(refX, refZ, startX, startZ, player.cubeSize * 0.5, enemyMapOut);
      player.x = enemyMapOut.x;
      player.z = enemyMapOut.z;
      player.prevX = enemyMapOut.x;
      player.prevZ = enemyMapOut.z;
      player.groundY = enemyMapOut.floorY;
      player.y = enemyMapOut.floorY;
      player.prevY = enemyMapOut.floorY;
      player.zoneGroupId = enemyMapOut.groupId;

      const faceYaw = Math.atan2(dirX, dirZ);
      player.yaw = faceYaw;
      player.prevYaw = faceYaw;
      player.swapEntryTimer = 0;
      player.parryRushTimer = 0.15;
      player.parryTargetX = e.x;
      player.parryTargetZ = e.z;
      player.parryRecoilTimer = 0.24;
      player.parryRecoilDirX = -dirX;
      player.parryRecoilDirZ = -dirZ;
      player.parrySpeedBlurTimer = 0.36;
      player.vx = dirX * 36.0;
      player.vz = dirZ * 36.0;
      player.vy = 0;

      // Trigger incoming character's visible counter-clash weapon swing aimed straight at enemy!
      player.attackTimer = 0.24;
      player.attackDuration = 0.24;
      player.attackIsCounter = true;
      player.comboStep = 0;
      player.attackSeq += 1;
      player.slashYaw = faceYaw;
      player.slashOriginX = player.x;
      player.slashOriginZ = player.z;
      e.lastHitByAttackSeq = player.attackSeq;

      // Force enemy to unleash its visible attack arc for the clash frame, 100% blocked -> recoils into 0.75s heavy stagger!
      e.attackBlocked = true;
      e.attackHitPlayer = true;
      e.comboStrikesLeft = 0; // Negates ALL hits (including Striker's 2nd strike!)
      e.armoredWindupActive = false;
      e.consecutiveStaggers = 0;
      e.poiseAttackTimer = 3.2;
      e.yaw = Math.atan2(-dirX, -dirZ);
      e.attackDirX = -dirX;
      e.attackDirZ = -dirZ;
      e.phase = 'attack';
      e.phaseDuration = 0.14;
      e.phaseTimer = 0.075; // Peak visible attack arc during hitstop, then immediately deflects into heavy stagger!
      e.telegraphFlashActive = false;
      e.telegraphProgress = 1;
      e.microDelayTimer = 0;
      e.hitFlashTimer = 0.28;
      e.vx = 0;
      e.vz = 0;

      // Reward incoming character (+25 energy, 0.65s parry invuln)
      player.energy = Math.min(player.maxEnergy, player.energy + 25);
      player.charEnergies[player.activeChar] = player.energy;
      player.invulnTimer = Math.max(player.invulnTimer, 0.65);

      // Massive golden-cyan weapon-clash sparks + shock ring right between the two weapons!
      feedback.parrySeq += 1;
      feedback.hitSeq += 1;
      feedback.hitWeight = 4;
      feedback.hitstopTimer = 0.11;
      feedback.hitstopDuration = 0.11;
      feedback.hitX = refX * 0.42 + e.x * 0.58;
      feedback.hitZ = refZ * 0.42 + e.z * 0.58;
      feedback.hitDirX = dirX;
      feedback.hitDirZ = dirZ;
    } else {
      // Check Shooter neon energy bolts for Ranged Bolt Assist Parry!
      let bestBolt: EnemyBoltState | null = null;
      let bestBoltDistSq = BOLT_PARRY_RANGE * BOLT_PARRY_RANGE;
      for (let b = 0; b < MAX_BOLTS; b++) {
        const bolt = BOLT_POOL[b];
        if (!bolt.active) continue;
        const bdx = bolt.x - refX;
        const bdz = bolt.z - refZ;
        const dSq = bdx * bdx + bdz * bdz;
        if (dSq <= bestBoltDistSq) {
          bestBoltDistSq = dSq;
          bestBolt = bolt;
        }
      }

      if (bestBolt !== null) {
        const bdx = bestBolt.x - refX;
        const bdz = bestBolt.z - refZ;
        const bd = Math.hypot(bdx, bdz);
        const dirX = bd > 0.001 ? bdx / bd : Math.sin(player.yaw);
        const dirZ = bd > 0.001 ? bdz / bd : Math.cos(player.yaw);
        const faceYaw = Math.atan2(dirX, dirZ);

        // Deflect / shatter the incoming bolt!
        bestBolt.active = false;
        bestBolt.life = 0;

        player.yaw = faceYaw;
        player.prevYaw = faceYaw;
        player.swapEntryTimer = 0;
        player.parryRushTimer = 0.12;
        player.parryTargetX = bestBolt.x;
        player.parryTargetZ = bestBolt.z;
        player.parryRecoilTimer = 0.16;
        player.parryRecoilDirX = -dirX;
        player.parryRecoilDirZ = -dirZ;
        player.parrySpeedBlurTimer = 0.3;
        player.attackTimer = 0.22;
        player.attackDuration = 0.22;
        player.attackIsCounter = true;
        player.comboStep = 0;
        player.attackSeq += 1;
        player.slashYaw = faceYaw;
        player.slashOriginX = player.x;
        player.slashOriginZ = player.z;
        player.energy = Math.min(player.maxEnergy, player.energy + 25);
        player.charEnergies[player.activeChar] = player.energy;
        player.invulnTimer = Math.max(player.invulnTimer, 0.55);

        feedback.parrySeq += 1;
        feedback.hitSeq += 1;
        feedback.hitWeight = 4;
        feedback.hitstopTimer = 0.095;
        feedback.hitstopDuration = 0.095;
        feedback.hitX = bestBolt.x;
        feedback.hitZ = bestBolt.z;
        feedback.hitDirX = dirX;
        feedback.hitDirZ = dirZ;
      }
    }
  }

  // --- 2b. Step Reusable 8-Bolt Shooter Projectile Pool (Slows with World Time!) ---
  for (let b = 0; b < MAX_BOLTS; b++) {
    const bolt = BOLT_POOL[b];
    if (!bolt.active) continue;

    bolt.prevX = bolt.x;
    bolt.prevY = bolt.y;
    bolt.prevZ = bolt.z;
    bolt.life -= worldDt;
    if (bolt.life <= 0) {
      bolt.active = false;
      continue;
    }

    const nextX = bolt.x + bolt.vx * worldDt;
    const nextZ = bolt.z + bolt.vz * worldDt;
    resolveMapPosition(bolt.x, bolt.z, nextX, nextZ, 0.22, enemyMapOut);
    if (enemyMapOut.clampedX || enemyMapOut.clampedZ) {
      bolt.active = false;
      continue;
    }
    bolt.x = enemyMapOut.x;
    bolt.z = enemyMapOut.z;

    const pdx = player.x - bolt.x;
    const pdz = player.z - bolt.z;
    const pDist = Math.hypot(pdx, pdz);

    // Perfect Dodge against incoming Shooter bolt!
    if (
      !bolt.perfectDodged &&
      player.dashTimer >= PERFECT_DODGE_FRESH_DASH_MIN &&
      player.dashSeq !== lastProcessedDashSeq &&
      pDist <= BOLT_DODGE_RANGE &&
      Math.abs(bolt.y - (player.y + 0.5)) < 1.8
    ) {
      lastProcessedDashSeq = player.dashSeq;
      bolt.perfectDodged = true;
      player.invulnTimer = Math.max(player.invulnTimer, 0.45);
      player.dodgeCounterTimer = 0.68 + 0.14;
      player.energy = Math.min(player.maxEnergy, player.energy + 18);
      player.charEnergies[player.activeChar] = player.energy;
      time.lastDodgeQuality = 0.95;
      time.targetScale = 0.14;
      time.worldTimeScale = 0.14;
      time.slowDuration = 0.64;
      time.slowTimer = 0.64;
      time.pulseX = player.x;
      time.pulseZ = player.z;
      time.pulseTimer = PULSE_DURATION;
      time.dodgeTriggerSeq += 1;
    }

    // Bolt hit check against player
    if (
      pDist < 1.1 &&
      Math.abs(bolt.y - (player.y + 0.55)) < 1.35 &&
      player.invulnTimer <= 0
    ) {
      bolt.active = false;
      const bSpeed = Math.hypot(bolt.vx, bolt.vz);
      const pushX = bSpeed > 0.001 ? bolt.vx / bSpeed : 0;
      const pushZ = bSpeed > 0.001 ? bolt.vz / bSpeed : 1;
      applyDamageToPlayer(player, 14, pushX, pushZ, 7.8, feedback);
    }
  }

  // --- 2c. Spawn & Step Red Dual-Pistol Player Bullets (20 normal + 1 giant Heavy/Charged; full real-time dt!) ---
  if (player.shotSeq !== lastProcessedShotSeq) {
    lastProcessedShotSeq = player.shotSeq;
    spawnPlayerBullet(
      player.shotOriginX,
      player.shotOriginY,
      player.shotOriginZ,
      player.shotDirX,
      player.shotDirZ,
      player.shotIsHeavy,
      player.shotIsCounter,
      player.shotFromSkill,
      player.shotIsCharged,
      player.shotChargeRatio,
    );
  }

  for (let idx = 0; idx <= MAX_PLAYER_BULLETS; idx++) {
    const bullet = idx < MAX_PLAYER_BULLETS ? PLAYER_BULLET_POOL[idx] : HEAVY_RAIL_BULLET;
    if (!bullet.active) continue;

    bullet.prevX = bullet.x;
    bullet.prevY = bullet.y;
    bullet.prevZ = bullet.z;

    const stepX = bullet.vx * dt;
    const stepZ = bullet.vz * dt;
    const stepLen = Math.hypot(stepX, stepZ);
    bullet.distLeft -= stepLen;
    if (bullet.distLeft <= 0) {
      bullet.active = false;
      continue;
    }

    const nextX = bullet.x + stepX;
    const nextZ = bullet.z + stepZ;
    resolveMapPosition(bullet.x, bullet.z, nextX, nextZ, 0.16, enemyMapOut);
    if (enemyMapOut.clampedX || enemyMapOut.clampedZ) {
      bullet.active = false;
      continue;
    }

    const midX = (bullet.x + enemyMapOut.x) * 0.5;
    const midZ = (bullet.z + enemyMapOut.z) * 0.5;
    bullet.x = enemyMapOut.x;
    bullet.z = enemyMapOut.z;

    // Check collision against alive enemies (midpoint + endpoint to prevent high-speed tunneling!)
    const extraRad = bullet.isHeavy ? 0.68 : 0.34;
    for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
      const enemy = enemies[eIdx];
      if (!isEnemyAlive(enemy)) continue;
      if (Math.abs(bullet.y - (enemy.y + enemy.cubeSize * 0.55)) > enemy.cubeSize * 0.85 + 1.1) {
        continue;
      }
      const hitRad = enemy.cubeSize * 0.68 + extraRad;
      const hitRadSq = hitRad * hitRad;
      const d1Sq = (enemy.x - midX) * (enemy.x - midX) + (enemy.z - midZ) * (enemy.z - midZ);
      const d2Sq =
        (enemy.x - bullet.x) * (enemy.x - bullet.x) +
        (enemy.z - bullet.z) * (enemy.z - bullet.z);
      if (d1Sq > hitRadSq && d2Sq > hitRadSq) continue;

      bullet.active = false;
      const bossKbScale = enemy.isBoss ? 0.55 : enemy.kind === 'bruiser' ? 0.68 : 1.0;

      if (bullet.isHeavy || bullet.isCharged) {
        // Charged Mega Bullet: 24 * (1 + 1.5 * ratio) -> up to 60 dmg (+12 energy); Enhanced E Heavy Rail: 36 dmg (0 energy!)
        const dmg = bullet.isCharged
          ? 24 * (1 + 1.5 * bullet.chargeRatio)
          : 36;
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlashTimer = 0.22;
        if (!bullet.fromSkill) {
          player.energy = Math.min(player.maxEnergy, player.energy + 12);
          player.charEnergies[player.activeChar] = player.energy;
        }
        pushDamagePopup(
          feedback,
          enemy.x,
          enemy.y + enemy.cubeSize + 0.6,
          enemy.z,
          dmg,
          bullet.isCharged ? 'mega' : 'skill',
        );

        const isKill = enemy.hp <= 0;
        const hitWeight: HitWeight = isKill ? 5 : 3;
        const hitstop = isKill ? 0.105 : 0.095;
        feedback.hitstopTimer = Math.max(feedback.hitstopTimer, hitstop);
        feedback.hitstopDuration = Math.max(feedback.hitstopDuration, hitstop);
        feedback.hitSeq += 1;
        feedback.hitX = enemy.x - bullet.dirX * (enemy.cubeSize * 0.35);
        feedback.hitY = enemy.y + enemy.cubeSize * 0.5;
        feedback.hitZ = enemy.z - bullet.dirZ * (enemy.cubeSize * 0.35);
        feedback.hitDirX = bullet.dirX;
        feedback.hitDirZ = bullet.dirZ;
        feedback.hitWeight = hitWeight;

        if (isKill) {
          feedback.deathStartSeq += 1;
          enemy.armoredWindupActive = false;
          enemy.consecutiveStaggers = 0;
          enemy.phase = 'dying';
          enemy.phaseDuration = DYING_DURATION;
          enemy.phaseTimer = DYING_DURATION;
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;
          enemy.vx = bullet.dirX * 24.0 * bossKbScale;
          enemy.vz = bullet.dirZ * 24.0 * bossKbScale;
          enemy.vy = Math.max(enemy.vy, 4.2);
        } else if (enemy.armoredWindupActive) {
          enemy.microDelayTimer = ARMORED_MICRO_DELAY * 1.25;
          enemy.vx = bullet.dirX * 6.5 * bossKbScale;
          enemy.vz = bullet.dirZ * 6.5 * bossKbScale;
        } else {
          enemy.phase = 'stagger';
          enemy.phaseDuration = 0.55;
          enemy.phaseTimer = 0.55;
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;
          enemy.vx = bullet.dirX * 18.5 * bossKbScale;
          enemy.vz = bullet.dirZ * 18.5 * bossKbScale;
        }
      } else {
        // Snappy Normal Pistol Bullet: 5.5 dmg (1.3x Counter), +3.5 energy ONLY if !fromSkill!
        const dmg = 5.5 * (bullet.isCounter ? 1.3 : 1.0);
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlashTimer = 0.1;
        if (!bullet.fromSkill) {
          player.energy = Math.min(player.maxEnergy, player.energy + 3.5);
          player.charEnergies[player.activeChar] = player.energy;
        }
        pushDamagePopup(
          feedback,
          enemy.x,
          enemy.y + enemy.cubeSize + 0.5,
          enemy.z,
          dmg,
          bullet.isCounter ? 'counter' : bullet.fromSkill ? 'skill' : 'normal',
        );

        const isKill = enemy.hp <= 0;
        const hitWeight: HitWeight = isKill ? 5 : bullet.isCounter ? 4 : 1;
        const hitstop = isKill ? 0.105 : 0.012;
        feedback.hitstopTimer = Math.max(feedback.hitstopTimer, hitstop);
        feedback.hitstopDuration = Math.max(feedback.hitstopDuration, hitstop);
        feedback.hitSeq += 1;
        feedback.hitX = enemy.x - bullet.dirX * (enemy.cubeSize * 0.4);
        feedback.hitY = enemy.y + enemy.cubeSize * 0.5;
        feedback.hitZ = enemy.z - bullet.dirZ * (enemy.cubeSize * 0.4);
        feedback.hitDirX = bullet.dirX;
        feedback.hitDirZ = bullet.dirZ;
        feedback.hitWeight = hitWeight;

        if (isKill) {
          feedback.deathStartSeq += 1;
          enemy.armoredWindupActive = false;
          enemy.consecutiveStaggers = 0;
          enemy.phase = 'dying';
          enemy.phaseDuration = DYING_DURATION;
          enemy.phaseTimer = DYING_DURATION;
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;
          enemy.vx = bullet.dirX * 15.0 * bossKbScale;
          enemy.vz = bullet.dirZ * 15.0 * bossKbScale;
        } else {
          const isArmored =
            enemy.armoredWindupActive ||
            (enemy.phase === 'windup' && enemy.telegraphFlashActive) ||
            enemy.phase === 'attack' ||
            enemy.kind === 'bruiser' ||
            enemy.isBoss;
          if (isArmored) {
            enemy.x += bullet.dirX * 0.04 * bossKbScale;
            enemy.z += bullet.dirZ * 0.04 * bossKbScale;
          } else {
            // Light pushback & crisp flinch on regular enemies without infinite stunlock!
            enemy.vx += bullet.dirX * 3.0 * bossKbScale;
            enemy.vz += bullet.dirZ * 3.0 * bossKbScale;
            if (enemy.phase === 'chase' && enemy.consecutiveStaggers < 2) {
              enemy.consecutiveStaggers += 1;
              enemy.phase = 'stagger';
              enemy.phaseDuration = 0.16;
              enemy.phaseTimer = 0.16;
            }
          }
        }
      }
      break;
    }
  }

  // --- 3. Step Each Enemy in Pool ---
  const isPurple = player.activeChar === 1;

  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (enemy.phase === 'dead') continue;

    enemy.prevX = enemy.x;
    enemy.prevY = enemy.y;
    enemy.prevZ = enemy.z;
    enemy.prevYaw = enemy.yaw;

    if (enemy.hitFlashTimer > 0) {
      enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    }

    const wasMicroDelayed = enemy.microDelayTimer > 0;
    if (enemy.microDelayTimer > 0) {
      enemy.microDelayTimer = Math.max(0, enemy.microDelayTimer - dt);
    }

    const dxPE = enemy.x - player.x;
    const dzPE = enemy.z - player.z;
    const distPE = Math.hypot(dxPE, dzPE);

    // Distance optimization: distant idle enemies sleep cheaply at 0 velocity!
    if (
      distPE > ENEMY_ACTIVE_DIST &&
      (enemy.phase === 'chase' || enemy.phase === 'recover') &&
      enemy.y <= enemy.groundY + 0.05
    ) {
      enemy.vx = 0;
      enemy.vz = 0;
      continue;
    }

    enemy.worldClock += worldDt;
    const sizeExtra = (enemy.cubeSize - ENEMY_CUBE_SIZE) * 0.55;

    // --- 3a. Player Normal Combo Slash Hit Detection ---
    if (
      isEnemyAlive(enemy) &&
      player.skillPhase === 'none' &&
      player.dashAttackPhase === 'none' &&
      player.attackTimer > 0 &&
      enemy.lastHitByAttackSeq !== player.attackSeq
    ) {
      const isFinisher = isPurple ? player.comboStep === 3 : player.comboStep === 4;
      const isBlueAuraNormal = !isPurple && player.auraEmpoweredNormal;
      const slashReach =
        (PLAYER_SLASH_REACH + sizeExtra + (isPurple ? 0.35 : 0) + (isFinisher ? 0.35 : 0)) *
        (isBlueAuraNormal ? 1.35 : 1.0);
      const effectiveReach = isBlueAuraNormal ? Math.max(slashReach, 6.5) : slashReach;
      if (distPE <= effectiveReach && Math.abs(player.y - enemy.y) < 2.2) {
        const fx = Math.sin(player.slashYaw);
        const fz = Math.cos(player.slashYaw);
        const inArc =
          isBlueAuraNormal ||
          distPE < 1.0 + sizeExtra ||
          (dxPE * fx + dzPE * fz) / distPE >= 0.08;

        if (inArc) {
          enemy.lastHitByAttackSeq = player.attackSeq;
          const counterMult = player.attackIsCounter ? 1.3 : 1.0;

          let baseDmg: number;
          if (isPurple) {
            const pIdx =
              player.comboStep >= 1 && player.comboStep <= 3 ? player.comboStep - 1 : 0;
            baseDmg = PURPLE_COMBO_DAMAGE[pIdx];
          } else {
            const bIdx =
              player.comboStep >= 1 && player.comboStep <= 4 ? player.comboStep - 1 : 0;
            baseDmg = BLUE_COMBO_DAMAGE[bIdx];
          }

          // Check Purple 5x Mega Smash (hammerSmashStacks >= 3 vs Stunned enemy!)
          const isPurpleMegaSmash =
            isPurple &&
            player.hammerSmashStacks >= 3 &&
            (enemy.phase === 'stunned' || enemy.stunTimer > 0);

          let dmg = baseDmg * counterMult;
          if (isPurpleMegaSmash) {
            dmg *= 5.0;
            player.hammerSmashStacks = 0;
            enemy.stunTimer = 0;
            feedback.megaSmashSeq += 1;
          } else if (isBlueAuraNormal) {
            dmg *= 3.5;
            feedback.megaSmashSeq += 1;
            // Pull enemy forward in front of player before launching away!
            enemy.x = player.x + fx * 1.8;
            enemy.z = player.z + fz * 1.8;
          } else if (!isPurple) {
            // Grant +10 Sword Aura on Blue normal attack hit
            player.swordAura = Math.min(100, player.swordAura + 10);
          }

          enemy.hp = Math.max(0, enemy.hp - dmg);
          enemy.hitFlashTimer = isFinisher || isPurple || isPurpleMegaSmash || isBlueAuraNormal ? 0.2 : 0.14;
          pushDamagePopup(
            feedback,
            enemy.x,
            enemy.y + enemy.cubeSize + 0.6,
            enemy.z,
            dmg,
            isPurpleMegaSmash || isBlueAuraNormal
              ? 'mega'
              : player.attackIsCounter
                ? 'counter'
                : 'normal',
          );

          player.energy = Math.min(
            player.maxEnergy,
            player.energy + (player.attackIsCounter ? 22 : 12),
          );
          player.charEnergies[player.activeChar] = player.energy;

          const invDist = distPE > 0.001 ? 1 / distPE : 0;
          const kx = invDist > 0 ? dxPE * invDist : fx;
          const kz = invDist > 0 ? dzPE * invDist : fz;

          let hitWeight: HitWeight = isPurple ? 2 : 1;
          let hitstop = isPurple ? 0.048 : 0.032;
          if (enemy.hp <= 0) {
            hitWeight = 5;
            hitstop = 0.105;
            feedback.deathStartSeq += 1;
          } else if (isPurpleMegaSmash || isBlueAuraNormal) {
            hitWeight = 5;
            hitstop = 0.115;
          } else if (player.attackIsCounter) {
            hitWeight = 4;
            hitstop = 0.082;
          } else if (isFinisher) {
            hitWeight = 3;
            hitstop = isPurple ? 0.098 : 0.09;
          } else if (!isPurple && player.comboStep === 3) {
            hitWeight = 2;
            hitstop = 0.055;
          }

          feedback.hitstopTimer = Math.max(feedback.hitstopTimer, hitstop);
          feedback.hitstopDuration = Math.max(feedback.hitstopDuration, hitstop);
          feedback.hitSeq += 1;
          feedback.hitX = player.x * 0.35 + enemy.x * 0.65;
          feedback.hitY = enemy.y + enemy.cubeSize * 0.5;
          feedback.hitZ = player.z * 0.35 + enemy.z * 0.65;
          feedback.hitDirX = kx;
          feedback.hitDirZ = kz;
          feedback.hitWeight = hitWeight;

          const bossKbScale = enemy.isBoss ? 0.55 : enemy.kind === 'bruiser' ? 0.68 : 1.0;

          if (enemy.hp <= 0) {
            enemy.armoredWindupActive = false;
            enemy.consecutiveStaggers = 0;
            enemy.phase = 'dying';
            enemy.phaseDuration = DYING_DURATION;
            enemy.phaseTimer = DYING_DURATION;
            enemy.telegraphFlashActive = false;
            enemy.telegraphProgress = 0;
            enemy.microDelayTimer = 0;
            const launchSpeed =
              (isFinisher || player.attackIsCounter || isPurpleMegaSmash || isBlueAuraNormal ? 24.0 : 17.5) *
              (isPurple ? 1.15 : 1.0) *
              (enemy.isBoss ? 0.72 : 1.0);
            enemy.vx = kx * launchSpeed;
            enemy.vz = kz * launchSpeed;
          } else if (isPurpleMegaSmash || isBlueAuraNormal) {
            enemy.phase = 'airborne';
            enemy.airSuspendTimer = 0;
            enemy.y = Math.max(enemy.y, enemy.groundY + 0.3);
            enemy.vx = (isBlueAuraNormal ? fx : kx) * 24.0 * bossKbScale;
            enemy.vz = (isBlueAuraNormal ? fz : kz) * 24.0 * bossKbScale;
            enemy.vy = 6.5;
          } else {
            const isArmoredPreAttack =
              enemy.armoredWindupActive ||
              (enemy.phase === 'windup' && enemy.telegraphFlashActive) ||
              enemy.phase === 'attack';
            // Bruiser Heavy Poise: shrugs off single light sword hits until 3 hits or Heavy Hammer / Finisher / Counter!
            const bruiserPoiseHold =
              enemy.kind === 'bruiser' &&
              !isPurple &&
              !isFinisher &&
              !player.attackIsCounter &&
              enemy.consecutiveStaggers < 2;

            if (isArmoredPreAttack && !player.attackIsCounter) {
              enemy.microDelayTimer = ARMORED_MICRO_DELAY;
              enemy.x += kx * 0.07 * bossKbScale;
              enemy.z += kz * 0.07 * bossKbScale;
            } else if (isArmoredPreAttack && player.attackIsCounter) {
              enemy.microDelayTimer = ARMORED_MICRO_DELAY * counterMult;
              enemy.x += kx * 0.55 * bossKbScale;
              enemy.z += kz * 0.55 * bossKbScale;
              enemy.vx = kx * PLAYER_SLASH_KNOCKBACK * 1.65 * bossKbScale;
              enemy.vz = kz * PLAYER_SLASH_KNOCKBACK * 1.65 * bossKbScale;
            } else if (bruiserPoiseHold) {
              enemy.consecutiveStaggers += 1;
              enemy.microDelayTimer = 0.045;
              enemy.x += kx * 0.08;
              enemy.z += kz * 0.08;
            } else {
              enemy.consecutiveStaggers += 1;
              if (enemy.consecutiveStaggers >= 3) {
                const toPX = player.x - enemy.x;
                const toPZ = player.z - enemy.z;
                const dEP = Math.hypot(toPX, toPZ);
                const dX = dEP > 0.001 ? toPX / dEP : -kx;
                const dZ = dEP > 0.001 ? toPZ / dEP : -kz;
                forceArmoredWindup(enemy, dX, dZ);
                enemy.microDelayTimer = ARMORED_MICRO_DELAY;
                enemy.vx = kx * 2.2 * bossKbScale;
                enemy.vz = kz * 2.2 * bossKbScale;
              } else {
                const finStagger = isFinisher ? (isPurple ? 1.4 : 1.35) : 1.0;
                const finKb = isFinisher ? (isPurple ? 1.85 : 1.75) : 1.0;
                const staggerDur = STAGGER_DURATION * counterMult * finStagger;
                const knockback =
                  PLAYER_SLASH_KNOCKBACK *
                  (isPurple ? 1.2 : 1.0) *
                  (player.attackIsCounter ? 2.1 : 1.0) *
                  finKb *
                  bossKbScale;
                enemy.phase = 'stagger';
                enemy.phaseDuration = staggerDur;
                enemy.phaseTimer = staggerDur;
                enemy.telegraphFlashActive = false;
                enemy.telegraphProgress = 0;
                enemy.microDelayTimer = 0;
                if (player.attackIsCounter) {
                  enemy.x += kx * 0.45 * bossKbScale;
                  enemy.z += kz * 0.45 * bossKbScale;
                }
                enemy.vx = kx * knockback;
                enemy.vz = kz * knockback;
              }
            }
          }
        }
      }
    }

    // --- 3b. E-Key Skill Hit Processing (ZERO energy gained from any E skill!) ---
    if (
      isEnemyAlive(enemy) &&
      player.skillHitSeq !== enemy.lastHitBySkillSeq &&
      player.skillHitKind !== 'none'
    ) {
      const kind = player.skillHitKind;
      const auraSkillMult = player.activeChar === 0 && player.auraEmpoweredSkill ? 1.25 : 1.0;
      const skillReach =
        ((kind === 'shockwave' ? 5.6 : kind === 'hammer_send' ? 4.6 : 4.1) + sizeExtra) *
        auraSkillMult;

      if (distPE <= skillReach) {
        enemy.lastHitBySkillSeq = player.skillHitSeq;
        const fx = Math.sin(player.slashYaw);
        const fz = Math.cos(player.slashYaw);
        const invDist = distPE > 0.001 ? 1 / distPE : 0;
        const kx = invDist > 0 ? dxPE * invDist : fx;
        const kz = invDist > 0 ? dzPE * invDist : fz;
        const isEnh = player.skillType === 'enhanced';
        const bossKbScale = enemy.isBoss ? 0.62 : 1.0;

        let dmg = 14;
        let hitWeight: HitWeight = 2;
        let hitstop = 0.055;

        if (kind === 'launch') {
          dmg = isPurple ? 16 : isEnh ? 16 : 14;
          hitWeight = isPurple ? 3 : 2;
          hitstop = isPurple ? 0.068 : 0.055;
        } else if (kind === 'diag_send') {
          dmg = 24;
          hitWeight = 3;
          hitstop = 0.09;
        } else if (kind === 'air_hit1' || kind === 'air_hit2') {
          dmg = 14;
          hitWeight = 2;
          hitstop = 0.052;
        } else if (kind === 'shockwave') {
          dmg = 26;
          hitWeight = 3;
          hitstop = 0.09;
        } else if (kind === 'hammer_slam') {
          dmg = 28;
          hitWeight = 3;
          hitstop = 0.092;
        } else if (kind === 'upper1') {
          dmg = 14;
          hitWeight = 2;
          hitstop = 0.048;
        } else if (kind === 'upper2') {
          dmg = 15;
          hitWeight = 2;
          hitstop = 0.052;
        } else if (kind === 'upper3') {
          dmg = 16;
          hitWeight = 3;
          hitstop = 0.062;
        } else if (kind === 'hammer_send') {
          dmg = 34;
          hitWeight = 3;
          hitstop = 0.098;
        } else if (kind === 'gun_melee') {
          dmg = 16;
          hitWeight = 2;
          hitstop = 0.06;
        }

        dmg *= auraSkillMult;
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlashTimer = 0.16;
        pushDamagePopup(
          feedback,
          enemy.x,
          enemy.y + enemy.cubeSize + 0.6,
          enemy.z,
          dmg,
          auraSkillMult > 1 ? 'mega' : 'skill',
        );

        if (enemy.hp <= 0) {
          hitWeight = 5;
          hitstop = 0.105;
          feedback.deathStartSeq += 1;
          enemy.armoredWindupActive = false;
          enemy.consecutiveStaggers = 0;
          enemy.phase = 'dying';
          enemy.phaseDuration = DYING_DURATION;
          enemy.phaseTimer = DYING_DURATION;
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;
          enemy.airSuspendTimer = 0;
          enemy.vx = kx * (kind === 'hammer_send' ? 26.0 : 22.0) * bossKbScale;
          enemy.vz = kz * (kind === 'hammer_send' ? 26.0 : 22.0) * bossKbScale;
          enemy.vy = Math.max(enemy.vy, 4.8);
        } else if (enemy.armoredWindupActive) {
          enemy.microDelayTimer = ARMORED_MICRO_DELAY;
          enemy.x += kx * 0.1 * bossKbScale;
          enemy.z += kz * 0.1 * bossKbScale;
        } else {
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 0;
          enemy.microDelayTimer = 0;

          if (kind === 'launch') {
            enemy.phase = 'airborne';
            enemy.phaseDuration = 0;
            enemy.phaseTimer = 0;
            enemy.airSuspendTimer = 0;
            enemy.y = Math.max(enemy.y, enemy.groundY + 0.25);
            enemy.vy = isPurple ? 11.8 : isEnh ? 12.8 : 11.2;
            enemy.vx = kx * 2.0 * bossKbScale;
            enemy.vz = kz * 2.0 * bossKbScale;
          } else if (kind === 'diag_send') {
            enemy.phase = 'airborne';
            enemy.airSuspendTimer = 0;
            enemy.vx = fx * 17.5 * bossKbScale;
            enemy.vz = fz * 17.5 * bossKbScale;
            enemy.vy = -9.5;
          } else if (kind === 'hammer_slam') {
            enemy.phase = 'airborne';
            enemy.airSuspendTimer = 0;
            enemy.vx = fx * 15.5 * bossKbScale;
            enemy.vz = fz * 15.5 * bossKbScale;
            enemy.vy = -12.5;
          } else if (kind === 'upper1' || kind === 'upper2' || kind === 'upper3') {
            // Triple grounded uppercut juggle — lifts enemy higher each hit!
            enemy.phase = 'airborne';
            enemy.phaseDuration = 0;
            enemy.phaseTimer = 0;
            enemy.airSuspendTimer = 0.08;
            enemy.y = Math.max(enemy.y, enemy.groundY + 0.35);
            enemy.vy = kind === 'upper1' ? 9.6 : kind === 'upper2' ? 10.6 : 11.8;
            enemy.vx = fx * 1.6 * bossKbScale;
            enemy.vz = fz * 1.6 * bossKbScale;
            // Keep juggled enemy cleanly in front of hammer player
            const pullX = player.x + fx * (1.7 + sizeExtra);
            const pullZ = player.z + fz * (1.7 + sizeExtra);
            enemy.x = enemy.x * 0.5 + pullX * 0.5;
            enemy.z = enemy.z * 0.5 + pullZ * 0.5;
          } else if (kind === 'hammer_send') {
            // Massive forward home-run blast + 3.5s STUN + +1 Purple Heavy Smash Stack!
            enemy.phase = 'stunned';
            enemy.stunTimer = 3.5;
            enemy.phaseDuration = 3.5;
            enemy.phaseTimer = 3.5;
            enemy.airSuspendTimer = 0;
            enemy.vx = fx * 20.0 * bossKbScale;
            enemy.vz = fz * 20.0 * bossKbScale;
            enemy.vy = 0;
            player.hammerSmashStacks += 1;
            feedback.stunSeq += 1;
          } else if (kind === 'air_hit1' || kind === 'air_hit2') {
            enemy.phase = 'airborne';
            enemy.airSuspendTimer = 0.24;
            enemy.vy = 0;
            enemy.vx = 0;
            enemy.vz = 0;
            enemy.y = Math.max(enemy.y, player.y);
            const desiredX = player.x + fx * (1.55 + sizeExtra);
            const desiredZ = player.z + fz * (1.55 + sizeExtra);
            enemy.x = enemy.x * 0.4 + desiredX * 0.6;
            enemy.z = enemy.z * 0.4 + desiredZ * 0.6;
          } else if (kind === 'shockwave') {
            enemy.phase = 'airborne';
            enemy.airSuspendTimer = 0;
            enemy.y = Math.max(enemy.y, enemy.groundY + 0.14);
            enemy.vx = kx * 18.5 * bossKbScale;
            enemy.vz = kz * 18.5 * bossKbScale;
            enemy.vy = 7.2;
          } else if (kind === 'gun_melee') {
            enemy.phase = 'stagger';
            enemy.phaseDuration = 0.42;
            enemy.phaseTimer = 0.42;
            enemy.vx = kx * 9.0 * bossKbScale;
            enemy.vz = kz * 9.0 * bossKbScale;
          }
        }

        feedback.hitstopTimer = Math.max(feedback.hitstopTimer, hitstop);
        feedback.hitstopDuration = Math.max(feedback.hitstopDuration, hitstop);
        feedback.hitSeq += 1;
        feedback.hitX = player.x * 0.35 + enemy.x * 0.65;
        feedback.hitY = enemy.y + enemy.cubeSize * 0.5;
        feedback.hitZ = player.z * 0.35 + enemy.z * 0.65;
        feedback.hitDirX = kx;
        feedback.hitDirZ = kz;
        feedback.hitWeight = hitWeight;
      }
    }

    // --- 3b-ii. Character-Specific Dash Attack Hit Processing ---
    if (
      isEnemyAlive(enemy) &&
      player.dashAttackHitSeq !== enemy.lastHitByDashSeq &&
      player.dashAttackHitKind !== 'none'
    ) {
      const dKind = player.dashAttackHitKind;
      const dReach =
        dKind === 'gun_spin'
          ? 7.5
          : (dKind === 'sword_slam' ? 4.5 : dKind === 'hammer_upper' ? 4.4 : 4.2) + sizeExtra;
      if (distPE <= dReach && Math.abs(player.y - enemy.y) < 2.6) {
        enemy.lastHitByDashSeq = player.dashAttackHitSeq;
        const fx = Math.sin(player.slashYaw);
        const fz = Math.cos(player.slashYaw);
        const invDist = distPE > 0.001 ? 1 / distPE : 0;
        const kx = invDist > 0 ? dxPE * invDist : fx;
        const kz = invDist > 0 ? dzPE * invDist : fz;
        const bossKbScale = enemy.isBoss ? 0.55 : enemy.kind === 'bruiser' ? 0.68 : 1.0;

        let dmg = 10;
        let energyGain = 5;
        let hitWeight: HitWeight = 2;
        let hitstop = 0.032;

        if (dKind === 'sword_thrust') {
          dmg = 10;
          energyGain = 5;
          player.swordAura = Math.min(100, player.swordAura + 6);
          hitWeight = 1;
          hitstop = 0.024;
        } else if (dKind === 'sword_slam') {
          dmg = 22;
          energyGain = 8;
          player.swordAura = Math.min(100, player.swordAura + 8);
          hitWeight = 3;
          hitstop = 0.072;
        } else if (dKind === 'hammer_upper') {
          dmg = 22;
          energyGain = 10;
          hitWeight = 3;
          hitstop = 0.068;
        } else if (dKind === 'gun_spin') {
          dmg = 7;
          energyGain = 3;
          hitWeight = 1;
          hitstop = 0.014;
        }

        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlashTimer = 0.14;
        player.energy = Math.min(player.maxEnergy, player.energy + energyGain);
        player.charEnergies[player.activeChar] = player.energy;
        pushDamagePopup(feedback, enemy.x, enemy.y + enemy.cubeSize + 0.5, enemy.z, dmg, 'normal');

        if (enemy.hp <= 0) {
          hitWeight = 5;
          hitstop = 0.105;
          feedback.deathStartSeq += 1;
          enemy.phase = 'dying';
          enemy.phaseDuration = DYING_DURATION;
          enemy.phaseTimer = DYING_DURATION;
          enemy.vx = kx * 20.0 * bossKbScale;
          enemy.vz = kz * 20.0 * bossKbScale;
        } else if (dKind === 'hammer_upper' && !enemy.armoredWindupActive) {
          enemy.phase = 'airborne';
          enemy.airSuspendTimer = 0;
          enemy.y = Math.max(enemy.y, enemy.groundY + 0.25);
          enemy.vy = 11.5;
          enemy.vx = kx * 3.5 * bossKbScale;
          enemy.vz = kz * 3.5 * bossKbScale;
        } else if (dKind === 'sword_slam' && !enemy.armoredWindupActive) {
          enemy.phase = 'stagger';
          enemy.phaseDuration = 0.4;
          enemy.phaseTimer = 0.4;
          enemy.vx = kx * 14.0 * bossKbScale;
          enemy.vz = kz * 14.0 * bossKbScale;
        } else if (!enemy.armoredWindupActive && enemy.kind !== 'bruiser' && !enemy.isBoss) {
          enemy.vx += kx * 3.5 * bossKbScale;
          enemy.vz += kz * 3.5 * bossKbScale;
        }

        feedback.hitstopTimer = Math.max(feedback.hitstopTimer, hitstop);
        feedback.hitstopDuration = Math.max(feedback.hitstopDuration, hitstop);
        feedback.hitSeq += 1;
        feedback.hitX = player.x * 0.35 + enemy.x * 0.65;
        feedback.hitY = enemy.y + enemy.cubeSize * 0.5;
        feedback.hitZ = player.z * 0.35 + enemy.z * 0.65;
        feedback.hitDirX = kx;
        feedback.hitDirZ = kz;
        feedback.hitWeight = hitWeight;
      }
    }

    // Blue Enhanced Plunge vertical co-slam
    if (
      player.skillPhase === 'plunge' &&
      enemy.phase === 'airborne' &&
      distPE < 3.6 + sizeExtra
    ) {
      enemy.vx = 0;
      enemy.vz = 0;
      enemy.vy = -25.0;
      enemy.airSuspendTimer = 0;
      enemy.y = Math.max(enemy.groundY, Math.min(enemy.y, player.y + 0.15));
    }

    // Periodic anti-stunlock poise attack timer
    if (
      distPE <= 7.8 + sizeExtra &&
      isEnemyAlive(enemy) &&
      enemy.phase !== 'windup' &&
      enemy.phase !== 'attack'
    ) {
      enemy.poiseAttackTimer = Math.max(0, enemy.poiseAttackTimer - dt);
      if (
        enemy.poiseAttackTimer <= 0 &&
        distPE <= 6.8 + sizeExtra &&
        enemy.y <= enemy.groundY + 0.35
      ) {
        const toPX = player.x - enemy.x;
        const toPZ = player.z - enemy.z;
        const dEP = Math.hypot(toPX, toPZ);
        const dX = dEP > 0.001 ? toPX / dEP : Math.sin(enemy.yaw);
        const dZ = dEP > 0.001 ? toPZ / dEP : Math.cos(enemy.yaw);
        forceArmoredWindup(enemy, dX, dZ);
      }
    }

    // --- 3c. Strict Timing-Based Perfect Dodge Check ---
    const inStrictWindupWindow =
      enemy.phase === 'windup' &&
      enemy.telegraphFlashActive &&
      enemy.telegraphProgress >= PERFECT_DODGE_MIN_TELEGRAPH;
    const inStrictAttackWindow =
      enemy.phase === 'attack' &&
      !enemy.attackBlocked &&
      enemy.phaseDuration > 0 &&
      enemy.phaseTimer >= enemy.phaseDuration * 0.45;
    const dodgeRange =
      enemy.kind === 'bruiser' && enemy.attackVariant === 1
        ? BRUISER_SLAM_RADIUS + 0.55
        : PERFECT_DODGE_RANGE + sizeExtra;

    if (
      isEnemyAlive(enemy) &&
      enemy.kind !== 'shooter' &&
      player.dashTimer >= PERFECT_DODGE_FRESH_DASH_MIN &&
      player.dashSeq !== lastProcessedDashSeq &&
      !enemy.perfectDodgedThisAttack &&
      (inStrictWindupWindow || inStrictAttackWindow) &&
      distPE < dodgeRange
    ) {
      lastProcessedDashSeq = player.dashSeq;
      enemy.perfectDodgedThisAttack = true;
      player.invulnTimer = Math.max(player.invulnTimer, 0.45);

      let quality: number;
      let targetScale: number;
      let duration: number;

      if (enemy.phase === 'attack' || enemy.telegraphProgress >= 0.85) {
        const tightNorm =
          enemy.phase === 'attack'
            ? 1.0
            : Math.min(1, (enemy.telegraphProgress - 0.85) / 0.15);
        quality = 0.88 + 0.12 * tightNorm;
        targetScale = 0.13;
        duration = 0.68;
      } else {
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

    // --- 3d. Enemy AI & Phases (4 Distinct Archetypes: cube, shooter, bruiser, striker) ---
    if (!wasMicroDelayed && enemy.microDelayTimer <= 0) {
      if (enemy.attackCooldown > 0) {
        enemy.attackCooldown = Math.max(0, enemy.attackCooldown - worldDt);
      }

      const toPX = player.x - enemy.x;
      const toPZ = player.z - enemy.z;
      const distEP = Math.hypot(toPX, toPZ);
      const dirToPX = distEP > 0.001 ? toPX / distEP : Math.sin(enemy.yaw);
      const dirToPZ = distEP > 0.001 ? toPZ / distEP : Math.cos(enemy.yaw);

      if (enemy.phase === 'chase') {
        enemy.telegraphFlashActive = false;
        enemy.telegraphProgress = 0;

        // Only engage if within reasonable height & distance (24u aggro radius; 26u for Shooter)
        const aggroDist = enemy.kind === 'shooter' ? 26.0 : 24.0;
        const maxVertDiff = enemy.kind === 'shooter' ? 5.5 : 4.5;
        if (distEP > aggroDist || Math.abs(player.y - enemy.y) > maxVertDiff) {
          const damp = Math.max(0, 1 - 10 * worldDt);
          enemy.vx *= damp;
          enemy.vz *= damp;
        } else {
          const targetYaw = Math.atan2(dirToPX, dirToPZ);
          const yawDiff = wrapAngle(targetYaw - enemy.yaw);
          const turnRate =
            enemy.kind === 'striker'
              ? ENEMY_TURN_SPEED * 1.45
              : enemy.kind === 'bruiser'
                ? ENEMY_TURN_SPEED * 0.72
                : ENEMY_TURN_SPEED;
          const maxTurn = turnRate * worldDt;
          if (Math.abs(yawDiff) <= maxTurn) {
            enemy.yaw = targetYaw;
          } else {
            enemy.yaw = wrapAngle(enemy.yaw + Math.sign(yawDiff) * maxTurn);
          }

          enemy.tacticalTimer -= worldDt;
          if (enemy.tacticalTimer <= 0) {
            pickNextEnemyTacticalBeat(enemy);
          }

          const rightX = -dirToPZ;
          const rightZ = dirToPX;
          let targetVx = 0;
          let targetVz = 0;

          if (enemy.kind === 'shooter') {
            // Grounded Shooter: keeps mid-long range (9..16u), retreats if player closes in!
            if (distEP < 8.5) {
              targetVx = -dirToPX * 4.2 + rightX * enemy.strafeDir * 1.6;
              targetVz = -dirToPZ * 4.2 + rightZ * enemy.strafeDir * 1.6;
            } else if (distEP > 16.5) {
              targetVx = dirToPX * 4.0 + rightX * enemy.strafeDir * 0.8;
              targetVz = dirToPZ * 4.0 + rightZ * enemy.strafeDir * 0.8;
            } else {
              targetVx = rightX * enemy.strafeDir * 2.2;
              targetVz = rightZ * enemy.strafeDir * 2.2;
            }
          } else if (enemy.kind === 'striker') {
            // Speed Striker: fast aggressive flanking & closing (6.6 u/s chase / 7.6 u/s commit)!
            if (distEP > 5.8) {
              targetVx = dirToPX * 6.6 + rightX * enemy.strafeDir * 1.8;
              targetVz = dirToPZ * 6.6 + rightZ * enemy.strafeDir * 1.8;
            } else if (enemy.tacticalStance === 2 && enemy.attackCooldown <= 0.2) {
              targetVx = dirToPX * 7.6;
              targetVz = dirToPZ * 7.6;
            } else {
              const radialErr = distEP - 3.6;
              const radialPush = Math.max(-2.6, Math.min(3.2, radialErr * 1.5));
              targetVx = dirToPX * radialPush + rightX * enemy.strafeDir * 4.2;
              targetVz = dirToPZ * radialPush + rightZ * enemy.strafeDir * 4.2;
            }
          } else if (enemy.kind === 'bruiser') {
            // Heavy Bruiser: relentless armored march
            const marchSpeed = enemy.tacticalStance === 2 ? 4.8 : 3.9;
            targetVx = dirToPX * marchSpeed + rightX * enemy.strafeDir * 0.65;
            targetVz = dirToPZ * marchSpeed + rightZ * enemy.strafeDir * 0.65;
          } else {
            // Classic Cube tactical footwork
            if (distEP > ENEMY_FAR_DIST + sizeExtra) {
              targetVx = dirToPX * ENEMY_CHASE_SPEED + rightX * enemy.strafeDir * 0.75;
              targetVz = dirToPZ * ENEMY_CHASE_SPEED + rightZ * enemy.strafeDir * 0.75;
            } else if (enemy.tacticalStance === 2 && enemy.attackCooldown <= 0.18) {
              targetVx = dirToPX * ENEMY_COMMIT_SPEED;
              targetVz = dirToPZ * ENEMY_COMMIT_SPEED;
            } else if (distEP < ENEMY_TOO_CLOSE_DIST + sizeExtra && enemy.attackCooldown > 0) {
              targetVx =
                -dirToPX * ENEMY_BACKSTEP_SPEED + rightX * enemy.strafeDir * ENEMY_STRAFE_SPEED * 0.75;
              targetVz =
                -dirToPZ * ENEMY_BACKSTEP_SPEED + rightZ * enemy.strafeDir * ENEMY_STRAFE_SPEED * 0.75;
            } else if (enemy.tacticalStance === 1) {
              const radialErr = distEP - (ENEMY_IDEAL_RANGE + sizeExtra);
              const radialPush = Math.max(-1.4, Math.min(1.8, radialErr * 1.1));
              targetVx = dirToPX * radialPush + rightX * enemy.strafeDir * 0.75;
              targetVz = dirToPZ * radialPush + rightZ * enemy.strafeDir * 0.75;
            } else {
              const radialErr = distEP - (ENEMY_IDEAL_RANGE + sizeExtra);
              const radialPush = Math.max(-2.0, Math.min(2.4, radialErr * 1.25));
              targetVx =
                dirToPX * radialPush + rightX * enemy.strafeDir * ENEMY_STRAFE_SPEED;
              targetVz =
                dirToPZ * radialPush + rightZ * enemy.strafeDir * ENEMY_STRAFE_SPEED;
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

          // Trigger windup per archetype
          let shouldAttack = false;
          if (enemy.attackCooldown <= 0) {
            if (enemy.kind === 'shooter') {
              shouldAttack = distEP <= 20.0;
            } else if (enemy.kind === 'crane_boss') {
              const triggerDist = enemy.attackVariant === 3 ? 16.0 : 6.4;
              shouldAttack = distEP <= triggerDist;
            } else if (enemy.kind === 'bruiser') {
              const triggerDist = enemy.attackVariant === 0 ? 6.6 : 4.1;
              shouldAttack = distEP <= triggerDist + sizeExtra;
            } else if (enemy.kind === 'striker') {
              shouldAttack = distEP <= 4.35;
            } else {
              shouldAttack =
                (enemy.tacticalStance === 2 && distEP <= ENEMY_ATTACK_TRIGGER_DIST + sizeExtra) ||
                distEP <= ENEMY_TOO_CLOSE_DIST + 0.4 + sizeExtra;
            }
          }

          if (shouldAttack) {
            const wDur = getWindupDurationForKind(enemy.kind);
            enemy.phase = 'windup';
            enemy.phaseDuration = wDur;
            enemy.phaseTimer = wDur;
            enemy.telegraphFlashActive = false;
            enemy.telegraphProgress = 0;
            enemy.perfectDodgedThisAttack = false;
            enemy.attackHitPlayer = false;
            enemy.attackBlocked = false;
            enemy.comboStrikesLeft = enemy.kind === 'striker' ? 1 : 0;
            enemy.attackDirX = dirToPX;
            enemy.attackDirZ = dirToPZ;
            pickNextEnemyTacticalBeat(enemy);
          }
        }
      } else if (enemy.phase === 'windup') {
        const wasFlashing = enemy.telegraphFlashActive;
        enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);
        const damp = Math.max(0, 1 - 12 * worldDt);
        enemy.vx *= damp;
        enemy.vz *= damp;

        if (enemy.phaseTimer > TELEGRAPH_WINDOW) {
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
          enemy.telegraphFlashActive = false;
          enemy.telegraphProgress = 1;
          enemy.attackSeq += 1;
          enemy.attackHitPlayer = false;
          enemy.attackBlocked = false;

          if (enemy.kind === 'crane_boss') {
            // Zone 6 《침식 크레인 코어》 4 Distinct Patterns (0=Sweep, 1=Slam, 2=360° Spin, 3=5-Bolt Fan)
            if (enemy.attackVariant === 0) {
              enemy.phaseDuration = 0.38;
              enemy.phaseTimer = 0.38;
              enemy.bossBoomAngle = -1.3;
              enemy.bossBoomLift = 0.1;
              enemy.vx = enemy.attackDirX * 8.0;
              enemy.vz = enemy.attackDirZ * 8.0;
            } else if (enemy.attackVariant === 1) {
              enemy.phaseDuration = 0.34;
              enemy.phaseTimer = 0.34;
              enemy.bossBoomAngle = 0;
              enemy.bossBoomLift = 0.0;
              enemy.vx = enemy.attackDirX * 4.5;
              enemy.vz = enemy.attackDirZ * 4.5;
              bruiserSlamVfx.x = enemy.x + enemy.attackDirX * 2.4;
              bruiserSlamVfx.y = enemy.groundY;
              bruiserSlamVfx.z = enemy.z + enemy.attackDirZ * 2.4;
              bruiserSlamVfx.timer = bruiserSlamVfx.duration;
            } else if (enemy.attackVariant === 2) {
              enemy.phaseDuration = 0.56;
              enemy.phaseTimer = 0.56;
              enemy.bossBoomAngle = 0;
              enemy.bossBoomLift = 0.08;
              enemy.vx = enemy.attackDirX * 5.0;
              enemy.vz = enemy.attackDirZ * 5.0;
            } else {
              // Variant 3: Core Prism 5-Bolt Fan Barrage!
              enemy.phaseDuration = 0.28;
              enemy.phaseTimer = 0.28;
              const baseYaw = Math.atan2(enemy.attackDirX, enemy.attackDirZ);
              for (let k = -2; k <= 2; k++) {
                const a = baseYaw + k * 0.22;
                const dxB = Math.sin(a);
                const dzB = Math.cos(a);
                spawnEnemyBolt(
                  enemy.x + dxB * 2.2,
                  enemy.y + 1.35,
                  enemy.z + dzB * 2.2,
                  dxB,
                  dzB,
                );
              }
              enemy.vx = 0;
              enemy.vz = 0;
            }
          } else if (enemy.kind === 'shooter') {
            // Fire glowing 3D neon energy bolt from grounded waist height!
            const spawnX = enemy.x + enemy.attackDirX * (enemy.cubeSize * 0.65);
            const spawnZ = enemy.z + enemy.attackDirZ * (enemy.cubeSize * 0.65);
            spawnEnemyBolt(
              spawnX,
              enemy.y + enemy.cubeSize * 0.55,
              spawnZ,
              enemy.attackDirX,
              enemy.attackDirZ,
            );
            enemy.phaseDuration = 0.18;
            enemy.phaseTimer = 0.18;
            enemy.vx = -enemy.attackDirX * 2.4;
            enemy.vz = -enemy.attackDirZ * 2.4;
          } else if (enemy.kind === 'bruiser') {
            if (enemy.attackVariant === 0) {
              // Variant 0: Heavy Forward Bull-Charge!
              enemy.phaseDuration = BRUISER_CHARGE_DURATION;
              enemy.phaseTimer = BRUISER_CHARGE_DURATION;
              enemy.vx = enemy.attackDirX * BRUISER_CHARGE_SPEED;
              enemy.vz = enemy.attackDirZ * BRUISER_CHARGE_SPEED;
            } else {
              // Variant 1: Ground-Slam Neon AoE Shockwave (3.8u radius)!
              enemy.phaseDuration = BRUISER_SLAM_DURATION;
              enemy.phaseTimer = BRUISER_SLAM_DURATION;
              enemy.vx = enemy.attackDirX * 3.5;
              enemy.vz = enemy.attackDirZ * 3.5;
              bruiserSlamVfx.x = enemy.x;
              bruiserSlamVfx.y = enemy.groundY;
              bruiserSlamVfx.z = enemy.z;
              bruiserSlamVfx.timer = bruiserSlamVfx.duration;
            }
          } else if (enemy.kind === 'striker') {
            // Rapid 2-Hit Flurry Strike 1!
            enemy.phaseDuration = STRIKER_FLURRY_DURATION;
            enemy.phaseTimer = STRIKER_FLURRY_DURATION;
            enemy.vx = enemy.attackDirX * STRIKER_FLURRY_SPEED;
            enemy.vz = enemy.attackDirZ * STRIKER_FLURRY_SPEED;
          } else {
            // Classic Cube Dash-Slash
            enemy.phaseDuration = ATTACK_DURATION;
            enemy.phaseTimer = ATTACK_DURATION;
            enemy.vx = enemy.attackDirX * ATTACK_LUNGE_SPEED;
            enemy.vz = enemy.attackDirZ * ATTACK_LUNGE_SPEED;
          }
        }
      } else if (enemy.phase === 'attack') {
        enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);

        if (enemy.attackBlocked) {
          // Weapon-Clash Offset freeze -> immediately recoils hard backward into 0.75s heavy stagger!
          enemy.vx = 0;
          enemy.vz = 0;
          if (enemy.phaseTimer <= 0) {
            enemy.armoredWindupActive = false;
            enemy.phase = 'stagger';
            enemy.phaseDuration = 0.75;
            enemy.phaseTimer = 0.75;
            enemy.telegraphFlashActive = false;
            enemy.telegraphProgress = 0;
            const recoil = enemy.isBoss ? 15.0 : enemy.kind === 'bruiser' ? 17.5 : 19.5;
            enemy.vx = -enemy.attackDirX * recoil;
            enemy.vz = -enemy.attackDirZ * recoil;
          }
        } else {
          const dur = Math.max(0.01, enemy.phaseDuration);
          const t = 1 - enemy.phaseTimer / dur;

          if (enemy.kind === 'crane_boss') {
            if (enemy.attackVariant === 0) {
              enemy.bossBoomAngle = -1.3 + t * 2.6;
            } else if (enemy.attackVariant === 2) {
              enemy.bossBoomAngle = t * Math.PI * 2;
            }
            const damp = Math.max(0, 1 - 10 * worldDt);
            enemy.vx *= damp;
            enemy.vz *= damp;
          } else if (enemy.kind === 'shooter') {
            const damp = Math.max(0, 1 - 12 * worldDt);
            enemy.vx *= damp;
            enemy.vz *= damp;
          } else if (enemy.kind === 'bruiser' && enemy.attackVariant === 0) {
            // Relentless bull-charge speed
            const chargeSpd = BRUISER_CHARGE_SPEED * (1 - 0.22 * t);
            enemy.vx = enemy.attackDirX * chargeSpd;
            enemy.vz = enemy.attackDirZ * chargeSpd;
          } else if (enemy.kind === 'bruiser' && enemy.attackVariant === 1) {
            // Ground slam deceleration
            const damp = Math.max(0, 1 - 14 * worldDt);
            enemy.vx *= damp;
            enemy.vz *= damp;
          } else if (enemy.kind === 'striker') {
            const flurrySpd = STRIKER_FLURRY_SPEED * (1 - 0.25 * t);
            enemy.vx = enemy.attackDirX * flurrySpd;
            enemy.vz = enemy.attackDirZ * flurrySpd;
          } else {
            const lungeSpeed = ATTACK_LUNGE_SPEED * (1 - 0.35 * t);
            enemy.vx = enemy.attackDirX * lungeSpeed;
            enemy.vz = enemy.attackDirZ * lungeSpeed;
          }

          // Hit check against player (Skipped for shooter & crane_boss variant 3 since bolts deal the hit!)
          const isRangedOnly =
            enemy.kind === 'shooter' || (enemy.kind === 'crane_boss' && enemy.attackVariant === 3);
          const hitRadius =
            enemy.kind === 'crane_boss'
              ? 6.0
              : enemy.kind === 'bruiser' && enemy.attackVariant === 1
                ? BRUISER_SLAM_RADIUS
                : enemy.kind === 'bruiser'
                  ? ATTACK_HIT_DIST + sizeExtra + 0.35
                  : ATTACK_HIT_DIST + sizeExtra;

          if (
            !isRangedOnly &&
            !enemy.attackHitPlayer &&
            player.invulnTimer <= 0 &&
            distEP < hitRadius &&
            Math.abs(player.y - enemy.y) < 2.2
          ) {
            enemy.attackHitPlayer = true;
            const pushX = distEP > 0.001 ? toPX / distEP : enemy.attackDirX;
            const pushZ = distEP > 0.001 ? toPZ / distEP : enemy.attackDirZ;
            const kb = enemy.isBoss ? 16.5 : enemy.kind === 'bruiser' ? 14.5 : 9.5;
            const dmg = enemy.isBoss ? 24 : enemy.kind === 'bruiser' ? 20 : 14;
            applyDamageToPlayer(player, dmg, pushX, pushZ, kb, feedback);
          }

          if (enemy.phaseTimer <= 0) {
            // Striker Rapid 2-Hit Flurry: immediately chain 2nd strike unless blocked!
            if (enemy.kind === 'striker' && enemy.comboStrikesLeft > 0) {
              enemy.comboStrikesLeft -= 1;
              enemy.yaw = Math.atan2(dirToPX, dirToPZ);
              enemy.attackDirX = dirToPX;
              enemy.attackDirZ = dirToPZ;
              enemy.phaseDuration = STRIKER_FLURRY_DURATION + 0.02;
              enemy.phaseTimer = enemy.phaseDuration;
              enemy.attackSeq += 1;
              enemy.attackHitPlayer = false;
              enemy.perfectDodgedThisAttack = false;
              enemy.vx = enemy.attackDirX * (STRIKER_FLURRY_SPEED + 1.0);
              enemy.vz = enemy.attackDirZ * (STRIKER_FLURRY_SPEED + 1.0);
            } else {
              if (enemy.kind === 'bruiser') {
                enemy.attackVariant = enemy.attackVariant === 0 ? 1 : 0;
              } else if (enemy.kind === 'crane_boss') {
                enemy.attackVariant = (enemy.attackVariant + 1) % 4;
                enemy.bossBoomAngle = 0;
                enemy.bossBoomLift = 0.25;
              }
              enemy.armoredWindupActive = false;
              enemy.phase = 'recover';
              const recDur =
                enemy.kind === 'crane_boss'
                  ? 0.72
                  : enemy.kind === 'bruiser'
                    ? 0.65
                    : enemy.kind === 'shooter'
                      ? 0.58
                      : enemy.kind === 'striker'
                        ? 0.44
                        : RECOVER_DURATION;
              enemy.phaseDuration = recDur;
              enemy.phaseTimer = recDur;
              enemy.telegraphFlashActive = false;
              enemy.telegraphProgress = 0;
            }
          }
        }
      } else if (enemy.phase === 'recover') {
        enemy.phaseTimer = Math.max(0, enemy.phaseTimer - worldDt);
        const damp = Math.max(0, 1 - 14 * worldDt);
        enemy.vx *= damp;
        enemy.vz *= damp;

        if (enemy.phaseTimer <= 0) {
          enemy.phase = 'chase';
          enemy.attackCooldown =
            enemy.kind === 'shooter'
              ? 0.95
              : enemy.kind === 'bruiser'
                ? 0.62
                : enemy.kind === 'crane_boss'
                  ? 0.62
                  : enemy.kind === 'striker'
                    ? 0.5
                    : ATTACK_COOLDOWN;
        }
      } else if (enemy.phase === 'stunned') {
        enemy.stunTimer = Math.max(0, enemy.stunTimer - worldDt);
        enemy.phaseTimer = enemy.stunTimer;
        const damp = Math.max(0, 1 - 10 * worldDt);
        enemy.vx *= damp;
        enemy.vz *= damp;
        if (enemy.stunTimer <= 0) {
          enemy.phase = 'chase';
          enemy.attackCooldown = 0.45;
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

        if (enemy.y <= enemy.groundY) {
          enemy.y = enemy.groundY;
          if (enemy.vy < -6.0 && player.skillPhase !== 'plunge') {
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

        if (enemy.y > enemy.groundY || enemy.vy !== 0) {
          enemy.vy -= 28.0 * dyingDt;
          enemy.y += enemy.vy * dyingDt;
          if (enemy.y <= enemy.groundY) {
            enemy.y = enemy.groundY;
            enemy.vy = enemy.vy < -4.0 ? -enemy.vy * 0.35 : 0;
          }
        }

        if (enemy.phaseTimer <= 0) {
          enemy.phase = 'dead_burst';
          enemy.phaseDuration = DEAD_BURST_DURATION;
          enemy.phaseTimer = DEAD_BURST_DURATION;
          enemy.vx = 0;
          enemy.vy = 0;
          enemy.vz = 0;
          enemy.y = enemy.groundY;
          feedback.deathBurstSeq += 1;
        }
      } else if (enemy.phase === 'dead_burst') {
        const burstDt = Math.max(worldDt, dt * 0.65);
        enemy.phaseTimer = Math.max(0, enemy.phaseTimer - burstDt);
        if (enemy.phaseTimer <= 0) {
          // Permanently dead — NO respawn!
          enemy.phase = 'dead';
          enemy.phaseTimer = 0;
        }
      }

      if (enemy.phase !== 'dying' && enemy.phase !== 'dead_burst' && enemy.phase !== 'dead') {
        enemy.x += enemy.vx * worldDt;
        enemy.z += enemy.vz * worldDt;
      }
    }

    // Soft player-enemy separation
    if (
      isEnemyAlive(enemy) &&
      player.dashTimer <= 0 &&
      player.swapEntryTimer <= 0 &&
      player.parryRushTimer <= 0 &&
      Math.abs(player.y - enemy.y) < 1.25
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

    // Resolve enemy XZ against 7-zone walkable map & ground elevation
    if (enemy.phase !== 'dead_burst' && enemy.phase !== 'dead') {
      const isDying = enemy.phase === 'dying';
      resolveMapPosition(
        enemy.prevX,
        enemy.prevZ,
        enemy.x,
        enemy.z,
        enemy.cubeSize * 0.5,
        enemyMapOut,
      );
      enemy.x = enemyMapOut.x;
      enemy.z = enemyMapOut.z;
      enemy.groundY = enemyMapOut.floorY;

      if (enemyMapOut.clampedX) {
        enemy.vx = isDying ? -enemy.vx * 0.55 : 0;
      }
      if (enemyMapOut.clampedZ) {
        enemy.vz = isDying ? -enemy.vz * 0.55 : 0;
      }

      if (enemy.phase !== 'airborne' && enemy.phase !== 'dying') {
        if (enemy.y <= enemy.groundY + 0.45 && enemy.vy <= 0) {
          enemy.y = enemy.groundY;
          enemy.vy = 0;
        } else {
          enemy.vy -= 28.0 * worldDt;
          enemy.y += enemy.vy * worldDt;
          if (enemy.y <= enemy.groundY) {
            enemy.y = enemy.groundY;
            enemy.vy = 0;
          }
        }
      } else if (enemy.y < enemy.groundY) {
        enemy.y = enemy.groundY;
        if (enemy.vy < 0) enemy.vy = 0;
      }
    }
  }

  // Soft enemy-to-enemy separation for nearby active enemies so they never stack cleanly on top of each other
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    if (!isEnemyAlive(a)) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      if (!isEnemyAlive(b) || Math.abs(a.y - b.y) > 1.5) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minSep = (a.cubeSize + b.cubeSize) * 0.65;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.0001 && dSq < minSep * minSep) {
        const d = Math.sqrt(dSq);
        const push = (minSep - d) * 0.45;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
  }
}

/**
 * Legacy single-enemy wrapper for backward compatibility.
 */
export function stepCombat3D(
  player: Player3DState,
  enemy: Enemy3DState,
  time: TimeDilationState,
  bounds: ArenaBounds3D,
  dt: number,
  feedback: HitFeedbackState,
): void {
  stepEnemiesCombat3D(player, [enemy], time, bounds, dt, feedback);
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

    const fade = Math.pow(t, 0.6);
    const hot = Math.pow(t, 2.5);
    const r = Math.min(1, 1.0 * fade);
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

function createStarBladeGeometry(length: number, width: number): THREE.BufferGeometry {
  const hl = length * 0.5;
  const hw = width * 0.5;
  const positions = new Float32Array([0, hl, 0, hw, 0, 0, 0, -hl, 0, -hw, 0, 0]);
  const indices = [0, 1, 2, 0, 2, 3];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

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
 * Creates ultra-lightweight pooled visuals for ALL 13 Hollow enemies:
 * - Shared geometries (1 BoxGeometry, 1 EdgesGeometry, 1 OctahedronGeometry, 1 PlaneGeometry)
 * - Lightweight MeshLambertMaterial / MeshBasicMaterial ONLY (ZERO PBR MeshStandardMaterial!)
 * - 1 shared pool of impact sparks, shock ring, cut-flash, pulse ring, & death data-shard burst!
 * Zero per-frame allocations!
 */
export function createEnemyPoolVisuals(
  enemies: readonly Enemy3DState[],
): EnemyPoolVisuals3D {
  const root = new THREE.Group();
  root.name = 'HollowEnemyPoolRoot';

  // --- Shared Geometries (allocated ONCE across all 15 enemies across 4 archetypes!) ---
  const sharedCubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const sharedCubeEdgesGeo = new THREE.EdgesGeometry(sharedCubeGeo);

  // Shooter: strictly grounded hexagonal obsidian prism sitting squarely on floor (height 1.0 -> center y = 0.5)
  const sharedShooterGeo = new THREE.CylinderGeometry(0.42, 0.56, 1.0, 6);
  const sharedShooterEdgesGeo = new THREE.EdgesGeometry(sharedShooterGeo);
  const sharedLaserGeo = new THREE.BoxGeometry(0.055, 0.055, 1.0);
  sharedLaserGeo.translate(0, 0, 0.5);

  // Bruiser: stocky, towering rectangular obsidian monolith (height 1.32 -> center y = 0.66)
  const sharedBruiserGeo = new THREE.BoxGeometry(1.18, 1.32, 0.92);
  const sharedBruiserEdgesGeo = new THREE.EdgesGeometry(sharedBruiserGeo);

  // Striker: sleek 4-sided pyramid/wedge spike (height 1.35 -> center y = 0.675)
  const sharedStrikerGeo = new THREE.ConeGeometry(0.62, 1.35, 4);
  const sharedStrikerEdgesGeo = new THREE.EdgesGeometry(sharedStrikerGeo);

  const sharedShardGeo = new THREE.OctahedronGeometry(1, 0);
  const sharedGlowDiscGeo = new THREE.PlaneGeometry(2.5, 2.5);
  const sharedGlowDiscTex = createEnemyGlowDiscTexture();
  const sharedMainBladeGeo = createStarBladeGeometry(3.1, 0.24);
  const sharedDiagBladeGeo = createStarBladeGeometry(1.9, 0.15);
  const sharedCoreStarGeo = new THREE.OctahedronGeometry(0.24, 0);
  const sharedStarRingGeo = new THREE.RingGeometry(0.72, 0.84, 24);
  const sharedEnemyArcGeo = createEnemyAttackArcGeometry(0.78, 1.95, Math.PI * 0.86, 20);
  const sharedHpBgGeo = new THREE.PlaneGeometry(1.32, 0.14);
  const sharedHpFillGeo = new THREE.PlaneGeometry(1.25, 0.095);
  sharedHpFillGeo.translate(0.625, 0, 0);

  // Shared Shooter 3D Neon Bolt geometries & materials (8-bolt reusable pool)
  const sharedBoltCoreGeo = new THREE.OctahedronGeometry(0.18, 0);
  sharedBoltCoreGeo.scale(1.0, 1.0, 3.2);
  const sharedBoltSheathGeo = new THREE.OctahedronGeometry(0.32, 0);
  sharedBoltSheathGeo.scale(1.0, 1.0, 3.6);
  const sharedBoltCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sharedBoltSheathMat = new THREE.MeshBasicMaterial({
    color: 0xff2af5,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const boltGroups: THREE.Group[] = [];
  for (let b = 0; b < MAX_BOLTS; b++) {
    const bg = new THREE.Group();
    bg.visible = false;
    const core = new THREE.Mesh(sharedBoltCoreGeo, sharedBoltCoreMat);
    const sheath = new THREE.Mesh(sharedBoltSheathGeo, sharedBoltSheathMat);
    bg.add(sheath);
    bg.add(core);
    root.add(bg);
    boltGroups.push(bg);
  }

  // Shared Red Dual-Pistol Player Bullet pool (20 normal bolts + 1 giant Heavy Neon Rail-Bullet!)
  const pBulletCoreGeo = new THREE.OctahedronGeometry(0.11, 0);
  pBulletCoreGeo.scale(1.0, 1.0, 4.4);
  const pBulletSheathGeo = new THREE.OctahedronGeometry(0.21, 0);
  pBulletSheathGeo.scale(1.0, 1.0, 4.8);
  const pBulletCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pBulletSheathMat = new THREE.MeshBasicMaterial({
    color: 0xff2e55,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const playerBulletGroups: THREE.Group[] = [];
  for (let i = 0; i < MAX_PLAYER_BULLETS; i++) {
    const pbg = new THREE.Group();
    pbg.visible = false;
    pbg.add(new THREE.Mesh(pBulletSheathGeo, pBulletSheathMat));
    pbg.add(new THREE.Mesh(pBulletCoreGeo, pBulletCoreMat));
    root.add(pbg);
    playerBulletGroups.push(pbg);
  }

  // Dedicated Giant Heavy Neon Rail-Bullet mesh
  const heavyRailGroup = new THREE.Group();
  heavyRailGroup.visible = false;
  const heavyCoreGeo = new THREE.OctahedronGeometry(0.32, 0);
  heavyCoreGeo.scale(1.0, 1.0, 6.2);
  const heavySheathGeo = new THREE.OctahedronGeometry(0.56, 0);
  heavySheathGeo.scale(1.0, 1.0, 6.6);
  const heavyRingGeo = new THREE.RingGeometry(0.45, 0.72, 20);
  const heavySheathMat = new THREE.MeshBasicMaterial({
    color: 0xff1a4b,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const heavyRingMat = new THREE.MeshBasicMaterial({
    color: 0xff6b81,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  heavyRailGroup.add(new THREE.Mesh(heavySheathGeo, heavySheathMat));
  heavyRailGroup.add(new THREE.Mesh(heavyCoreGeo, pBulletCoreMat));
  const heavyRingMesh = new THREE.Mesh(heavyRingGeo, heavyRingMat);
  heavyRingMesh.position.z = -0.7;
  heavyRailGroup.add(heavyRingMesh);
  root.add(heavyRailGroup);

  // Shared Bruiser Ground-Slam AoE Neon Shockwave Ring
  const slamRingGeo = new THREE.RingGeometry(0.55, 1.0, 36);
  const slamRingMat = new THREE.MeshBasicMaterial({
    color: 0xff2af5,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slamRingMesh = new THREE.Mesh(slamRingGeo, slamRingMat);
  slamRingMesh.rotation.x = -Math.PI * 0.5;
  slamRingMesh.visible = false;
  root.add(slamRingMesh);

  const slamInnerGeo = new THREE.RingGeometry(0.84, 0.96, 36);
  const slamInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slamInnerMesh = new THREE.Mesh(slamInnerGeo, slamInnerMat);
  slamRingMesh.add(slamInnerMesh);

  const sharedHpBgMat = new THREE.MeshBasicMaterial({
    color: 0x090b18,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sharedHpFillMat = new THREE.MeshBasicMaterial({
    color: 0xf43f8e,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sharedBossHpFillMat = new THREE.MeshBasicMaterial({
    color: 0xff2a85,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Shared iridescent rainbow shard materials (10 hue bands shared across all 15 enemies)
  const sharedRainbowMats: THREE.MeshLambertMaterial[] = [];
  for (let i = 0; i < CRYSTAL_SHARDS.length; i++) {
    sharedRainbowMats.push(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 1.35,
      }),
    );
  }
  const sharedHitWhiteShardMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Shared Stun Halo ring geometry & material (camera-facing billboard when enemy.stunTimer > 0)
  const sharedStunRingGeo = new THREE.RingGeometry(0.45, 0.62, 20);
  const sharedStunRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Shared Crane Boss sub-part geometries (Lambert/Basic ONLY)
  const craneLegGeo = new THREE.BoxGeometry(0.26, 0.55, 0.26);
  const craneBoomGeo = new THREE.BoxGeometry(0.24, 0.26, 2.35);
  craneBoomGeo.translate(0, 0, 1.15);
  const craneCoreGeo = new THREE.OctahedronGeometry(0.55, 0);
  const craneSteelMat = new THREE.MeshLambertMaterial({
    color: 0x1a1428,
    emissive: 0x3b0764,
    emissiveIntensity: 0.85,
  });
  const craneNeonTrimMat = new THREE.MeshBasicMaterial({ color: 0xff2a85 });

  interface EnemyUnitVisual {
    readonly unitGroup: THREE.Group;
    readonly cubeMesh: THREE.Mesh;
    readonly cubeMat: THREE.MeshLambertMaterial;
    readonly edgesMat: THREE.LineBasicMaterial;
    readonly shardMeshes: THREE.Mesh[];
    readonly centerYMult: number;
    readonly laserMesh: THREE.Mesh | null;
    readonly laserMat: THREE.MeshBasicMaterial | null;
    readonly boomPivot: THREE.Group | null;
    readonly boomArm: THREE.Group | null;
    readonly stunGroup: THREE.Group;
    readonly stunRing: THREE.Mesh;
    readonly glowDisc: THREE.Mesh;
    readonly glowDiscMat: THREE.MeshBasicMaterial;
    readonly telegraphGroup: THREE.Group;
    readonly starFace: THREE.Group;
    readonly starRing: THREE.Mesh;
    readonly starMainMat: THREE.MeshBasicMaterial;
    readonly starAccentMat: THREE.MeshBasicMaterial;
    readonly starRingMat: THREE.MeshBasicMaterial;
    readonly attackArcGroup: THREE.Group;
    readonly enemyArcMat: THREE.MeshBasicMaterial;
    readonly hpGroup: THREE.Group;
    readonly hpFillMesh: THREE.Mesh;
    wasBursting: boolean;
  }

  const units: EnemyUnitVisual[] = [];

  for (let idx = 0; idx < enemies.length; idx++) {
    const e = enemies[idx];
    const unitGroup = new THREE.Group();
    root.add(unitGroup);

    const bodyGeo =
      e.kind === 'shooter'
        ? sharedShooterGeo
        : e.kind === 'bruiser'
          ? sharedBruiserGeo
          : e.kind === 'striker'
            ? sharedStrikerGeo
            : sharedCubeGeo;
    const edgesGeo =
      e.kind === 'shooter'
        ? sharedShooterEdgesGeo
        : e.kind === 'bruiser'
          ? sharedBruiserEdgesGeo
          : e.kind === 'striker'
            ? sharedStrikerEdgesGeo
            : sharedCubeEdgesGeo;
    const centerYMult =
      e.kind === 'bruiser' ? 0.66 : e.kind === 'striker' ? 0.675 : 0.5;

    const cubeMat = new THREE.MeshLambertMaterial({
      color: e.isBoss ? 0x1a0628 : 0x12091f,
      emissive: e.isBoss ? 0x2a0845 : 0x1a092e,
      emissiveIntensity: 0.8,
    });
    const cubeMesh = new THREE.Mesh(bodyGeo, cubeMat);
    unitGroup.add(cubeMesh);

    const edgesMat = new THREE.LineBasicMaterial({
      color: e.isBoss ? 0xff2a85 : 0x8b5cf6,
    });
    const edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
    edgeLines.scale.setScalar(1.008);
    cubeMesh.add(edgeLines);

    // Archetype-specific iridescent rainbow crystal shards
    const shardList =
      e.kind === 'shooter'
        ? SHOOTER_SHARDS
        : e.kind === 'bruiser'
          ? BRUISER_SHARDS
          : e.kind === 'striker'
            ? STRIKER_SHARDS
            : CRYSTAL_SHARDS;
    const shardCount =
      e.kind === 'cube' ? (e.cubeSize >= 1.4 ? CRYSTAL_SHARDS.length : 8) : shardList.length;
    const shardMeshes: THREE.Mesh[] = [];
    for (let s = 0; s < shardCount; s++) {
      const spec = shardList[s];
      const shard = new THREE.Mesh(sharedShardGeo, sharedRainbowMats[s % sharedRainbowMats.length]);
      shard.position.set(spec.px, spec.py, spec.pz);
      shard.rotation.set(spec.rx, spec.ry, spec.rz);
      shard.scale.set(spec.sx, spec.sy, spec.sz);
      cubeMesh.add(shard);
      shardMeshes.push(shard);
    }

    // Pre-allocated Crane Boss 4-legged base + rotating crane boom + hanging rainbow crystal wrecking-core!
    let boomPivot: THREE.Group | null = null;
    let boomArm: THREE.Group | null = null;
    if (e.kind === 'crane_boss') {
      const legOffsets: readonly [number, number][] = [
        [0.52, 0.52],
        [-0.52, 0.52],
        [0.52, -0.52],
        [-0.52, -0.52],
      ];
      for (let l = 0; l < legOffsets.length; l++) {
        const leg = new THREE.Mesh(craneLegGeo, craneSteelMat);
        leg.position.set(legOffsets[l][0], -0.32, legOffsets[l][1]);
        cubeMesh.add(leg);
      }
      boomPivot = new THREE.Group();
      boomPivot.position.set(0, 0.56, 0);
      cubeMesh.add(boomPivot);

      boomArm = new THREE.Group();
      boomPivot.add(boomArm);

      const boomMesh = new THREE.Mesh(craneBoomGeo, craneSteelMat);
      boomArm.add(boomMesh);

      const boomTrim = new THREE.Mesh(craneBoomGeo, craneNeonTrimMat);
      boomTrim.scale.set(1.12, 0.25, 1.01);
      boomTrim.position.y = 0.14;
      boomArm.add(boomTrim);

      const coreMesh = new THREE.Mesh(craneCoreGeo, sharedRainbowMats[0]);
      coreMesh.position.set(0, -0.45, 2.25);
      boomArm.add(coreMesh);
      shardMeshes.push(coreMesh);
    }

    // Pre-allocated Stun Halo billboard
    const stunGroup = new THREE.Group();
    stunGroup.visible = false;
    const stunRing = new THREE.Mesh(sharedStunRingGeo, sharedStunRingMat);
    stunGroup.add(stunRing);
    unitGroup.add(stunGroup);

    // Pre-allocated thin neon laser aim-line mesh for Shooter units
    let laserMesh: THREE.Mesh | null = null;
    let laserMat: THREE.MeshBasicMaterial | null = null;
    if (e.kind === 'shooter') {
      laserMat = new THREE.MeshBasicMaterial({
        color: 0xff2a85,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      laserMesh = new THREE.Mesh(sharedLaserGeo, laserMat);
      laserMesh.visible = false;
      unitGroup.add(laserMesh);
    }

    const glowDiscMat = new THREE.MeshBasicMaterial({
      map: sharedGlowDiscTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowDisc = new THREE.Mesh(sharedGlowDiscGeo, glowDiscMat);
    glowDisc.rotation.x = -Math.PI * 0.5;
    unitGroup.add(glowDisc);

    // Telegraph Cross-Star Flash
    const telegraphGroup = new THREE.Group();
    telegraphGroup.visible = false;
    unitGroup.add(telegraphGroup);

    const starFace = new THREE.Group();
    starFace.rotation.x = -0.58;
    telegraphGroup.add(starFace);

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

    const vBlade = new THREE.Mesh(sharedMainBladeGeo, starMainMat);
    starFace.add(vBlade);
    const hBlade = new THREE.Mesh(sharedMainBladeGeo, starMainMat);
    hBlade.rotation.z = Math.PI * 0.5;
    starFace.add(hBlade);
    const dBlade1 = new THREE.Mesh(sharedDiagBladeGeo, starAccentMat);
    dBlade1.rotation.z = Math.PI * 0.25;
    starFace.add(dBlade1);
    const dBlade2 = new THREE.Mesh(sharedDiagBladeGeo, starAccentMat);
    dBlade2.rotation.z = -Math.PI * 0.25;
    starFace.add(dBlade2);
    const starRing = new THREE.Mesh(sharedStarRingGeo, starRingMat);
    starFace.add(starRing);
    const starCore = new THREE.Mesh(sharedCoreStarGeo, starMainMat);
    starFace.add(starCore);

    // Enemy Attack Arc
    const attackArcGroup = new THREE.Group();
    attackArcGroup.visible = false;
    unitGroup.add(attackArcGroup);

    const enemyArcMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const enemyArcMesh = new THREE.Mesh(sharedEnemyArcGeo, enemyArcMat);
    attackArcGroup.add(enemyArcMesh);

    // Minimal Diegetic 3D HP Strip
    const hpGroup = new THREE.Group();
    hpGroup.rotation.x = -0.62;
    unitGroup.add(hpGroup);

    const hpBgMesh = new THREE.Mesh(sharedHpBgGeo, sharedHpBgMat);
    hpGroup.add(hpBgMesh);

    const hpFillMesh = new THREE.Mesh(
      sharedHpFillGeo,
      e.isBoss ? sharedBossHpFillMat : sharedHpFillMat,
    );
    hpFillMesh.position.set(-0.625, 0, 0.006);
    hpGroup.add(hpFillMesh);

    units.push({
      unitGroup,
      cubeMesh,
      cubeMat,
      edgesMat,
      shardMeshes,
      centerYMult,
      laserMesh,
      laserMat,
      boomPivot,
      boomArm,
      stunGroup,
      stunRing,
      glowDisc,
      glowDiscMat,
      telegraphGroup,
      starFace,
      starRing,
      starMainMat,
      starAccentMat,
      starRingMat,
      attackArcGroup,
      enemyArcMat,
      hpGroup,
      hpFillMesh,
      wasBursting: false,
    });
  }

  // --- Shared Time-Freeze Pulse Ring ---
  const pulseRingGeo = new THREE.RingGeometry(0.68, 1.0, 40);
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
  pulseRing.visible = false;
  root.add(pulseRing);

  const innerPulseGeo = new THREE.RingGeometry(0.86, 0.94, 40);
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

  // --- Shared 28-Shard Data Explosion Pool (for any enemy entering dead_burst!) ---
  const shardBurstGroup = new THREE.Group();
  shardBurstGroup.visible = false;
  root.add(shardBurstGroup);

  const dataSquareGeo = new THREE.PlaneGeometry(0.32, 0.32);
  const dataBarGeo = new THREE.BoxGeometry(0.46, 0.075, 0.075);
  const dataCubeGeo = new THREE.BoxGeometry(0.21, 0.21, 0.21);

  const burstRingGeo = new THREE.RingGeometry(0.45, 0.92, 32);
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
  burstCoreMesh.position.y = 0.65;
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
    0x22f3ff, 0xff1fd4, 0xffffff, 0xffe600, 0xa855f7, 0x38ff9c,
  ];
  const dataShards: DataShardParticle[] = [];
  for (let i = 0; i < DATA_SHARD_COUNT; i++) {
    const geom =
      i % 3 === 0 ? dataSquareGeo : i % 3 === 1 ? dataBarGeo : dataCubeGeo;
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

  let burstTimer = 0;
  let burstDuration = DEAD_BURST_DURATION;
  let burstOriginX = 0;
  let burstOriginY = 0;
  let burstOriginZ = 0;
  let burstScaleMult = 1.0;

  // --- Shared 18-Spark Impact Pool + Slash Cut Flash + Shock Ring ---
  const impactSparksGroup = new THREE.Group();
  root.add(impactSparksGroup);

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

  const impactRingGeo = new THREE.RingGeometry(0.45, 0.72, 28);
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

  // Pre-allocated Colors (zero allocations!)
  const sparkColorCyan = new THREE.Color(0x22f3ff);
  const sparkColorWhite = new THREE.Color(0xffffff);
  const sparkColorSky = new THREE.Color(0x38bdf8);
  const sparkColorMagenta = new THREE.Color(0xff2ef5);
  const sparkColorGold = new THREE.Color(0xffd23f);
  const sparkColorGoldWhite = new THREE.Color(0xfff5b8);

  const baseBodyColor = new THREE.Color(0x12091f);
  const bossBodyColor = new THREE.Color(0x1a0628);
  const baseBodyEmissive = new THREE.Color(0x1a092e);
  const bossBodyEmissive = new THREE.Color(0x2a0845);
  const hitBodyEmissive = new THREE.Color(0xffeff8);
  const baseEdgeColor = new THREE.Color(0x8b5cf6);
  const bossEdgeColor = new THREE.Color(0xff2a85);
  const armoredEdgeColor = new THREE.Color(0xffc83d);
  const hitEdgeColor = new THREE.Color(0xffffff);
  const boltBaseColor = new THREE.Color(0xff2af5);
  const tmpDesatGray = new THREE.Color();

  function desaturateInPlace(col: THREE.Color, amount: number): void {
    const luma = col.r * 0.299 + col.g * 0.587 + col.b * 0.114;
    tmpDesatGray.setRGB(luma * 0.94, luma * 0.98, Math.min(1, luma * 1.06));
    col.lerp(tmpDesatGray, amount);
  }
  const strobePalette: readonly THREE.Color[] = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xff00b8),
    new THREE.Color(0x00f6ff),
    new THREE.Color(0xfff000),
    new THREE.Color(0x9d00ff),
    new THREE.Color(0xff1a4b),
  ];

  let lastSparkHitSeq = 0;
  let cutFlashTimer = 0;
  let cutFlashDuration = 0.14;
  let cutFlashBaseScale = 1.0;
  let cutFlashAngle = 0.45;
  let impactRingTimer = 0;
  const impactRingDuration = 0.16;
  let impactRingBaseScale = 1.0;
  let sparkFloorY = 0;
  let lastRenderTimeSec =
    typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;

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
    } else if (w === 5 || w === 3) {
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
    enemyList: readonly Enemy3DState[],
    time: TimeDilationState,
    alpha: number,
    feedback?: HitFeedbackState,
    cameraQuat?: THREE.Quaternion,
  ): void {
    const nowSec =
      typeof performance !== 'undefined' ? performance.now() * 0.001 : lastRenderTimeSec;
    const vfxDt = Math.min(0.05, Math.max(0, nowSec - lastRenderTimeSec));
    lastRenderTimeSec = nowSec;

    // World desaturation amount during Perfect Dodge slow-mo (player stays 100% vivid neon!)
    const desat =
      Math.min(1, Math.max(0, (1 - time.worldTimeScale) / 0.85)) * 0.78;

    // Update shared iridescent rainbow crystal hue bands ONCE per frame (slows & desaturates with world time!)
    let refClock = 0;
    for (let i = 0; i < enemyList.length; i++) {
      if (isEnemyAlive(enemyList[i])) {
        refClock = enemyList[i].worldClock;
        break;
      }
    }
    const hueBase = (refClock * 0.38) % 1;
    for (let s = 0; s < sharedRainbowMats.length; s++) {
      const mat = sharedRainbowMats[s];
      const hue = (hueBase + CRYSTAL_SHARDS[s].hueOffset) % 1;
      const emHue = (hue + 0.09) % 1;
      mat.color.setHSL(hue, 0.95, 0.58);
      mat.emissive.setHSL(emHue, 1.0, 0.52);
      if (desat > 0.01) {
        desaturateInPlace(mat.color, desat);
        desaturateInPlace(mat.emissive, desat);
      }
    }

    sharedBoltSheathMat.color.copy(boltBaseColor);
    if (desat > 0.01) {
      desaturateInPlace(sharedBoltSheathMat.color, desat);
    }

    // Trigger shared Impact Sparks + Cut Flash + Shock Ring on hitSeq increment
    if (feedback && feedback.hitSeq !== lastSparkHitSeq) {
      lastSparkHitSeq = feedback.hitSeq;
      const hitFloor = sampleFloorY(feedback.hitX, feedback.hitZ);
      let hitY = hitFloor > -1.5 ? hitFloor : 0;
      // Match vertical height if an airborne enemy was struck
      for (let i = 0; i < enemyList.length; i++) {
        const e = enemyList[i];
        if (e.hitFlashTimer >= 0.12 && Math.hypot(e.x - feedback.hitX, e.z - feedback.hitZ) < 2.2) {
          hitY = e.y;
          break;
        }
      }
      triggerImpactBurst(feedback, hitY);
    }

    // Advance shared 18 Impact Sparks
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

    // Advance shared Slash Cut Flash
    if (cutFlashTimer > 0) {
      cutFlashTimer = Math.max(0, cutFlashTimer - vfxDt);
      const t = 1 - cutFlashTimer / cutFlashDuration;
      const pop = t < 0.22 ? 0.55 + (t / 0.22) * 0.65 : 1.2 - (t - 0.22) * 0.22;
      const pinch = t < 0.25 ? 1.0 : Math.max(0.05, 1 - (t - 0.25) / 0.75);
      const fade = Math.pow(Math.max(0, 1 - t), 1.45);
      cutFlashGroup.visible = cutFlashTimer > 0;
      if (cameraQuat) {
        cutFlashGroup.quaternion.copy(cameraQuat);
        cutFlashFace.rotation.x = 0;
      }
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

    // Advance shared Impact Shock Ring
    if (impactRingTimer > 0) {
      impactRingTimer = Math.max(0, impactRingTimer - vfxDt);
      const rt = 1 - impactRingTimer / impactRingDuration;
      const rEase = 1 - Math.pow(1 - rt, 3);
      const rScale = (0.45 + rEase * 1.85) * impactRingBaseScale;
      impactRingMesh.visible = impactRingTimer > 0;
      if (cameraQuat) {
        impactRingMesh.quaternion.copy(cameraQuat);
      }
      impactRingMesh.scale.setScalar(rScale);
      impactRingMat.opacity = Math.pow(Math.max(0, 1 - rt), 1.4) * 0.94;
    } else {
      impactRingMesh.visible = false;
    }

    // Advance shared Time-Freeze Pulse Ring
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

    // --- Update Reusable 8-Bolt Shooter Projectile Visuals ---
    for (let b = 0; b < MAX_BOLTS; b++) {
      const bolt = BOLT_POOL[b];
      const bg = boltGroups[b];
      if (!bolt.active) {
        bg.visible = false;
        continue;
      }
      bg.visible = true;
      const bx = bolt.prevX + (bolt.x - bolt.prevX) * alpha;
      const by = bolt.prevY + (bolt.y - bolt.prevY) * alpha;
      const bz = bolt.prevZ + (bolt.z - bolt.prevZ) * alpha;
      bg.position.set(bx, by, bz);
      bg.rotation.set(0, bolt.yaw, nowSec * 14.0);
    }

    // --- Update Reusable Red Dual-Pistol Player Bullet Visuals (20 normal + 1 giant heavy rail-bullet) ---
    for (let i = 0; i < MAX_PLAYER_BULLETS; i++) {
      const pb = PLAYER_BULLET_POOL[i];
      const pbg = playerBulletGroups[i];
      if (!pb.active) {
        pbg.visible = false;
        continue;
      }
      pbg.visible = true;
      const px = pb.prevX + (pb.x - pb.prevX) * alpha;
      const py = pb.prevY + (pb.y - pb.prevY) * alpha;
      const pz = pb.prevZ + (pb.z - pb.prevZ) * alpha;
      pbg.position.set(px, py, pz);
      pbg.rotation.set(0, pb.yaw, 0);
    }

    if (HEAVY_RAIL_BULLET.active) {
      heavyRailGroup.visible = true;
      const hx =
        HEAVY_RAIL_BULLET.prevX +
        (HEAVY_RAIL_BULLET.x - HEAVY_RAIL_BULLET.prevX) * alpha;
      const hy =
        HEAVY_RAIL_BULLET.prevY +
        (HEAVY_RAIL_BULLET.y - HEAVY_RAIL_BULLET.prevY) * alpha;
      const hz =
        HEAVY_RAIL_BULLET.prevZ +
        (HEAVY_RAIL_BULLET.z - HEAVY_RAIL_BULLET.prevZ) * alpha;
      heavyRailGroup.position.set(hx, hy, hz);
      heavyRailGroup.rotation.set(0, HEAVY_RAIL_BULLET.yaw, nowSec * 18.0);
    } else {
      heavyRailGroup.visible = false;
    }

    // --- Advance Shared Bruiser Ground-Slam AoE Shockwave Ring ---
    if (bruiserSlamVfx.timer > 0) {
      const st = 1 - bruiserSlamVfx.timer / bruiserSlamVfx.duration;
      const easeOut = 1 - Math.pow(1 - st, 3);
      const rScale = 0.65 + easeOut * (BRUISER_SLAM_RADIUS - 0.35);
      slamRingMesh.visible = true;
      slamRingMesh.position.set(bruiserSlamVfx.x, bruiserSlamVfx.y + 0.06, bruiserSlamVfx.z);
      slamRingMesh.scale.set(rScale, rScale, 1);
      const fade = Math.pow(Math.max(0, 1 - st), 1.4);
      slamRingMat.opacity = 0.92 * fade;
      slamInnerMat.opacity = 0.96 * fade;
    } else {
      slamRingMesh.visible = false;
    }

    // --- Update Each Enemy Unit Visual ---
    const count = Math.min(enemyList.length, units.length);
    for (let i = 0; i < count; i++) {
      const enemy = enemyList[i];
      const u = units[i];

      if (enemy.phase === 'dead') {
        u.unitGroup.visible = false;
        if (u.laserMesh) u.laserMesh.visible = false;
        u.wasBursting = false;
        continue;
      }

      if (enemy.phase === 'dead_burst') {
        u.unitGroup.visible = false;
        if (u.laserMesh) u.laserMesh.visible = false;
        if (!u.wasBursting) {
          u.wasBursting = true;
          burstOriginX = enemy.x;
          burstOriginY = enemy.groundY;
          burstOriginZ = enemy.z;
          burstDuration = DEAD_BURST_DURATION;
          burstTimer = DEAD_BURST_DURATION;
          burstScaleMult = enemy.isBoss ? 1.55 : enemy.cubeSize >= 1.4 ? 1.25 : 1.0;
        }
        continue;
      }

      u.wasBursting = false;
      u.unitGroup.visible = true;

      const ix = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
      const iy = enemy.prevY + (enemy.y - enemy.prevY) * alpha;
      const iz = enemy.prevZ + (enemy.z - enemy.prevZ) * alpha;
      const iYaw = enemy.prevYaw + wrapAngle(enemy.yaw - enemy.prevYaw) * alpha;
      const cs = enemy.cubeSize;
      const halfCube = cs * u.centerYMult;
      const heightAboveGround = Math.max(0, iy - enemy.groundY);

      if (enemy.phase === 'dying') {
        u.hpGroup.visible = false;
        u.telegraphGroup.visible = false;
        u.attackArcGroup.visible = false;
        if (u.laserMesh) u.laserMesh.visible = false;

        const dyingElapsed = Math.max(0, enemy.phaseDuration - enemy.phaseTimer);
        const dyingT =
          enemy.phaseDuration > 0 ? Math.min(1, dyingElapsed / enemy.phaseDuration) : 1;
        const amp = (0.08 + 0.24 * dyingT) * (cs / ENEMY_CUBE_SIZE);
        const jx = (Math.sin(dyingElapsed * 173) + Math.cos(dyingElapsed * 293) * 0.6) * amp;
        const jy = Math.abs(Math.sin(dyingElapsed * 137)) * (0.14 + 0.24 * dyingT);
        const jz = (Math.cos(dyingElapsed * 197) + Math.sin(dyingElapsed * 251) * 0.6) * amp;

        u.cubeMesh.position.set(ix + jx, iy + halfCube + jy, iz + jz);
        u.cubeMesh.rotation.set(
          Math.sin(dyingElapsed * 95) * 0.38 * (0.35 + dyingT),
          iYaw + dyingElapsed * 9.5,
          Math.cos(dyingElapsed * 113) * 0.38 * (0.35 + dyingT),
        );
        u.cubeMesh.scale.set(
          cs * (1 + Math.sin(dyingElapsed * 160) * 0.38 * (0.3 + dyingT)),
          cs * (1 + Math.cos(dyingElapsed * 190) * 0.42 * (0.3 + dyingT)),
          cs * (1 + Math.sin(dyingElapsed * 145 + 1.4) * 0.38 * (0.3 + dyingT)),
        );
        u.glowDisc.position.set(ix, enemy.groundY + 0.02, iz);
        u.glowDisc.scale.setScalar(cs * Math.max(0.45, 1 - heightAboveGround * 0.14));

        const strobeIdx = Math.floor(dyingElapsed * 42) % strobePalette.length;
        u.cubeMat.color.copy(strobePalette[(strobeIdx + 1) % strobePalette.length]);
        u.cubeMat.emissive.copy(strobePalette[strobeIdx]);
        u.cubeMat.emissiveIntensity = 2.6 + 2.0 * dyingT;
        u.edgesMat.color.copy(strobePalette[(strobeIdx + 2) % strobePalette.length]);

        for (let s = 0; s < u.shardMeshes.length; s++) {
          u.shardMeshes[s].material = sharedHitWhiteShardMat;
        }
        continue;
      }

      // Normal alive rendering
      u.hpGroup.visible = true;

      let jitterX = 0;
      let jitterZ = 0;
      let squashAmp = 0;
      if (enemy.microDelayTimer > 0) {
        const jPhase = enemy.microDelayTimer * 180;
        jitterX += Math.sin(jPhase) * 0.065;
        jitterZ += Math.cos(jPhase * 1.3) * 0.065;
      }

      if (feedback && enemy.hitFlashTimer > 0 && (feedback.hitstopTimer > 0 || enemy.hitFlashTimer > 0)) {
        const w = feedback.hitWeight;
        const weightAmp = w === 1 ? 0.68 : w === 2 ? 0.95 : w === 3 ? 1.55 : w === 4 ? 1.45 : 1.8;
        const inHitstop = feedback.hitstopTimer > 0;
        const decay = inHitstop ? 1.0 : Math.min(1, enemy.hitFlashTimer / 0.14) * 0.65;
        const perpX = -feedback.hitDirZ;
        const perpZ = feedback.hitDirX;
        const vibWave = Math.sin(nowSec * 165) * (inHitstop ? 0.15 : 0.085) * weightAmp * decay;
        jitterX += perpX * vibWave;
        jitterZ += perpZ * vibWave;
        squashAmp = 0.18 * weightAmp * decay;
      }

      u.cubeMesh.position.set(ix + jitterX, iy + halfCube, iz + jitterZ);
      u.cubeMesh.rotation.set(0, iYaw, 0);
      u.glowDisc.position.set(ix, enemy.groundY + 0.02, iz);
      u.glowDisc.scale.setScalar(cs * Math.max(0.45, 1 - heightAboveGround * 0.14));
      u.glowDiscMat.opacity = Math.max(0.2, 0.72 - heightAboveGround * 0.16);

      let sx = 1;
      let sy = 1;
      let sz = 1;
      if (enemy.phase === 'airborne') {
        u.cubeMesh.rotation.x = Math.max(-0.55, Math.min(0.55, -enemy.vy * 0.04));
        u.cubeMesh.rotation.z = Math.sin(enemy.worldClock * 11) * 0.22;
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
        u.cubeMesh.rotation.z = Math.sin(st * Math.PI * 3) * 0.14 * st;
      }

      if (squashAmp > 0) {
        sx *= 1 + squashAmp * 0.85;
        sy *= 1 + squashAmp * 0.55;
        sz *= Math.max(0.62, 1 - squashAmp * 1.15);
      }
      u.cubeMesh.scale.set(cs * sx, cs * sy, cs * sz);

      const isHitFlashing = enemy.hitFlashTimer > 0;
      if (isHitFlashing) {
        u.cubeMat.color.copy(enemy.isBoss ? bossBodyColor : baseBodyColor);
        u.cubeMat.emissive.copy(hitBodyEmissive);
        u.cubeMat.emissiveIntensity = 1.9;
        u.edgesMat.color.copy(hitEdgeColor);
        for (let s = 0; s < u.shardMeshes.length; s++) {
          u.shardMeshes[s].material = sharedHitWhiteShardMat;
        }
      } else {
        u.cubeMat.color.copy(enemy.isBoss ? bossBodyColor : baseBodyColor);
        u.cubeMat.emissive.copy(enemy.isBoss ? bossBodyEmissive : baseBodyEmissive);
        u.cubeMat.emissiveIntensity =
          enemy.telegraphFlashActive || enemy.armoredWindupActive ? 1.2 : 0.8;
        u.edgesMat.color.copy(
          enemy.telegraphFlashActive || enemy.armoredWindupActive
            ? armoredEdgeColor
            : enemy.isBoss
              ? bossEdgeColor
              : baseEdgeColor,
        );
        if (desat > 0.01) {
          desaturateInPlace(u.cubeMat.color, desat);
          desaturateInPlace(u.cubeMat.emissive, desat);
          desaturateInPlace(u.edgesMat.color, desat);
        }
        for (let s = 0; s < u.shardMeshes.length; s++) {
          u.shardMeshes[s].material = sharedRainbowMats[s % sharedRainbowMats.length];
        }
      }

      // Animate Crane Boss boom arm
      if (u.boomPivot && u.boomArm) {
        u.boomPivot.rotation.y = enemy.bossBoomAngle;
        u.boomArm.rotation.x = -enemy.bossBoomLift;
      }

      // Stun Halo camera-facing billboard
      if (enemy.stunTimer > 0) {
        u.stunGroup.visible = true;
        u.stunGroup.position.set(ix, iy + cs * (u.centerYMult * 2.0) + 0.35, iz);
        if (cameraQuat) u.stunGroup.quaternion.copy(cameraQuat);
        u.stunRing.rotation.z = nowSec * 5.5;
      } else {
        u.stunGroup.visible = false;
      }

      // Telegraph Cross-Star Flash (camera-facing billboard!)
      if (enemy.telegraphFlashActive) {
        const p = enemy.telegraphProgress;
        u.telegraphGroup.visible = true;
        u.telegraphGroup.position.set(ix, iy + cs * 1.08, iz);
        if (cameraQuat) {
          u.telegraphGroup.quaternion.copy(cameraQuat);
          u.starFace.rotation.x = 0;
        }
        const flareScale =
          (p < 0.22 ? 0.35 + (p / 0.22) * 0.95 : 1.3 - (p - 0.22) * 0.35) * cs;
        const pulse = 1 + Math.sin(p * Math.PI * 3) * 0.12;
        u.starFace.scale.setScalar(flareScale * pulse);
        u.starFace.rotation.z = p * 0.65;
        u.starRing.scale.setScalar(Math.max(0.3, 1.65 - p * 1.15));
        const flashAlpha = p < 0.12 ? p / 0.12 : 1.0;
        u.starMainMat.opacity = 0.96 * flashAlpha;
        u.starAccentMat.opacity = (0.75 + 0.25 * p) * flashAlpha;
        u.starRingMat.opacity = (0.55 + 0.45 * p) * flashAlpha;
      } else {
        u.telegraphGroup.visible = false;
      }

      // Shooter Grounded Laser Aim-Line during windup
      if (u.laserMesh && u.laserMat) {
        if (enemy.phase === 'windup') {
          u.laserMesh.visible = true;
          u.laserMesh.position.set(ix, iy + cs * 0.55, iz);
          u.laserMesh.rotation.set(0, iYaw, 0);
          const flashBoost = enemy.telegraphFlashActive ? 1 + enemy.telegraphProgress * 1.4 : 0.7;
          u.laserMesh.scale.set(flashBoost, flashBoost, 20.0);
          u.laserMat.color.copy(
            enemy.telegraphFlashActive && enemy.telegraphProgress >= PERFECT_DODGE_MIN_TELEGRAPH
              ? sparkColorWhite
              : sparkColorMagenta,
          );
          u.laserMat.opacity = enemy.telegraphFlashActive ? 0.92 : 0.45;
        } else {
          u.laserMesh.visible = false;
        }
      }

      // Enemy Attack Arc (skip for ranged Shooter bolt recoil; amplify for Bruiser/Striker!)
      if (enemy.kind !== 'shooter' && enemy.phase === 'attack' && enemy.phaseDuration > 0) {
        const t = Math.min(1, Math.max(0, 1 - enemy.phaseTimer / enemy.phaseDuration));
        const inv = 1 - t;
        const easeOut = 1 - inv * inv * inv;
        u.attackArcGroup.visible = true;
        u.attackArcGroup.position.set(ix, iy + halfCube * 1.02, iz);
        const swingDir = enemy.kind === 'striker' && enemy.comboStrikesLeft === 0 ? -1 : 1;
        u.attackArcGroup.rotation.set(0, iYaw + swingDir * (-0.75 + easeOut * 1.5), 0.08);
        const arcScale = (0.85 + easeOut * 0.35) * cs * (enemy.kind === 'bruiser' ? 1.25 : 1.0);
        u.attackArcGroup.scale.set(arcScale, cs, arcScale);
        u.enemyArcMat.opacity = enemy.attackBlocked ? 0.98 : 0.95 * (1 - t * 0.8);
      } else {
        u.attackArcGroup.visible = false;
      }

      // Minimal Diegetic 3D HP Strip (camera-facing billboard!)
      const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
      u.hpGroup.position.set(ix, iy + cs * (u.centerYMult * 2.0) + 0.72, iz);
      if (cameraQuat) u.hpGroup.quaternion.copy(cameraQuat);
      u.hpGroup.scale.setScalar(enemy.isBoss ? 1.55 : enemy.cubeSize >= 1.4 ? 1.2 : 1.0);
      u.hpFillMesh.scale.x = Math.max(0.001, hpRatio);
      u.hpFillMesh.visible = hpRatio > 0;
    }

    // --- Advance Shared Data-Shard Death Burst ---
    if (burstTimer > 0) {
      burstTimer = Math.max(0, burstTimer - vfxDt);
      const burstElapsed = burstDuration - burstTimer;
      shardBurstGroup.visible = burstTimer > 0;
      shardBurstGroup.position.set(burstOriginX, burstOriginY, burstOriginZ);

      if (burstElapsed < 0.32) {
        const bt = burstElapsed / 0.32;
        const bEase = 1 - Math.pow(1 - bt, 3);
        burstRingMesh.visible = true;
        const rScale = (0.55 + bEase * 4.9) * burstScaleMult;
        burstRingMesh.scale.set(rScale, rScale, 1);
        burstRingMat.opacity = (1 - bt) * 0.92;

        burstCoreMesh.visible = true;
        burstCoreMesh.scale.setScalar((0.75 + bEase * 1.9) * burstScaleMult);
        burstCoreMesh.rotation.set(bt * 4, bt * 6, 0);
        burstCoreMat.opacity = Math.pow(1 - bt, 1.8) * 0.95;
      } else {
        burstRingMesh.visible = false;
        burstCoreMesh.visible = false;
      }

      const gravity = 22.0;
      const startY = 0.65 * burstScaleMult;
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
        const disc = s.vy * s.vy + 2 * gravity * (startY - floorY);
        const tHit = (s.vy + Math.sqrt(disc)) / gravity;

        let py: number;
        let px: number;
        let pz: number;
        if (t <= tHit) {
          py = startY + s.vy * t - 0.5 * gravity * t * t;
          px = s.vx * t * burstScaleMult;
          pz = s.vz * t * burstScaleMult;
        } else {
          const dtAfter = t - tHit;
          const vImpact = gravity * tHit - s.vy;
          const vBounce = vImpact * 0.48;
          py = Math.max(floorY, floorY + vBounce * dtAfter - 0.5 * gravity * dtAfter * dtAfter);
          px = (s.vx * tHit + s.vx * 0.62 * dtAfter) * burstScaleMult;
          pz = (s.vz * tHit + s.vz * 0.62 * dtAfter) * burstScaleMult;
        }

        s.mesh.position.set(px, py, pz);
        s.mesh.rotation.set(
          s.rx0 + s.rxRate * t,
          s.ry0 + s.ryRate * t,
          s.rz0 + s.rzRate * t,
        );
        const shrink =
          lifeNorm < 0.62 ? 1.0 : Math.max(0.01, 1 - (lifeNorm - 0.62) / 0.38);
        s.mesh.scale.setScalar(s.baseScale * shrink * burstScaleMult);
        s.mat.opacity = Math.pow(Math.max(0, 1 - lifeNorm), 1.35);
      }
    } else {
      shardBurstGroup.visible = false;
    }
  }

  function dispose(): void {
    sharedCubeGeo.dispose();
    sharedCubeEdgesGeo.dispose();
    sharedShooterGeo.dispose();
    sharedShooterEdgesGeo.dispose();
    sharedLaserGeo.dispose();
    sharedBruiserGeo.dispose();
    sharedBruiserEdgesGeo.dispose();
    sharedStrikerGeo.dispose();
    sharedStrikerEdgesGeo.dispose();
    sharedShardGeo.dispose();
    sharedGlowDiscGeo.dispose();
    sharedGlowDiscTex.dispose();
    sharedMainBladeGeo.dispose();
    sharedDiagBladeGeo.dispose();
    sharedCoreStarGeo.dispose();
    sharedStarRingGeo.dispose();
    sharedEnemyArcGeo.dispose();
    sharedHpBgGeo.dispose();
    sharedHpFillGeo.dispose();
    sharedStunRingGeo.dispose();
    sharedStunRingMat.dispose();
    craneLegGeo.dispose();
    craneBoomGeo.dispose();
    craneCoreGeo.dispose();
    craneSteelMat.dispose();
    craneNeonTrimMat.dispose();
    sharedBoltCoreGeo.dispose();
    sharedBoltSheathGeo.dispose();
    sharedBoltCoreMat.dispose();
    sharedBoltSheathMat.dispose();
    pBulletCoreGeo.dispose();
    pBulletSheathGeo.dispose();
    pBulletCoreMat.dispose();
    pBulletSheathMat.dispose();
    heavyCoreGeo.dispose();
    heavySheathGeo.dispose();
    heavyRingGeo.dispose();
    heavySheathMat.dispose();
    heavyRingMat.dispose();
    slamRingGeo.dispose();
    slamRingMat.dispose();
    slamInnerGeo.dispose();
    slamInnerMat.dispose();
    sharedHpBgMat.dispose();
    sharedHpFillMat.dispose();
    sharedBossHpFillMat.dispose();
    sharedHitWhiteShardMat.dispose();
    for (let i = 0; i < sharedRainbowMats.length; i++) {
      sharedRainbowMats[i].dispose();
    }
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      u.cubeMat.dispose();
      u.edgesMat.dispose();
      if (u.laserMat) u.laserMat.dispose();
      u.glowDiscMat.dispose();
      u.starMainMat.dispose();
      u.starAccentMat.dispose();
      u.starRingMat.dispose();
      u.enemyArcMat.dispose();
    }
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
    updateVisuals,
    dispose,
  };
}
