/**
 * What is wrong with the arrangement of the social sharing card, from the boxes
 * the browser laid out. An empty list means it may be published.
 */
export function misframed({ width, height, head, lines }) {
  const faults = [];
  const inside = (box) => box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height;
  if (!head || head.right - head.left < width * 0.4) faults.push('the head is missing or too small');
  else if (!inside(head)) faults.push('the head leaves the card');
  if (!lines.length) faults.push('the name is missing');
  for (const line of lines) {
    if (!inside(line)) faults.push('the name leaves the card');
    // A word of the name that wrapped is two lines tall.
    if (line.bottom - line.top > line.size * 1.5) faults.push('the name is broken across lines');
    if (head && line.right > head.left) faults.push('the name runs into the head');
  }
  return [...new Set(faults)];
}
