/**
 * Shared 3D contracts for Neon Space.
 * Strictly zero per-frame allocations in hot simulation/render paths.
 */

export interface InputSnapshot {
  moveForward: boolean;  // W (camera-relative forward)
  moveBackward: boolean; // S (camera-relative backward)
  moveLeft: boolean;     // A (camera-relative left)
  moveRight: boolean;    // D (camera-relative right)
  attackPressed: boolean; // Mouse Left Click or K
  dashPressed: boolean;   // Mouse Right Click or L
  skillPressed: boolean;  // E (Basic / Enhanced Skill)
  swapPressed: boolean;   // Space (Swap active character / Assist Parry)
  lockTogglePressed: boolean; // O (Test Lock-On camera toggle)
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
  /** Zone group index (0..6) used for on-demand visibility culling */
  readonly groupId: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Floor Y at min edge of slopeAxis (or flat floor Y if slopeAxis === 'none') */
  readonly yStart: number;
  /** Floor Y at max edge of slopeAxis */
  readonly yEnd: number;
  readonly slopeAxis: SlopeAxis;
  /** Optional circular arena override (for Boss Dome) */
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

export interface Player3DState {
  // Position in 3D (world Y >= groundY; cube center at Y + cubeSize / 2)
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  /** Current terrain/ramp floor height beneath the player */
  groundY: number;
  /** Current map zone group index (0..6) for on-demand zone culling */
  zoneGroupId: number;

  // Velocity in 3D
  vx: number;
  vy: number;
  vz: number;

  // Facing angle in radians (dirX = sin(yaw), dirZ = cos(yaw), initial PI = -Z)
  yaw: number;
  prevYaw: number;

  readonly cubeSize: number;

  // 2-Character Tag / Swapping state (0 = Blue Sword, 1 = Purple Hammer)
  activeChar: CharacterId;
  swapCooldown: number;
  swapFlashTimer: number;
  swapSeq: number;
  /** Outgoing character afterimage/exit state while incoming character enters from behind */
  swapGhostTimer: number;
  swapGhostChar: CharacterId;
  swapGhostX: number;
  swapGhostY: number;
  swapGhostZ: number;
  swapGhostYaw: number;
  /** Brief forward entry slide timer after appearing behind outgoing character */
  swapEntryTimer: number;
  swapEntryDirX: number;
  swapEntryDirZ: number;
  /** Visible high-speed weapon-clash rush timer when Assist Parry triggers */
  parryRushTimer: number;
  parryTargetX: number;
  parryTargetZ: number;
  /** Mutual backward recoil slide after weapon clash impact */
  parryRecoilTimer: number;
  parryRecoilDirX: number;
  parryRecoilDirZ: number;
  /** Real-time timer for peripheral radial speed-lines / edge motion blur during Assist Parry */
  parrySpeedBlurTimer: number;
  /** Independent energy per character [char0, char1, char2] */
  charEnergies: [number, number, number];
  /** Independent basic E cooldown per character [char0, char1, char2] */
  charSkillCooldowns: [number, number, number];

  // Dual-Pistol (Char 2 RED) ranged firing state (zero-alloc event stream)
  shotSeq: number;
  shotIsHeavy: boolean;
  shotIsCounter: boolean;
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

  // E-Skill (Basic & Enhanced Aerial Combo) & Energy state
  energy: number;
  readonly maxEnergy: number;
  readonly enhancedEnergyCost: number;
  skillCooldown: number;
  readonly skillCooldownMax: number;
  skillType: SkillType;
  skillPhase: SkillPhase;
  skillTimer: number;
  skillDuration: number;
  /** Increments on each discrete damaging skill strike */
  skillHitSeq: number;
  skillHitKind: SkillHitKind;
  /** World position of latest Enhanced Skill ground shockwave */
  shockwaveX: number;
  shockwaveZ: number;
  shockwaveTimer: number;
  shockwaveSeq: number;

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

export type EnemyKind = 'cube' | 'shooter' | 'bruiser' | 'striker';

export type EnemyPhase =
  | 'chase'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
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

  /** True during the pre-attack armored telegraph window where player hits only cause micro-delay */
  telegraphFlashActive: boolean;
  /** 0..1 progress through the telegraph flash window (1 = right before strike) */
  telegraphProgress: number;
  /** Micro-delay pause applied when player hits enemy during armored pre-attack window */
  microDelayTimer: number;

  /** Per-enemy poise & tactical AI state (P2P-friendly plain numbers) */
  consecutiveStaggers: number;
  poiseAttackTimer: number;
  armoredWindupActive: boolean;
  tacticalStance: 0 | 1 | 2; // 0=strafe, 1=hold, 2=commit
  tacticalTimer: number;
  strafeDir: number;
  tacticalCounter: number;

  /** Hit feedback */
  hitFlashTimer: number;
  lastHitByAttackSeq: number;
  lastHitBySkillSeq: number;
  /** Keeps enemy briefly suspended during aerial combo hits */
  airSuspendTimer: number;

  /** Attack execution tracking */
  attackSeq: number;
  attackHitPlayer: boolean;
  /** True when a Defensive Assist Parry completely blocked this entire attack */
  attackBlocked: boolean;
  /** Remaining follow-up strikes in multi-hit enemy attacks (e.g. Striker 2-hit flurry) */
  comboStrikesLeft: number;
  /** Bruiser attack variant (0 = bull charge, 1 = ground slam AoE) */
  attackVariant: number;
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
  /** Increments when Space swap triggers a Defensive Assist Parry against enemy telegraph/attack */
  parrySeq: number;
}

export interface LoopStats {
  mode: 'ACTIVE' | 'SLEEP';
  fixedHz: number;
  renderFps: number;
  simStepsTotal: number;
  redrawsTotal: number;
  lastFrameSteps: number;
}
