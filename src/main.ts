import { NeonAudioEngine } from './engine/audio';
import { InputManager } from './engine/input';
import { FixedStepLoop } from './engine/loop';
import {
  countAliveEnemies,
  createHitFeedbackState,
  createHollowEnemies,
  createTimeDilationState,
  findNearestAliveEnemy,
  stepEnemiesCombat3D,
} from './entities/enemy';
import {
  createPlayer3DState,
  isPlayer3DSettled,
  stepPlayer3D,
} from './entities/player';
import { NeonRenderer3D } from './renderer';
import type { AttackTarget3D, CharacterId, Enemy3DState } from './types';
import { ARENA_BOUNDS } from './world/space';

function hasActiveEnemyPhase(enemies: readonly Enemy3DState[]): boolean {
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].phase !== 'dead') {
      return true;
    }
  }
  return false;
}

function bootstrap(): void {
  const canvasEl = document.getElementById('game-canvas');
  if (!(canvasEl instanceof HTMLCanvasElement)) {
    throw new Error('Missing #game-canvas element');
  }

  // Optional minimal prototype energy, 3-character party & enemy count HUD (strictly change-guarded)
  const energyHudEl = document.getElementById('energy-hud');
  const energyLabelEl = document.getElementById('energy-label');
  const energyValueEl = document.getElementById('energy-value');
  const energyFillEl = document.getElementById('energy-fill');
  const charPill0El = document.getElementById('char-pill-0');
  const charPill1El = document.getElementById('char-pill-1');
  const charPill2El = document.getElementById('char-pill-2');
  const enemyCounterEl = document.getElementById('enemy-counter');
  const parrySpeedFxEl = document.getElementById('parry-speed-fx');
  const parrySpeedLinesEl = document.getElementById('parry-speed-lines');

  let lastHudEnergy = -1;
  let lastHudMode = -1; // 0 = enhanced ready, 1 = basic ready, 2 = cooldown
  let lastHudCdTenths = -1;
  let lastHudLockOn = false;
  let lastHudChar: CharacterId | -1 = -1;
  let lastAliveEnemies = -1;
  let parryFxActive = false;
  let parryFxPeak = 0.36;

  const player = createPlayer3DState();
  const enemies = createHollowEnemies();
  const totalEnemies = enemies.length;
  const time = createTimeDilationState();
  const feedback = createHitFeedbackState();
  const attackTarget: AttackTarget3D = { x: 0, z: 0, active: false };

  const renderer = new NeonRenderer3D(canvasEl, enemies);
  const audio = new NeonAudioEngine();
  renderer.snapCameraToPlayer(player);

  const syncHud = (): void => {
    // 1. Enemy counter (change-guarded)
    if (enemyCounterEl) {
      const alive = countAliveEnemies(enemies);
      if (alive !== lastAliveEnemies) {
        lastAliveEnemies = alive;
        enemyCounterEl.textContent = `ENEMIES: ${alive}/${totalEnemies}`;
        enemyCounterEl.classList.toggle('is-cleared', alive === 0);
      }
    }

    // 2. Energy bar, active character pills & lock-on badge (change-guarded)
    if (!energyHudEl || !energyLabelEl || !energyValueEl || !energyFillEl) {
      return;
    }

    const roundedEnergy = Math.round(player.energy);
    const isEnhancedReady = player.energy >= player.enhancedEnergyCost;
    const cdTenths = isEnhancedReady
      ? 0
      : Math.ceil(Math.max(0, player.skillCooldown) * 10);
    const mode = isEnhancedReady ? 0 : cdTenths > 0 ? 2 : 1;
    const lockOn = renderer.isLockOnEnabled();
    const activeChar = player.activeChar;

    if (
      roundedEnergy === lastHudEnergy &&
      mode === lastHudMode &&
      cdTenths === lastHudCdTenths &&
      lockOn === lastHudLockOn &&
      activeChar === lastHudChar
    ) {
      return;
    }

    if (roundedEnergy !== lastHudEnergy) {
      lastHudEnergy = roundedEnergy;
      const pct = Math.max(
        0,
        Math.min(100, (player.energy / player.maxEnergy) * 100),
      );
      energyFillEl.style.width = `${pct.toFixed(1)}%`;
      energyValueEl.textContent = `${roundedEnergy} / ${player.maxEnergy}`;
    }

    if (mode !== lastHudMode || cdTenths !== lastHudCdTenths) {
      lastHudMode = mode;
      lastHudCdTenths = cdTenths;
      energyHudEl.classList.toggle('is-enhanced', mode === 0);
      energyHudEl.classList.toggle('is-cooldown', mode === 2);
      if (mode === 0) {
        energyLabelEl.textContent = 'E ENHANCED';
      } else if (mode === 1) {
        energyLabelEl.textContent = 'E SKILL';
      } else {
        energyLabelEl.textContent = `E ${(cdTenths / 10).toFixed(1)}S`;
      }
    }

    if (lockOn !== lastHudLockOn) {
      lastHudLockOn = lockOn;
      energyHudEl.classList.toggle('is-locked', lockOn);
    }

    if (activeChar !== lastHudChar) {
      lastHudChar = activeChar;
      energyHudEl.classList.toggle('is-purple', activeChar === 1);
      energyHudEl.classList.toggle('is-red', activeChar === 2);
      if (charPill0El) {
        charPill0El.classList.toggle('is-active', activeChar === 0);
      }
      if (charPill1El) {
        charPill1El.classList.toggle('is-active', activeChar === 1);
      }
      if (charPill2El) {
        charPill2El.classList.toggle('is-active', activeChar === 2);
      }
    }
  };

  const syncParrySpeedFx = (): void => {
    if (!parrySpeedFxEl) {
      return;
    }
    const timer = player.parrySpeedBlurTimer;
    if (timer > 0) {
      if (!parryFxActive || timer > parryFxPeak) {
        parryFxPeak = Math.max(0.24, timer);
      }
      if (!parryFxActive) {
        parryFxActive = true;
        parrySpeedFxEl.style.display = 'block';
      }
      const norm = Math.min(1, timer / parryFxPeak);
      const opacity = Math.pow(norm, 0.65);
      parrySpeedFxEl.style.opacity = opacity.toFixed(3);
      if (parrySpeedLinesEl) {
        const scale = 1.0 + (1 - norm) * 0.14;
        parrySpeedLinesEl.style.transform = `scale(${scale.toFixed(3)})`;
      }
    } else if (parryFxActive) {
      parryFxActive = false;
      parrySpeedFxEl.style.opacity = '0';
      parrySpeedFxEl.style.display = 'none';
    }
  };

  // Sequence trackers for zero-allocation Web Audio SFX triggers
  let lastDashSeq = player.dashSeq;
  let lastSwapSeq = player.swapSeq;
  let lastAttackSeq = player.attackSeq;
  let lastShotSeq = player.shotSeq;
  let lastSkillHitSeq = player.skillHitSeq;
  let lastShockwaveSeq = player.shockwaveSeq;
  let lastHitSeq = feedback.hitSeq;
  let lastParrySeq = feedback.parrySeq;
  let lastTelegraphSeq = feedback.telegraphSeq;
  let lastDodgeSeq = time.dodgeTriggerSeq;
  let lastDeathStartSeq = feedback.deathStartSeq;
  let lastDeathBurstSeq = feedback.deathBurstSeq;
  let lastPlayerHitSeq = feedback.playerHitSeq;

  const unlockAudioOnce = (): void => {
    audio.unlock();
    window.removeEventListener('keydown', unlockAudioOnce);
    window.removeEventListener('mousedown', unlockAudioOnce);
  };
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });
  window.addEventListener('mousedown', unlockAudioOnce, { passive: true });

  // Bind InputManager directly to canvasEl for Pointer Lock 360° look & wheel zoom
  const input = new InputManager(canvasEl, () => {
    audio.unlock();
    loop.wake(false);
  });

  const loop = new FixedStepLoop({
    fixedUpdate(dt: number): void {
      // Hitstop freeze: pause combat simulation while preserving buffered player inputs
      if (feedback.hitstopTimer > 0) {
        feedback.hitstopTimer = Math.max(0, feedback.hitstopTimer - dt);
        syncParrySpeedFx();
        return;
      }

      // Toggle O-key Lock-On camera when pressed
      if (input.snapshot.lockTogglePressed) {
        renderer.toggleLockOn();
      }

      // Update pre-allocated attack target in place from nearest alive Hollow enemy
      const nearest = findNearestAliveEnemy(enemies, player.x, player.z);
      if (nearest !== null) {
        attackTarget.x = nearest.x;
        attackTarget.z = nearest.z;
        attackTarget.active = true;
      } else {
        attackTarget.active = false;
      }

      // Player runs camera-relative WASD at full real-time dt even while world time is dilated
      stepPlayer3D(
        player,
        input.snapshot,
        ARENA_BOUNDS,
        dt,
        attackTarget,
        renderer.getCameraYaw(),
      );
      // Multi-enemy Hollow combat, player bullets & strict Assist Parry
      stepEnemiesCombat3D(player, enemies, time, ARENA_BOUNDS, dt, feedback);
      // 3rd-person orbit & zoom camera updates at full dt (no shake or hit zoom punch)
      renderer.stepCamera(player, enemies, input.snapshot, dt, time);
      input.consumeTransient();

      // Update minimal HUD & peripheral parry speed-blur overlay strictly when active/changed
      syncHud();
      syncParrySpeedFx();

      // Trigger procedural neon SFX on sequence transitions
      if (player.swapSeq !== lastSwapSeq) {
        lastSwapSeq = player.swapSeq;
        audio.playSwap(player.activeChar);
      }
      if (player.dashSeq !== lastDashSeq) {
        lastDashSeq = player.dashSeq;
        audio.playDash();
      }
      if (player.attackSeq !== lastAttackSeq) {
        lastAttackSeq = player.attackSeq;
        if (player.activeChar !== 2) {
          audio.playSlashSwing(player.comboStep, player.attackIsCounter);
        }
      }
      if (player.shotSeq !== lastShotSeq) {
        lastShotSeq = player.shotSeq;
        audio.playGunshot(player.shotIsHeavy, player.shotIsCounter);
      }
      if (player.skillHitSeq !== lastSkillHitSeq) {
        lastSkillHitSeq = player.skillHitSeq;
        const kind = player.skillHitKind;
        if (kind === 'launch') {
          audio.playSkillLaunch(player.skillType === 'enhanced');
        } else if (kind === 'upper1' || kind === 'upper2' || kind === 'upper3') {
          audio.playSkillLaunch(kind === 'upper3');
        } else if (kind === 'hammer_slam' || kind === 'hammer_send') {
          audio.playSlashSwing(4, true);
        } else if (kind === 'gun_melee') {
          audio.playSlashSwing(3, false);
        } else if (kind === 'diag_send') {
          audio.playSlashSwing(4, false);
        } else if (kind === 'air_hit1') {
          audio.playSlashSwing(2, true);
        } else if (kind === 'air_hit2') {
          audio.playSlashSwing(3, true);
        }
      }
      if (player.shockwaveSeq !== lastShockwaveSeq) {
        lastShockwaveSeq = player.shockwaveSeq;
        audio.playShockwave();
      }

      let parriedThisStep = false;
      if (feedback.parrySeq !== lastParrySeq) {
        lastParrySeq = feedback.parrySeq;
        parriedThisStep = true;
        audio.playParryClang();
      }
      if (feedback.hitSeq !== lastHitSeq) {
        lastHitSeq = feedback.hitSeq;
        if (!parriedThisStep) {
          audio.playHit(feedback.hitWeight);
        }
      }
      if (feedback.telegraphSeq !== lastTelegraphSeq) {
        lastTelegraphSeq = feedback.telegraphSeq;
        audio.playTelegraphFlash();
      }
      if (time.dodgeTriggerSeq !== lastDodgeSeq) {
        lastDodgeSeq = time.dodgeTriggerSeq;
        audio.playPerfectDodge();
      }
      if (feedback.deathStartSeq !== lastDeathStartSeq) {
        lastDeathStartSeq = feedback.deathStartSeq;
        audio.playEnemyDying();
      }
      if (feedback.deathBurstSeq !== lastDeathBurstSeq) {
        lastDeathBurstSeq = feedback.deathBurstSeq;
        audio.playEnemyBurst();
      }
      if (feedback.playerHitSeq !== lastPlayerHitSeq) {
        lastPlayerHitSeq = feedback.playerHitSeq;
        audio.playPlayerHit();
      }
    },
    render(alpha: number): void {
      // Hold exact post-impact pose (alpha = 1) during hitstop while sparks & vibration animate
      const renderAlpha = feedback.hitstopTimer > 0 ? 1 : alpha;
      renderer.render(player, enemies, time, renderAlpha, feedback);
    },
    shouldStayAwake(): boolean {
      if (hasActiveEnemyPhase(enemies)) {
        return true;
      }
      // Once all 15 Hollow enemies are cleared, cleanly support on-demand IDLE SLEEP
      return (
        input.hasActiveInput() ||
        !isPlayer3DSettled(player) ||
        !renderer.isCameraSettled(player)
      );
    },
  });

  // Initial HUD sync + fullscreen sizing before first frame
  syncHud();
  renderer.resize(
    window.innerWidth,
    window.innerHeight,
    window.devicePixelRatio || 1,
  );

  // Coalesce window resize events to at most once per animation frame
  let resizeRafId: number | null = null;
  const applyResize = (): void => {
    resizeRafId = null;
    renderer.resize(
      window.innerWidth,
      window.innerHeight,
      window.devicePixelRatio || 1,
    );
    loop.wake(true);
  };

  const handleResize = (): void => {
    if (resizeRafId === null) {
      resizeRafId = window.requestAnimationFrame(applyResize);
    }
  };

  window.addEventListener('resize', handleResize, { passive: true });

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('keydown', unlockAudioOnce);
    window.removeEventListener('mousedown', unlockAudioOnce);
    if (resizeRafId !== null) {
      window.cancelAnimationFrame(resizeRafId);
      resizeRafId = null;
    }
    input.destroy();
    loop.destroy();
    audio.dispose();
    renderer.dispose();
  });

  // Start fixed-step loop (auto-pauses on visibilitychange when hidden)
  loop.wake(true);
}

bootstrap();
