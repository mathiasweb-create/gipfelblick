import { lage, winkel, diffGrad, mittel, mittelGrad, zwischenwinkel, bildwinkel, norm360 } from './lage.js';

const $ = (id) => document.getElementById(id);
const simulation = new URLSearchParams(location.search).has('sim');
const MARKENABSTAND = 0.8;               // Anteil der Bildbreite zwischen den gelben Marken
const zahl = (w, stellen = 1) => w.toFixed(stellen).replace(/^-(0(\.0+)?)$/, '$1').replace('.', ',');
const mitVorzeichen = (w) => (w >= 0.05 ? '+' : '') + zahl(w);

const verlauf = [];                      // letzte 2 Sekunden: { t, kamera, oben, kompass }
let jetzt = null, gps = null, strom = null, gestartet = false;
const ergebnis = { drift: [], bildwinkel: [], kippen: [], foto: [], kamera: '', unterbrochen: 0 };

function melden(text, fehler = false) {
  $('meldung').textContent = text;
  $('meldung').classList.toggle('fehler', fehler);
}

// --- Start -----------------------------------------------------------------

async function start() {
  $('start').disabled = true;
  const probleme = [];
  try {
    if (simulation) {
      const { starten } = await import('./simulation.js');
      strom = starten(lageEmpfangen, (p) => { gps = p; });
      $('video').srcObject = strom;
    } else {
      if (!window.isSecureContext) throw new Error('Die Seite braucht HTTPS.');
      // Beide Freigaben direkt im Fingertipp anfordern, sonst lehnt Safari ab.
      const freigaben = [window.DeviceOrientationEvent, window.DeviceMotionEvent]
        .filter((E) => E?.requestPermission).map((E) => E.requestPermission());
      if ((await Promise.all(freigaben)).some((f) => f !== 'granted')) throw new Error('Bewegungssensoren nicht erlaubt. Safari beenden, neu öffnen und erlauben.');
      addEventListener('deviceorientation', (e) => {
        if (e.alpha !== null) lageEmpfangen(e.alpha, e.beta, e.gamma, e.webkitCompassHeading, e.webkitCompassAccuracy);
      });
      navigator.geolocation.watchPosition(
        ({ coords }) => { gps = { hoehe: coords.altitude, hoeheFehler: coords.altitudeAccuracy, lageFehler: coords.accuracy }; },
        (e) => melden('GPS: ' + e.message, true), { enableHighAccuracy: true });
      await kameraStarten().catch((e) => probleme.push('Kamera: ' + e.message));
    }
    gestartet = true;
    $('start').hidden = true;
    for (const id of ['d-ziel', 'b-links', 'k-start']) $(id).disabled = false;
    if (strom) await kameraEinrichten();
    melden(probleme.length ? probleme.join(' ') : simulation ? 'Simulation, keine echten Messwerte.' : 'Läuft. Beginne mit Test 1.', probleme.length > 0);
    wachHalten();
    setTimeout(() => { if (!jetzt) melden('Es kommen keine Sensordaten an.', true); }, 2000);
  } catch (e) {
    $('start').disabled = false;
    melden(e.message, true);
  }
}

async function wachHalten() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* ohne Sperre weiter */ }
}

document.addEventListener('visibilitychange', () => {
  if (!gestartet) return;
  if (document.hidden) { if (bezug) { ergebnis.unterbrochen++; berichten(); } } else wachHalten();
});

// --- Lage ------------------------------------------------------------------

function lageEmpfangen(alpha, beta, gamma, kompass, kompassFehler) {
  const t = performance.now();
  // Safari meldet einen negativen Fehlerwert, solange der Kompass keinen gültigen Wert hat.
  const gueltig = Number.isFinite(kompass) && !(kompassFehler < 0);
  jetzt = { t, ...lage(alpha, beta, gamma), kompass: gueltig ? kompass : null, kompassFehler };
  verlauf.push(jetzt);
  while (verlauf.length && t - verlauf[0].t > 2000) verlauf.shift();
  if (kippen) kippenSammeln(jetzt);
}

