// Level 2 — "Forest Road": a side-scrolling brawler.
// Two heroes (sword Knight + fire Wizard) advance right through the woods.
// Each screen is an arena: clear the wave, then walk right to the next screen
// where a fresh wave spawns. 5 waves, then a werewolf boss.
// Built with Phaser 3. Registered as scene 'forest' by main.js.

const GAME_WIDTH = 480;
const GAME_HEIGHT = 720;

// World: one screen per room, laid out left→right.
const ROOM_W = GAME_WIDTH;
const ROOMS = 6;                 // 5 waves + boss
const WORLD_W = ROOM_W * ROOMS;
const GROUND_Y = 606;            // y of the ground surface (feet rest here)
const GRAVITY = 1700;

// Hero tuning
const MOVE_SPEED = 210;
const JUMP_V = 660;
const HERO_MAX_HP = 5;
const HERO_INVULN = 900;

// Weapons
const SLASH_COOLDOWN = 420;      // ms between sword swings
const SLASH_ACTIVE = 220;        // ms the blade hitbox is live
const SLASH_DAMAGE = 2;
const FIRE_COOLDOWN = 520;       // ms between fireballs
const FIREBALL_SPEED = 460;
const FIREBALL_DAMAGE = 2;

// Background parallax (fraction of camera scroll each layer moves)
const PARALLAX = { back: 0.15, middle: 0.4, front: 0.75 };

// Per-room wave plan. Each entry lists enemy spawns for that room.
// x is offset from the room's left edge; enemies spawn just off-screen right.
const WAVES = [
  { enemies: [{ type: 'ghost' }, { type: 'ghost' }] },
  { enemies: [{ type: 'toad' }, { type: 'toad' }] },
  { enemies: [{ type: 'ghost' }, { type: 'ghost' }, { type: 'ghost' }] },
  { enemies: [{ type: 'toad' }, { type: 'toad' }, { type: 'ghost' }, { type: 'ghost' }] },
  { enemies: [{ type: 'toad' }, { type: 'toad' }, { type: 'toad' }, { type: 'ghost' }, { type: 'ghost' }] },
  { boss: true },
];

// Per-enemy-type config.
const ENEMY_TYPES = {
  ghost: { hp: 3, speed: 55, touchDmg: 1, flyer: true,  scale: 1.3, bodyW: 34, bodyH: 44 },
  toad:  { hp: 4, speed: 70, touchDmg: 1, flyer: false, scale: 1.4, bodyW: 44, bodyH: 34 },
  wolf:  { hp: 44, speed: 150, touchDmg: 2, flyer: false, scale: 2.2, bodyW: 70, bodyH: 54, boss: true },
};

// ---------------------------------------------------------------------------
// Asset loading + animation setup (called from the shared PreloadScene).
// ---------------------------------------------------------------------------
export function preloadLevel2(scene) {
  const P = 'assets/level2/';
  scene.load.image('forest-back', P + 'forest-back.png');
  scene.load.image('forest-middle', P + 'forest-middle.png');
  scene.load.image('forest-front', P + 'forest-front.png');

  // Knight — 128x96 frames.
  scene.load.spritesheet('knight-idle', P + 'knight-idle.png', { frameWidth: 128, frameHeight: 96 });
  scene.load.spritesheet('knight-run', P + 'knight-run.png', { frameWidth: 128, frameHeight: 96 });
  scene.load.spritesheet('knight-jump', P + 'knight-jump.png', { frameWidth: 128, frameHeight: 96 });
  scene.load.spritesheet('knight-slash', P + 'knight-slash.png', { frameWidth: 128, frameHeight: 96 });
  scene.load.spritesheet('knight-hurt', P + 'knight-hurt.png', { frameWidth: 128, frameHeight: 96 });

  // Wizard — 95x133 frames (6-frame cast cycle).
  scene.load.spritesheet('wizard', P + 'wizard.png', { frameWidth: 95, frameHeight: 133 });
  scene.load.spritesheet('fireball', P + 'fireball.png', { frameWidth: 52, frameHeight: 29 });

  // Enemies.
  scene.load.spritesheet('ghost-idle', P + 'ghost-idle.png', { frameWidth: 64, frameHeight: 80 });
  scene.load.spritesheet('ghost-chase', P + 'ghost-chase.png', { frameWidth: 64, frameHeight: 80 });
  scene.load.spritesheet('toad-idle', P + 'toad-idle.png', { frameWidth: 80, frameHeight: 64 });
  scene.load.spritesheet('toad-jump', P + 'toad-jump.png', { frameWidth: 80, frameHeight: 64 });
  scene.load.spritesheet('toad-attack', P + 'toad-attack.png', { frameWidth: 80, frameHeight: 64 });
  scene.load.spritesheet('wolf-idle', P + 'wolf-idle.png', { frameWidth: 96, frameHeight: 76 });
  scene.load.spritesheet('wolf-run', P + 'wolf-run.png', { frameWidth: 96, frameHeight: 76 });
  scene.load.spritesheet('wolf-jump', P + 'wolf-jump.png', { frameWidth: 96, frameHeight: 76 });
}

