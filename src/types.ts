/**
 * Shared 3D contracts for Neon Space.
 * Strictly zero per-frame allocations in hot simulation/render paths.
 * All state structs are plain serializable data (P2P-multiplayer friendly).
 */

export interface InputSnapshot {
  moveForward: boolean;       // W (camera-relative forward)
  moveBackward: boolean;      // S (camera-relative backward)
  moveLeft: boolean;          // A (camera-relative left)
  moveRight: boolean;         // D (camera-relative right)
  attackPressed: boolean;     // Mouse Left Click or K (edge press)
  attackHeld: boolean;        // Mouse Left Click or K (held for Red charge shot)
  dashPressed: boolean;       // Mouse Right Click or L
  skillPressed: boolean;      // E (Basic / Enhanced Skill)
  swapPressed: boolean;       // Space (Swap active character / Assist Parry)
  lockTogglePressed: boolean; // O (Test Lock-On camera toggle)
  restartPressed: boolean;    // R (Restart when all 3 characters defeated)
  /** Accumulated mouse look deltas since last fixed step (Pointer Lock) */
  lookDeltaX: number;
  lookDeltaY: number;
  /** Accumulated mouse wheel zoom delta since last fixed step (+ = zoom out, - = zoom in) */
  zoomDelta: number;
  pointerLocked: boolean;
}

export interface ArenaBounds3D {
  /** Legacy fallback / outer world half-extents */
  readonly halfX: number;
  readonly halfZ: number;
  readonly wallHeight: number;
}

export type SlopeAxis = 'none' | 'x' | 'z';

/**
 * Pure serializable walkable zone / ramp segment (P2P-friendly, zero Three.js refs).
 */
export interface WalkZone3D {
  readonly id: string;
  /** Zone group index (0..6) */
  readonly groupId: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly yStart: number;
  readonly yEnd: number;
  readonly slopeAxis: SlopeAxis;
  readonly circleCx?: number;
  readonly circleCz?: number;
  readonly circleRadius?: number;
}

export interface MapResolveOut {
  x: number;
  z: number;
  floorY: number;
  groupId: number;
  clampedX: boolean;
  clampedZ: boolean;
}

export type CharacterId = 0 | 1 | 2;

export type SkillType = 'none' | 'basic' | 'enhanced';

export type SkillPhase =
  | 'none'
  | 'launch'
  | 'jump'
  | 'diag_send'
  | 'air_hit1'
  | 'air_hit2'
  | 'plunge'
  | 'shockwave'
  | 'hammer_slam'
  | 'upper1'
  | 'upper2'
  | 'upper3'
  | 'hammer_send'
  | 'gun_melee'
  | 'gun_backdash'
  | 'gun_burst'
  | 'gun_heavy_shot';

export type SkillHitKind =
  | 'none'
  | 'launch'
  | 'diag_send'
  | 'air_hit1'
  | 'air_hit2'
  | 'shockwave'
  | 'hammer_slam'
  | 'upper1'
  | 'upper2'
  | 'upper3'
  | 'hammer_send'
  | 'gun_melee';

export type DashAttackPhase =
  | 'none'
  | 'sword_thrust'
  | 'sword_slam'
  | 'hammer_upper'
  | 'gun_spin';

export interface Player3DState {
  // Position in 3D (world Y >= groundY; cube center at Y + cubeSize / 2)
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  groundY: number;
  zoneGroupId: number;

  // Velocity in 3D
  vx: number;
  vy: number;
  vz: number;

  // Facing angle in radians (dirX = sin(yaw), dirZ = cos(yaw))
  yaw: number;
  prevYaw: number;

  readonly cubeSize: number;

  // 3-Character Party HP & Alive/Defeat state ([BLUE=100, PURPLE=140, RED=90])
  charHp: [number, number, number];
  readonly charMaxHp: readonly [number, number, number];
  isDefeated: boolean;

  // 3-Character Tag / Swapping state (0 = Blue Sword, 1 = Purple Hammer, 2 = Red Dual Pistols)
  activeChar: CharacterId;
  swapCooldown: number;
  swapFlashTimer: number;
  swapSeq: number;
  swapGhostTimer: number;
  swapGhostChar: CharacterId;
  swapGhostX: number;
  swapGhostY: number;
  swapGhostZ: number;
  swapGhostYaw: number;
  swapEntryTimer: number;
  swapEntryDirX: number;
  swapEntryDirZ: number;
  parryRushTimer: number;
  parryTargetX: number;
  parryTargetZ: number;
  parryRecoilTimer: number;
  parryRecoilDirX: number;
  parryRecoilDirZ: number;
  parrySpeedBlurTimer: number;
  charEnergies: [number, number, number];
  charSkillCooldowns: [number, number, number];

  // Dash & post-dash sprint state
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  dashSeq: number;
  isSprinting: boolean;

  // Character-Specific Dash Attack (triggered during dashTimer > 0, NOT sprint)
  dashAttackPhase: DashAttackPhase;
  dashAttackTimer: number;
  dashAttackDuration: number;
  dashAttackSubTimer: number;
  dashAttackHitsLeft: number;
  dashAttackHitSeq: number;
  dashAttackHitKind: 'none' | 'sword_thrust' | 'sword_slam' | 'hammer_upper' | 'gun_spin';
  dashAttackSpinAngle: number;

  // Forward slash attack & combo state
  attackTimer: number;
  attackDuration: number;
  attackCooldown: number;
  attackSeq: number;
  comboStep: number;
  comboResetTimer: number;
  attackBufferTimer: number;
  slashYaw: number;
  slashOriginX: number;
  slashOriginZ: number;
  attackIsCounter: boolean;
  hasAttackTarget: boolean;
  attackTargetX: number;
  attackTargetZ: number;