/** Mittlere Kamerarichtung kurz vor dem Fingertipp, weil das Tippen das iPhone bewegt. */
function peilen() {
  const t = performance.now();
  const werte = verlauf.filter((v) => t - v.t >= 150 && t - v.t <= 650).map((v) => v.kamera);
  if (werte.length < 5) { melden('Zu wenige Sensordaten, bitte erneut versuchen.', true); return null; }
  const m = mittel(werte);
  const unruhe = Math.max(...werte.map((w) => zwischenwinkel(w, m)));
  if (unruhe > 1) { melden('Zu unruhig. Ziel ruhig halten und erneut tippen.', true); return null; }
  melden('Gemessen.');
  return m;
}

// --- 1. Drift --------------------------------------------------------------

let bezug = null;
$('d-ziel').onclick = () => {
  const v = peilen();
  if (!v) return;
  bezug = { v, t: performance.now() };
  ergebnis.drift = []; ergebnis.unterbrochen = 0;
  $('d-liste').replaceChildren();
  $('d-messen').disabled = false;
  $('d-ziel').textContent = 'Neu beginnen';
  berichten();
};
$('d-messen').onclick = () => {
  const v = peilen();
  if (!v) return;
  const minuten = (performance.now() - bezug.t) / 60000;
  const a = winkel(v), b = winkel(bezug.v);
  const m = { minuten, seitlich: diffGrad(a.azimut, b.azimut), hoehe: a.hoehe - b.hoehe };
  ergebnis.drift.push(m);
  zeile('d-liste', `nach ${zahl(minuten)} min: ${mitVorzeichen(m.seitlich)}° seitlich, ${mitVorzeichen(m.hoehe)}° Höhe`);
  berichten();
};

// --- 2. Bildwinkel ---------------------------------------------------------

let linkeMarke = null;
$('b-links').onclick = () => {
  linkeMarke = peilen();
  $('b-rechts').disabled = !linkeMarke;
};
$('b-rechts').onclick = () => {
  const v = peilen();
  if (!v) return;
  const breite = bildwinkel(zwischenwinkel(linkeMarke, v), MARKENABSTAND);
  const w = { breite, video: `${$('video').videoWidth} x ${$('video').videoHeight}` };
  ergebnis.bildwinkel.push(w);
  zeile('b-liste', `${zahl(breite)}° über die Bildbreite`);
  $('b-rechts').disabled = true;
  berichten();
};

// --- 3. Kompass beim Kippen ------------------------------------------------

let kippen = null;
$('k-start').onclick = () => {
  if (kippen) { kippenAuswerten(); return; }
  kippen = new Map();
  $('k-start').textContent = 'Kippen beenden';
  $('k-tabelle').hidden = true;
  melden('Jetzt langsam aufrichten, Richtung beibehalten.');
};
function kippenSammeln(l) {
  if (l.kompass === null) return;
  const stufe = Math.round(l.hoehe / 15) * 15;
  const fach = kippen.get(stufe) ?? { oben: [], kamera: [] };
  // Ein fast senkrechter Vektor hat keine brauchbare Himmelsrichtung.
  const oben = winkel(l.oben);
  if (oben.waagrecht > 0.25) fach.oben.push(diffGrad(l.kompass, oben.azimut));
  if (l.waagrecht > 0.25) fach.kamera.push(diffGrad(l.kompass, l.azimut));
  kippen.set(stufe, fach);
}
function kippenAuswerten() {
  const mitte = (w) => (w.length >= 5 ? norm360(mittelGrad(w)) : null);
  ergebnis.kippen = [...kippen].sort((a, b) => a[0] - b[0])
    .map(([stufe, f]) => ({ stufe, oben: mitte(f.oben), kamera: mitte(f.kamera) }))
    .filter((z) => z.oben !== null || z.kamera !== null);
  kippen = null;
  $('k-start').textContent = 'Kippen starten';
  const wert = (w) => (w === null ? '–' : zahl(w, 0) + '°');
  $('k-tabelle').tBodies[0].replaceChildren(...ergebnis.kippen.map((z) => {
    const tr = document.createElement('tr');
    for (const text of [z.stufe + '°', wert(z.oben), wert(z.kamera)]) tr.insertCell().textContent = text;
    return tr;
  }));
  $('k-tabelle').hidden = !ergebnis.kippen.length;
  melden(ergebnis.kippen.length ? 'Gemessen.' : 'Kein gültiger Kompasswert.', !ergebnis.kippen.length);
  berichten();
}

// --- 4. Kamera und Foto ----------------------------------------------------

