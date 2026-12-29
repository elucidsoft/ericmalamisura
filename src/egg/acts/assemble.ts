/** The robot breathes in every letter and stands up as big as the window. */
import { chip, drawLetters, fall, RUBBLE } from '../letters';
import { backdrop, place } from '../scene';
import type { Act } from '../show-types';
import { between, clamp, ease } from './math';

const TRAVEL = 2.6;
const LENGTH = 7.5;

export function assemble(): Act {
  let starts: { x: number; y: number; angle: number; delay: number }[] = [];

  return {
    name: 'assemble',
    start(show) {
      const { mech, stage } = show;
      show.say('egg.assemble');
      show.sound.play('whirl');
      const pool = [...show.letters];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      // A short page has too few letters for a giant; it prints itself more.
      const found = pool.length || 1;
      for (let i = 0; pool.length < mech.size; i++) {
        const copy = chip(pool[i % found]?.glyph ?? '#', Math.random() * stage.width, -20 - Math.random() * 500, 14, show.colours.ink);
        pool.push(copy);
        show.letters.push(copy);
      }
      mech.adopt(pool.slice(0, mech.size));
      starts = mech.body.map((letter) => ({ x: letter!.x, y: letter!.y, angle: letter!.angle % 6.28, delay: Math.random() * 2.4 }));
    },
    frame(show, dt, t) {
      const { stage, mech, robot } = show;
      place(show);
      mech.move(dt);
      const night = ease((t - 0.2) / 1.2);
      backdrop(show, night, t);
      // Once the sky can carry them, what is travelling lights up and the rest lies dim.
      if (night > 0.6) {
        const body = new Set(mech.body);
        for (const letter of show.letters) letter.dim = body.has(letter) ? stage.carbon.ink : RUBBLE;
      }
      const world = { width: stage.width, height: stage.height, gravityX: 0, gravityY: 1500, whirl: 0 };
      for (const letter of show.letters) fall(letter, world, dt);
      drawLetters(stage, show.letters.filter((l) => l.state === 'loose'));

      const arrived = (i: number) => clamp((t - 0.3 - starts[i].delay) / TRAVEL);
      mech.body.forEach((letter, i) => {
        if (!letter) return;
        const k = ease(arrived(i));
        const to = mech.spot(i);
        const curl = Math.sin(k * Math.PI) * 120;
        letter.x = between(starts[i].x, to.x, k) + Math.cos(k * 9 + i) * curl;
        letter.y = between(starts[i].y, to.y, k) + Math.sin(k * 9 + i) * curl;
        letter.angle = starts[i].angle * (1 - k);
      });
      // Still travelling: as it was on the page. Arrived: part of the robot.
      drawLetters(stage, mech.body.filter((letter, i) => letter && arrived(i) < 0.45) as typeof show.letters);
      mech.draw(stage, false, (i) => arrived(i) >= 0.45);

      // The little one swells as it breathes in, and is gone into the big one.
      const breath = clamp(1 - t / 3.4);
      if (breath > 0) {
        robot.x = stage.width / 2 + (mech.x - stage.width / 2) * (1 - breath);
        robot.y = stage.height * 0.66 + (mech.y - stage.height * 0.66) * (1 - breath);
        robot.height = Math.min(stage.height * 0.46, 380) * (0.2 + 0.8 * breath) * (1 + Math.sin(t * 12) * 0.05);
        robot.yaw = t * 5;
        robot.draw(stage, night > 0.6 ? stage.carbon : show.colours, night > 0.6 || show.night);
      }
      if (t > 5.2 && mech.stomped(dt)) {
        show.sound.play('stomp');
        show.quake(0.25);
      }
      return t > LENGTH;
    },
  };
}
