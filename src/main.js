// Retro space shooter — two-player co-op with enemies.
// Players move + shoot; enemies descend, shoot back, have HP and die when
// hit enough. No score yet. Built with Phaser 3.

const GAME_WIDTH = 480;
const GAME_HEIGHT = 720;

// Player tuning
const SHIP_SPEED = 320;
const FIRE_RATE = 180;
const BULLET_SPEED = 620;
const PLAYER_INVULN = 1200;   // ms of blinking safety after a hit

// Enemy tuning
const ENEMY_BULLET_SPEED = 260;
const SPAWN_EVERY = 1100;     // ms between enemy spawns
const MAX_ENEMIES = 8;

// Background scroll speeds — parallax gives the "flying forward" vibe.
const BG_BACK_SPEED = 40;
const BG_STARS_SPEED = 140;

// Per-type enemy config: sprite sheet frame count, HP, downward speed, and
// how likely it is to fire on each fire-check tick.
const ENEMY_TYPES = {
  'enemy-01': { frames: 5, hp: 3, speed: 70,  fireChance: 0.010, sway: 60 },
  'enemy-02': { frames: 4, hp: 4, speed: 55,  fireChance: 0.014, sway: 20 },
  'enemy-03': { frames: 4, hp: 5, speed: 90,  fireChance: 0.008, sway: 90 },
};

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

    this.ship = scene.physics.add.sprite(x, GAME_HEIGHT - 110, texture, 2);
    this.ship.setCollideWorldBounds(true);
    this.ship.body.setSize(28, 40).setOffset(10, 6);
    this.ship.owner = this;
    this.startX = x;

    this.thrust = scene.add.sprite(x, this.ship.y + 26, 'thrust').play('thrust-burn');
  }

  update(time) {
    if (!this.alive) return;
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
      this.scene.firePlayerBullet(this.ship.x, this.ship.y - 30, this.bulletKind);
      this.lastFired = time + FIRE_RATE;
    }
  }

  hit(time) {
    if (!this.alive || time < this.invulnUntil) return;
    this.invulnUntil = time + PLAYER_INVULN;
    // knockback + flash + blink
    this.ship.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.ship.clearTint());
    this.scene.cameras.main.shake(120, 0.006);
    this.scene.tweens.add({
      targets: this.ship, alpha: 0.25, duration: 120, yoyo: true, repeat: 4,
      onComplete: () => this.ship.setAlpha(1),
    });
  }
}