export function createLevel2Anims(scene) {
  const mk = (key, sheet, start, end, frameRate, repeat = -1) =>
    scene.anims.create({ key, frames: scene.anims.generateFrameNumbers(sheet, { start, end }), frameRate, repeat });

  mk('k-idle', 'knight-idle', 0, 3, 6);
  mk('k-run', 'knight-run', 0, 11, 16);
  mk('k-jump', 'knight-jump', 0, 3, 8, 0);
  mk('k-slash', 'knight-slash', 0, 5, 18, 0);
  mk('k-hurt', 'knight-hurt', 0, 2, 10, 0);

  mk('w-idle', 'wizard', 0, 1, 4);
  mk('w-cast', 'wizard', 0, 5, 16, 0);
  mk('fireball-fly', 'fireball', 0, 2, 14);

  mk('ghost-idle', 'ghost-idle', 0, 6, 8);
  mk('ghost-chase', 'ghost-chase', 0, 3, 10);
  mk('toad-idle', 'toad-idle', 0, 3, 6);
  mk('toad-jump', 'toad-jump', 0, 3, 10, 0);
  mk('toad-attack', 'toad-attack', 0, 2, 12, 0);
  mk('wolf-idle', 'wolf-idle', 0, 4, 6);
  mk('wolf-run', 'wolf-run', 0, 5, 12);
  mk('wolf-jump', 'wolf-jump', 0, 1, 6, 0);
}

// ---------------------------------------------------------------------------
// Hero — base class for Knight and Wizard (shared platformer movement).
// ---------------------------------------------------------------------------
class Hero {
  constructor(scene, { x, controls, kind }) {
    this.scene = scene;
    this.controls = controls;
    this.kind = kind;            // 'knight' | 'wizard'
    this.facing = 1;             // 1 = right, -1 = left
    this.maxHp = HERO_MAX_HP;
    this.hp = this.maxHp;
    this.alive = true;
    this.invulnUntil = 0;
    this.lastAttack = 0;
    this.attacking = false;
    this.startX = x;

    const tex = kind === 'knight' ? 'knight-idle' : 'wizard';
    this.sprite = scene.physics.add.sprite(x, GROUND_Y - 150, tex, 0);
    this.sprite.owner = this;
    this.sprite.setCollideWorldBounds(true);
    if (kind === 'knight') {
      this.sprite.setScale(1.8);
      this.sprite.body.setSize(30, 46).setOffset(50, 48);
    } else {
      this.sprite.setScale(1.2);
      this.sprite.body.setSize(40, 74).setOffset(28, 52);
    }
    this.playIdle();

    // Melee state (knight): a timed window during which the scene runs a
    // manual reach check in front of the knight. No persistent physics body.
    this.slashUntil = 0;
    this.slashHits = null;
  }

  playIdle() {
    this.sprite.play(this.kind === 'knight' ? 'k-idle' : 'w-idle', true);
  }

