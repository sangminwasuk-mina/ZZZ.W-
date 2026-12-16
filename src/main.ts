import { NeonAudioEngine } from './engine/audio';
import { InputManager } from './engine/input';
import { FixedStepLoop } from './engine/loop';
import {
  createEnemy3DState,
  createHitFeedbackState,
  createTimeDilationState,
  stepCombat3D,
} from './entities/enemy';
import { createPlayer3DState, stepPlayer3D } from './entities/player';
import { NeonRenderer3D } from './renderer';
import type { AttackTarget3D } from './types';
import { ARENA_BOUNDS } from './world/space';

function bootstrap(): void {
  const canvasEl = document.getElementById('game-canvas');
  if (!(canvasEl instanceof HTMLCanvasElement)) {
    throw new Error('Missing #game-canvas element');
  }

  const renderer = new NeonRenderer3D(canvasEl);
  const audio = new NeonAudioEngine();
  const player = createPlayer3DState();
  const enemy = createEnemy3DState();
  const time = createTimeDilationState();
  const feedback = createHitFeedbackState();
  const attackTarget: AttackTarget3D = { x: 0, z: 0, active: false };
  renderer.snapCameraToPlayer(player);

  // Sequence trackers for zero-allocation Web Audio SFX triggers
  let lastDashSeq = player.dashSeq;
  let lastAttackSeq = player.attackSeq;
  let lastHitSeq = feedback.hitSeq;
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

  const input = new InputManager(window, () => {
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

      // Update pre-allocated attack target in place (zero per-frame allocations)
      attackTarget.x = enemy.x;
      attackTarget.z = enemy.z;
      attackTarget.active =
        enemy.phase !== 'respawn' && enemy.phase !== 'dying';

      // Player runs at full real-time dt even while world time is dilated
      stepPlayer3D(player, input.snapshot, ARENA_BOUNDS, dt, attackTarget);
      // Combat & enemy AI run on worldDt = dt * time.worldTimeScale
      stepCombat3D(player, enemy, time, ARENA_BOUNDS, dt, feedback);
      // Camera tracks player smoothly at full dt (no shake or zoom punch)
      renderer.stepCamera(player, dt, time);
      input.consumeTransient();

      // Trigger procedural neon SFX on sequence transitions
      if (player.dashSeq !== lastDashSeq) {
        lastDashSeq = player.dashSeq;
        audio.playDash();
      }
      if (player.attackSeq !== lastAttackSeq) {
        lastAttackSeq = player.attackSeq;
        audio.playSlashSwing(player.comboStep, player.attackIsCounter);
      }
      if (feedback.hitSeq !== lastHitSeq) {
        lastHitSeq = feedback.hitSeq;
        audio.playHit(feedback.hitWeight);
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
      // Enemy AI & iridescent crystal shimmer stay live while tab is visible
      return true;
    },
  });

  // Initial fullscreen sizing before first frame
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
