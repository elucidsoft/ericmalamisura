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
