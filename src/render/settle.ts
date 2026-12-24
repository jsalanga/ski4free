/** Eases a leftover flip angle to the nearest upright, so a landing never leaves the body tilted. */
export function settle(a: number, dt: number) { const T = Math.PI * 2; return (a - Math.round(a / T) * T) * Math.exp(-14 * dt); }
