// Retro space shooter — two-player co-op, Stage 1.
// 5 waves of enemies that fly into a formation and hold there until killed,
// culminating in a giant-frog boss. Clearing the boss ends the stage.
// Built with Phaser 3.

import { preloadLevel2, createLevel2Anims, ForestScene } from './level2.js';

const GAME_WIDTH = 480;
const GAME_HEIGHT = 720;

// Player tuning
const SHIP_SPEED = 320;
const FIRE_RATE = 180;
const BULLET_SPEED = 620;
const PLAYER_INVULN = 1200;
const PLAYER_MAX_HEALTH = 5;
const KILLS_TO_REVIVE = 5;

// Enemy tuning
const ENEMY_BULLET_SPEED = 260;
const ENTER_SPEED = 140;       // speed enemies fly in at
const BOSS_HP = 50;
const BOSS_SCALE = 4;

// Background scroll speed (texture px/sec)
const BG_SPACE_SPEED = 60;

// Per-type enemy config.
const ENEMY_TYPES = {
  'enemy-01': { frames: 5, hp: 3, fireChance: 0.006, sway: 26 },
  'enemy-02': { frames: 4, hp: 4, fireChance: 0.008, sway: 12 },
  'enemy-03': { frames: 4, hp: 5, fireChance: 0.005, sway: 34 },
};

// Wave plan for Stage 1. (Wave 4 = 16 follows the 2/4/8 doubling pattern.)
const WAVES = [
  { count: 2 },
  { count: 4 },
  { count: 8 },
  { count: 16 },
  { boss: true },
];

// Layout N enemies into a centered grid near the top of the screen.
function formationPositions(count) {
  const perRow = Math.min(count, 6);
  const spacingX = 66, spacingY = 58, topY = 96;
  const positions = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const rowCount = Math.min(perRow, count - row * perRow);
    const rowWidth = (rowCount - 1) * spacingX;
    positions.push({ x: GAME_WIDTH / 2 - rowWidth / 2 + col * spacingX, y: topY + row * spacingY });
  }
  return positions;
}

// Player weapons — firing patterns unlocked by trait pickups.
// `angles` are degrees offset from straight up; bullet 'own' = the player's
// default sprite (waveform / pulse).
const WEAPONS = {
  default: { angles: [0], fireRate: 180, bullet: 'own', pierce: false },
  rapid:   { angles: [0], fireRate: 80, bullet: 'own', pierce: false },
  spread3: { angles: [-45, 0, 45], fireRate: 240, bullet: 'own', pierce: false },
  spread5: { angles: [-45, -22.5, 0, 22.5, 45], fireRate: 280, bullet: 'own', pierce: false },
  pierce:  { angles: [0], fireRate: 240, bullet: 'spark', pierce: true },
};

// Traits drop from above; fly a ship into one to collect it. `weapon: null`
// means an instant effect (full life) rather than a weapon swap.
const TRAITS = {
  life:    { gem: 'gem-red',     label: 'FULL LIFE',  short: '',       color: '#ff6b6b', weapon: null },
  rapid:   { gem: 'gem-green',   label: 'RAPID FIRE', short: 'RAPID',  color: '#9dff9d', weapon: 'rapid' },
  spread3: { gem: 'gem-yellow',  label: '3-WAY SHOT', short: '3-WAY',  color: '#ffe066', weapon: 'spread3' },
  spread5: { gem: 'gem-magenta', label: '5-WAY SHOT', short: '5-WAY',  color: '#ff8ad8', weapon: 'spread5' },
  pierce:  { gem: 'gem-blue',    label: 'PIERCER',    short: 'PIERCE', color: '#8ab6ff', weapon: 'pierce' },
};
const TRAIT_KEYS = Object.keys(TRAITS);
const PICKUP_SPEED = 110;      // px/sec fall
const PICKUP_EVERY = 6500;     // ms between drops
const WEAPON_DURATION = 10000; // ms a special weapon lasts before reverting

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------
class Player {
  constructor(scene, { x, texture, controls, bulletKind }) {
    this.scene = scene;
    this.controls = controls;
    this.bulletKind = bulletKind || 'bolt';
    this.lastFired = 0;
    this.invulnUntil = 0;
    this.alive = true;
    this.maxHealth = PLAYER_MAX_HEALTH;
    this.health = this.maxHealth;
    this.startX = x;
    this.weapon = WEAPONS.default;
    this.weaponUntil = 0;   // scene-time when the current special weapon expires
    this.weaponLabel = '';

    this.ship = scene.physics.add.sprite(x, GAME_HEIGHT - 110, texture, 2);
    this.ship.setCollideWorldBounds(true);
    this.ship.body.setSize(28, 40).setOffset(10, 6);
    this.ship.owner = this;

    this.thrust = scene.add.sprite(x, this.ship.y + 26, 'thrust').play('thrust-burn');
  }

