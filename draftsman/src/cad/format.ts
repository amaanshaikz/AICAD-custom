export type DisplayUnit = "mm" | "m" | "ft";

const trim = (v: number, digits: number) => Number(v.toFixed(digits)).toString();

/** Formats a length given in millimetres. */
export function fmtLen(mm: number, unit: DisplayUnit): string {
  if (unit === "m") return (mm / 1000).toFixed(2);
  if (unit === "ft") {
    const inches = mm / 25.4;
    let ft = Math.floor(inches / 12);
    let inch = Math.round(inches - ft * 12);
    if (inch === 12) {
      ft += 1;
      inch = 0;
    }
    return `${ft}'-${inch}"`;
  }
  return Math.round(mm).toString();
}

/** Formats an area given in square millimetres. */
export function fmtArea(mm2: number, unit: DisplayUnit): string {
  if (unit === "ft") return `${Math.round(mm2 / 92903.04)} ft²`;
  return `${trim(mm2 / 1e6, 1)} m²`;
}

export function fmtSize(w: number, h: number, unit: DisplayUnit): string {
  return `${fmtLen(w, unit)} × ${fmtLen(h, unit)}`;
}

export function fmtNumber(v: number): string {
  return trim(v, 3);
}
