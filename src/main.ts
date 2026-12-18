import { NeonAudioEngine } from './engine/audio';
import { InputManager } from './engine/input';
import { FixedStepLoop } from './engine/loop';
import {
  countAliveEnemies,
  createHitFeedbackState,
  createHollowEnemies,
  createTimeDilationState,
  findBossEnemy,
  findNearestAliveEnemy,
  stepEnemiesCombat3D,
} from './entities/enemy';
import {
  createPlayer3DState,
  isPlayer3DSettled,
  stepPlayer3D,
} from './entities/player';
import { NeonRenderer3D } from './renderer';
import type {
  AttackTarget3D,
  CharacterId,
  DamagePopupKind,
  Enemy3DState,
} from './types';
import { ARENA_BOUNDS } from './world/space';

const DAMAGE_POOL_SIZE = 20;

interface DamagePopSlot {
  readonly el: HTMLDivElement;
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  offsetX: number;
}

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

  // Minimal prototype HUD elements (all strictly change-guarded)
  const energyHudEl = document.getElementById('energy-hud');
  const energyLabelEl = document.getElementById('energy-label');
  const energyValueEl = document.getElementById('energy-value');
  const energyFillEl = document.getElementById('energy-fill');
  const charPillEls = [
    document.getElementById('char-pill-0'),
    document.getElementById('char-pill-1'),
    document.getElementById('char-pill-2'),
  ];
  const charHpFillEls = [
    document.getElementById('char-hp-0'),
    document.getElementById('char-hp-1'),
    document.getElementById('char-hp-2'),
  ];
  const topHpCardEls = [
    document.getElementById('top-hp-card-0'),
    document.getElementById('top-hp-card-1'),
    document.getElementById('top-hp-card-2'),
  ];
  const topHpFillEls = [
    document.getElementById('top-hp-fill-0'),
    document.getElementById('top-hp-fill-1'),
    document.getElementById('top-hp-fill-2'),
  ];
  const topHpValEls = [
    document.getElementById('top-hp-val-0'),
    document.getElementById('top-hp-val-1'),
    document.getElementById('top-hp-val-2'),
  ];
  const mechLabelEl = document.getElementById('mech-label');
  const mechBarFillEl = document.getElementById('mech-bar-fill');
  const enemyCounterEl = document.getElementById('enemy-counter');
  const bossHudEl = document.getElementById('boss-hud');
  const bossHpTextEl = document.getElementById('boss-hp-text');
  const bossHpFillEl = document.getElementById('boss-hp-fill');
  const parrySpeedFxEl = document.getElementById('parry-speed-fx');
  const parrySpeedLinesEl = document.getElementById('parry-speed-lines');
  const damageLayerEl = document.getElementById('damage-layer');
  const defeatOverlayEl = document.getElementById('defeat-overlay');
  const restartBtnEl = document.getElementById('restart-btn');

  // Pre-allocated 20-element Damage Number DOM Pool (zero per-frame DOM creation)
  const dmgPool: DamagePopSlot[] = [];
  if (damageLayerEl) {
    for (let i = 0; i < DAMAGE_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-pop is-normal';
      damageLayerEl.appendChild(el);
      dmgPool.push({
        el,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        duration: 0.72,
        offsetX: 0,
      });
    }
  }
  let dmgCursor = 0;
  const projOut = { x: 0, y: 0, visible: false };

  let player = createPlayer3DState();
  let enemies = createHollowEnemies();
  let totalEnemies = enemies.length;
  let time = createTimeDilationState();
  let feedback = createHitFeedbackState();
  const attackTarget: AttackTarget3D = { x: 0, z: 0, active: false };

  const renderer = new NeonRenderer3D(canvasEl, enemies);
  const audio = new NeonAudioEngine();
  renderer.snapCameraToPlayer(player);

  // Change-guarded HUD caches
  let lastHudEnergy = -1;
  let lastHudMode = -1;
  let lastHudCdTenths = -1;
  let lastHudLockOn = false;
  let lastHudChar: CharacterId | -1 = -1;
  let lastAliveEnemies = -1;
  const lastCharHp = [-1, -1, -1];
  let lastMechKey = '';
  let lastBossVisible = false;
  let lastBossHp = -1;
  let lastDefeated = false;
  let parryFxActive = false;
  let parryFxPeak = 0.36;

  // Sequence trackers for zero-allocation Web Audio SFX & popup triggers
  let lastDashSeq = player.dashSeq;
  let lastSwapSeq = player.swapSeq;
  let lastAttackSeq = player.attackSeq;
  let lastShotSeq = player.shotSeq;
  let lastSkillHitSeq = player.skillHitSeq;
  let lastDashAttackHitSeq = player.dashAttackHitSeq;
  let lastShockwaveSeq = player.shockwaveSeq;
  let lastHitSeq = feedback.hitSeq;
  let lastParrySeq = feedback.parrySeq;
  let lastStunSeq = feedback.stunSeq;
  let lastMegaSmashSeq = feedback.megaSmashSeq;
  let lastDefeatSeq = feedback.defeatSeq;
  let lastTelegraphSeq = feedback.telegraphSeq;
  let lastDodgeSeq = time.dodgeTriggerSeq;
  let lastDeathStartSeq = feedback.deathStartSeq;
  let lastDeathBurstSeq = feedback.deathBurstSeq;
  let lastPlayerHitSeq = feedback.playerHitSeq;
  let lastDamageEventSeq = feedback.damageEventSeq;

  const spawnDamagePopup = (
    x: number,
    y: number,
    z: number,
    amount: number,
    kind: DamagePopupKind,
  ): void => {
    if (dmgPool.length === 0) {
      return;
    }
    const slot = dmgPool[dmgCursor];
    dmgCursor = (dmgCursor + 1) % dmgPool.length;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.age = 0;
    slot.duration = kind === 'mega' ? 0.95 : 0.72;
    slot.offsetX = ((dmgCursor * 19) % 36) - 18;
    slot.el.className = `dmg-pop is-${kind}`;
    slot.el.textContent = kind === 'player' ? `-${amount}` : `${amount}`;
    slot.el.style.display = 'block';
  };

  const updateDamagePopups = (dt: number): void => {
    // Consume any newly pushed ring-buffer events
    if (feedback.damageEventSeq !== lastDamageEventSeq) {
      const events = feedback.damageEvents;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.seq > lastDamageEventSeq) {
          spawnDamagePopup(ev.x, ev.y, ev.z, ev.amount, ev.kind);
        }
      }
      lastDamageEventSeq = feedback.damageEventSeq;
    }

    for (let i = 0; i < dmgPool.length; i++) {
      const slot = dmgPool[i];
      if (!slot.active) {
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.el.style.display = 'none';
        continue;
      }
      const t = slot.age / slot.duration;
      const liftY = slot.y + t * 1.15;
      renderer.projectToScreen(slot.x, liftY, slot.z, projOut);
      if (!projOut.visible) {
        slot.el.style.opacity = '0';
        continue;
      }
      const scale = t < 0.14 ? 0.75 + (t / 0.14) * 0.4 : 1.15 - (t - 0.14) * 0.2;
      const opacity = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      slot.el.style.transform = `translate3d(${(projOut.x + slot.offsetX).toFixed(1)}px, ${(projOut.y - t * 28).toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
      slot.el.style.opacity = opacity.toFixed(3);
    }
  };

  const syncHud = (): void => {
    // 1. Enemy counter
    if (enemyCounterEl) {
      const alive = countAliveEnemies(enemies);
      if (alive !== lastAliveEnemies) {
        lastAliveEnemies = alive;
        enemyCounterEl.textContent = `ENEMIES: ${alive}/${totalEnemies}`;
        enemyCounterEl.classList.toggle('is-cleared', alive === 0);
      }
    }

    // 2. Top Boss HP bar (visible in Zone 6 or within 48u of live Boss)
    if (bossHudEl && bossHpTextEl && bossHpFillEl) {
      const boss = findBossEnemy(enemies);
      let showBoss = false;
      if (boss !== null && boss.phase !== 'dead' && boss.phase !== 'dead_burst') {
        const dx = boss.x - player.x;
        const dz = boss.z - player.z;
        showBoss = player.zoneGroupId === 6 || dx * dx + dz * dz <= 48 * 48;
      }
      if (showBoss !== lastBossVisible) {
        lastBossVisible = showBoss;
        bossHudEl.style.display = showBoss ? 'block' : 'none';
      }
      if (showBoss && boss !== null) {
        const hpInt = Math.max(0, Math.ceil(boss.hp));
        if (hpInt !== lastBossHp) {
          lastBossHp = hpInt;
          const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
          bossHpFillEl.style.width = `${pct.toFixed(1)}%`;
          bossHpTextEl.textContent = `${hpInt} / ${boss.maxHp}`;
        }
      }
    }

    // 3. Defeat overlay
    if (defeatOverlayEl && player.isDefeated !== lastDefeated) {
      lastDefeated = player.isDefeated;
      defeatOverlayEl.style.display = player.isDefeated ? 'flex' : 'none';
      if (player.isDefeated && document.pointerLockElement !== null) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore exitPointerLock errors
        }
      }
    }

    // 4. 3-Character top-left & mini HP bars + dead state
    for (let i = 0; i < 3; i++) {
      const hpInt = Math.max(0, Math.ceil(player.charHp[i]));
      if (hpInt !== lastCharHp[i]) {
        lastCharHp[i] = hpInt;
        const pct = Math.max(
          0,
          Math.min(100, (player.charHp[i] / player.charMaxHp[i]) * 100),
        );
        const pctStr = `${pct.toFixed(1)}%`;
        const fillEl = charHpFillEls[i];
        if (fillEl) {
          fillEl.style.width = pctStr;
        }
        const pillEl = charPillEls[i];
        if (pillEl) {
          pillEl.classList.toggle('is-dead', hpInt <= 0);
        }
        const topFillEl = topHpFillEls[i];
        if (topFillEl) {
          topFillEl.style.width = pctStr;
        }
        const topValEl = topHpValEls[i];
        if (topValEl) {
          topValEl.textContent =
            hpInt <= 0 ? 'DEAD' : `${hpInt} / ${player.charMaxHp[i]}`;
        }
        const topCardEl = topHpCardEls[i];
        if (topCardEl) {
          topCardEl.classList.toggle('is-dead', hpInt <= 0);
        }
      }
    }

    // 5. Unique mechanic readout (Blue Aura / Purple Smash Stacks / Red Charge)
    if (mechLabelEl && mechBarFillEl) {
      let label = '';
      let pct = 0;
      let isMax = false;
      if (player.activeChar === 0) {
        const aura = Math.round(player.swordAura);
        label = `AURA: ${aura}%`;
        pct = aura;
        isMax = aura >= 100;
      } else if (player.activeChar === 1) {
        const stacks = Math.min(3, player.hammerSmashStacks);
        label = `SMASH: ${stacks}/3`;
        pct = (stacks / 3) * 100;
        isMax = player.hammerSmashStacks >= 3;
      } else {
        const chargePct = Math.round(player.chargeRatio * 100);
        label = player.isChargingShot ? `CHARGE: ${chargePct}%` : 'HOLD LMB: CHARGE';
        pct = chargePct;
        isMax = chargePct >= 100;
      }
      const key = `${label}|${pct}|${isMax ? 1 : 0}`;
      if (key !== lastMechKey) {
        lastMechKey = key;
        mechLabelEl.textContent = label;
        mechLabelEl.classList.toggle('is-max', isMax);
        mechBarFillEl.style.width = `${pct.toFixed(1)}%`;
      }
    }

    // 6. Energy bar, active character pill & lock-on badge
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
      for (let i = 0; i < 3; i++) {
        const pillEl = charPillEls[i];
        if (pillEl) {
          pillEl.classList.toggle('is-active', activeChar === i);
        }
        const topCardEl = topHpCardEls[i];
        if (topCardEl) {
          topCardEl.classList.toggle('is-active', activeChar === i);
        }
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

  const restartGame = (): void => {
    player = createPlayer3DState();
    enemies = createHollowEnemies();
    totalEnemies = enemies.length;
    time = createTimeDilationState();
    feedback = createHitFeedbackState();
    renderer.resetEnemies(enemies);
    renderer.snapCameraToPlayer(player);

    for (let i = 0; i < dmgPool.length; i++) {
      dmgPool[i].active = false;
      dmgPool[i].el.style.display = 'none';
    }

    lastHudEnergy = -1;
    lastHudMode = -1;
    lastHudCdTenths = -1;
    lastHudLockOn = false;
    lastHudChar = -1;
    lastAliveEnemies = -1;
    lastCharHp[0] = -1;
    lastCharHp[1] = -1;
    lastCharHp[2] = -1;
    lastMechKey = '';
    lastBossVisible = false;
    lastBossHp = -1;
    lastDefeated = false;
    if (defeatOverlayEl) {
      defeatOverlayEl.style.display = 'none';
    }
    if (bossHudEl) {
      bossHudEl.style.display = 'none';
    }

    lastDashSeq = player.dashSeq;
    lastSwapSeq = player.swapSeq;
    lastAttackSeq = player.attackSeq;
    lastShotSeq = player.shotSeq;
    lastSkillHitSeq = player.skillHitSeq;
    lastDashAttackHitSeq = player.dashAttackHitSeq;
    lastShockwaveSeq = player.shockwaveSeq;
    lastHitSeq = feedback.hitSeq;
    lastParrySeq = feedback.parrySeq;
    lastStunSeq = feedback.stunSeq;
    lastMegaSmashSeq = feedback.megaSmashSeq;
    lastDefeatSeq = feedback.defeatSeq;
    lastTelegraphSeq = feedback.telegraphSeq;
    lastDodgeSeq = time.dodgeTriggerSeq;
    lastDeathStartSeq = feedback.deathStartSeq;
    lastDeathBurstSeq = feedback.deathBurstSeq;
    lastPlayerHitSeq = feedback.playerHitSeq;
    lastDamageEventSeq = feedback.damageEventSeq;

    syncHud();
    syncParrySpeedFx();
    loop.wake(true);
  };

  if (restartBtnEl) {
    restartBtnEl.addEventListener('click', restartGame);
  }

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
      // Allow R restart immediately when defeated
      if (player.isDefeated && input.snapshot.restartPressed) {
        input.consumeTransient();
        restartGame();
        return;
      }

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
      // Multi-enemy Hollow combat, Crane Boss, player bullets & Assist Parry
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
      if (player.dashAttackHitSeq !== lastDashAttackHitSeq) {
        lastDashAttackHitSeq = player.dashAttackHitSeq;
        if (player.dashAttackHitKind === 'gun_spin') {
          audio.playGunshot(false, false);
        } else if (player.dashAttackHitKind === 'hammer_upper') {
          audio.playSkillLaunch(false);
        } else {
          audio.playSlashSwing(3, false);
        }
      }
      if (player.shotSeq !== lastShotSeq) {
        lastShotSeq = player.shotSeq;
        if (player.shotIsCharged) {
          audio.playChargeShot(player.shotChargeRatio);
        } else {
          audio.playGunshot(player.shotIsHeavy, player.shotIsCounter);
        }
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
      if (feedback.megaSmashSeq !== lastMegaSmashSeq) {
        lastMegaSmashSeq = feedback.megaSmashSeq;
        audio.playMegaSmash();
      }
      if (feedback.stunSeq !== lastStunSeq) {
        lastStunSeq = feedback.stunSeq;
        audio.playStun();
      }
      if (feedback.defeatSeq !== lastDefeatSeq) {
        lastDefeatSeq = feedback.defeatSeq;
        audio.playDefeat();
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
      updateDamagePopups(1 / 60);
    },
    shouldStayAwake(): boolean {
      if (hasActiveEnemyPhase(enemies)) {
        return true;
      }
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
    if (restartBtnEl) {
      restartBtnEl.removeEventListener('click', restartGame);
    }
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