// ---------------------------------------------------------------------------
// Enemy
// ---------------------------------------------------------------------------
class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, x, y, texture) {
    super(scene, x, y, texture, 0);
  }

  spawn(x, typeKey) {
    const cfg = ENEMY_TYPES[typeKey];
    this.typeKey = typeKey;
    this.hp = cfg.hp;
    this.baseX = x;
    this.swayAmp = cfg.sway;
    this.phase = x; // deterministic-ish per-spawn offset

    this.enableBody(true, x, -40, true, true);
    this.setTexture(typeKey);
    this.play(`${typeKey}-idle`);
    this.setVelocityY(cfg.speed);
    this.body.setSize(34, 34).setOffset(7, 7);
    this.setAlpha(1).clearTint();
    return this;
  }

  takeDamage(amount, time) {
    this.hp -= amount;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => { if (this.active) this.clearTint(); });
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  die() {
    this.scene.spawnExplosion(this.x, this.y);
    this.disableBody(true, true);
  }

  preUpdate(time, delta) {
    super.preUpdate(time, delta);
    // gentle horizontal sway
    if (this.swayAmp) {
      this.x = this.baseX + Math.sin((time * 0.002) + this.phase) * this.swayAmp;
    }
    // fire downward
    const cfg = ENEMY_TYPES[this.typeKey];
    if (this.y > 0 && this.y < GAME_HEIGHT - 120 && Math.random() < cfg.fireChance) {
      this.scene.fireEnemyBullet(this.x, this.y + 26);
    }
    // despawn off the bottom
    if (this.y > GAME_HEIGHT + 50) this.disableBody(true, true);
  }
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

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
    this.load.image('bg-back', 'assets/bg-back.png');
    this.load.image('bg-stars', 'assets/bg-stars.png');
  }

  create() {
    this.bgBack = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-back').setOrigin(0, 0);
    this.bgStars = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-stars').setOrigin(0, 0);

    // --- Animations ---
    this.anims.create({ key: 'thrust-burn', frames: this.anims.generateFrameNumbers('thrust', { start: 0, end: 1 }), frameRate: 12, repeat: -1 });
    this.anims.create({ key: 'bolt-fly', frames: this.anims.generateFrameNumbers('bolt', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    this.anims.create({ key: 'waveform-fly', frames: this.anims.generateFrameNumbers('waveform', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    this.anims.create({ key: 'pulse-fly', frames: this.anims.generateFrameNumbers('pulse', { start: 0, end: 3 }), frameRate: 16, repeat: -1 });
    for (const [key, cfg] of Object.entries(ENEMY_TYPES)) {
      this.anims.create({ key: `${key}-idle`, frames: this.anims.generateFrameNumbers(key, { start: 0, end: cfg.frames - 1 }), frameRate: 8, repeat: -1 });
    }
    this.anims.create({ key: 'explode', frames: this.anims.generateFrameNumbers('explosion', { start: 0, end: 6 }), frameRate: 18, repeat: 0 });

    // --- Groups ---
    this.playerBullets = this.physics.add.group({ defaultKey: 'bolt', maxSize: 80 });
    this.enemyBullets = this.physics.add.group({ defaultKey: 'bolt', maxSize: 80 });
    this.enemies = this.physics.add.group({ classType: Enemy, maxSize: MAX_ENEMIES, runChildUpdate: true });

    // --- Input ---
    const keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,UP,DOWN,LEFT,RIGHT,ENTER');
    this.players = [
      new Player(this, { x: GAME_WIDTH * 0.35, texture: 'ship-red', bulletKind: 'waveform',
        controls: { left: keys.A, right: keys.D, up: keys.W, down: keys.S, fire: keys.SPACE } }),
      new Player(this, { x: GAME_WIDTH * 0.65, texture: 'ship-yellow', bulletKind: 'pulse',
        controls: { left: keys.LEFT, right: keys.RIGHT, up: keys.UP, down: keys.DOWN, fire: keys.ENTER } }),
    ];

    // --- Collisions ---
    this.physics.add.overlap(this.playerBullets, this.enemies, this.onBulletHitsEnemy, null, this);
    for (const p of this.players) {
      this.physics.add.overlap(this.enemyBullets, p.ship, this.onEnemyBulletHitsPlayer, null, this);
      this.physics.add.overlap(this.enemies, p.ship, this.onEnemyTouchesPlayer, null, this);
    }

    // --- Enemy spawner ---
    this.time.addEvent({ delay: SPAWN_EVERY, loop: true, callback: this.spawnEnemy, callbackScope: this });

    // --- HUD ---
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 30, 'P1 red: WASD + SPACE',
      { fontFamily: 'monospace', fontSize: '12px', color: '#ff8a6b' }).setOrigin(0.5).setAlpha(0.85);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 14, 'P2 yellow: ARROWS + ENTER',
      { fontFamily: 'monospace', fontSize: '12px', color: '#ffd86b' }).setOrigin(0.5).setAlpha(0.85);
  }

  // --- Firing helpers ---
  firePlayerBullet(x, y, kind = 'bolt') {
    const b = this.playerBullets.get(x, y, kind);
    if (!b) return;
    b.setTexture(kind);
    b.setActive(true).setVisible(true);
    b.body.enable = true;
    b.setAngle(-90).clearTint();
    b.body.setSize(16, 16, true);
    b.play(`${kind}-fly`);
    b.setVelocity(0, -BULLET_SPEED);
  }

  fireEnemyBullet(x, y) {
    const b = this.enemyBullets.get(x, y);
    if (!b) return;
    b.setActive(true).setVisible(true);
    b.body.enable = true;
    b.setAngle(90).setTint(0xff5a5a);
    b.body.setSize(16, 16, true);
    b.play('bolt-fly');
    b.setVelocity(0, ENEMY_BULLET_SPEED);
  }

  spawnEnemy() {
    if (this.enemies.countActive(true) >= MAX_ENEMIES) return;
    const typeKeys = Object.keys(ENEMY_TYPES);
    const typeKey = typeKeys[Math.floor(Math.random() * typeKeys.length)];
    const x = Phaser.Math.Between(40, GAME_WIDTH - 40);
    const enemy = this.enemies.get(x, -40, typeKey);
    if (!enemy) return;
    enemy.spawn(x, typeKey);
  }

  spawnExplosion(x, y) {
    const boom = this.add.sprite(x, y, 'explosion').play('explode');
    boom.once('animationcomplete', () => boom.destroy());
  }

  // --- Collision handlers ---
  onBulletHitsEnemy(bullet, enemy) {
    if (!bullet.active || !enemy.active) return;
    this.recycleBullet(this.playerBullets, bullet);
    enemy.takeDamage(1, this.time.now);
  }

  onEnemyBulletHitsPlayer(ship, bullet) {
    // overlap(group, sprite) -> args are (sprite? , group member?) order can vary; detect
    const b = bullet.texture && bullet.texture.key === 'bolt' ? bullet : ship;
    const s = b === bullet ? ship : bullet;
    if (!b.active) return;
    this.recycleBullet(this.enemyBullets, b);
    if (s.owner) s.owner.hit(this.time.now);
  }

  onEnemyTouchesPlayer(a, b) {
    const enemy = a instanceof Enemy ? a : b;
    const ship = enemy === a ? b : a;
    if (!enemy.active) return;
    enemy.die();
    if (ship.owner) ship.owner.hit(this.time.now);
  }

  recycleBullet(group, b) {
    group.killAndHide(b);
    b.body.stop();
    b.body.enable = false;
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.bgBack.tilePositionY -= BG_BACK_SPEED * dt;
    this.bgStars.tilePositionY -= BG_STARS_SPEED * dt;

    for (const p of this.players) p.update(time);

    // Recycle player bullets off the top
    this.playerBullets.children.each((b) => {
      if (b.active && b.y < -40) this.recycleBullet(this.playerBullets, b);
      return true;
    });
    // Recycle enemy bullets off the bottom
    this.enemyBullets.children.each((b) => {
      if (b.active && b.y > GAME_HEIGHT + 40) this.recycleBullet(this.enemyBullets, b);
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
  scene: [GameScene],
};

new Phaser.Game(config);
