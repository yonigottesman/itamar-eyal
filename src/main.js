// Retro space shooter — two-player co-op basic mechanics.
// Move, shoot, forward-motion starfield. No enemies, no score yet.
// Built with Phaser 3.

const GAME_WIDTH = 480;
const GAME_HEIGHT = 720;

// Ship movement + fire tuning
const SHIP_SPEED = 320;       // px/sec
const FIRE_RATE = 180;        // ms between shots
const BULLET_SPEED = 620;     // px/sec (upward)

// Background scroll speeds — parallax gives the "flying forward" vibe.
const BG_BACK_SPEED = 40;     // slow nebula
const BG_STARS_SPEED = 140;   // faster stars

// A single player: its own ship, thrust flame, controls and fire cooldown.
// Both players share the scene's bullet group.
class Player {
  constructor(scene, { x, texture, controls, tint }) {
    this.scene = scene;
    this.controls = controls;
    this.lastFired = 0;

    this.ship = scene.physics.add.sprite(x, GAME_HEIGHT - 110, texture, 2);
    this.ship.setCollideWorldBounds(true);
    this.ship.body.setSize(28, 40).setOffset(10, 6);
    if (tint) this.ship.setTint(tint);

    this.thrust = scene.add.sprite(x, this.ship.y + 26, 'thrust').play('thrust-burn');
    this.bulletTint = tint || 0xffffff;
  }

  update(time) {
    const c = this.controls;
    const left = c.left.isDown;
    const right = c.right.isDown;
    const up = c.up.isDown;
    const down = c.down.isDown;

    let vx = 0;
    let vy = 0;
    if (left) vx -= 1;
    if (right) vx += 1;
    if (up) vy -= 1;
    if (down) vy += 1;
    if (vx !== 0 && vy !== 0) {
      const inv = 1 / Math.SQRT2;
      vx *= inv;
      vy *= inv;
    }
    this.ship.setVelocity(vx * SHIP_SPEED, vy * SHIP_SPEED);

    // Banking frame: 0 hard-left, 2 center, 4 hard-right
    let frame = 2;
    if (left && !right) frame = 0;
    else if (right && !left) frame = 4;
    this.ship.setFrame(frame);

    this.thrust.setPosition(this.ship.x, this.ship.y + 26);

    if (c.fire.isDown && time > this.lastFired) {
      this.scene.fireBullet(this.ship.x, this.ship.y - 30, this.bulletTint);
      this.lastFired = time + FIRE_RATE;
    }
  }
}

class GameScene extends Phaser.Scene {
  constructor() {
    super('game');
  }

  preload() {
    this.load.spritesheet('ship-red', 'assets/ship.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('ship-yellow', 'assets/ship-yellow.png', { frameWidth: 48, frameHeight: 48 });
    this.load.spritesheet('thrust', 'assets/thrust.png', { frameWidth: 16, frameHeight: 10 });
    this.load.spritesheet('bolt', 'assets/bolt.png', { frameWidth: 48, frameHeight: 32 });
    this.load.image('bg-back', 'assets/bg-back.png');
    this.load.image('bg-stars', 'assets/bg-stars.png');
  }

  create() {
    // --- Scrolling background ---
    this.bgBack = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-back').setOrigin(0, 0);
    this.bgStars = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg-stars').setOrigin(0, 0);

    // --- Animations ---
    this.anims.create({
      key: 'thrust-burn',
      frames: this.anims.generateFrameNumbers('thrust', { start: 0, end: 1 }),
      frameRate: 12,
      repeat: -1,
    });
    this.anims.create({
      key: 'bolt-fly',
      frames: this.anims.generateFrameNumbers('bolt', { start: 0, end: 3 }),
      frameRate: 16,
      repeat: -1,
    });

    // --- Shared bullet pool ---
    this.bullets = this.physics.add.group({ defaultKey: 'bolt', maxSize: 80 });

    // --- Input maps ---
    const kb = this.input.keyboard;
    const keys = kb.addKeys('W,A,S,D,SPACE,UP,DOWN,LEFT,RIGHT,ENTER');

    // --- Players ---
    this.players = [
      // P1 red — WASD + SPACE
      new Player(this, {
        x: GAME_WIDTH * 0.35,
        texture: 'ship-red',
        controls: { left: keys.A, right: keys.D, up: keys.W, down: keys.S, fire: keys.SPACE },
      }),
      // P2 yellow — Arrows + ENTER
      new Player(this, {
        x: GAME_WIDTH * 0.65,
        texture: 'ship-yellow',
        controls: { left: keys.LEFT, right: keys.RIGHT, up: keys.UP, down: keys.DOWN, fire: keys.ENTER },
      }),
    ];

    // Hint text
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 30,
      'P1 red: WASD + SPACE', { fontFamily: 'monospace', fontSize: '12px', color: '#ff8a6b' })
      .setOrigin(0.5).setAlpha(0.85);
    this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 14,
      'P2 yellow: ARROWS + ENTER', { fontFamily: 'monospace', fontSize: '12px', color: '#ffd86b' })
      .setOrigin(0.5).setAlpha(0.85);
  }

  fireBullet(x, y, tint) {
    const bullet = this.bullets.get(x, y);
    if (!bullet) return;
    bullet.setActive(true).setVisible(true);
    bullet.body.enable = true;
    bullet.setAngle(-90);            // rotate horizontal bolt to point up
    bullet.setTint(tint);
    bullet.play('bolt-fly');
    bullet.setVelocity(0, -BULLET_SPEED);
  }

  update(time, delta) {
    const dt = delta / 1000;

    this.bgBack.tilePositionY -= BG_BACK_SPEED * dt;
    this.bgStars.tilePositionY -= BG_STARS_SPEED * dt;

    for (const p of this.players) p.update(time);

    // Recycle bullets that leave the top
    this.bullets.children.each((b) => {
      if (b.active && b.y < -40) {
        this.bullets.killAndHide(b);
        b.body.stop();
      }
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
