/** Separate arc paths keep each slice's pointer target within its visible segment. */
export function donutArc(cx: number, cy: number, radius: number, offset: number, share: number) {
  const point = (percent: number) => {
    const angle = percent * Math.PI / 50 - Math.PI / 2;
    return `${cx + radius * Math.cos(angle)} ${cy + radius * Math.sin(angle)}`;
  };
  const arc = (length: number, end: number) => `A ${radius} ${radius} 0 ${length > 50 ? 1 : 0} 1 ${point(end)}`;
  if (share >= 100) return `M ${point(offset)} ${arc(50, offset + 50)} ${arc(50, offset + 100)}`;
  return `M ${point(offset)} ${arc(share, offset + share)}`;
}
