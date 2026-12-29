/** Every letter goes back to exactly where it came from. */
import { drawLetters, drawPlanks } from '../letters';
import { backdrop, place } from '../scene';
import type { Act } from '../show-types';
import { between, ease } from './math';

const LENGTH = 4.2;

export function restore(): Act {
  let letters: { x: number; y: number; angle: number; worn: number; delay: number }[] = [];
  let planks: { x: number; y: number; angle: number }[] = [];

  return {
    name: 'restore',
    start(show) {
      show.say('egg.restore');
      show.sound.play('home');
      for (const letter of show.letters) delete letter.dim;
      letters = show.letters.map((l) => ({ x: l.x, y: l.y, angle: l.angle % (Math.PI * 2), worn: l.worn, delay: Math.random() * 1.3 }));
      // The boxes have fallen a long way; they come back from just under the window, so as to be seen coming.
      planks = show.planks.map((p) => ({ x: p.x, y: Math.min(p.y, show.stage.height + p.height), angle: p.angle % (Math.PI * 2) }));
    },
    frame(show, _dt, t) {
      const { stage, head } = show;
      place(show);
      const night = 1 - ease(t / 2.4);
      backdrop(show, night, t);
      if (night > 0) {
        head.y = between(head.y, stage.height + head.height * 0.6, ease(t / 2));
        head.yaw = -0.5 + t;
        head.draw(stage, stage.carbon, true);
      }
      show.planks.forEach((plank, i) => {
        const k = ease((t - 1.2) / 2.2);
        plank.x = between(planks[i].x, plank.homeX, k);
        plank.y = between(planks[i].y, plank.homeY, k);
        plank.angle = planks[i].angle * (1 - k);
      });
      drawPlanks(stage, show.planks, show.colours);
      show.letters.forEach((letter, i) => {
        const start = letters[i];
        if (!start) return;
        const k = ease((t - start.delay) / 2.3);
        letter.x = between(start.x, letter.homeX, k);
        letter.y = between(start.y, letter.homeY, k) - Math.sin(k * Math.PI) * 90;
        letter.angle = start.angle * (1 - k);
        letter.worn = start.worn * (1 - k);
      });
      drawLetters(stage, show.letters);
      return t > LENGTH;
    },
  };
}
