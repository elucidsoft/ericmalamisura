/** The little robot hops up from its button and asks to help. */
import type { Act, Show } from '../show-types';
import { between, ease } from './math';

const PATIENCE = 9;

export function wake(): Act {
  let answeredAt: number | null = null;
  let offered = false;
  let now = 0;
  const words = document.createElement('p');

  const answer = (show: Show, yes: boolean) => {
    answeredAt = now;
    show.panel();
    // Either way it is going to help.
    show.say(yes ? 'egg.accepted' : 'egg.ignored');
    show.sound.play('wake');
  };

  return {
    name: 'wake',
    start(show) {
      show.sound.play('wake');
      show.say('egg.wake');
    },
    frame(show, _dt, t) {
      now = t;
      const { stage, robot, from } = show;
      const up = ease(t / 1.4);
      // The page is veiled, so that the robot is not lost among its words, and
      // is back just before they come loose.
      stage.context.globalAlpha = up * (answeredAt === null ? 1 : 1 - ease((t - answeredAt - 1.2) / 0.6));
      stage.context.fillStyle = show.colours.paper;
      stage.context.fillRect(0, 0, stage.width, stage.height);
      stage.context.globalAlpha = 1;
      robot.x = between(from.x, stage.width / 2, up);
      robot.y = between(from.y, stage.height * 0.66, up) - Math.sin(up * Math.PI) * 160;
      robot.height = between(44, Math.min(stage.height * 0.46, stage.width * 0.8, 380), up);
      robot.yaw = Math.sin(t * 1.7) * 0.4 + (1 - up) * 6.28;
      robot.pitch = 0.08;
      // With little height the offer reaches down to it: it stands below, smaller.
      const offer = words.parentElement?.getBoundingClientRect();
      if (offer) {
        const top = offer.bottom + 8;
        const bottom = show.bottom() - 6;
        robot.height = Math.min(robot.height, Math.max(80, bottom - top));
        robot.y = between(robot.y, Math.max(robot.y, Math.min(top, bottom - robot.height) + robot.height / 2), up);
      }
      robot.draw(stage, show.colours, show.night);

      if (!offered && t > 1.5) {
        offered = true;
        words.textContent = show.text('egg.offer');
        const yes = show.button('egg.yes', () => answer(show, true));
        const no = show.button('egg.no', () => answer(show, false));
        show.panel(words, yes, no);
        yes.focus({ preventScroll: true });
      }
      if (offered && answeredAt === null && t > PATIENCE) answer(show, false);
      return answeredAt !== null && t - answeredAt > 1.8;
    },
    end(show) {
      show.panel();
    },
  };
}
