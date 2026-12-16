import { NeonAudioEngine } from './engine/audio';
import { InputManager } from './engine/input';
import { FixedStepLoop } from './engine/loop';
import {
  createEnemy3DState,
  createHitFeedbackState,
  createTimeDilationState,
  stepCombat3D,
} from './entities/enemy';
import {
  createPlayer3DState,
  isPlayer3DSettled,
  stepPlayer3D,
} from './entities/player';
import { NeonRenderer3D } from './renderer';
import type { AttackTarget3D, CharacterId, Enemy3DState } from './types';
import { ARENA_BOUNDS } from './world/space';

// Toggle monster spawning (enabled for 7-zone combat, 2-character swapping & Assist Parry)
const ENABLE_ENEMIES = true;

function bootstrap(): void {
  const canvasEl = document.getElementById('game-canvas');
  if (!(canvasEl instanceof HTMLCanvasElement)) {
    throw new Error('Missing #game-canvas element');
  }

  // Optional minimal prototype energy & 2-character party HUD (updated strictly on change)
  const energyHudEl = document.getElementById('energy-hud');
  const energyLabelEl = document.getElementById('energy-label');
  const energyValueEl = document.getElementById('energy-value');
  const energyFillEl = document.getElementById('energy-fill');
  const charPill0El = document.getElementById('char-pill-0');
  const charPill1El = document.getElementById('char-pill-1');

  let lastHudEnergy = -1;
  let lastHudMode = -1; // 0 = enhanced ready, 1 = basic ready, 2 = cooldown
  let lastHudCdTenths = -1;
  let lastHudLockOn = false;
  let lastHudChar: CharacterId | -1 = -1;

  const renderer = new NeonRenderer3D(canvasEl);
  const audio = new NeonAudioEngine();
  const player = createPlayer3DState();
  const enemy: Enemy3DState | null = ENABLE_ENEMIES
    ? createEnemy3DState()
    : null;
  const time = createTimeDilationState();
  const feedback = createHitFeedbackState();
  const attackTarget: AttackTarget3D = { x: 0, z: 0, active: false };
  renderer.snapCameraToPlayer(player);

  const syncEnergyHud = (): void => {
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
      energyHudEl.classList.toggle('is-amber', activeChar === 1);
      if (charPill0El) {
        charPill0El.classList.toggle('is-active', activeChar === 0);
      }
      if (charPill1El) {
        charPill1El.classList.toggle('is-active', activeChar === 1);
      }
    }
  };

  // Sequence trackers for zero-allocation Web Audio SFX triggers
  let lastDashSeq = player.dashSeq;
  let lastSwapSeq = player.swapSeq;
  let lastAttackSeq = player.attackSeq;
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
        return;
      }

      // Toggle O-key Lock-On camera when pressed
      if (input.snapshot.lockTogglePressed) {
        renderer.toggleLockOn();
      }

      if (enemy !== null) {
        // Update pre-allocated attack target in place (zero per-frame allocations)
        attackTarget.x = enemy.x;
        attackTarget.z = enemy.z;
        attackTarget.active =
          enemy.phase !== 'respawn' && enemy.phase !== 'dying';

        // Player runs camera-relative WASD at full real-time dt even while world time is dilated
        stepPlayer3D(
          player,
          input.snapshot,
          ARENA_BOUNDS,
          dt,
          attackTarget,
          renderer.getCameraYaw(),
        );
        // Combat & enemy AI run on worldDt = dt * time.worldTimeScale
        stepCombat3D(player, enemy, time, ARENA_BOUNDS, dt, feedback);
      } else {
        // Free exploration mode (no monsters spawned)
        stepPlayer3D(
          player,
          input.snapshot,
          ARENA_BOUNDS,
          dt,
          null,
          renderer.getCameraYaw(),
        );
      }

      // 3rd-person orbit & zoom camera updates at full dt (no shake or hit zoom punch)
      renderer.stepCamera(player, enemy, input.snapshot, dt, time);
      input.consumeTransient();

      // Update prototype energy bar, party strip & lock badge DOM only when values change
      syncEnergyHud();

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
        audio.playSlashSwing(player.comboStep, player.attackIsCounter);
      }
      if (player.skillHitSeq !== lastSkillHitSeq) {
        lastSkillHitSeq = player.skillHitSeq;
        if (player.skillHitKind === 'launch') {
          audio.playSkillLaunch(player.skillType === 'enhanced');
        } else if (player.skillHitKind === 'diag_send') {
          audio.playSlashSwing(4, false);
        } else if (player.skillHitKind === 'air_hit1') {
          audio.playSlashSwing(2, true);
        } else if (player.skillHitKind === 'air_hit2') {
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
      renderer.render(player, enemy, time, renderAlpha, feedback);
    },
    shouldStayAwake(): boolean {
      if (enemy !== null) {
        // Enemy AI & iridescent crystal shimmer stay live while tab is visible
        return true;
      }
      // On-demand IDLE SLEEP when exploring without monsters
      return (
        input.hasActiveInput() ||
        !isPlayer3DSettled(player) ||
        !renderer.isCameraSettled(player)
      );
    },
  });

  // Initial energy bar & party HUD sync + fullscreen sizing before first frame
  syncEnergyHud();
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
