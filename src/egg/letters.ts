/**
 * Every letter of the page as a loose thing. The page itself is only measured;
 * nothing in it is changed.
 */
import { MONO, type Palette, type Stage } from './stage';

export interface Letter {
  glyph: string;
  font: string;
  size: number;
  colour: string;
  /** The colour it takes in the dark: see RUBBLE. */
  dim?: string;
  /** Where it belongs, in the window's coordinates. */
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  /** From 0, at its own size, to 1, worn down to the size of the rubble. */
  worn: number;
  /** home: still on the page. loose: falling. held: owned by whoever moves it. */
  state: 'home' | 'loose' | 'held';
  /** Seconds after the collapse starts before it lets go. */
  delay: number;
  /** How far above the floor it comes to rest, so that letters pile up. */
  rest: number;
  grabbed: boolean;
  offsetX: number;
  offsetY: number;
}

/** Page ink would be mud against the night sky; loose letters turn to this. */
export const RUBBLE = 'rgba(163, 176, 208, 0.34)';

// A headline letter left lying at its own size looks like a thing by itself.
const RUBBLE_SIZE = 34;
const shrink = (letter: Letter) => 1 - letter.worn * (1 - Math.min(1, RUBBLE_SIZE / letter.size));

/** A box on the page: a card, a button, the header. */
export interface Plank {
  x: number;
  y: number;
  width: number;
  height: number;
  homeX: number;
  homeY: number;
  vy: number;
  angle: number;
  spin: number;
  delay: number;
  /** Its own colours, so that a dark button does not fall as a pale box. */
  fill: string;
  edge?: string;
  /** What was drawn on it, for a canvas that leaves the page. */
  picture?: HTMLCanvasElement;
}

const LIMIT = 3200;
// A filled button and its label fall as one: apart, the label is lost on the page behind.
const LABELLED = '.button'; // not-copy: selectors
const SKIP = `script, style, noscript, template, .show, .term, .sr-only, .skip, ${LABELLED}`; // not-copy: selectors
const BOXES = '.project, .button, .nav__tool, table, aside, .code, .rail a, .files a, dl, form, .layer__head, canvas.ascii'; // not-copy: selectors

const loose = (homeX: number, homeY: number) => ({
  homeX,
  homeY,
  x: homeX,
  y: homeY,
  vx: 0,
  vy: 0,
  angle: 0,
  spin: 0,
  worn: 0,
});

/** Measure every visible character of the document, on screen or not. */
export function collectLetters(height: number): Letter[] {
  const near: Letter[] = [];
  const far: Letter[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = node.textContent ?? '';
    if (!parent || !text.trim() || parent.closest(SKIP) || !parent.checkVisibility()) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === 'hidden') continue;
    const size = Math.min(parseFloat(style.fontSize), 140);
    const font = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getBoundingClientRect();
      if (!box.width) continue;
      const letter: Letter = {
        glyph: text[i],
        font,
        size,
        colour: style.color,
        ...loose(box.left + box.width / 2, box.top + box.height / 2),
        state: 'home',
        delay: 0,
        rest: 0,
        grabbed: false,
        offsetX: 0,
        offsetY: 0,
      };
      (box.bottom > 0 && box.top < height ? near : far).push(letter);
    }
  }
  // All that can be seen, and an even share of the rest to rain down on it.
  const room = Math.max(0, LIMIT - near.length);
  const step = Math.max(1, far.length / Math.max(1, room));
  for (let i = 0; i < far.length && near.length < LIMIT; i += step) near.push(far[Math.floor(i)]);
  return near;
}

function snapshot(element: Element): HTMLCanvasElement | undefined {
  if (!(element instanceof HTMLCanvasElement) || !element.width) return undefined;
  const picture = document.createElement('canvas');
  picture.width = element.width;
  picture.height = element.height;
  picture.getContext('2d')!.drawImage(element, 0, 0);
  return picture;
}

/** A picture of a button with its label on it, as the page has it. */
function labelled(element: Element, box: DOMRect, style: CSSStyleDeclaration): HTMLCanvasElement {
  const picture = document.createElement('canvas');
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  picture.width = Math.ceil(box.width * ratio);
  picture.height = Math.ceil(box.height * ratio);
  const context = picture.getContext('2d')!;
  context.scale(ratio, ratio);
  context.fillStyle = style.backgroundColor;
  context.fillRect(0, 0, box.width, box.height);
  context.strokeStyle = style.borderTopColor;
  context.lineWidth = parseFloat(style.borderTopWidth) * 2;
  context.strokeRect(0, 0, box.width, box.height);
  context.fillStyle = style.color;
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(element.textContent?.trim() ?? '', box.width / 2, box.height / 2);
  return picture;
}

export function collectPlanks(height: number): Plank[] {
  return [...document.querySelectorAll<HTMLElement>(BOXES)]
    .map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width && box.bottom > 0 && box.top < height)
    .map(({ element, box }) => {
      const style = getComputedStyle(element);
      return {
        picture: element.matches(LABELLED) ? labelled(element, box, style) : snapshot(element),
        fill: style.backgroundColor,
        edge: parseFloat(style.borderTopWidth) ? style.borderTopColor : undefined,
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        homeX: box.left + box.width / 2,
        homeY: box.top + box.height / 2,
        width: box.width,
        height: box.height,
        vy: 0,
        angle: 0,
        spin: 0,
        delay: 0,
      };
    });
}