  update(time) {
    if (!this.alive) return;
    const c = this.controls;
    const body = this.sprite.body;
    const onGround = body.blocked.down || body.touching.down;

    let vx = 0;
    if (!this.attacking) {
      if (c.left.isDown) { vx = -MOVE_SPEED; this.facing = -1; }
      else if (c.right.isDown) { vx = MOVE_SPEED; this.facing = 1; }
    }
    body.setVelocityX(vx);
    this.sprite.setFlipX(this.facing === -1);

    if (c.up.isDown && onGround && !this.attacking) {
      body.setVelocityY(-JUMP_V);
    }

    if (Phaser.Input.Keyboard.JustDown(c.attack) && !this.attacking) {
      this.attack(time);
    }

    // Animation state (don't stomp an in-progress attack anim).
    if (!this.attacking) {
      if (!onGround) this.playAir();
      else if (vx !== 0) this.sprite.play(this.kind === 'knight' ? 'k-run' : 'w-idle', true);
      else this.playIdle();
    }

    // Resolve an active sword swing against nearby enemies.
    if (this.kind === 'knight' && time < this.slashUntil) this.scene.resolveSlash(this, time);
  }

  playAir() {
    if (this.kind === 'knight') this.sprite.play('k-jump', true);
    else this.sprite.play('w-idle', true);
  }

  attack(time) {
    const cooldown = this.kind === 'knight' ? SLASH_COOLDOWN : FIRE_COOLDOWN;
    if (time < this.lastAttack + cooldown) return;
    this.lastAttack = time;
    this.attacking = true;

    if (this.kind === 'knight') {
      this.sprite.play('k-slash', true);
      this.slashHits = new Set();
      this.slashUntil = time + SLASH_ACTIVE;
      this.sprite.once('animationcomplete-k-slash', () => { this.attacking = false; });
    } else {
      this.sprite.play('w-cast', true);
      this.scene.time.delayedCall(120, () => {
        if (this.alive) this.scene.spawnFireball(this);
      });
      this.sprite.once('animationcomplete-w-cast', () => { this.attacking = false; });
    }
  }

  hit(time) {
    if (!this.alive || time < this.invulnUntil) return;
    this.hp -= 1;
    this.invulnUntil = time + HERO_INVULN;
    this.scene.cameras.main.shake(120, 0.006);
    if (this.hp <= 0) { this.die(); return; }
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => { if (this.alive) this.sprite.clearTint(); });
    this.scene.tweens.add({ targets: this.sprite, alpha: 0.3, duration: 100, yoyo: true, repeat: 3,
      onComplete: () => { if (this.alive) this.sprite.setAlpha(1); } });
  }

  die() {
    this.alive = false;
    this.attacking = false;
    this.slashUntil = 0;
    this.sprite.body.stop();
    this.sprite.body.enable = false;
    this.sprite.setTint(0x555555).setAlpha(0.6);
    this.scene.onHeroDied(this);
  }
}

