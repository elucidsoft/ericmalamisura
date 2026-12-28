/** One animation loop for the whole page. It stops when nothing wants a frame. */
export type Tick = (now: number, elapsed: number) => void;

const ticks = new Set<Tick>();
let frame = 0;
let last = 0;

function run(now: number) {
  const elapsed = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  // Ask for the next frame first: a tick that throws must not stop the others.
  frame = requestAnimationFrame(run);
  for (const tick of [...ticks]) {
    try {
      tick(now, elapsed);
    } catch (error) {
      ticks.delete(tick);
      console.error(error);
    }
  }
  if (!ticks.size) {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }
}

export function onFrame(tick: Tick): () => void {
  ticks.add(tick);
  if (!frame) frame = requestAnimationFrame(run);
  return () => {
    ticks.delete(tick);
  };
}
