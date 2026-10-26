// Surfaces are typed as whole numbers, but the old admin form changed the value by 0.01
// on every mouse-wheel tick over the field: 192 became 191,99 on the website. A surface
// that close to a whole number is that accident, so it is read (and stored) as the whole
// number. Anything else keeps up to 2 decimals.
export const AREA_DRIFT_TOLERANCE = 0.05;

export function cleanArea(area: number | null | undefined): number | null {
  if (area == null || !Number.isFinite(area)) return null;
  const whole = Math.round(area);
  // The epsilon absorbs float noise (192 - 191.95 is 0.05000000000001137).
  if (Math.abs(area - whole) <= AREA_DRIFT_TOLERANCE + 1e-9) return whole;
  return Math.round(area * 100) / 100;
}

// A surface that is neither whole nor a half (299,45) is probably a typing accident the
// automatic fix can't settle: the admin flags it so someone checks it.
export function isAreaToReview(area: number | null | undefined) {
  const value = cleanArea(area);
  return value != null && !Number.isInteger(value * 2);
}
