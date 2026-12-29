/**
 * How the head is typed: how many model units make its height, how many rows of
 * characters are aimed at, and the least and most a character may be. Much
 * smaller than the least they run together on an ordinary screen and the face
 * is lost.
 */
export const HEAD_VIEW = { units: 4.25, rows: 70, least: 7, most: 9 };

/** The size of a character for a head this many CSS pixels tall. */
export function headCell(height: number, most = HEAD_VIEW.most): number {
  return Math.max(HEAD_VIEW.least, Math.min(most, height / HEAD_VIEW.rows));
}

/** The middle of each lens of the glasses, in the model's own space. */
export const LENSES: [number, number, number][] = [
  [-0.52, 0.05, 1.38],
  [0.47, 0.03, 1.38],
];