  // Character Unique Mechanics & Stacks
  /** Blue Sword: 0..100% Sword Aura (+0.5% move speed per 2% aura -> +25% at 100%) */
  swordAura: number;
  /** True when the currently executing Blue E-skill consumed 100% Sword Aura (+25% range & dmg) */
  auraEmpoweredSkill: boolean;
  /** True when the currently executing Blue normal attack consumed 100% Sword Aura (+35% range, pull + slam, 3.5x dmg) */
  auraEmpoweredNormal: boolean;
  /** Purple Hammer: Heavy Smash stacks (+1 on Enhanced E final hit; >=3 on Stunned enemy = 5x dmg & reset to 0) */
  hammerSmashStacks: number;
  /** Red Dual Pistols: Hold-to-charge mega bullet (0..2s charge, up to 5s hold, auto-fire at 5s, -50% speed while charging) */
  isChargingShot: boolean;
  chargeHoldTimer: number;
  chargeRatio: number; // 0..1

  // Dual-Pistol (Char 2 RED) ranged firing state
  shotSeq: number;
  shotIsHeavy: boolean;
  shotIsCharged: boolean;
  shotChargeRatio: number;
  shotIsCounter: boolean;
  /** True when shot originated from E-skill (grants 0 energy!) */
  shotFromSkill: boolean;
  shotFromLeft: boolean;
  shotOriginX: number;
  shotOriginY: number;
  shotOriginZ: number;
  shotDirX: number;
  shotDirZ: number;
  shotsRemaining: number;
  shotIntervalTimer: number;
  muzzleFlashTimer: number;
  enhancedUsedMelee: boolean;

  // E-Skill (Basic & Enhanced) & Energy state
  energy: number;
  readonly maxEnergy: number;
  readonly enhancedEnergyCost: number;
  skillCooldown: number;
  readonly skillCooldownMax: number;
  skillType: SkillType;
  skillPhase: SkillPhase;
  skillTimer: number;
  skillDuration: number;
  skillHitSeq: number;
  skillHitKind: SkillHitKind;
  shockwaveX: number;
  shockwaveZ: number;
  shockwaveTimer: number;
  shockwaveSeq: number;

  // Combat feedback timers (full player real-time)
  invulnTimer: number;
  hitFlashTimer: number;
  dodgeCounterTimer: number;
}

export interface AttackTarget3D {
  x: number;
  z: number;
  active: boolean;
}

export type EnemyKind = 'cube' | 'shooter' | 'bruiser' | 'striker' | 'crane_boss';

export type EnemyPhase =
  | 'chase'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'stunned'
  | 'airborne'
  | 'dying'
  | 'dead_burst'
  | 'dead'
  | 'respawn';

export interface Enemy3DState {
  readonly id: number;
  readonly kind: EnemyKind;
  readonly homeZoneId: number;
  readonly isBoss: boolean;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  groundY: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  prevYaw: number;
  readonly cubeSize: number;

  hp: number;
  readonly maxHp: number;
  phase: EnemyPhase;
  phaseTimer: number;
  phaseDuration: number;

  /** Stun status timer (3.5s from Purple Enhanced E final hit) */
  stunTimer: number;

  telegraphFlashActive: boolean;
  telegraphProgress: number;
  microDelayTimer: number;

  consecutiveStaggers: number;
  poiseAttackTimer: number;
  armoredWindupActive: boolean;
  tacticalStance: 0 | 1 | 2;
  tacticalTimer: number;
  strafeDir: number;
  tacticalCounter: number;

  hitFlashTimer: number;
  lastHitByAttackSeq: number;
  lastHitBySkillSeq: number;
  lastHitByDashSeq: number;
  airSuspendTimer: number;

  attackSeq: number;
  attackHitPlayer: boolean;
  attackBlocked: boolean;
  comboStrikesLeft: number;
  /** Variant: Bruiser (0=charge,1=slam), Crane Boss (0=sweep,1=slam,2=360 spin,3=fan barrage) */
  attackVariant: number;
  /** Animated crane boom angles for Crane Boss */
  bossBoomAngle: number;
  bossBoomLift: number;
  perfectDodgedThisAttack: boolean;
  attackDirX: number;
  attackDirZ: number;
  attackCooldown: number;

  worldClock: number;
}

export interface TimeDilationState {
  worldTimeScale: number;
  slowTimer: number;
  slowDuration: number;
  targetScale: number;
  lastDodgeQuality: number;
  dodgeTriggerSeq: number;
  pulseX: number;
  pulseZ: number;
  pulseTimer: number;
}

export type HitWeight = 1 | 2 | 3 | 4 | 5;

export type DamagePopupKind = 'normal' | 'counter' | 'skill' | 'mega' | 'player';

export interface DamagePopupEvent {
  seq: number;
  x: number;
  y: number;
  z: number;
  amount: number;
  kind: DamagePopupKind;
}

export interface HitFeedbackState {
  hitstopTimer: number;
  hitstopDuration: number;
  hitSeq: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  hitDirX: number;
  hitDirZ: number;
  hitWeight: HitWeight;
  telegraphSeq: number;
  deathStartSeq: number;
  deathBurstSeq: number;
  playerHitSeq: number;
  parrySeq: number;
  stunSeq: number;
  megaSmashSeq: number;
  defeatSeq: number;
  /** Fixed pre-allocated ring buffer of damage popup events (size 16, zero allocations) */
  readonly damageEvents: DamagePopupEvent[];
  damageEventSeq: number;
}

export interface LoopStats {
  mode: 'ACTIVE' | 'SLEEP';
  fixedHz: number;
  renderFps: number;
  simStepsTotal: number;
  redrawsTotal: number;
  lastFrameSteps: number;
}
