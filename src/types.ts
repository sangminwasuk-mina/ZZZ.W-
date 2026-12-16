/**
 * Shared 3D contracts for Neon Space.
 * Strictly zero per-frame allocations in hot simulation/render paths.
 */

export interface InputSnapshot {
  moveForward: boolean;  // W
  moveBackward: boolean; // S
  moveLeft: boolean;     // A
  moveRight: boolean;    // D
  attackPressed: boolean; // Mouse Right Click or K
  dashPressed: boolean;   // Mouse Left Click or L
}

export interface ArenaBounds3D {
  /** Half-width along X (-halfX .. +halfX) */
  readonly halfX: number;
  /** Half-depth along Z (-halfZ .. +halfZ) */
  readonly halfZ: number;
  readonly wallHeight: number;
}

export interface Player3DState {
  // Position on XZ plane (Y = cubeSize / 2)
  x: number;
  z: number;
  prevX: number;
  prevZ: number;

  // Velocity on XZ plane
  vx: number;
  vz: number;

  // Facing angle in radians (dirX = sin(yaw), dirZ = cos(yaw), initial PI = -Z)
  yaw: number;
  prevYaw: number;

  readonly cubeSize: number;

  // Dash & post-dash sprint state
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  dashSeq: number;
  isSprinting: boolean;

  // Forward slash attack & 4-hit combo state
  attackTimer: number;
  attackDuration: number;
  attackCooldown: number;
  attackSeq: number;
  /** Current hit in 4-hit combo (1..4 during active/chained combo, 0 when reset) */
  comboStep: number;
  /** Remaining window after an attack ends before comboStep resets to 0 */
  comboResetTimer: number;
  /** Short input buffer so rapid clicks chain smoothly into the next combo hit */
  attackBufferTimer: number;
  slashYaw: number;
  slashOriginX: number;
  slashOriginZ: number;
  attackIsCounter: boolean;
  hasAttackTarget: boolean;
  attackTargetX: number;
  attackTargetZ: number;

  // Combat feedback timers (full player real-time)
  invulnTimer: number;
  hitFlashTimer: number;
  /** Window after a Perfect Dodge where the next attack triggers a 1.3x Dodge Counter */
  dodgeCounterTimer: number;
}

export interface AttackTarget3D {
  x: number;
  z: number;
  active: boolean;
}

export type EnemyPhase =
  | 'chase'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'dying'
  | 'respawn';

export interface Enemy3DState {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx: number;
  vz: number;
  yaw: number;
  prevYaw: number;
  readonly cubeSize: number;

  hp: number;
  readonly maxHp: number;
  phase: EnemyPhase;
  phaseTimer: number;
  phaseDuration: number;

  /** True during the pre-attack armored telegraph window where player hits only cause micro-delay */
  telegraphFlashActive: boolean;
  /** 0..1 progress through the telegraph flash window (1 = right before strike) */
  telegraphProgress: number;
  /** Micro-delay pause applied when player hits enemy during armored pre-attack window */
  microDelayTimer: number;

  /** Hit feedback */
  hitFlashTimer: number;
  lastHitByAttackSeq: number;

  /** Attack execution tracking */
  attackSeq: number;
  attackHitPlayer: boolean;
  perfectDodgedThisAttack: boolean;
  attackDirX: number;
  attackDirZ: number;
  attackCooldown: number;

  /** World-time clock for iridescent rainbow crystal shimmer */
  worldClock: number;
}

export interface TimeDilationState {
  /** 1.0 = normal, 0.12..0.30 = slow-mo for everything EXCEPT the player */
  worldTimeScale: number;
  /** Remaining real-time seconds of slow-mo */
  slowTimer: number;
  slowDuration: number;
  /** Target slow scale determined by dodge timing accuracy */
  targetScale: number;
  /** 0..1 dodge timing accuracy (1 = dead-on perfect) */
  lastDodgeQuality: number;
  /** Increments on each perfect dodge trigger */
  dodgeTriggerSeq: number;
  /** World position of player when perfect dodge triggered (for pulse ring VFX) */
  pulseX: number;
  pulseZ: number;
  /** Real-time timer for brief pulse ring VFX */
  pulseTimer: number;
}

export type HitWeight = 1 | 2 | 3 | 4 | 5;

export interface HitFeedbackState {
  /** Real-time remaining hitstop freeze (seconds). Simulation pauses while > 0. */
  hitstopTimer: number;
  hitstopDuration: number;
  /** Increments on every enemy hit */
  hitSeq: number;
  hitX: number;
  hitZ: number;
  hitDirX: number;
  hitDirZ: number;
  /** 1=Hit1/2 light, 2=Hit3 mid, 3=Hit4 finisher, 4=Dodge Counter, 5=Kill blow */
  hitWeight: HitWeight;
  /** Event sequence counters for zero-alloc audio/VFX triggers */
  telegraphSeq: number;
  deathStartSeq: number;
  deathBurstSeq: number;
  playerHitSeq: number;
}

export interface LoopStats {
  mode: 'ACTIVE' | 'SLEEP';
  fixedHz: number;
  renderFps: number;
  simStepsTotal: number;
  redrawsTotal: number;
  lastFrameSteps: number;
}
