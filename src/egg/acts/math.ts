export const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v));
export const between = (a: number, b: number, k: number) => a + (b - a) * k;
/** Slow out of the start and into the end. */
export const ease = (v: number) => {
  const k = clamp(v);
  return k * k * (3 - 2 * k);
};
export const spread = (size: number) => (Math.random() - 0.5) * 2 * size;
