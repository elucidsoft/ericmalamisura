/** One animation loop for the whole page. It stops when nothing wants a frame. */
export type Tick = (now: number, elapsed: number) => void;

const ticks = new Set<Tick>();
let frame = 0;
let last = 0;

function run(now: number) {
  const elapsed = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  for (const tick of [...ticks]) tick(now, elapsed);
  frame = ticks.size ? requestAnimationFrame(run) : 0;
  if (!frame) last = 0;
}

export function onFrame(tick: Tick): () => void {
  ticks.add(tick);
  if (!frame) frame = requestAnimationFrame(run);
  return () => {
    ticks.delete(tick);
  };
}
