// Künstliche Sensordaten, um die Seite ohne iPhone zu prüfen. Aufruf mit ?sim
// window.simLage = { alpha, beta, gamma, drift } lässt sich im Test verändern; drift in Grad pro Minute.
export function starten(lageMelden, gpsMelden) {
  const s = (window.simLage = { alpha: 40, beta: 92, gamma: 0, drift: 0.4 });
  const t0 = performance.now();
  setInterval(() => {
    const min = (performance.now() - t0) / 60000;
    const alpha = (s.alpha + s.drift * min + 360) % 360;
    // Kompass zeigt hier immer die Kamerarichtung, um 25 Grad versetzt zum Startbezug.
    lageMelden(alpha, s.beta, s.gamma, (360 - s.alpha + 25) % 360, 10);
  }, 1000 / 60);
  gpsMelden({ hoehe: 1563, hoeheFehler: 8, lageFehler: 5 });
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
  const g = c.getContext('2d');
  const malen = () => {
    g.fillStyle = '#9cc3e6'; g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = '#4d6350'; g.beginPath(); g.moveTo(0, 1200);
    [[200, 950], [380, 1080], [540, 820], [760, 1050], [900, 930], [1080, 1150]].forEach((p) => g.lineTo(...p));
    g.lineTo(1080, 1920); g.lineTo(0, 1920); g.fill();
  };
  malen(); setInterval(malen, 100);
  return c.captureStream(10);
}