async function kameraStarten(deviceId, { width, height } = { width: 1920, height: 1080 }) {
  if (!navigator.mediaDevices) throw new Error('nicht verfügbar');
  strom?.getTracks().forEach((s) => s.stop());
  strom = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { width: { ideal: width }, height: { ideal: height }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }) },
  });
  $('video').srcObject = strom;
}

async function kameraEinrichten() {
  const spur = strom.getVideoTracks()[0];
  const e = spur.getSettings();
  ergebnis.kamera = `${spur.label || 'ohne Namen'}, ${e.width} x ${e.height}, ${e.frameRate ? Math.round(e.frameRate) + ' B/s' : ''}, Zoom ${e.zoom ?? 'unbekannt'}`;
  const liste = (await navigator.mediaDevices?.enumerateDevices?.() ?? []).filter((g) => g.kind === 'videoinput');
  $('kamera').replaceChildren(...liste.map((g) => new Option(g.label || 'Kamera', g.deviceId, false, g.deviceId === e.deviceId)));
  $('kamera').disabled = liste.length < 2;
  $('f-foto').disabled = false;
  berichten();
}
$('kamera').onchange = async () => {
  try {
    await kameraStarten($('kamera').value);
    await kameraEinrichten();
    // Der Bildwinkel gehört zur vorherigen Kamera.
    linkeMarke = null; $('b-rechts').disabled = true; ergebnis.bildwinkel = []; $('b-liste').replaceChildren(); ergebnis.foto = []; $('f-liste').replaceChildren();
    berichten();
  } catch (e) { melden('Kamera: ' + e.message, true); }
};

$('f-foto').onclick = async () => {
  $('f-foto').disabled = $('kamera').disabled = true;
  $('f-liste').replaceChildren();
  ergebnis.foto = [];
  try { await fotoPruefen(); } catch (e) { fotoZeile(`Abgebrochen: ${fehlerText(e)}`); }
  await kameraNeu({ width: 1920, height: 1080 }).then(kameraEinrichten).catch((e) => melden('Kamera: ' + e.message, true));
  $('f-foto').disabled = false;
};

const fehlerText = (e) => `${e.name}${e.message ? ', ' + e.message : ''}`;
const fotoZeile = (text) => { ergebnis.foto.push(text); zeile('f-liste', text); berichten(); };
const mitFrist = (versprechen, sekunden) => Promise.race([versprechen,
  new Promise((_, ab) => setTimeout(() => ab(new Error(`keine Antwort nach ${sekunden} s`)), sekunden * 1000))]);

async function kameraNeu(video) {
  if (simulation) return;
  await kameraStarten($('kamera').value, video);
  await mitFrist($('video').play(), 5);
  // Die Aufnahme braucht nach dem Start einen Moment.
  await new Promise((weiter) => setTimeout(weiter, 800));
}

/** Prüft jede Größe mit frisch gestarteter Kamera: In Safari kann ein Fehlversuch alle folgenden blockieren. */
async function fotoPruefen() {
  if ('ImageCapture' in window) {
    for (const [breite, hoehe] of [[], [1920, 1080], [4032, 2268], [4032, 3024]]) {
      const name = breite ? `Foto ${breite} x ${hoehe}` : 'Foto ohne Größenangabe';
      melden(`Prüfe ${name} …`);
      try {
        await kameraNeu({ width: 1920, height: 1080 });
        const aufnahme = new ImageCapture(strom.getVideoTracks()[0]);
        const datei = await mitFrist(aufnahme.takePhoto(breite ? { imageWidth: breite, imageHeight: hoehe } : undefined), 12);
        const bild = await createImageBitmap(datei);
        fotoZeile(`${name}: erhalten ${bild.width} x ${bild.height}, ${zahl(datei.size / 1e6)} MB`);
        bild.close();
      } catch (e) { fotoZeile(`${name}: fehlgeschlagen (${fehlerText(e)})`); }
    }
  } else fotoZeile('Echtes Foto: von diesem Browser nicht unterstützt');

  // Ersatzweg, falls Safari kein echtes Foto liefert: Einzelbild aus dem Video in höchster Auflösung.
  melden('Prüfe Videobild …');
  try {
    await kameraNeu({ width: 3840, height: 2160 });
    fotoZeile(`Videobild in höchster Auflösung: ${$('video').videoWidth} x ${$('video').videoHeight}`);
  } catch (e) { fotoZeile(`Videobild 4K: fehlgeschlagen (${fehlerText(e)})`); }
  melden('Fotoprüfung fertig.');
}

