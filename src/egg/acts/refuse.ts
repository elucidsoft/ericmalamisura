/**
 * The robot's last move is to delete the portfolio. Ori cannot compile that
 * yet, and rustc will not: the visitor still has it borrowed.
 */
import { backdrop, place } from '../scene';
import type { Act, Show } from '../show-types';
import { clamp, spread } from './math';

const COMMAND = '$ rm -rf /portfolio';
const FUNCTION = `fn obliterate(portfolio: Portfolio) {
    let visitor = &portfolio;
    drop(portfolio);
    visitor.read();
}`;
const RETRY = '$ rustc portfolio.rs';

export function refuse(): Act {
  const code = document.createElement('pre');
  const words = document.createElement('p');
  const step = { refused: false, retrying: false, borrowed: false, burst: false, lament: false };

  const type = (text: string, k: number) => text.slice(0, Math.ceil(text.length * clamp(k)));

  const burst = (show: Show) => {
    const { mech } = show;
    for (const letter of mech.knockOff(mech.x, mech.y, mech.size)) {
      const away = Math.atan2(letter.y - mech.y, letter.x - mech.x) + spread(0.3);
      const speed = 250 + Math.random() * 900;
      letter.vx = Math.cos(away) * speed;
      letter.vy = Math.sin(away) * speed - 250;
      letter.spin = spread(14);
      letter.rest = Math.random() ** 2 * 120;
    }
  };

  return {
    name: 'refuse',
    start(show) {
      show.say('egg.final');
      words.className = 'show__error';
    },
    frame(show, dt, t) {
      const { stage, mech, head } = show;
      const { width, height, carbon } = stage;
      place(show);
      mech.move(dt);
      // It winds up, trembling harder, until the compiler stops it.
      if (t < 3.2) mech.shake = 0.1 + t * 0.12;
      head.yaw = -0.45;
      head.pitch = 0;

      backdrop(show, 1, t);
      const world = { width, height, gravityX: 0, gravityY: 1500, whirl: 0 };
      show.pile.draw(stage, show.letters, world, dt);
      mech.draw(stage);
      head.draw(stage, carbon, true);

      if (t < 3.6) {
        const size = Math.min(44, width / 18);
        stage.text(type(COMMAND, t / 2), width / 2, height * 0.17, size, carbon.ribbon, 700);
        // Characters are drawn in from all round as it charges.
        for (let i = 0; i < 40; i++) {
          const angle = (i / 40) * Math.PI * 2 + t;
          const reach = ((1 - ((t * 0.9 + i * 0.137) % 1)) * Math.min(width, height)) / 2.4;
          stage.text(COMMAND[i % COMMAND.length], mech.x + Math.cos(angle) * reach, mech.y + Math.sin(angle) * reach, 16, carbon.ribbon);
        }
      }

      if (!step.refused && t > 3.2) {
        step.refused = true;
        show.sound.play('error');
        show.say('egg.error');
        words.textContent = show.text('egg.error.help');
        code.textContent = FUNCTION;
        show.panel(code, words);
      }
      if (t > 5.8 && t < 7.6) {
        step.retrying = true;
        code.textContent = `${FUNCTION}\n\n${type(RETRY, (t - 5.8) / 1.4)}`;
      }
      if (!step.borrowed && t > 7.9) {
        step.borrowed = true;
        show.sound.play('error');
        show.say('egg.borrow');
        code.textContent = `${FUNCTION}\n\n${RETRY}`;
        words.textContent = show.text('egg.borrow.note');
      }
      if (step.borrowed && !step.burst && t < 9.8) mech.shake = 0.35;
      if (!step.burst && t > 9.8) {
        step.burst = true;
        show.panel();
        show.sound.play('burst');
        show.say('egg.won');
        show.quake(0.5);
        burst(show);
      }
      if (!step.lament && t > 11.8) {
        step.lament = true;
        show.say('egg.lament');
      }
      return t > 14.5;
    },
    end(show) {
      show.panel();
    },
  };
}