  update(time) {
    if (!this.alive) return;
    // revert to the default weapon once the special one expires
    if (this.weaponUntil && time > this.weaponUntil) {
      this.weapon = WEAPONS.default;
      this.weaponUntil = 0;
      this.weaponLabel = '';
    }
    const c = this.controls;
    const left = c.left.isDown, right = c.right.isDown;
    const up = c.up.isDown, down = c.down.isDown;

    let vx = 0, vy = 0;
    if (left) vx -= 1;
    if (right) vx += 1;
    if (up) vy -= 1;
    if (down) vy += 1;
    if (vx !== 0 && vy !== 0) { const inv = 1 / Math.SQRT2; vx *= inv; vy *= inv; }
    this.ship.setVelocity(vx * SHIP_SPEED, vy * SHIP_SPEED);

    let frame = 2;
    if (left && !right) frame = 0;
    else if (right && !left) frame = 4;
    this.ship.setFrame(frame);

    this.thrust.setPosition(this.ship.x, this.ship.y + 26);
    this.thrust.setVisible(this.ship.visible);

    if (c.fire.isDown && time > this.lastFired) {
      this.scene.firePlayerWeapon(this);
      this.lastFired = time + this.weapon.fireRate;
    }
  }

  hit(time) {
    if (!this.alive || time < this.invulnUntil) return;
    this.health -= 1;
    this.invulnUntil = time + PLAYER_INVULN;
    this.scene.cameras.main.shake(120, 0.006);
    if (this.health <= 0) { this.die(); return; }
    this.ship.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => { if (this.alive) this.ship.clearTint(); });
    this.scene.tweens.add({
      targets: this.ship, alpha: 0.25, duration: 120, yoyo: true, repeat: 4,
      onComplete: () => { if (this.alive) this.ship.setAlpha(1); },
    });
  }

  die() {
    this.alive = false;
    this.ship.clearTint().setVisible(false);
    this.ship.body.stop();
    this.ship.body.enable = false;
    this.thrust.setVisible(false);
    this.scene.spawnExplosion(this.ship.x, this.ship.y, 1.4);
    this.scene.onPlayerDied(this);
  }

  revive() {
    this.health = this.maxHealth;
    this.weapon = WEAPONS.default;
    this.weaponUntil = 0;
    this.weaponLabel = '';
    this.alive = true;
    this.ship.setPosition(this.startX, GAME_HEIGHT - 110);
    this.ship.setVelocity(0, 0);
    this.ship.body.enable = true;
    this.ship.setVisible(true).setAlpha(1).clearTint();
    this.thrust.setVisible(true);
    this.invulnUntil = this.scene.time.now + 1800;
    this.scene.tweens.add({
      targets: this.ship, alpha: 0.3, duration: 150, yoyo: true, repeat: 6,
      onComplete: () => { if (this.alive) this.ship.setAlpha(1); },
    });
  }
}