// --- 5. Bericht ------------------------------------------------------------

function berichten() {
  const z = [`Gipfelblick Sensortest${simulation ? ' (SIMULATION)' : ''}`, navigator.userAgent];
  if (ergebnis.kamera) z.push('Kamera: ' + ergebnis.kamera);
  if (gps) z.push(`GPS-Höhe: ${gpsText()}, Lage ±${zahl(gps.lageFehler, 0)} m`);
  if (jetzt) z.push(`Kompass: ${jetzt.kompass === null ? 'kein Wert' : `Fehlerangabe ±${zahl(jetzt.kompassFehler ?? NaN, 0)}°`}, Messrate ${rate()} pro s`);
  for (const d of ergebnis.drift) z.push(`Drift ${zahl(d.minuten)} min: ${mitVorzeichen(d.seitlich)}° seitlich, ${mitVorzeichen(d.hoehe)}° Höhe`);
  if (ergebnis.unterbrochen) z.push(`Achtung: Seite während der Driftmessung ${ergebnis.unterbrochen}-mal verlassen.`);
  for (const b of ergebnis.bildwinkel) z.push(`Bildwinkel Breite: ${zahl(b.breite)}° bei ${b.video}`);
  for (const k of ergebnis.kippen) z.push(`Kompass bei ${k.stufe}°: Oberkante ${k.oben === null ? '–' : zahl(k.oben, 0) + '°'}, Kamera ${k.kamera === null ? '–' : zahl(k.kamera, 0) + '°'}`);
  z.push(...ergebnis.foto);
  $('bericht').textContent = z.join('\n');
  return z.join('\n');
}
$('e-kopieren').onclick = async () => {
  try { await navigator.clipboard.writeText(berichten()); melden('Bericht kopiert.'); } catch { melden('Kopieren nicht möglich. Text unten markieren.', true); }
};
$('e-teilen').onclick = async () => {
  if (!navigator.share) { $('e-kopieren').click(); return; }
  try { await navigator.share({ text: berichten() }); } catch (e) { if (e.name !== 'AbortError') melden('Teilen nicht möglich, bitte kopieren.', true); }
};

// --- Anzeige ---------------------------------------------------------------

const zeile = (id, text) => { const li = document.createElement('li'); li.textContent = text; $(id).append(li); };
const rate = () => { const n = verlauf.length; return n < 2 ? 0 : Math.round(((n - 1) * 1000) / (verlauf[n - 1].t - verlauf[0].t)); };
const gpsText = () => (gps.hoehe === null ? 'kein Wert' : `${zahl(gps.hoehe, 0)} ±${gps.hoeheFehler === null ? '?' : zahl(gps.hoeheFehler, 0)} m`);

function markenSetzen() {
  const v = $('video').getBoundingClientRect(), s = $('sucher').getBoundingClientRect();
  if (!$('video').videoWidth) return;
  const breite = Math.min(v.width, (v.height * $('video').videoWidth) / $('video').videoHeight);
  const mitte = v.left - s.left + v.width / 2;
  document.querySelector('.links').style.left = mitte - (breite * MARKENABSTAND) / 2 + 'px';
  document.querySelector('.rechts').style.left = mitte + (breite * MARKENABSTAND) / 2 + 'px';
}
$('video').addEventListener('resize', markenSetzen);
addEventListener('resize', markenSetzen);

setInterval(() => {
  if (jetzt) {
    $('w-azimut').textContent = zahl(jetzt.azimut) + '°';
    $('w-hoehe').textContent = zahl(jetzt.hoehe) + '°';
    $('w-roll').textContent = zahl(jetzt.roll) + '°';
    $('w-kompass').textContent = jetzt.kompass === null ? 'kein Wert' : zahl(jetzt.kompass, 0) + '°';
    $('w-rate').textContent = rate() + '/s';
  }
  if (gps) $('w-gps').textContent = gpsText();
  if (bezug) { const s = Math.floor((performance.now() - bezug.t) / 1000); $('d-uhr').textContent = `Seit dem Merken: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`; }
}, 200);

$('start').onclick = start;