/** A letter that was never on the page, such as one knocked off the robot. */
export function chip(glyph: string, x: number, y: number, size: number, colour: string): Letter {
  return {
    glyph,
    font: `600 ${size}px ${MONO}`,
    size,
    colour,
    ...loose(x, y),
    // It has no place on the page: when everything goes home it leaves upward.
    homeY: -100,
    state: 'loose',
    delay: 0,
    rest: Math.random() ** 2 * 60,
    grabbed: false,
    offsetX: 0,
    offsetY: 0,
  };
}

export interface World {
  width: number;
  height: number;
  gravityX: number;
  gravityY: number;
  /** How fast the whirl about the middle turns, in radians a second. */
  whirl: number;
}

export function fall(letter: Letter, world: World, dt: number): void {
  if (letter.state !== 'loose' || letter.grabbed) return;
  letter.vx += world.gravityX * dt;
  letter.vy += world.gravityY * dt;
  if (world.whirl && dt > 0) {
    // A whirlpool that stays in the window: each letter has a lane of its own
    // about the middle, goes round in it, and closes on it from wherever it was.
    // It is moved round the middle and not pushed, so that none is flung off.
    const halfX = world.width * 0.46;
    const halfY = world.height * 0.44;
    const u = (letter.x - world.width / 2) / halfX;
    const v = (letter.y - world.height / 2) / halfY;
    const out = Math.hypot(u, v);
    const lane = 0.12 + 0.88 * (letter.rest / 130) ** 0.25;
    // The inner lanes go round faster, which draws the letters out into arms.
    const angle = Math.atan2(v, u) + world.whirl * (1.6 - lane) * dt;
    const reach = out + (lane - out) * Math.min(1, dt * 2.2);
    letter.vx = (world.width / 2 + Math.cos(angle) * reach * halfX - letter.x) / dt;
    letter.vy = (world.height / 2 + Math.sin(angle) * reach * halfY - letter.y) / dt;
  }
  letter.x += letter.vx * dt;
  letter.y += letter.vy * dt;
  letter.angle += letter.spin * dt;
  letter.worn = Math.min(1, letter.worn + dt * 1.5);

  const margin = 6;
  const floor = world.height - margin - (world.gravityY > 0 ? letter.rest : 0);
  const ceiling = margin + (world.gravityY < 0 ? letter.rest : 0);
  const bounce = (speed: number) => (Math.abs(speed) < 60 ? 0 : -speed * 0.32);
  if (letter.y > floor && letter.vy >= 0) {
    letter.y = floor;
    letter.vy = bounce(letter.vy);
    letter.vx *= 0.82;
    letter.spin *= 0.7;
  } else if (letter.y < ceiling && letter.vy < 0 && world.gravityY < 0) {
    letter.y = ceiling;
    letter.vy = bounce(letter.vy);
    letter.vx *= 0.82;
    letter.spin *= 0.7;
  }
  if (letter.x < margin) {
    letter.x = margin;
    letter.vx = Math.abs(letter.vx) * 0.4;
  } else if (letter.x > world.width - margin) {
    letter.x = world.width - margin;
    letter.vx = -Math.abs(letter.vx) * 0.4;
  }
}

export function drawLetters(stage: Stage, letters: Letter[]): void {
  for (const letter of letters) {
    if (letter.y < -200 || letter.y > stage.height + 200) continue;
    stage.stamp(stage.sprite(letter.glyph, letter.font, letter.size, letter.dim ?? letter.colour), letter.x, letter.y, letter.angle, shrink(letter));
  }
  stage.flat();
}

/** A letter with nothing left to do but lie there. */
const settled = (letter: Letter, world: World) =>
  letter.y >= world.height - 8 - letter.rest &&
  Math.abs(letter.vx) < 4 &&
  Math.abs(letter.vy) < 40 &&
  Math.abs(letter.spin) < 0.2;

/**
 * Loose letters on a world whose floor stays put. Each one that comes to rest is
 * drawn once onto a sheet, so that thousands of them cost one picture a frame.
 */
export class Pile {
  private sheet = document.createElement('canvas');
  private laid = new WeakSet<Letter>();

  /** Move what is still falling, and draw every loose letter. */
  draw(stage: Stage, letters: Letter[], world: World, dt: number): void {
    const { sheet } = this;
    if (sheet.width !== stage.canvas.width || sheet.height !== stage.canvas.height) {
      sheet.width = stage.canvas.width;
      sheet.height = stage.canvas.height;
      this.laid = new WeakSet();
    }
    const onto = sheet.getContext('2d')!;
    const falling: Letter[] = [];
    for (const letter of letters) {
      if (letter.state !== 'loose' || this.laid.has(letter)) continue;
      fall(letter, world, dt);
      if (!settled(letter, world)) {
        falling.push(letter);
        continue;
      }
      this.laid.add(letter);
      stage.stamp(stage.sprite(letter.glyph, letter.font, letter.size, letter.dim ?? letter.colour), letter.x, letter.y, letter.angle, shrink(letter), onto);
    }
    stage.context.drawImage(sheet, 0, 0, stage.width, stage.height);
    drawLetters(stage, falling);
  }
}

export function drawPlanks(stage: Stage, planks: Plank[], colours: Palette): void {
  const context = stage.context;
  context.lineWidth = 2;
  for (const plank of planks) {
    if (plank.y - plank.height > stage.height) continue;
    context.save();
    context.translate(plank.x, plank.y);
    context.rotate(plank.angle);
    const [left, top] = [-plank.width / 2, -plank.height / 2];
    if (plank.picture) {
      context.drawImage(plank.picture, left, top, plank.width, plank.height);
    } else {
      context.fillStyle = plank.fill;
      context.fillRect(left, top, plank.width, plank.height);
      context.strokeStyle = plank.edge ?? colours.ink;
      context.strokeRect(left, top, plank.width, plank.height);
    }
    context.restore();
  }
}
