/** What every act of the show is given, and what it has to do. */
import type { Figure } from './figure';
import type { Letter, Pile, Plank } from './letters';
import type { Mech } from './mech';
import type { Sound } from './sound';
import type { Palette, Stage } from './stage';

export interface Show {
  stage: Stage;
  /** The page's own colours, in whichever edition it is read. */
  colours: Palette;
  night: boolean;
  sound: Sound;
  letters: Letter[];
  planks: Plank[];
  /** The letters on the floor, once the page is down. */
  pile: Pile;
  mech: Mech;
  /** The visitor's host, as a giant head. */
  head: Figure;
  /** The little robot, before it grows. */
  robot: Figure;
  /** Where on screen the robot button was. */
  from: { x: number; y: number };
  stats: { letters: number; shots: number };
  text(key: string, slots?: Record<string, string | number>): string;
  /** Put a line in the caption, read out by screen readers. */
  say(key: string, slots?: Record<string, string | number>): void;
  /** A small line that changes often, such as a count. */
  note(line: string): void;
  /** Show or clear the box in the middle. */
  panel(...content: (Node | string)[]): void;
  button(key: string, press: () => void): HTMLButtonElement;
  /** Put the keyboard on the stage itself, where no key presses a button. */
  hold(): void;
  /** Where the controls end, down from the top of the window. */
  top(): number;
  /** Where the caption begins, or the foot of the window. */
  bottom(): number;
  /** Take the page away from under the letters. */
  hidePage(): void;
  /** Shake the picture for a moment; harder for bigger numbers, up to 1. */
  quake(strength: number): void;
}

export interface Act {
  name: string;
  start?(show: Show): void;
  /** Draw one frame, `t` seconds into the act. True when the act is over. */
  frame(show: Show, dt: number, t: number): boolean;
  end?(show: Show): void;
}
