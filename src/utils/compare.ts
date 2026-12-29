export function clampSplit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function dragSplit(initial: number, distance: number, width: number) {
  return width > 0 ? clampSplit(initial + distance / width) : initial;
}
