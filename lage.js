// Lageberechnung aus den Winkeln von DeviceOrientation (W3C: Drehung Z-X-Y).
// Weltachsen: x = rechts vom Startbezug, y = Startbezug, z = oben.
const RAD = Math.PI / 180;

export const norm360 = (g) => ((g % 360) + 360) % 360;
export const diffGrad = (a, b) => norm360(a - b + 180) - 180;

/** Kamerarichtung, Oberkante und Rollwinkel als Vektoren und Winkel (Hochformat). */
export function lage(alpha, beta, gamma) {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const [sA, cA, sB, cB, sG, cG] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(g), Math.cos(g)];
  const kamera = [-(cA * sG + sA * sB * cG), -(sA * sG - cA * sB * cG), -(cB * cG)];
  const oben = [-sA * cB, cA * cB, sB];
  const rechtsZ = -cB * sG;
  return { kamera, oben, roll: Math.atan2(rechtsZ, oben[2]) / RAD, ...winkel(kamera) };
}

/** Azimut im Uhrzeigersinn und Höhenwinkel eines Vektors in Grad. */
export function winkel([x, y, z]) {
  const waagrecht = Math.hypot(x, y);
  return { azimut: norm360(Math.atan2(x, y) / RAD), hoehe: Math.atan2(z, waagrecht) / RAD, waagrecht };
}

export function mittel(vektoren) {
  const s = [0, 0, 0];
  for (const v of vektoren) for (let i = 0; i < 3; i++) s[i] += v[i];
  const l = Math.hypot(...s) || 1;
  return s.map((w) => w / l);
}

export function zwischenwinkel(u, v) {
  const k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return Math.atan2(Math.hypot(...k), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / RAD;
}

/** Bildwinkel der vollen Bildbreite, wenn ein Punkt von einer Marke zur anderen wandert.
 *  anteil = Abstand der Marken geteilt durch die Bildbreite, Marken symmetrisch zur Mitte. */
export function bildwinkel(schwenk, anteil) {
  return (2 * Math.atan(Math.tan((schwenk / 2) * RAD) / anteil)) / RAD;
}

export function mittelGrad(werte) {
  let s = 0, c = 0;
  for (const w of werte) { s += Math.sin(w * RAD); c += Math.cos(w * RAD); }
  return Math.atan2(s, c) / RAD;
}
