/** A giant head comes up over the horizon. */
import { drawLetters, fall } from '../letters';
import { backdrop, place } from '../scene';
import type { Act } from '../show-types';
import { between, ease } from './math';

export function summon(): Act {
  return {
    name: 'summon',
    start(show) {
      show.say('egg.summon');
      show.sound.play('rise');
    },
    frame(show, dt, t) {
      const { stage, mech, head } = show;
      place(show);
      mech.move(dt);
      backdrop(show, 1, t);
      const world = { width: stage.width, height: stage.height, gravityX: 0, gravityY: 1500, whirl: 0 };
      for (const letter of show.letters) fall(letter, world, dt);
      drawLetters(stage, show.letters.filter((l) => l.state === 'loose'));
      mech.draw(stage);

      const up = ease(t / 3.6);
      head.y = between(stage.height + head.height * 0.55, head.y, up);
      // It turns as it rises, and ends looking across at the robot.
      head.yaw = between(2.6, -0.5, ease(t / 4));
      head.pitch = between(-0.25, 0, up);
      head.draw(stage, stage.carbon, true);
      if (mech.stomped(dt)) show.sound.play('stomp');
      if (t < 3.4) show.quake(0.05);
      return t > 4.8;
    },
  };
}