// ---------------------------------------------------------------------------
// Enemy — walks/floats toward the nearest hero and damages on contact.
// ---------------------------------------------------------------------------
class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, tex) { super(scene, x, y, tex, 0); }

  spawn(x, y, type) {
    const cfg = ENEMY_TYPES[type];
    this.type = type;
    this.cfg = cfg;
    this.hp = cfg.hp;
    this.isBoss = !!cfg.boss;
    this.flyer = cfg.flyer;
    this.nextHop = 0;
    this.floatPhase = Math.random() * Math.PI * 2;

    this.enableBody(true, x, y, true, true);
    this.setScale(cfg.scale);
    this.body.setAllowGravity(!cfg.flyer);
    this.body.setSize(cfg.bodyW, cfg.bodyH);
    this.setAlpha(1).clearTint();
    this.play(this.idleAnim());
    return this;
  }

  idleAnim() {
    if (this.type === 'ghost') return 'ghost-chase';
    if (this.type === 'toad') return 'toad-idle';
    return 'wolf-run';
  }

  takeDamage(amount) {
    this.hp -= amount;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => { if (this.active) this.clearTint(); });
    this.scene.floatText(this.x, this.y - this.displayHeight / 2, `-${amount}`, '#ffe066');
    if (this.hp <= 0) { this.die(); return true; }
    return false;
  }

  die() {
    const wasBoss = this.isBoss;
    this.scene.spawnPoof(this.x, this.y, wasBoss ? 2.5 : 1.2);
    this.disableBody(true, true);
    this.setScale(1);
    this.scene.onEnemyKilled(this, wasBoss);
  }

  preUpdate(time, delta) {
    super.preUpdate(time, delta);
    if (!this.active) return;
    const target = this.scene.nearestHero(this.x);
    if (!target || this.scene.roomTransitioning) { this.setVelocityX(0); return; }

    const dir = target.sprite.x < this.x ? -1 : 1;
    this.setFlipX(dir === 1); // sprites face right by default; moving left = no flip
    const speed = this.cfg.speed;

    if (this.flyer) {
      // Drift toward the hero in both axes, with a gentle bob.
      this.setVelocityX(dir * speed);
      const dy = target.sprite.y - this.y;
      this.setVelocityY(Phaser.Math.Clamp(dy, -60, 60) + Math.sin(time * 0.004 + this.floatPhase) * 20);
    } else if (this.isBoss) {
      this.setVelocityX(dir * speed);
    } else {
      // Toad: hop toward the hero periodically.
      const onGround = this.body.blocked.down || this.body.touching.down;
      if (onGround) {
        if (time > this.nextHop) {
          this.setVelocity(dir * speed, -420);
          this.nextHop = time + Phaser.Math.Between(900, 1500);
          this.play('toad-jump', true);
        } else {
          this.setVelocityX(0);
          if (this.anims.currentAnim && this.anims.currentAnim.key !== 'toad-idle') this.play('toad-idle', true);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
export class ForestScene extends Phaser.Scene {
  constructor() { super('forest'); }

  create() {
    this.physics.world.setBounds(0, 0, WORLD_W, GAME_HEIGHT);
    this.physics.world.gravity.y = GRAVITY;
    this.cameras.main.setBounds(0, 0, WORLD_W, GAME_HEIGHT);

    // --- Parallax background: three tiled layers pinned to the camera. ---
    this.bgLayers = [];
    for (const key of ['forest-back', 'forest-middle', 'forest-front']) {
      const img = this.textures.get(key).getSourceImage();
      const scale = GAME_HEIGHT / img.height;
      const layer = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, key)
        .setOrigin(0, 0).setScrollFactor(0);
      layer.tileScaleX = layer.tileScaleY = scale;
      this.bgLayers.push({ layer, key });
    }

    // --- Ground (invisible static body spanning the world). ---
    const ground = this.add.rectangle(WORLD_W / 2, GROUND_Y + 44, WORLD_W, 90, 0x000000, 0);
    this.physics.add.existing(ground, true);
    this.ground = ground;

    // --- Groups ---
    this.enemies = this.physics.add.group({ classType: Enemy, runChildUpdate: true, maxSize: 40 });
    this.fireballs = this.physics.add.group({ maxSize: 30, allowGravity: false });

    // --- Input ---
    const keys = this.input.keyboard.addKeys('W,A,D,F,UP,DOWN,LEFT,RIGHT,ENTER');
    this.heroes = [
      new Hero(this, { x: 90, kind: 'knight',
        controls: { left: keys.A, right: keys.D, up: keys.W, attack: keys.F } }),
      new Hero(this, { x: 150, kind: 'wizard',
        controls: { left: keys.LEFT, right: keys.RIGHT, up: keys.UP, attack: keys.ENTER } }),
    ];

    // --- Colliders / overlaps ---
    for (const h of this.heroes) {
      this.physics.add.collider(h.sprite, this.ground);
      this.physics.add.overlap(this.enemies, h.sprite, this.onEnemyTouchesHero, null, this);
    }
    this.physics.add.collider(this.enemies, this.ground, null, (e) => !e.flyer);
    this.physics.add.overlap(this.fireballs, this.enemies, this.onFireballHitsEnemy, null, this);

    // --- HUD ---
    this.hpText = [
      this.add.text(10, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#c9b6ff' }).setScrollFactor(0).setDepth(50),
      this.add.text(GAME_WIDTH - 10, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#ffb36b' }).setOrigin(1, 0).setScrollFactor(0).setDepth(50),
    ];
    this.roomLabel = this.add.text(GAME_WIDTH / 2, 8, '', { fontFamily: 'monospace', fontSize: '14px', color: '#9dff9d' }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(50);
    this.arrow = this.add.text(GAME_WIDTH - 40, GAME_HEIGHT / 2, '►', { fontFamily: 'monospace', fontSize: '46px', color: '#fff6a5', fontStyle: 'bold' }).setOrigin(0.5).setScrollFactor(0).setDepth(50).setVisible(false);
    this.bossBar = this.add.graphics().setScrollFactor(0).setDepth(60);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 22, 'Knight: A/D move · W jump · F sword    Wizard: ←/→ · ↑ jump · Enter fire',
      { fontFamily: 'monospace', fontSize: '9px', color: '#ffffff' }).setOrigin(0.5).setScrollFactor(0).setDepth(50).setAlpha(0.7);

    // --- State ---
    this.currentRoom = 0;
    this.roomCleared = false;
    this.roomTransitioning = false;
    this.gameIsOver = false;
    this.boss = null;
    this.cameras.main.scrollX = 0;

    this.time.delayedCall(400, () => this.startRoom(0));
  }

  // --- Rooms / waves ---
  startRoom(index) {
    this.currentRoom = index;
    this.roomCleared = false;
    const wave = WAVES[index];
    this.roomLabel.setText(wave.boss ? 'BOSS' : `WAVE ${index + 1}/5`);
    this.showBanner(wave.boss ? 'W E R E W O L F' : `WAVE ${index + 1}`, wave.boss ? '#ff6b6b' : '#9dff9d');
    this.time.delayedCall(900, () => this.spawnWave(index));
  }

  spawnWave(index) {
    const wave = WAVES[index];
    const roomLeft = index * ROOM_W;
    if (wave.boss) {
      const bx = roomLeft + ROOM_W - 80;
      const boss = this.enemies.get(bx, GROUND_Y - 130, 'wolf-run');
      if (boss) { boss.spawn(bx, GROUND_Y - 130, 'wolf'); this.boss = boss; this.bossMaxHp = boss.hp; }
      return;
    }
    wave.enemies.forEach((spec, i) => {
      const cfg = ENEMY_TYPES[spec.type];
      const tex = spec.type === 'ghost' ? 'ghost-chase' : 'toad-idle';
      const x = roomLeft + ROOM_W + 40 + i * 46;
      const y = cfg.flyer ? GROUND_Y - 170 - (i % 2) * 40 : GROUND_Y - 130;
      const e = this.enemies.get(x, y, spec.type === 'ghost' ? 'ghost-chase' : 'toad-idle');
      if (e) e.spawn(x, y, spec.type);
    });
  }

  onEnemyKilled(enemy, wasBoss) {
    if (wasBoss) { this.boss = null; this.bossBar.clear(); this.completeStage(); return; }
    if (this.gameIsOver || this.roomCleared) return;
    if (this.countEnemiesInRoom() === 0) this.clearRoom();
  }

  countEnemiesInRoom() {
    return this.enemies.countActive(true);
  }

  clearRoom() {
    this.roomCleared = true;
    if (this.currentRoom + 1 < ROOMS) {
      this.arrow.setVisible(true);
      this.showBanner('CLEAR!  →', '#9dff9d');
      this.tweens.add({ targets: this.arrow, x: GAME_WIDTH - 24, duration: 500, yoyo: true, repeat: -1 });
    }
  }

  advanceRoom() {
    if (this.roomTransitioning) return;
    this.roomTransitioning = true;
    this.arrow.setVisible(false);
    this.tweens.killTweensOf(this.arrow);
    const next = this.currentRoom + 1;
    this.cameras.main.stopFollow();
    this.tweens.add({
      targets: this.cameras.main, scrollX: next * ROOM_W, duration: 600, ease: 'Sine.easeInOut',
      onComplete: () => { this.roomTransitioning = false; this.startRoom(next); },
    });
  }

  // --- Combat helpers ---
  nearestHero(x) {
    let best = null, bestD = Infinity;
    for (const h of this.heroes) {
      if (!h.alive) continue;
      const d = Math.abs(h.sprite.x - x);
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  }

  spawnFireball(hero) {
    const b = this.fireballs.get(hero.sprite.x + hero.facing * 24, hero.sprite.y - 6, 'fireball');
    if (!b) return;
    b.setActive(true).setVisible(true);
    b.body.enable = true;
    b.body.setAllowGravity(false);
    b.setScale(1.4);
    b.body.setSize(30, 18);
    b.setFlipX(hero.facing === -1);
    b.play('fireball-fly');
    b.setVelocity(hero.facing * FIREBALL_SPEED, 0);
    b.spawnRoom = this.currentRoom;
  }

  // Manual melee: during the swing window, damage active enemies within reach
  // in front of the knight, once each per swing.
  resolveSlash(hero, time) {
    const reachX = 64, reachY = 46;
    const originX = hero.sprite.x + hero.facing * 20;
    const originY = hero.sprite.y;
    this.enemies.getChildren().forEach((e) => {
      if (!e.active || hero.slashHits.has(e)) return;
      const dx = (e.x - originX) * hero.facing;   // positive = in front
      if (dx < -14 || dx > reachX) return;
      if (Math.abs(e.y - originY) > reachY + e.displayHeight / 2) return;
      hero.slashHits.add(e);
      this.knockback(e, hero.facing);
      e.takeDamage(SLASH_DAMAGE);
    });
  }

  onFireballHitsEnemy(ball, enemy) {
    if (!ball.active || !enemy.active) return;
    const dir = ball.body.velocity.x < 0 ? -1 : 1;
    this.recycleFireball(ball);
    this.spawnPoof(ball.x, ball.y, 0.8);
    enemy.takeDamage(FIREBALL_DAMAGE);
    this.knockback(enemy, dir);
  }

  knockback(enemy, dir) {
    if (!enemy.active || enemy.isBoss) return;
    enemy.setVelocityX(dir * 120);
  }

  onEnemyTouchesHero(enemyOrShip, other) {
    const enemy = enemyOrShip instanceof Enemy ? enemyOrShip : other;
    const ship = enemy === enemyOrShip ? other : enemyOrShip;
    if (!enemy.active || !ship.owner || !ship.owner.alive) return;
    ship.owner.hit(this.time.now);
    // small shove so the hero isn't stuck inside the enemy
    const dir = ship.x < enemy.x ? -1 : 1;
    ship.body.setVelocityX(dir * 160);
  }

  recycleFireball(b) {
    this.fireballs.killAndHide(b);
    b.body.stop();
    b.body.enable = false;
  }

  // --- Hero lifecycle ---
  onHeroDied(hero) {
    const idx = this.heroes.indexOf(hero);
    this.showBanner(`P${idx + 1} DOWN`, '#ff6b6b');
    if (this.heroes.every((h) => !h.alive)) this.gameOver();
  }

  gameOver() {
    this.gameIsOver = true;
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10, 'GAME OVER',
      { fontFamily: 'monospace', fontSize: '38px', color: '#ff5a5a', fontStyle: 'bold' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(100);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 30, 'returning to menu...',
      { fontFamily: 'monospace', fontSize: '14px', color: '#ffffff' }).setOrigin(0.5).setScrollFactor(0).setDepth(100).setAlpha(0.8);
    this.time.delayedCall(3200, () => this.scene.start('menu'));
  }

  completeStage() {
    this.stageComplete = true;
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24, 'FOREST CLEARED',
      { fontFamily: 'monospace', fontSize: '30px', color: '#9dff9d', fontStyle: 'bold' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(100);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 18, 'Level 3 coming soon...',
      { fontFamily: 'monospace', fontSize: '15px', color: '#ffffff' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(100).setAlpha(0.85);
    this.time.delayedCall(4500, () => this.scene.start('menu'));
  }

  // --- FX ---
  spawnPoof(x, y, scale) {
    const c = this.add.circle(x, y, 14 * scale, 0xffe066, 0.85).setDepth(20);
    this.tweens.add({ targets: c, scale: 2, alpha: 0, duration: 300, onComplete: () => c.destroy() });
  }

  floatText(x, y, text, color) {
    const t = this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '13px', color, fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(80);
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, duration: 700, onComplete: () => t.destroy() });
  }

  showBanner(text, color) {
    const t = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, text,
      { fontFamily: 'monospace', fontSize: '34px', color, fontStyle: 'bold' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(100).setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 300, yoyo: true, hold: 700, onComplete: () => t.destroy() });
  }

  updateHud() {
    const now = this.time.now;
    const names = ['KNIGHT', 'WIZARD'];
    this.heroes.forEach((h, i) => {
      const s = h.alive ? `${names[i]} ` + '♥'.repeat(h.hp) : `${names[i]} DOWN`;
      this.hpText[i].setText(s);
    });
  }

  updateBossBar() {
    const g = this.bossBar;
    g.clear();
    if (!this.boss || !this.boss.active) return;
    const w = 220, h = 12, x = (GAME_WIDTH - w) / 2, y = 34;
    const pct = Phaser.Math.Clamp(this.boss.hp / this.bossMaxHp, 0, 1);
    const fill = pct > 0.5 ? 0x66dd66 : pct > 0.25 ? 0xe6c84a : 0xe05555;
    g.fillStyle(0x000000, 0.55); g.fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle(0x3a1414, 1);    g.fillRect(x, y, w, h);
    g.fillStyle(fill, 1);        g.fillRect(x, y, w * pct, h);
    g.lineStyle(1, 0xffffff, 0.4); g.strokeRect(x, y, w, h);
  }

  update(time) {
    if (this.gameIsOver) return;
    for (const h of this.heroes) h.update(time);

    // Parallax: shift each layer by a fraction of camera scroll.
    const sx = this.cameras.main.scrollX;
    this.bgLayers[0].layer.tilePositionX = sx * PARALLAX.back / this.bgLayers[0].layer.tileScaleX;
    this.bgLayers[1].layer.tilePositionX = sx * PARALLAX.middle / this.bgLayers[1].layer.tileScaleX;
    this.bgLayers[2].layer.tilePositionX = sx * PARALLAX.front / this.bgLayers[2].layer.tileScaleX;

    // Room lock: keep heroes inside the current room until it's cleared.
    const roomLeft = this.currentRoom * ROOM_W;
    const rightWall = roomLeft + ROOM_W;
    for (const h of this.heroes) {
      if (!h.alive) continue;
      if (h.sprite.x < roomLeft + 20) h.sprite.x = roomLeft + 20;
      if (!this.roomCleared || this.roomTransitioning) {
        if (h.sprite.x > rightWall - 24) h.sprite.x = rightWall - 24;
      }
    }
    // When cleared, crossing the right edge advances to the next room.
    if (this.roomCleared && !this.roomTransitioning) {
      if (this.heroes.some((h) => h.alive && h.sprite.x > rightWall - 10)) this.advanceRoom();
    }

    // Recycle stray fireballs.
    this.fireballs.children.each((b) => {
      if (b.active && (b.x < roomLeft - 40 || b.x > rightWall + 40)) this.recycleFireball(b);
      return true;
    });

    this.updateHud();
    this.updateBossBar();
  }
}
