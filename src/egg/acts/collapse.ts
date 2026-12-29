/** The page comes apart. Gravity is then "improved". */
import { collectLetters, collectPlanks, drawLetters, drawPlanks, fall, type Letter } from '../letters';
import type { Act, Show } from '../show-types';
import { spread } from './math';

/** What pulls on the letters, from which second on. */
const PHASES = [
  { from: 0, gravityX: 0, gravityY: 1500, whirl: 0 },
  { from: 5.5, gravityX: 0, gravityY: -1300, whirl: 0, say: 'egg.gravity', sound: 'flip' as const },
  { from: 7.5, gravityX: 1300, gravityY: 250, whirl: 0, say: 'egg.sideways', sound: 'flip' as const },
  { from: 9.5, gravityX: 0, gravityY: 0, whirl: 2.6, say: 'egg.whirl', sound: 'whirl' as const },
];
const LENGTH = 12.5;
const REACH = 70;

export function collapse(): Act {
  let phase = 0;
  let hinted = false;
  let held: Letter[] = [];
  let spaced = false;

  const release = () => {
    for (const letter of held) {
      letter.grabbed = false;
      letter.spin = spread(9);
    }
    held = [];
  };

  const take = (show: Show) => {
    const { pointer } = show.stage;
    held = show.letters.filter((l) => Math.hypot(l.x - pointer.x, l.y - pointer.y) < REACH);
    for (const letter of held) {
      letter.grabbed = true;
      letter.state = 'loose';
      letter.offsetX = (letter.x - pointer.x) * 0.6;
      letter.offsetY = (letter.y - pointer.y) * 0.6;
      letter.vx = letter.vy = 0;
    }
  };

  return {
    name: 'collapse',
    start(show) {
      const { stage, from } = show;
      show.say('egg.demolish');
      show.sound.play('crumble');
      show.letters = collectLetters(stage.height);
      show.planks = collectPlanks(stage.height);
      for (const letter of show.letters) {
        // It spreads outward from where the robot sat.
        letter.delay = Math.hypot(letter.homeX - from.x, letter.homeY - from.y) / 1100 + Math.random() * 0.7;
        letter.rest = Math.random() ** 2 * 130;
      }
      for (const plank of show.planks) plank.delay = 1.2 + Math.random() * 2.2;
      show.stats.letters = show.letters.length;
      show.hidePage();
    },
    frame(show, dt, t) {
      const { stage } = show;
      const { pointer, width, height } = stage;
      while (PHASES[phase + 1] && t >= PHASES[phase + 1].from) {
        const next = PHASES[++phase];
        if (next.say) show.say(next.say);
        if (next.sound) show.sound.play(next.sound);
        for (const letter of show.letters) letter.vy -= 60 + Math.random() * 200;
      }
      if (!hinted && t > 3) {
        hinted = true;
        show.say('egg.demolish.hint');
      }
      const world = { width, height, ...PHASES[phase] };

      if (pointer.pressed || (stage.space && !spaced)) take(show);
      spaced = stage.space;
      if (!pointer.down && !stage.space) release();
      for (const letter of held) {
        letter.x = pointer.x + letter.offsetX;
        letter.y = pointer.y + letter.offsetY;
        // What it is thrown with is how the hand was last moving.
        letter.vx = letter.vx * 0.5 + (pointer.dx / Math.max(dt, 0.008)) * 0.5;
        letter.vy = letter.vy * 0.5 + (pointer.dy / Math.max(dt, 0.008)) * 0.5;
      }

      for (const letter of show.letters) {
        if (letter.state === 'home' && t > letter.delay) {
          letter.state = 'loose';
          if (letter.y < -20 || letter.y > height + 20) {
            // What was off the screen rains down from above.
            letter.x = Math.random() * width;
            letter.y = -20 - Math.random() * height;
          }
          letter.vx = spread(130);
          letter.vy = -40 - Math.random() * 220;
          letter.spin = spread(5);
        }
        fall(letter, world, dt);
      }
      for (const plank of show.planks) {
        if (t < plank.delay) continue;
        if (!plank.vy) plank.spin = spread(1.6);
        plank.vy += 1300 * dt;
        plank.y += plank.vy * dt;
        plank.angle += plank.spin * dt;
      }

      drawPlanks(stage, show.planks, show.colours);
      drawLetters(stage, show.letters);
      // Where the hand is, for one that has no pointer to see.
      if (stage.space) {
        stage.context.strokeStyle = show.colours.ribbon;
        stage.context.lineWidth = 2;
        stage.context.beginPath();
        stage.context.arc(pointer.x, pointer.y, REACH, 0, Math.PI * 2);
        stage.context.stroke();
      }
      show.note(show.text('egg.count', { n: show.letters.filter((l) => l.state === 'loose').length }));
      return t > LENGTH;
    },
    end(show) {
      release();
      show.note('');
    },
  };
}