// ---------------------------------------------------------------------------
// Enemy — flies into formation, holds, shoots. Stays until killed.
// ---------------------------------------------------------------------------
class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, texture) {
    super(scene, x, y, texture, 0);
  }

  spawn(homeX, homeY, typeKey, { boss = false } = {}) {
    const cfg = ENEMY_TYPES[typeKey];
    this.typeKey = typeKey;
    this.isBoss = boss;
    this.hp = boss ? BOSS_HP : cfg.hp;
    this.homeX = homeX;
    this.homeY = homeY;
    this.swayAmp = boss ? 0 : cfg.sway;
    this.fireChance = boss ? 0.05 : cfg.fireChance;
    this.phase = homeX;
    this.state = 'enter';

    this.enableBody(true, homeX, -70, true, true);
    this.setTexture(typeKey);
    this.play(`${typeKey}-idle`);
    this.setAlpha(1).clearTint();
    this.setScale(boss ? BOSS_SCALE : 1);
    if (boss) this.body.setSize(42, 42).setOffset(3, 3);
    else this.body.setSize(34, 34).setOffset(7, 7);
    this.setVelocity(0, ENTER_SPEED);
    return this;
  }

  takeDamage(amount) {
    this.hp -= amount;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => { if (this.active) this.clearTint(); });
    if (this.hp <= 0) { this.die(); return true; }
    return false;
  }

  die() {
    const wasBoss = this.isBoss;
    this.scene.spawnExplosion(this.x, this.y, wasBoss ? BOSS_SCALE : 1);
    this.disableBody(true, true);
    this.setScale(1);
    this.scene.onEnemyKilled(wasBoss);
  }

  preUpdate(time, delta) {
    super.preUpdate(time, delta);
    if (this.state === 'enter') {
      if (this.y >= this.homeY) {
        this.y = this.homeY;
        this.setVelocity(0, 0);
        this.state = 'hold';
      }
      return;
    }
    // hold: patrol / sway, and shoot
    if (this.isBoss) {
      this.x = GAME_WIDTH / 2 + Math.sin(time * 0.0009) * 120;
    } else if (this.swayAmp) {
      this.x = this.homeX + Math.sin(time * 0.0018 + this.phase) * this.swayAmp;
    }
    if (!this.scene.stageComplete && !this.scene.gameIsOver && Math.random() < this.fireChance) {
      if (this.isBoss) {
        // spread shot — a fan of 5 bullets fanning outward
        for (const vx of [-160, -80, 0, 80, 160]) {
          this.scene.fireEnemyBullet(this.x, this.y + 70, vx);
        }
      } else {
        this.scene.fireEnemyBullet(this.x, this.y + 26);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Preload — load every asset and build the (global) animations once.
// ---------------------------------------------------------------------------
class PreloadScene extends Phaser.Scene {
  constructor() { super('preload'); }

  preload() {
    this.load.spritesheet('ship-red', 'assets/ship.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('ship-yellow', 'assets/ship-yellow.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('thrust', 'assets/thrust.png', { frameWidth: 16, frameHeight: 10 });
    this.load.spritesheet('bolt', 'assets/bolt.png', { frameWidth: 48, frameHeight: 32 });
    this.load.spritesheet('waveform', 'assets/waveform.png', { frameWidth: 95, frameHeight: 32 });
    this.load.spritesheet('pulse', 'assets/pulse.png', { frameWidth: 63, frameHeight: 32 });
    this.load.spritesheet('enemy-01', 'assets/enemy-01.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('enemy-02', 'assets/enemy-02.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('enemy-03', 'assets/enemy-03.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('explosion', 'assets/enemy-explosion.png', { frameWidth: 80, frameHeight: 80 });
    this.load.spritesheet('spark', 'assets/spark.png', { frameWidth: 63, frameHeight: 32 });
    this.load.image('bg-space', 'assets/bg-space.png');
    this.load.image('gem-red', 'assets/gem-red.png');
    this.load.image('gem-green', 'assets/gem-green.png');
    this.load.image('gem-yellow', 'assets/gem-yellow.png');
    this.load.image('gem-magenta', 'assets/gem-magenta.png');
    this.load.image('gem-blue', 'assets/gem-blue.png');
    preloadLevel2(this);
  }

  create() {
    this.anims.create({ key: 'thrust-burn', frames: this.anims.generateFrameNumbers('thrust', { start: 0, end: 1 }), frameRate: 12, repeat: -1 });
    this.anims.create({ key: 'bolt-fly', frames: this.anims.generateFrameNumbers('bolt', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    this.anims.create({ key: 'waveform-fly', frames: this.anims.generateFrameNumbers('waveform', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    this.anims.create({ key: 'pulse-fly', frames: this.anims.generateFrameNumbers('pulse', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    this.anims.create({ key: 'spark-fly', frames: this.anims.generateFrameNumbers('spark', { start: 0, end: 4 }), frameRate: 16, repeat: -1 });
    for (const [key, cfg] of Object.entries(ENEMY_TYPES)) {
      this.anims.create({ key: `${key}-idle`, frames: this.anims.generateFrameNumbers(key, { start: 0, end: cfg.frames - 1 }), frameRate: 8, repeat: -1 });
    }
    this.anims.create({ key: 'explode', frames: this.anims.generateFrameNumbers('explosion', { start: 0, end: 6 }), frameRate: 18, repeat: 0 });
    createLevel2Anims(this);
    this.scene.start('menu');
  }
}

// ---------------------------------------------------------------------------
// Menu — title screen with a Start button.
// ---------------------------------------------------------------------------
class MenuScene extends Phaser.Scene {
  constructor() { super('menu'); }

  create() {
    const cx = GAME_WIDTH / 2;
    this.bg = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-space').setOrigin(0, 0);
    this.bg.tileScaleX = this.bg.tileScaleY = GAME_WIDTH / 256;

    this.add.text(cx, 150, 'RETRO', { fontFamily: 'monospace', fontSize: '52px', color: '#9de1ff', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(cx, 205, 'SPACE SHOOTER', { fontFamily: 'monospace', fontSize: '30px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);

    // ship flavor
    this.add.sprite(cx - 46, 285, 'ship-red', 2).setScale(1.6);
    this.add.sprite(cx + 46, 285, 'ship-yellow', 2).setScale(1.6);

    // Level 1 button
    const btn = this.add.text(cx, 388, ' LEVEL 1 · SPACE SHOOTER ', {
      fontFamily: 'monospace', fontSize: '20px', color: '#0a0a12',
      backgroundColor: '#9de1ff', fontStyle: 'bold', padding: { x: 16, y: 11 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    btn.on('pointerover', () => btn.setScale(1.06));
    btn.on('pointerout', () => btn.setScale(1));
    btn.on('pointerdown', () => this.startGame('game'));

    // Level 2 button — jump straight into the forest brawler
    const btn2 = this.add.text(cx, 452, ' LEVEL 2 · FOREST BRAWLER ', {
      fontFamily: 'monospace', fontSize: '20px', color: '#0a0a12',
      backgroundColor: '#9dff9d', fontStyle: 'bold', padding: { x: 16, y: 11 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    btn2.on('pointerover', () => btn2.setScale(1.06));
    btn2.on('pointerout', () => btn2.setScale(1));
    btn2.on('pointerdown', () => this.startGame('forest'));

    this.add.text(cx, 505, 'press 1 or 2 to choose', { fontFamily: 'monospace', fontSize: '13px', color: '#9de1ff' }).setOrigin(0.5).setAlpha(0.7);

    this.add.text(cx, 560, 'L1  P1: DFGR+A   P2: ARROWS+ENTER', { fontFamily: 'monospace', fontSize: '12px', color: '#ff8a6b' }).setOrigin(0.5).setAlpha(0.85);
    this.add.text(cx, 582, 'L2  Knight: WASD+F   Wizard: ARROWS+ENTER', { fontFamily: 'monospace', fontSize: '12px', color: '#9dff9d' }).setOrigin(0.5).setAlpha(0.85);
    this.add.text(cx, 620, 'Two players · 5 waves · beat the boss', { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5).setAlpha(0.6);

    this.input.keyboard.once('keydown-SPACE', () => this.startGame('game'));
    this.input.keyboard.once('keydown-ONE', () => this.startGame('game'));
    this.input.keyboard.once('keydown-TWO', () => this.startGame('forest'));
  }

  startGame(scene) {
    if (this.starting) return;
    this.starting = true;
    this.scene.start(scene);
  }

  update(_time, delta) {
    this.bg.tilePositionY -= 40 * (delta / 1000);
  }
}

class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create() {
    // Single tiled space layer, scaled up so it fills the width with ~one tile
    // (minimizes horizontal seams) and scrolls downward for the forward vibe.
    this.bgSpace = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-space').setOrigin(0, 0);
    this.bgSpace.tileScaleX = this.bgSpace.tileScaleY = GAME_WIDTH / 256;

    // --- Groups ---
    this.playerBullets = this.physics.add.group({ defaultKey: 'bolt', maxSize: 120 });
    this.enemyBullets = this.physics.add.group({ defaultKey: 'bolt', maxSize: 120 });
    this.enemies = this.physics.add.group({ classType: Enemy, maxSize: 24, runChildUpdate: true });
    this.pickups = this.physics.add.group();

    // --- Input ---
    const keys = this.input.keyboard.addKeys('A,D,F,G,R,UP,DOWN,LEFT,RIGHT,ENTER');
    this.players = [
      // P1 red — D/F/G/R cluster to move (R up, F down, D left, G right), A to shoot
      new Player(this, { x: GAME_WIDTH * 0.35, texture: 'ship-red', bulletKind: 'waveform',
        controls: { left: keys.D, right: keys.G, up: keys.R, down: keys.F, fire: keys.A } }),
      new Player(this, { x: GAME_WIDTH * 0.65, texture: 'ship-yellow', bulletKind: 'pulse',
        controls: { left: keys.LEFT, right: keys.RIGHT, up: keys.UP, down: keys.DOWN, fire: keys.ENTER } }),
    ];

    // --- Collisions ---
    this.physics.add.overlap(this.playerBullets, this.enemies, this.onBulletHitsEnemy, null, this);
    for (const p of this.players) {
      this.physics.add.overlap(this.enemyBullets, p.ship, this.onEnemyBulletHitsPlayer, null, this);
      this.physics.add.overlap(this.enemies, p.ship, this.onEnemyTouchesPlayer, null, this);
      this.physics.add.overlap(this.pickups, p.ship, this.onPickupCollected, null, this);
    }

    // --- Trait drops ---
    this.time.addEvent({ delay: PICKUP_EVERY, loop: true, callback: this.dropPickup, callbackScope: this });

    // --- HUD ---
    this.waveLabel = this.add.text(GAME_WIDTH / 2, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#9de1ff' }).setOrigin(0.5, 0).setDepth(50);
    this.hpText = [
      this.add.text(10, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ff8a6b' }).setOrigin(0, 0).setDepth(50),
      this.add.text(GAME_WIDTH - 10, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ffd86b' }).setOrigin(1, 0).setDepth(50),
    ];
    this.weaponText = [
      this.add.text(10, 26, '', { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff' }).setOrigin(0, 0).setDepth(50),
      this.add.text(GAME_WIDTH - 10, 26, '', { fontFamily: 'monospace', fontSize: '11px', color: '#ffffff' }).setOrigin(1, 0).setDepth(50),
    ];
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 30, 'P1 red: DFGR + A',
      { fontFamily: 'monospace', fontSize: '12px', color: '#ff8a6b' }).setOrigin(0.5).setAlpha(0.85);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 14, 'P2 yellow: ARROWS + ENTER',
      { fontFamily: 'monospace', fontSize: '12px', color: '#ffd86b' }).setOrigin(0.5).setAlpha(0.85);

    // --- Stage state ---
    this.waveIndex = -1;
    this.waveTransitioning = false;
    this.stageComplete = false;
    this.gameIsOver = false;
    this.pendingRevive = null;
    this.reviveProgress = 0;
    this.boss = null;
    this.bossBar = this.add.graphics().setDepth(60);
    this.startWave(0);
  }

  // --- Waves ---
  startWave(index) {
    this.waveIndex = index;
    this.waveTransitioning = true;
    const wave = WAVES[index];
    this.waveLabel.setText(wave.boss ? `WAVE ${index + 1}/5 — BOSS` : `WAVE ${index + 1}/5`);
    this.showBanner(wave.boss ? 'B O S S' : `WAVE ${index + 1}`, wave.boss ? '#ff6b6b' : '#7fd6ff');
    this.time.delayedCall(1300, () => {
      this.spawnWave(index);
      this.waveTransitioning = false;
    });
  }

  spawnWave(index) {
    const wave = WAVES[index];
    // Stage 1 is all enemy-02 (and a giant enemy-02 as the boss).
    if (wave.boss) {
      const boss = this.enemies.get(GAME_WIDTH / 2, -70, 'enemy-02');
      if (boss) {
        boss.spawn(GAME_WIDTH / 2, 150, 'enemy-02', { boss: true });
        this.boss = boss;
        this.bossMaxHp = boss.hp;
      }
      return;
    }
    const positions = formationPositions(wave.count);
    positions.forEach((p) => {
      const e = this.enemies.get(p.x, -70, 'enemy-02');
      if (e) e.spawn(p.x, p.y, 'enemy-02');
    });
  }

  onEnemyKilled(wasBoss) {
    if (wasBoss) { this.boss = null; this.bossBar.clear(); this.completeStage(); return; }
    // count kills toward reviving a downed player
    if (this.pendingRevive && !this.gameIsOver) {
      this.reviveProgress += 1;
      if (this.reviveProgress >= KILLS_TO_REVIVE) this.revivePlayer();
    }
    if (this.stageComplete || this.waveTransitioning) return;
    if (this.enemies.countActive(true) === 0) {
      if (this.waveIndex + 1 < WAVES.length) this.startWave(this.waveIndex + 1);
    }
  }

  onPlayerDied(player) {
    const idx = this.players.indexOf(player);
    const other = this.players.find((p) => p !== player);
    if (!other || !other.alive) { this.gameOver(); return; }
    this.pendingRevive = player;
    this.reviveProgress = 0;
    this.showBanner(`P${idx + 1} DOWN`, '#ff6b6b');
  }

  revivePlayer() {
    const p = this.pendingRevive;
    this.pendingRevive = null;
    this.reviveProgress = 0;
    if (p) {
      p.revive();
      this.showBanner(`P${this.players.indexOf(p) + 1} REVIVED`, '#9dff9d');
    }
  }

  gameOver() {
    this.gameIsOver = true;
    this.pendingRevive = null;
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10, 'GAME OVER',
      { fontFamily: 'monospace', fontSize: '38px', color: '#ff5a5a', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(100);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 30, 'returning to menu...',
      { fontFamily: 'monospace', fontSize: '14px', color: '#ffffff' }).setOrigin(0.5).setDepth(100).setAlpha(0.8);
    this.time.delayedCall(3200, () => this.scene.start('menu'));
  }

  updateHud() {
    const labels = ['P1', 'P2'];
    const now = this.time.now;
    this.players.forEach((p, i) => {
      let s;
      if (p.alive) s = `${labels[i]} ` + '♥'.repeat(p.health);
      else if (this.pendingRevive === p) s = `${labels[i]} DOWN ${this.reviveProgress}/${KILLS_TO_REVIVE}`;
      else s = `${labels[i]} OUT`;
      this.hpText[i].setText(s);

      const active = p.alive && p.weaponUntil > now;
      this.weaponText[i].setText(active ? `${p.weaponLabel} ${Math.ceil((p.weaponUntil - now) / 1000)}s` : '');
    });
  }

  completeStage() {
    this.stageComplete = true;
    this.waveLabel.setText('STAGE 1 CLEARED');
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24, 'STAGE 1 COMPLETE',
      { fontFamily: 'monospace', fontSize: '30px', color: '#9dff9d', fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(100);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 18, 'Stage 2 coming soon...',
      { fontFamily: 'monospace', fontSize: '15px', color: '#ffffff' })
      .setOrigin(0.5).setDepth(100).setAlpha(0.85);
    this.time.delayedCall(4500, () => this.scene.start('menu'));
  }

  updateBossBar() {
    const g = this.bossBar;
    g.clear();
    if (!this.boss || !this.boss.active) return;
    const w = 150, h = 10;
    const x = Phaser.Math.Clamp(this.boss.x - w / 2, 6, GAME_WIDTH - w - 6);
    const y = Math.max(10, this.boss.y - this.boss.displayHeight / 2 - 16);
    const pct = Phaser.Math.Clamp(this.boss.hp / this.bossMaxHp, 0, 1);
    const fill = pct > 0.5 ? 0x66dd66 : pct > 0.25 ? 0xe6c84a : 0xe05555;
    g.fillStyle(0x000000, 0.55); g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle(0x3a1414, 1);    g.fillRect(x, y, w, h);
    g.fillStyle(fill, 1);        g.fillRect(x, y, w * pct, h);
    g.lineStyle(1, 0xffffff, 0.4); g.strokeRect(x, y, w, h);
  }

  showBanner(text, color) {
    const t = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 40, text,
      { fontFamily: 'monospace', fontSize: '40px', color, fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(100).setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 300, yoyo: true, hold: 650, onComplete: () => t.destroy() });
  }

  // --- Firing helpers ---
  firePlayerWeapon(player) {
    const w = player.weapon;
    const kind = w.bullet === 'own' ? player.bulletKind : w.bullet;
    const x = player.ship.x, y = player.ship.y - 30;
    for (const ang of w.angles) this.spawnPlayerBullet(x, y, kind, ang, w.pierce);
  }

  spawnPlayerBullet(x, y, kind, angleDeg, pierce) {
    const b = this.playerBullets.get(x, y, kind);
    if (!b) return;
    b.setTexture(kind);
    b.setActive(true).setVisible(true);
    b.body.enable = true;
    b.clearTint();
    b.body.setSize(16, 16, true);
    b.play(`${kind}-fly`);
    const rad = Phaser.Math.DegToRad(angleDeg);
    const vx = BULLET_SPEED * Math.sin(rad);
    const vy = -BULLET_SPEED * Math.cos(rad);
    b.setVelocity(vx, vy);
    b.setAngle(Phaser.Math.RadToDeg(Math.atan2(vy, vx)));   // face travel direction
    b.pierce = pierce;
    b.pierceHits = pierce ? new Set() : null;
  }

  fireEnemyBullet(x, y, vx = 0) {
    const b = this.enemyBullets.get(x, y);
    if (!b) return;
    b.setTexture('bolt');
    b.setActive(true).setVisible(true);
    b.body.enable = true;
    // point the bolt along its travel direction
    b.setAngle(Phaser.Math.RadToDeg(Math.atan2(ENEMY_BULLET_SPEED, vx))).setTint(0xff5a5a);
    b.body.setSize(16, 16, true);
    b.play('bolt-fly');
    b.setVelocity(vx, ENEMY_BULLET_SPEED);
  }

  spawnExplosion(x, y, scale = 1) {
    const boom = this.add.sprite(x, y, 'explosion').setScale(scale).setDepth(20).play('explode');
    boom.once('animationcomplete', () => boom.destroy());
  }

  // --- Collision handlers ---
  onBulletHitsEnemy(a, b) {
    const bullet = a instanceof Enemy ? b : a;
    const enemy = a instanceof Enemy ? a : b;
    if (!bullet.active || !enemy.active) return;
    if (bullet.pierce) {
      // spear through: damage each enemy once, keep flying
      if (bullet.pierceHits.has(enemy)) return;
      bullet.pierceHits.add(enemy);
      enemy.takeDamage(1);
    } else {
      this.recycleBullet(this.playerBullets, bullet);
      enemy.takeDamage(1);
    }
  }

  // --- Trait pickups ---
  dropPickup() {
    if (this.stageComplete || this.gameIsOver) return;
    const key = TRAIT_KEYS[Math.floor(Math.random() * TRAIT_KEYS.length)];
    const x = Phaser.Math.Between(40, GAME_WIDTH - 40);
    const p = this.pickups.create(x, -20, TRAITS[key].gem);
    p.traitKey = key;
    p.setScale(1.6).setDepth(15);
    p.body.setVelocityY(PICKUP_SPEED);
    this.tweens.add({ targets: p, scale: 2.0, duration: 500, yoyo: true, repeat: -1 });
  }

  onPickupCollected(a, b) {
    const ship = a.owner ? a : b;
    const pickup = a.owner ? b : a;
    if (!ship.owner || !ship.owner.alive || !pickup.active) return;
    const player = ship.owner;
    const trait = TRAITS[pickup.traitKey];
    if (trait.weapon) {
      player.weapon = WEAPONS[trait.weapon];
      player.weaponUntil = this.time.now + WEAPON_DURATION; // lasts 10s, resets on re-pickup
      player.weaponLabel = trait.short;
    } else {
      player.health = player.maxHealth;
    }
    this.floatText(pickup.x, pickup.y, trait.label, trait.color);
    this.tweens.killTweensOf(pickup);
    pickup.destroy();
  }

  floatText(x, y, text, color) {
    const t = this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '14px', color, fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(80);
    this.tweens.add({ targets: t, y: y - 42, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }

  onEnemyBulletHitsPlayer(a, b) {
    const bullet = a.texture && a.texture.key === 'bolt' ? a : b;
    const ship = bullet === a ? b : a;
    if (!bullet.active) return;
    this.recycleBullet(this.enemyBullets, bullet);
    if (ship.owner) ship.owner.hit(this.time.now);
  }

  onEnemyTouchesPlayer(a, b) {
    const enemy = a instanceof Enemy ? a : b;
    const ship = enemy === a ? b : a;
    if (!enemy.active) return;
    if (ship.owner) ship.owner.hit(this.time.now);
    if (!enemy.isBoss) enemy.die();
  }

  recycleBullet(group, b) {
    group.killAndHide(b);
    b.body.stop();
    b.body.enable = false;
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.bgSpace.tilePositionY -= BG_SPACE_SPEED * dt;

    for (const p of this.players) p.update(time);

    this.updateBossBar();
    this.updateHud();

    this.playerBullets.children.each((b) => {
      if (b.active && b.y < -40) this.recycleBullet(this.playerBullets, b);
      return true;
    });
    this.enemyBullets.children.each((b) => {
      if (b.active && b.y > GAME_HEIGHT + 40) this.recycleBullet(this.enemyBullets, b);
      return true;
    });
    this.pickups.children.each((p) => {
      if (p.active && p.y > GAME_HEIGHT + 30) { this.tweens.killTweensOf(p); p.destroy(); }
      return true;
    });
  }
}

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  pixelArt: true,
  backgroundColor: '#05060f',
  physics: { default: 'arcade', arcade: { debug: false } },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [PreloadScene, MenuScene, GameScene, ForestScene],
};

new Phaser.Game(config);
