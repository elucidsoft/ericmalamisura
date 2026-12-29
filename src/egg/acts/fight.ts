/**
 * The visitor fires lasers from the head's glasses and knocks the robot apart
 * letter by letter. Left alone, the head fights on by itself: nobody can lose.
 */
import { chip, type Letter } from '../letters';
import { backdrop, place } from '../scene';
import type { Act, Show } from '../show-types';
import { clamp, spread } from './math';

/** The two lenses of the glasses, in the head model's own space. */
const LENSES = [
  [-0.52, 0.05, 1.33],
  [0.47, 0.03, 1.33],
] as const;
/** Shots that must strike home. */
const STRIKES = 42;
const IDLE = 3;
const PATIENCE = 40;

interface Bolt {
  lens: number;
  x: number;
  y: number;
  /** The bolt's age, 0 to 1. */
  gone: number;
  landed: boolean;
}

interface Ammo {
  word: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function fight(): Act {
  let health = 1;
  // How long it has stood beaten.
  let beaten = 0;
  let cooldown = 0;
  let reload = 1.5;
  let thrown = 0;
  let taunt = 0;
  let flinch = 0;
  let bolts: Bolt[] = [];
  let ammo: Ammo[] = [];

  const burst = (show: Show, letters: Letter[], x: number, y: number, speed: number) => {
    for (const letter of letters) {
      const away = Math.atan2(letter.y - y, letter.x - x) + spread(0.5);
      letter.vx = Math.cos(away) * speed * Math.random() + spread(80);
      letter.vy = Math.sin(away) * speed * Math.random() - 120;
      letter.spin = spread(10);
      letter.rest = Math.random() ** 2 * 90;
    }
    show.sound.play('hit');
  };

  const strike = (show: Show, x: number, y: number, harm: number) => {
    if (!show.mech.covers(x, y)) return;
    health -= harm;
    show.mech.shake = 0.2;
    burst(show, show.mech.knockOff(x, y, Math.ceil((show.mech.size * 0.4) / STRIKES)), x, y, 420);
  };

  return {
    name: 'fight',
    start(show) {
      show.say(show.stage.pointer.touch ? 'egg.fight.touch' : 'egg.fight.hint');
      show.stage.pointer.idle = 0;
      // Or the space bar would press whichever button was last used.
      show.hold();
      show.stats.shots = 0;
    },
    frame(show, dt, t) {
      const { stage, mech, head, stats } = show;
      const { pointer, width, height, carbon } = stage;
      place(show);
      mech.move(dt);

      // A hand that holds fire is still there, however still it is.
      const alone = pointer.idle > IDLE && !pointer.down && !stage.space;
      // Left alone it picks its own targets, all over the robot.
      const aim = alone
        ? { x: mech.x + Math.sin(t * 2.3) * mech.scale * 0.7, y: mech.y + Math.cos(t * 3.1) * mech.scale }
        : { x: pointer.x, y: pointer.y };

      head.yaw = clamp(((aim.x - head.x) / width) * 1.6, -0.75, 0.75);
      head.pitch = clamp(((aim.y - head.y) / height) * -0.45, -0.3, 0.3);
      flinch = Math.max(0, flinch - dt);
      if (flinch) head.x += Math.sin(t * 70) * 14 * flinch;

      cooldown -= dt;
      if ((pointer.down || pointer.pressed || stage.space || alone) && cooldown <= 0) {
        cooldown = alone ? 0.42 : 0.17;
        LENSES.forEach((_, lens) => bolts.push({ lens, x: aim.x, y: aim.y, gone: 0, landed: false }));
        if (!alone) stats.shots += 1;
        show.sound.play('zap');
      }

      reload -= dt;
      if (reload <= 0 && health > 0.08) {
        reload = 1.5;
        const from = { x: mech.x + (thrown % 2 ? 1 : -1) * mech.scale * 1.1, y: mech.y + mech.scale * 0.6 };
        const flight = 2.4;
        ammo.push({
          word: show.text(`egg.ammo.${(thrown % 8) + 1}`),
          ...from,
          vx: (head.x - from.x) / flight,
          vy: (head.y - from.y) / flight - 260,
        });
        thrown += 1;
      }
      for (const shot of ammo) {
        shot.vy += 220 * dt;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
      }

      backdrop(show, 1, t);
      const world = { width, height, gravityX: 0, gravityY: 1500, whirl: 0 };
      show.pile.draw(stage, show.letters, world, dt);
      mech.draw(stage);
      head.draw(stage, carbon, true);

      const context = stage.context;
      for (const bolt of bolts) {
        bolt.gone += dt * 4.2;
        const [lx, ly, lz] = LENSES[bolt.lens];
        const from = head.at(lx, ly, lz);
        const at = (k: number) => ({ x: from.x + (bolt.x - from.x) * k, y: from.y + (bolt.y - from.y) * k });
        // The beam reaches its mark at once, holds, then lets go of the glasses.
        const reach = bolt.gone * 4;
        const tip = at(Math.min(1, reach));
        const tail = at(clamp((bolt.gone - 0.6) * 2.5));
        context.strokeStyle = carbon.ribbon;
        context.lineWidth = 9;
        context.globalAlpha = 0.3;
        context.beginPath();
        context.moveTo(tail.x, tail.y);
        context.lineTo(tip.x, tip.y);
        context.stroke();
        context.globalAlpha = 1;
        const beam = stage.sprite('=', `700 22px "IBM Plex Mono"`, 22, carbon.ribbon);
        const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
        const length = Math.hypot(tip.x - tail.x, tip.y - tail.y);
        for (let d = 0; d < length; d += 12) {
          stage.stamp(beam, tail.x + Math.cos(angle) * d, tail.y + Math.sin(angle) * d, angle);
        }
        stage.flat();
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(tail.x, tail.y);
        context.lineTo(tip.x, tip.y);
        context.stroke();
        if (bolt.gone < 0.6) {
          context.fillStyle = carbon.ribbon;
          context.beginPath();
          context.arc(from.x, from.y, 7, 0, Math.PI * 2);
          context.fill();
        }

        // A thrown word can be shot out of the air.
        ammo = ammo.filter((shot) => {
          if (Math.hypot(shot.x - tip.x, shot.y - tip.y) > 36) return true;
          const bits = [...shot.word].map((glyph, i) => chip(glyph, shot.x + i * 9 - shot.word.length * 4, shot.y, 18, carbon.ribbon));
          burst(show, bits, shot.x, shot.y, 300);
          show.letters.push(...bits);
          return false;
        });
        if (reach >= 1 && !bolt.landed) {
          bolt.landed = true;
          if (bolt.lens === 0) strike(show, bolt.x, bolt.y, 1 / (alone ? STRIKES * 0.6 : STRIKES));
        }
      }
      bolts = bolts.filter((bolt) => bolt.gone < 1);

      ammo = ammo.filter((shot) => {
        if (Math.hypot(shot.x - head.x, shot.y - head.y) < head.height * 0.2) {
          flinch = 0.3;
          show.sound.play('hit');
          return false;
        }
        context.fillStyle = carbon.paper;
        const wide = shot.word.length * 11 + 16;
        context.fillRect(shot.x - wide / 2, shot.y - 15, wide, 30);
        context.strokeStyle = carbon.ribbon;
        context.lineWidth = 2;
        context.strokeRect(shot.x - wide / 2, shot.y - 15, wide, 30);
        stage.text(shot.word, shot.x, shot.y, 17, carbon.ribbon, 700);
        return shot.y < height + 40;
      });

      // Where the visitor is aiming.
      if (!alone && !pointer.touch) {
        context.strokeStyle = carbon.ribbon;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(aim.x, aim.y, 16, 0, Math.PI * 2);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          context.moveTo(aim.x + dx * 8, aim.y + dy * 8);
          context.lineTo(aim.x + dx * 26, aim.y + dy * 26);
        }
        context.stroke();
      }

      // Nobody is kept here for ever.
      if (t > PATIENCE) health -= dt * 0.12;
      if (taunt < 3 && t > 3 + taunt * 7) show.say(`egg.taunt.${++taunt}`);

      const cells = width < 600 ? 18 : 30;
      const full = Math.ceil(clamp(health) * cells);
      // On a narrow screen the controls run across the top, so the bar goes under them.
      const barY = width < 1200 ? show.top() + 40 : 58;
      context.fillStyle = carbon.paper;
      context.fillRect(width / 2 - cells * 5.4 - 22, barY - 40, cells * 10.8 + 44, 56);
      stage.text(show.text('egg.health'), width / 2, barY - 24, 14, carbon.ink);
      stage.text(`[${'#'.repeat(full)}${'-'.repeat(cells - full)}]`, width / 2, barY, 17, carbon.ribbon, 700);
      if (mech.stomped(dt)) show.sound.play('stomp');
      // The empty bar stands a moment, so that the last shot is seen to tell.
      if (health <= 0) {
        if (!beaten) {
          show.quake(0.4);
          show.sound.play('burst');
        }
        beaten += dt;
      }
      return beaten > 1.2;
    },
  };
}
