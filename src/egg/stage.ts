/** The canvas the show plays on: its size, colours, glyph pictures and input. */

export interface Palette {
  paper: string;
  card: string;
  ink: string;
  pencil: string;
  ribbon: string;
}

export interface Pointer {
  x: number;
  y: number;
  /** Movement since the last frame, for throwing. */
  dx: number;
  dy: number;
  down: boolean;
  /** True for the one frame in which it went down. */
  pressed: boolean;
  /** Seconds since the visitor last did anything. */
  idle: number;
  touch: boolean;
}

export const MONO = '"IBM Plex Mono", ui-monospace, monospace';

function palette(prefix: string): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(`--${prefix}${name}`).trim();
  return { paper: read('paper'), card: read('card'), ink: read('ink'), pencil: read('pencil'), ribbon: read('ribbon') };
}

export class Stage {
  readonly context: CanvasRenderingContext2D;
  readonly page = palette('');
  readonly carbon = palette('carbon-');
  width = 0;
  height = 0;
  ratio = 1;
  readonly pointer: Pointer = { x: 0, y: 0, dx: 0, dy: 0, down: false, pressed: false, idle: 0, touch: matchMedia('(pointer: coarse)').matches };
  space = false;
  private sprites = new Map<string, HTMLCanvasElement>();
  private listening = new AbortController();
  /** Whether a turned letter has left the canvas turned. */
  private turned = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!;
    this.resize();
    this.pointer.x = this.width / 2;
    this.pointer.y = this.height / 3;
    const options = { signal: this.listening.signal };
    const move = (event: PointerEvent) => {
      this.pointer.dx += event.clientX - this.pointer.x;
      this.pointer.dy += event.clientY - this.pointer.y;
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.idle = 0;
    };
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        move(event);
        this.pointer.dx = this.pointer.dy = 0;
        this.pointer.down = this.pointer.pressed = true;
        this.pointer.touch = event.pointerType === 'touch';
        canvas.setPointerCapture(event.pointerId);
      },
      options,
    );
    canvas.addEventListener('pointermove', move, options);
    for (const type of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(type, () => (this.pointer.down = false), options);
    }
    const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    window.addEventListener(
      'keydown',
      (event) => {
        // The arrows aim, for those without a pointer.
        const step = STEPS[event.key];
        if (step) {
          event.preventDefault();
          const x = Math.max(0, Math.min(this.width, this.pointer.x + step[0] * 36));
          const y = Math.max(0, Math.min(this.height, this.pointer.y + step[1] * 36));
          this.pointer.dx += x - this.pointer.x;
          this.pointer.dy += y - this.pointer.y;
          this.pointer.x = x;
          this.pointer.y = y;
          this.pointer.idle = 0;
          return;
        }
        if (event.key !== ' ' || event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        this.space = true;
        this.pointer.idle = 0;
      },
      options,
    );
    window.addEventListener('keyup', (event) => event.key === ' ' && (this.space = false), options);
    window.addEventListener('resize', () => this.resize(), options);
  }

  resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.ratio);
    this.canvas.height = Math.round(this.height * this.ratio);
  }

  /** Seconds of quake left, and how hard. */
  tremor = 0;
  private force = 0;

  quake(strength: number): void {
    this.force = Math.max(this.tremor ? this.force : 0, strength);
    this.tremor = Math.max(this.tremor, Math.min(0.6, strength * 1.2));
  }

  /** Start a frame on an empty canvas. */
  begin(elapsed: number): void {
    this.flat();
    this.context.clearRect(0, 0, this.width, this.height);
    this.tremor = Math.max(0, this.tremor - elapsed);
    // The whole canvas element is moved, so that nothing drawn on it needs to know.
    const reach = this.tremor * this.force * 28;
    this.canvas.style.transform = reach ? `translate(${(Math.random() - 0.5) * reach}px, ${(Math.random() - 0.5) * reach}px)` : '';
  }

  /** What has been used up once a frame has seen it. */
  end(elapsed: number): void {
    this.pointer.pressed = false;
    this.pointer.dx = this.pointer.dy = 0;
    this.pointer.idle += elapsed;
  }

  text(text: string, x: number, y: number, size: number, colour: string, weight = 600): void {
    const context = this.context;
    context.font = `${weight} ${size}px ${MONO}`;
    context.fillStyle = colour;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, x, y);
  }

  /** A picture of one character, made once and then only copied. */
  sprite(glyph: string, font: string, size: number, colour: string): HTMLCanvasElement {
    const key = `${glyph}|${font}|${colour}`;
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      const side = Math.ceil(size * 1.4 * this.ratio);
      sprite.width = sprite.height = side;
      const context = sprite.getContext('2d')!;
      context.scale(this.ratio, this.ratio);
      context.font = font;
      context.fillStyle = colour;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(glyph, side / this.ratio / 2, side / this.ratio / 2);
      this.sprites.set(key, sprite);
    }
    return sprite;
  }

  /** Draw a sprite with its middle at x, y, turned and sized, here or onto another canvas of this scale. */
  stamp(sprite: HTMLCanvasElement, x: number, y: number, angle: number, scale = 1, onto = this.context): void {
    const { ratio } = this;
    // Upright letters need no transform of their own, which is what costs.
    if (!angle && scale === 1 && onto === this.context) {
      if (this.turned) this.flat();
      const [wide, tall] = [sprite.width / ratio, sprite.height / ratio];
      onto.drawImage(sprite, x - wide / 2, y - tall / 2, wide, tall);
      return;
    }
    const c = Math.cos(angle) * scale;
    const s = Math.sin(angle) * scale;
    onto.setTransform(c, s, -s, c, x * ratio, y * ratio);
    onto.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    if (onto === this.context) this.turned = true;
  }

  /** Back to plain page coordinates after stamping. */
  flat(): void {
    this.context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.turned = false;
  }

  dispose(): void {
    this.listening.abort();
  }
}
