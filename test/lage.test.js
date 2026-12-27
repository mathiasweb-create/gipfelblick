import test from 'node:test';
import assert from 'node:assert/strict';
import { lage, diffGrad, zwischenwinkel, bildwinkel, mittel, mittelGrad } from '../lage.js';

const nahe = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} statt ${b}`);

test('senkrecht gehalten: Kamera schaut waagrecht in Bezugsrichtung', () => {
  const l = lage(0, 90, 0);
  nahe(diffGrad(l.azimut, 0), 0); nahe(l.hoehe, 0); nahe(l.roll, 0);
});
test('flach auf dem Tisch: Kamera schaut nach unten', () => nahe(lage(0, 0, 0).hoehe, -90));
test('Drehung nach links (alpha 90) ergibt Azimut 270', () => nahe(lage(90, 90, 0).azimut, 270));
test('nach oben gekippt: Höhenwinkel positiv', () => nahe(lage(0, 110, 0).hoehe, 20));
test('kein Sprung beim Kippen über die Senkrechte, trotz springender Winkel', () => {
  // Safari meldet jenseits der Senkrechten beta > 90; andere Zerlegung derselben Lage: alpha+180, 180-beta, gamma+180
  const a = lage(30, 100, 5), b = lage(210, 80, 185);
  nahe(zwischenwinkel(a.kamera, b.kamera), 0, 1e-5);
  nahe(diffGrad(a.roll, b.roll), 0, 1e-5);
});
test('Winkeldifferenz über Nord', () => { nahe(diffGrad(1, 359), 2); nahe(diffGrad(359, 1), -2); });
test('Bildwinkel aus Schwenk', () => {
  const hfov = 60, anteil = 0.8;
  const schwenk = 2 * Math.atan(anteil * Math.tan((hfov / 2) * Math.PI / 180)) * 180 / Math.PI;
  nahe(bildwinkel(schwenk, anteil), hfov);
});
test('Mittelwerte über Nord hinweg', () => {
  nahe(mittelGrad([359, 1]), 0);
  nahe(zwischenwinkel(mittel([lage(1, 90, 0).kamera, lage(359, 90, 0).kamera]), [0, 1, 0]), 0, 1e-6);
});
