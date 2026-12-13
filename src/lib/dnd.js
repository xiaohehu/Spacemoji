// Returns the index at which a dragged item should be inserted, given the
// pointer's clientY and the bounding rects of the existing items (in order).
export function dropIndex(clientY, rects) {
  for (let i = 0; i < rects.length; i++) {
    const { top, height } = rects[i];
    if (clientY < top + height / 2) return i;
  }
  return rects.length;
}
