// Pruefung der NOW-Webseite. Lokal:
//   python3 -m http.server 8811 --bind 127.0.0.1 &
//   WEB_URL=http://127.0.0.1:8811 node qa/pruefen.mjs
// Gegen die echte Domain mit --live (dann ist noindex ein Fehler).
import { chromium } from 'playwright';
const BASIS = process.env.WEB_URL || 'http://127.0.0.1:8811';
const LIVE = process.argv.includes('--live');
const browser = await chromium.launch();
let n = 0, schlecht = 0;
const p = (name, ist, soll = true) => {
  n++; const ok = ist === soll;
  if (!ok) schlecht++;
  console.log((ok ? '  OK   ' : '  FEHL ') + name + (ok ? '' : `   (${JSON.stringify(ist)}, erwartet ${JSON.stringify(soll)})`));
};

// --- 1. Vor der Zustimmung: kein Request an Meta, Calendly, nur das Hero-Video an Vimeo
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const anfragen = [];
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (!u.startsWith(BASIS)) { anfragen.push(u); return r.fulfill({ status: 200, contentType: 'text/plain', body: '' }); }
    r.continue();
  });
  const page = await ctx.newPage();
  const fehler = [];
  page.on('pageerror', e => { if (!/Vimeo is not defined/.test(e.message)) fehler.push(e.message); });
  page.on('console', m => { if (m.type() === 'error' && !/ERR_|net::|Vimeo/.test(m.text())) fehler.push(m.text()); });
  await page.goto(BASIS + '/', { waitUntil: 'networkidle' });
  // behavior 'instant': die Seite scrollt sonst weich (scroll-behavior: smooth),
  // jeder Schritt startet das Gleiten neu und die Schleife kommt kaum vom Fleck;
  // danach glitt sie noch 1,3 s nach unten und 1m (FAQ-Linie) kippte je nach Tempo
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)); } });
  await page.waitForTimeout(800);
  p('1a keine JS-Fehler', fehler.join(' | '), '');
  p('1b kein Request an Meta vor Zustimmung', anfragen.some(u => /facebook/.test(u)), false);
  p('1c kein Request an Calendly vor Zustimmung', anfragen.some(u => /calendly/.test(u)), false);
  p('1d an Vimeo nur das Hero-Video', [...new Set(anfragen.filter(u => /player\.vimeo\.com\/video\//.test(u)).map(u => u.match(/video\/(\d+)/)[1]))].join(','), '1192498083');
  p('1e Cookie-Leiste sichtbar', await page.isVisible('#cookie-bar'), true);
  p('1f genau eine h1', await page.locator('h1').count(), 1);
  p('1g Knopftexte wie auf der alten Seite', [...new Set((await page.locator('a.btn').allTextContents()).map(t => t.replace(/\s+/g, ' ').trim()))].sort().join('|'), 'Erstgespräch buchen|Termin auswählen');
  p('1h jeder Knopf fuehrt zu /termin/', (await page.locator('a.btn').evaluateAll(as => as.every(a => a.getAttribute('href') === '/termin/'))), true);
  const robots = await page.locator('meta[name=robots]').count();
  // Seit dem Livegang (14.11.2026) nirgends noindex auf der Startseite; die
  // Vorschau-Projekte verweisen per canonical auf die echte Domain
  p('1i kein noindex auf der Startseite', robots, 0);
  p('1i2 kanonische Adresse ist now-consulting.at', await page.locator('link[rel=canonical]').getAttribute('href'), 'https://now-consulting.at/');
  await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 10000 }).catch(() => {});
  p('1j alle Bilder geladen', await page.evaluate(() => [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.src).join(', ')), '');
  p('1k Anker der Navigation existieren', await page.evaluate(() => [...document.querySelectorAll('.kopf__nav a')].every(a => document.querySelector(a.getAttribute('href')))), true);

  // Mandala
  const mandala = await page.evaluate(() => [...document.querySelectorAll('[data-mandala]')].map(sek => {
    const h = sek.querySelector('.lp-mandala'), c = h && h.querySelector('canvas');
    if (!c || !c.width) return sek.id + ': kein Mandala';
    const s = sek.getBoundingClientRect(), r = c.getBoundingClientRect(), w = h.getBoundingClientRect();
    const dx = Math.abs((r.left + r.width / 2) - (s.left + s.width / 2)), dy = Math.abs((r.top + r.height / 2) - (s.top + s.height / 2));
    if (dx > 2 || dy > 2) return sek.id + ': nicht mittig';
    if (Math.abs(w.width - s.width) > 2 || Math.abs(w.height - s.height) > 2) return sek.id + ': Huelle deckt nicht';
    return 'ok';
  }));
  p('1l Mandala in jeder data-mandala-Sektion da und mittig', mandala.length >= 2 && mandala.every(m => m === 'ok') ? 'ok' : mandala.join(', '), 'ok');
  await page.waitForTimeout(1500);   // Linien blenden ueber 1,2 s ein
  p('1m Trennlinien eingeblendet', await page.evaluate(() => ['.manifest', '.kunde', '.schritte', '.programme', '.erfahrungen', '.testimonials', '.team', '.faq'].filter(s => getComputedStyle(document.querySelector(s), '::before').opacity !== '1').join(',')), '');

  // Testimonials: Laufband (Variante hell) laeuft und haelt unter der Maus an,
  // sonst blaettert das Karussell mit dem Pfeil weiter
  if (await page.locator('[data-laufband]').count()) {
    const lb = await page.evaluate(async () => {
      const reihen = [...document.querySelectorAll('[data-laufband]')];
      reihen[0].scrollIntoView({ behavior: 'instant', block: 'center' });
      await new Promise(r => setTimeout(r, 400));
      const x = () => reihen.map(r => new DOMMatrix(getComputedStyle(r.querySelector('.karussell__spur')).transform).m41);
      const a = x(); await new Promise(r => setTimeout(r, 1200)); const b = x();
      return reihen.every(r => r.classList.contains('laufband--an')) && b[0] > a[0] && b[1] < a[1] ? 'ok' : `an=${reihen.map(r => r.classList.contains('laufband--an'))} ${a} -> ${b}`;
    });
    p('1q Testimonials-Laufband: oben nach rechts, unten nach links', lb, 'ok');
    const reihe = page.locator('[data-laufband]').first();
    await reihe.hover();
    await page.waitForTimeout(900);
    const h1 = await reihe.evaluate(r => new DOMMatrix(getComputedStyle(r.querySelector('.karussell__spur')).transform).m41);
    await page.waitForTimeout(700);
    const h2 = await reihe.evaluate(r => new DOMMatrix(getComputedStyle(r.querySelector('.karussell__spur')).transform).m41);
    p('1q2 Laufband haelt unter der Maus an', Math.abs(h2 - h1) < 1.5, true);
    await page.mouse.move(2, 2);
  } else {
    const vorher = await page.locator('#testimonials .karussell__spur').first().evaluate(e => e.scrollLeft);
    await page.locator('#testimonials .karussell__pfeil--weiter').first().click();
    await page.waitForTimeout(900);
    p('1q Testimonials-Karussell blaettert weiter', (await page.locator('#testimonials .karussell__spur').first().evaluate(e => e.scrollLeft)) > vorher, true);
  }

  // Spiegel: Karten drehen beim Scrollen auf "Innen", der Schalter dreht zurueck
  const sp = await page.evaluate(async () => {
    const r = document.querySelector('.spiegel__raster');
    scrollTo({ top: r.getBoundingClientRect().top + scrollY - innerHeight * 0.05, behavior: 'instant' });
    await new Promise(res => setTimeout(res, 700));
    return document.querySelectorAll('.spiegel__karte.ist-innen').length;
  });
  p('1s Spiegel: nach dem Scrollen zeigen alle 6 Karten die Innen-Seite', sp, 6);
  await page.locator('.spiegel__seite[data-seite="aussen"]').click();
  await page.waitForTimeout(300);
  p('1t Spiegel: Schalter "Im Aussen" dreht alle zurueck', await page.locator('.spiegel__karte.ist-innen').count(), 0);

  // Zwei Welten: am Ende ist NOW sichtbar und der Satz darunter da
  const wl = await page.evaluate(async () => {
    const sz = document.querySelector('.welten__szene');
    scrollTo({ top: sz.getBoundingClientRect().top + scrollY - innerHeight * 0.1, behavior: 'instant' });
    await new Promise(res => setTimeout(res, 1500));
    const logo = parseFloat(getComputedStyle(document.querySelector('.welten__logo')).opacity);
    const satz = parseFloat(getComputedStyle(document.querySelector('.welten__ergebnis')).opacity);
    return logo > 0.95 && satz > 0.95 ? 'ok' : logo + '/' + satz;
  });
  p('1w Zwei Welten: NOW und Satz am Ende sichtbar', wl, 'ok');

  // Zusammenarbeit: naechster Live-Call eingetragen, Kacheln und Chat-Antwort erscheinen
  const za = await page.evaluate(async () => {
    const sek = document.getElementById('zusammenarbeit');
    for (const k of sek.querySelectorAll('.kachel')) {
      scrollTo({ top: k.getBoundingClientRect().top + scrollY - innerHeight * 0.3, behavior: 'instant' });
      await new Promise(r => setTimeout(r, 250));
    }
    await new Promise(r => setTimeout(r, 5200));
    const naechster = sek.querySelector('[data-naechster]').textContent;
    const tag = sek.querySelectorAll('.kal__tag.ist-naechster').length;
    const kacheln = [...sek.querySelectorAll('.kachel')].filter(k => getComputedStyle(k).opacity === '1').length;
    const antwort = getComputedStyle(sek.querySelector('.blase--berater')).opacity;
    return /^Nächster: (Heute|Morgen|Mo|Mi) · 10:00$/.test(naechster) && tag === 1 && kacheln === 5 && antwort === '1' ? 'ok' : [naechster, tag, kacheln, antwort].join('/');
  });
  p('1x Zusammenarbeit: naechster Live-Call, 5 Kacheln, Chat-Antwort sichtbar', za, 'ok');

  // Runde 2: Ueberschriften, Programme-Pfad, Betraege, gestapelte Live Events
  const r2 = await page.evaluate(async () => {
    const warte = ms => new Promise(r => setTimeout(r, ms));
    const hin = async (el, f) => { scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * f, behavior: 'instant' }); await warte(300); };
    const fehler = [];
    const pt = document.querySelector('.programme .section__title');
    await hin(pt, 0.3); await warte(1600);
    if (!pt.classList.contains('ist-da') || [...pt.querySelectorAll('.wort__innen')].some(w => getComputedStyle(w).opacity !== '1')) fehler.push('titel');
    const pf = document.querySelector('.pfad');
    await hin(pf, 0.05); await warte(1600);
    // Etappen 0 bis 100.000 in Schritten von 10.000 (Lukas, 07.12.2026): alle erreicht
    const etappen = document.querySelectorAll('.pfad__punkt');
    if (etappen.length !== 11 || document.querySelectorAll('.pfad__punkt.ist-erreicht').length !== 11) fehler.push('pfad ' + pf.style.getPropertyValue('--zug') + ' / ' + etappen.length + ' Etappen');
    const z = document.querySelectorAll('[data-zaehle]');
    await hin(z[0], 0.5); await warte(300); await hin(z[1], 0.5); await warte(2300);
    if (z[0].textContent !== '10.000' || z[1].textContent !== '100.000') fehler.push('betraege ' + z[0].textContent + '/' + z[1].textContent);
    if (getComputedStyle(document.querySelector('.format-zeile')).position !== 'sticky') fehler.push('live events nicht gestapelt');
    if ([...document.querySelectorAll('.testi-video__bild')].filter(i => !i.closest('[data-klon]')).length !== 11) fehler.push('vorschaubilder');
    return fehler.join(', ') || 'ok';
  });
  p('1y Runde 2: Ueberschrift, Pfad, Betraege, Stapel, Vorschaubilder', r2, 'ok');

  // Team-Galerie: die Person unter der Maus klappt auf
  await page.locator('.person').nth(2).scrollIntoViewIfNeeded();
  await page.locator('.person').nth(2).hover();
  await page.waitForTimeout(1400);
  p('1z Team-Galerie: Person unter der Maus klappt auf', await page.evaluate(() => {
    const p = [...document.querySelectorAll('.person')];
    return p[2].classList.contains('ist-offen') && p[2].offsetWidth > p[0].offsetWidth * 1.8 ? 'ok' : p.map(x => x.offsetWidth).join('/');
  }), 'ok');

  // 7 Schritte: Buehne klebt, Schritt wechselt mit dem Scrollen
  const sch = await page.evaluate(async () => {
    const s = document.querySelector('.schritte');
    if (!s.classList.contains('schritte--gepinnt')) return 'nicht gepinnt';
    const st = document.querySelector('.schritte__strecke');
    const top = st.getBoundingClientRect().top + scrollY;
    const weg = st.offsetHeight - document.querySelector('.schritte__buehne').offsetHeight;
    scrollTo({ top: top + weg * 0.55, behavior: 'instant' }); await new Promise(r => setTimeout(r, 900));
    const b = document.querySelector('.schritte__buehne').getBoundingClientRect().top;
    const aktiv = [...document.querySelectorAll('.schritt')].findIndex(a => a.classList.contains('ist-aktiv'));
    return Math.abs(b) < 2 && aktiv === 3 ? 'ok' : 'buehne ' + b + ', aktiv ' + aktiv;
  });
  p('1u 7 Schritte: Buehne gepinnt, bei 55 % ist Schritt 4 aktiv', sch, 'ok');

  // Wer ist unser Kunde: am Ende der Szene sind beide Spalten ganz da
  const kd = await page.evaluate(async () => {
    const k = document.querySelector('.kunde');
    if (!k.classList.contains('kunde--szene')) return 'keine Szene';
    const st = document.querySelector('.kunde__strecke');
    scrollTo({ top: st.getBoundingClientRect().top + scrollY + st.offsetHeight - innerHeight - 5, behavior: 'instant' });
    await new Promise(r => setTimeout(r, 1200));
    const o = [...document.querySelectorAll('.kunde .weg__titel, .kunde .weg__punkt')].map(c => parseFloat(getComputedStyle(c).opacity));
    return o.every(v => v > 0.99) ? 'ok' : o.join(',');
  });
  p('1v Kunde-Szene: Spalten am Ende sichtbar', kd, 'ok');
  p('1r Originaltexte: Headline', (await page.locator('h1').innerText()).replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim(), 'Die einzige spirituelle Unternehmensberatung im DACH-Raum');

  // FAQ
  await page.locator('.faq__question').first().click();
  await page.waitForTimeout(500);
  p('1n FAQ klappt auf', await page.locator('.faq__item').first().evaluate(e => e.classList.contains('open')), true);

  // Zustimmung: Videos laden, Meta nur auf der echten Domain
  anfragen.length = 0;
  await page.click('#cookie-accept');
  await page.waitForTimeout(1200);
  // Video-Boxen des Kerns bekommen ihren Player sofort; die Testimonials der
  // hellen Seite (data-video-id) erst, wenn jemand sie anklickt (hell.js)
  const vk = await page.evaluate(() => ({
    kern: document.querySelectorAll('.testi-video[data-vimeo]').length,
    mitPlayer: document.querySelectorAll('.testi-video[data-vimeo] iframe').length,
    fassadePlayer: document.querySelectorAll('[data-video-id] iframe').length
  }));
  p('1o nach Zustimmung hat jede Video-Box ihren Player', `${vk.mitPlayer}/${vk.kern}`, `${vk.kern}/${vk.kern}`);
  p('1o2 Testimonials laden vor dem Klick keinen Player', vk.fassadePlayer, 0);
  if (await page.locator('[data-video-id]').count()) {
    const klick = await page.evaluate(async () => {
      document.getElementById('testimonials').scrollIntoView({ behavior: 'instant' });
      await new Promise(r => setTimeout(r, 400));
      const p = [...document.querySelectorAll('[data-video-id] .testi-video__poster')].find(e => { const r = e.getBoundingClientRect(); return r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight; });
      if (!p) return 'kein sichtbares Vorschaubild';
      p.click();
      await new Promise(r => setTimeout(r, 300));
      return document.querySelectorAll('[data-video-id] iframe').length;
    });
    p('1o3 Klick auf ein Testimonial startet genau einen Player', klick, 1);
  }
  p('1p Meta-Pixel bleibt auf der Vorschau aus', anfragen.some(u => /facebook/.test(u)), LIVE);
  await ctx.close();
}

// --- 1t2. Trailer mit Ton: Vimeos Leiste (Pause, Spulen, Vollbild) liegt in
// der Karte, am Handy zusaetzlich unser Vollbild-Knopf (Lukas, 07.12.2026).
// Vimeo selbst wird hier nicht geladen, geprueft wird die Lage des iframes.
for (const [w, h, handy] of [[1440, 900, false], [390, 844, true]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: handy, isMobile: handy });
  await ctx.route('**/*', r => r.request().url().startsWith(BASIS) ? r.continue() : r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
  const page = await ctx.newPage();
  await page.goto(BASIS + '/', { waitUntil: 'load' });
  if (await page.locator('.hh__karte').count()) {
    await page.locator('#hero-video-poster').scrollIntoViewIfNeeded();
    await page.locator('#hero-video-poster').click();
    await page.waitForTimeout(500);
    const t = await page.evaluate(() => {
      const f = document.querySelector('#heroVideo iframe'), k = document.querySelector('.hh__karte');
      if (!f) return 'kein iframe';
      const a = f.getBoundingClientRect(), c = k.getBoundingClientRect();
      const deckt = Math.abs(a.left - c.left) < 2 && Math.abs(a.top - c.top) < 2 && Math.abs(a.width - c.width) < 2 && Math.abs(a.height - c.height) < 2;
      const knopf = document.querySelector('.hh__vollbild');
      return [deckt ? 'deckt' : 'groesser als die Karte', getComputedStyle(f).pointerEvents, knopf && knopf.offsetParent ? 'Knopf' : 'ohne Knopf'].join(' / ');
    });
    p(`1t2 Trailer mit Ton ${w}px: ganzes Video in der Karte, bedienbar`, t, `deckt / auto / ${handy ? 'Knopf' : 'ohne Knopf'}`);
  }
  await ctx.close();
}

// --- 2s. Seitliches Wischen am iPhone (Lukas, 07.12.2026): Safari haelt
// sich nicht verlaesslich an overflow-x: clip am html und an contain: paint.
// Nachgestellt, indem beides abgeschaltet wird: die Seite muss trotzdem
// genau so breit bleiben wie der Bildschirm (body/main/footer schneiden ab).
for (const w of [320, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true });
  await ctx.route('**/*', r => r.request().url().startsWith(BASIS) ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('consent_v1', 'declined'); } catch (e) {} });
  const page = await ctx.newPage();
  await page.goto(BASIS + '/', { waitUntil: 'load' });
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } });
  await page.addStyleTag({ content: 'html{overflow-x:visible!important} .lp-mandala{contain:none!important}' });
  p(`2s ${w}px wie Safari: Seite nicht breiter als der Bildschirm`, await page.evaluate(() => document.documentElement.scrollWidth), w);
  await ctx.close();
}

// --- 2. Ueberstand und Kopfleiste in allen Breiten
for (const w of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
  await ctx.route('**/*', r => r.request().url().startsWith(BASIS) ? r.continue() : r.abort());
  const page = await ctx.newPage();
  for (const pfad of ['/', '/termin/', '/datenschutz/', '/agb/', '/impressum/']) {
    await page.goto(BASIS + pfad, { waitUntil: 'load' });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise(r => setTimeout(r, 15)); } });
    const ueber = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const kopf = await page.evaluate(() => { const k = document.querySelector('.kopf__inner').getBoundingClientRect(); return k.right <= innerWidth + 0.5 && k.left >= -0.5; });
    if (ueber !== 0 || !kopf) p(`2 ${w}px ${pfad}: kein Ueberstand, Kopfleiste passt`, `${ueber}px / ${kopf}`, '0px / true');
    else n++;
  }
  await ctx.close();
}
console.log('  OK   2 kein Ueberstand auf 9 Breiten x 5 Seiten (gesammelt)');

// --- 3h. Eigener Kalender (buchung.js, Lukas 10.12.2026): /api/termine und
// /api/buchen nachgestellt. Laedt nichts von Calendly, auch nicht mit
// Zustimmung; Tag -> Uhrzeit -> Angaben; Pflichtfelder; Nummer mit
// Vorwahl; Buchung -> genau einmal NOW_LEAD + Lead -> /danke/.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Vienna', locale: 'de-AT' });
  await ctx.addInitScript(() => { try { localStorage.setItem('consent_v1', 'all'); } catch (e) {} });
  const anfragen = [], monate = [], buchungen = [];
  let antwortBuchen = { status: 200, body: { ok: true } };
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (!u.startsWith(BASIS)) { anfragen.push(u); return r.fulfill({ status: 200, body: '' }); }
    const pfad = new URL(u).pathname;
    if (pfad === '/api/termine') {
      const m = new URL(u).searchParams.get('monat'); monate.push(m);
      const [j, mo] = m.split('-').map(Number), zeiten = [];
      for (let t = 1; t <= 28; t++) {
        if ([0, 6].includes(new Date(Date.UTC(j, mo - 1, t)).getUTCDay())) continue;
        if (Date.UTC(j, mo - 1, t, 8, 0) < Date.now() + 3600e3) continue;   // nur ganze Tage in der Zukunft
        zeiten.push(new Date(Date.UTC(j, mo - 1, t, 8, 0)).toISOString(), new Date(Date.UTC(j, mo - 1, t, 13, 30)).toISOString());
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ zeiten }) });
    }
    if (pfad === '/api/buchen') {
      buchungen.push(JSON.parse(r.request().postData() || '{}'));
      return r.fulfill({ status: antwortBuchen.status, contentType: 'application/json', body: JSON.stringify(antwortBuchen.body) });
    }
    r.continue();
  });
  const page = await ctx.newPage();
  const fehler = [];
  page.on('pageerror', e => fehler.push(e.message));
  await page.goto(BASIS + '/termin/?utm_source=pruefung&utm_campaign=kalender', { waitUntil: 'networkidle' });
  await page.waitForSelector('#buchung[data-bereit]', { timeout: 8000 }).catch(() => {});
  p('3h1 Eigener Kalender: sichtbar, Calendly-Kasten aus', await page.evaluate(() => getComputedStyle(document.getElementById('buchung')).display !== 'none' && getComputedStyle(document.getElementById('calendly-embed')).display === 'none' && document.getElementById('buchung').hasAttribute('data-bereit')), true);
  p('3h2 Eigener Kalender: nichts von Calendly, auch mit Zustimmung', anfragen.some(u => /calendly/.test(u)), false);
  p('3h3 Eigener Kalender: Woche ab Montag, erster Tag in der richtigen Spalte', await page.evaluate(() => {
    const kopf = [...document.querySelectorAll('.buchung__wochentage span')].map(s => s.textContent).join(' ');
    const ersterFrei = document.querySelector('.buchung__tag.ist-frei').getAttribute('data-tag');
    const [j, m] = ersterFrei.split('-').map(Number);
    const leer = document.querySelectorAll('.buchung__tag.ist-leer').length;
    return kopf === 'Mo. Di. Mi. Do. Fr. Sa. So.' && leer === (new Date(Date.UTC(j, m - 1, 1)).getUTCDay() + 6) % 7;
  }), true);
  p('3h4 Eigener Kalender: nur freie Tage sind Knoepfe, mit Namen', await page.evaluate(() => {
    const frei = [...document.querySelectorAll('.buchung__tage button')];
    return frei.length > 0 && frei.every(b => b.classList.contains('ist-frei') && /, freie Termine$/.test(b.getAttribute('aria-label')))
      && [...document.querySelectorAll('.buchung__tage span.buchung__tag')].every(s => s.getAttribute('aria-hidden') === 'true');
  }), true);
  const tag = await page.locator('.buchung__tag.ist-frei').first().getAttribute('data-tag');
  await page.locator('.buchung__tag.ist-frei').first().click();
  await page.waitForSelector('.buchung__zeit');
  p('3h5 Eigener Kalender: Uhrzeiten des Tages in Wiener Zeit, Fokus auf dem Titel', await page.evaluate(() => [...document.querySelectorAll('.buchung__zeit')].map(b => b.textContent).join(',') + '|' + (document.activeElement && document.activeElement.className)),
    (() => { const [j, m, t] = tag.split('-').map(Number), f = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit' });
      return f.format(new Date(Date.UTC(j, m - 1, t, 8, 0))) + ',' + f.format(new Date(Date.UTC(j, m - 1, t, 13, 30))); })() + '|buchung__titel');
  const start = await page.locator('.buchung__zeit').nth(1).getAttribute('data-zeit');
  await page.locator('.buchung__zeit').nth(1).click();
  await page.waitForSelector('.buchung__form');
  await page.click('.buchung__senden');
  await page.waitForTimeout(200);
  p('3h6 Eigener Kalender: leere Felder -> drei Hinweise, nichts gesendet, Fokus im ersten Feld', await page.evaluate(() => document.querySelectorAll('.buchung__form [aria-invalid="true"]').length + '|' + document.activeElement.id) + '|' + buchungen.length, '3|b-name|0');
  await page.fill('#b-name', 'Max Muster');
  await page.fill('#b-email', 'max@example.com');
  await page.fill('#b-tel', '0664 / 123 45-67');
  await page.click('[data-zurueck]');
  await page.waitForSelector('.buchung__zeit');
  await page.locator('.buchung__zeit').nth(1).click();
  p('3h7 Eigener Kalender: Angaben bleiben nach "Zurück" erhalten', await page.inputValue('#b-tel'), '0664 / 123 45-67');
  await page.evaluate(() => { window.__fbq = []; window.fbq = function () { window.__fbq.push([...arguments]); }; });
  // erst: Zeit inzwischen vergeben
  antwortBuchen = { status: 409, body: { fehler: 'vergeben' } };
  await page.click('.buchung__senden');
  await page.waitForFunction(() => document.querySelector('.buchung__meldung') && document.querySelector('.buchung__meldung').textContent.length > 0);
  p('3h8 Eigener Kalender: vergeben -> Hinweis, Knopf wieder frei, kein Lead', await page.evaluate(() => /gerade vergeben/.test(document.querySelector('.buchung__meldung').textContent) && !document.querySelector('.buchung__senden').disabled && window.__fbq.length === 0), true);
  // 10.12.2026: verstecktes Feld "Firma" wurde von Chrome ausgefuellt, Buchung still verworfen.
  // Im Formular darf es kein Eingabefeld geben, das man nicht sieht.
  p('3h8b Eigener Kalender: kein verstecktes Eingabefeld im Formular', await page.evaluate(() => [...document.querySelectorAll('.buchung input')].filter((i) => { const r = i.getBoundingClientRect(); return r.width < 20 || r.height < 20 || r.right < 0 || r.left > innerWidth; }).map((i) => i.name).join(',')), '');
  antwortBuchen = { status: 200, body: { ok: true } };
  await page.click('.buchung__senden');
  for (let i = 0; i < 25 && !/\/danke\/$/.test(page.url()); i++) await page.waitForTimeout(200);
  const b = buchungen[buchungen.length - 1] || {};
  p('3h9 Eigener Kalender: gesendet mit Zeit, Nummer +43, Zeitzone, UTM', JSON.stringify([b.start === start, b.name, b.email, b.telefon, b.zeitzone, 'firma' in b, b.tracking]), JSON.stringify([true, 'Max Muster', 'max@example.com', '+436641234567', 'Europe/Vienna', false, { utm_source: 'pruefung', utm_campaign: 'kalender' }]));
  p('3h10 Eigener Kalender: danach weiter auf /danke/', new URL(page.url()).pathname, '/danke/');
  p('3h11 Eigener Kalender: keine JS-Fehler, Monat abgefragt', fehler.length === 0 && monate.length > 0 ? 'ok' : JSON.stringify({ fehler, monate }), 'ok');
  await ctx.close();
}
// Lead getrennt pruefen: auf /danke/ ist window.__fbq weg, darum hier ohne Weiterleitung.
// Dazu die Vorwahl (Lukas 10.12.2026): auch bei deutschem Browser +43 voreingestellt;
// setzt der Browser die ganze Nummer ein, springt die Vorwahl aufs Land.
{
  const ctx = await browser.newContext({ timezoneId: 'Europe/Vienna', locale: 'de-DE' });
  let gesendet = {};
  await ctx.addInitScript(() => { try { localStorage.setItem('consent_v1', 'all'); } catch (e) {} });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (!u.startsWith(BASIS)) return r.fulfill({ status: 200, body: '' });
    const pfad = new URL(u).pathname;
    if (pfad === '/api/termine') {
      const m = new URL(u).searchParams.get('monat'), [j, mo] = m.split('-').map(Number), zeiten = [];
      for (let t = 1; t <= 28; t++) if (Date.UTC(j, mo - 1, t, 9) > Date.now() + 3600e3) zeiten.push(new Date(Date.UTC(j, mo - 1, t, 9)).toISOString());
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ zeiten }) });
    }
    if (pfad === '/api/buchen') { gesendet = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    if (pfad === '/danke/') return r.fulfill({ status: 200, contentType: 'text/html', body: '<p>danke</p>' });
    r.continue();
  });
  const page = await ctx.newPage();
  await page.goto(BASIS + '/termin/', { waitUntil: 'networkidle' });
  await page.waitForSelector('#buchung[data-bereit]', { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => { const a = []; sessionStorage.setItem('fbq', '[]'); window.fbq = function () { a.push([arguments[0], arguments[1], arguments[3] && arguments[3].eventID ? 'id' : 'keine-id']); sessionStorage.setItem('fbq', JSON.stringify(a)); }; });
  await page.locator('.buchung__tag.ist-frei').first().click();
  await page.locator('.buchung__zeit').first().click();
  await page.waitForSelector('#b-tel');
  const vorwahl = () => page.evaluate(() => document.querySelector('[name=vorwahl]').value + '|' + document.querySelector('.buchung__vorwahl-zeige').textContent + '|' + document.getElementById('b-tel').value);
  p('3h12a Vorwahl: auch bei deutschem Browser +43 voreingestellt', await vorwahl(), '+43|+43|');
  await page.evaluate(() => { const f = document.getElementById('b-tel'); f.value = '+4915123456789'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12b Vorwahl: eingesetzte Nummer +49... -> Land +49, Nummer ohne Vorwahl', await vorwahl(), '+49|+49|151 23456789');
  await page.evaluate(() => { const f = document.getElementById('b-tel'); f.value = '+44 20 7946 0000'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12c Vorwahl: anderes Land (+44) erkannt, Nummer ohne Vorwahl', await vorwahl(), '+44|+44|20 7946 0000');
  await page.evaluate(() => { const f = document.getElementById('b-tel'); f.value = '+971 56 252 0000'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12c2 Vorwahl: Dubai +971 eingesetzt -> Land +971 (VAE)', await vorwahl() + '|' + await page.evaluate(() => { const w = document.querySelector('[name=vorwahl]'); return w.options[w.selectedIndex].dataset.land; }), '+971|+971|56 252 0000|AE');
  // iPhone/Chrome-Autofill: Vorwahl links eingestellt, rechts nur die Nummer (10.12.2026, Lukas' Dubai-Nummer blieb bei +43)
  await page.evaluate(() => { const w = document.querySelector('[name=vorwahl]'), f = document.getElementById('b-tel'); w.value = '+43'; w.dispatchEvent(new Event('change', { bubbles: true })); f.value = ''; });
  await page.evaluate(() => { const w = document.querySelector('[name=vorwahl]'), f = document.getElementById('b-tel'); w.value = '+971'; w.dispatchEvent(new Event('change', { bubbles: true })); f.value = '562520000'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12c3 Vorwahl: Autofill getrennt (+971 links, Nummer rechts) bleibt +971', await vorwahl(), '+971|+971|562520000');
  // Browser stellt die Vorwahl ohne Ereignis ein: Anzeige zieht nach
  await page.evaluate(() => { const w = document.querySelector('[name=vorwahl]'), f = document.getElementById('b-tel'); w.value = '+49'; f.value = '15123456789'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(200);
  p('3h12c4 Vorwahl: ohne Ereignis gesetzt -> Anzeige stimmt', await vorwahl(), '+49|+49|151 23456789');
  p('3h12c5 Vorwahl: alle Laender, Oesterreich/Deutschland/Schweiz oben', await page.evaluate(() => { const o = [...document.querySelectorAll('[name=vorwahl] option')]; return (o.length > 240) + '|' + o.slice(0, 3).map((x) => x.value).join(',') + '|' + o[o.length - 1].value; }), 'true|+43,+49,+41|');
  await page.evaluate(() => { const f = document.getElementById('b-tel'); f.value = '+999 123 4567'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12c6 Vorwahl: unbekannte Vorwahl bleibt ganz stehen, "Andere"', await vorwahl(), '|Andere|+999 123 4567');
  await page.evaluate(() => { const f = document.getElementById('b-tel'); f.value = '0043 664 1234567'; f.dispatchEvent(new Event('input', { bubbles: true })); });
  p('3h12d Vorwahl: 0043 ... -> +43, Nummer ohne Vorwahl', await vorwahl(), '+43|+43|664 1234567');
  await page.fill('#b-name', 'Max Muster'); await page.fill('#b-email', 'max@example.com');
  await page.click('.buchung__senden');
  for (let i = 0; i < 25 && !/\/danke\/$/.test(page.url()); i++) await page.waitForTimeout(200);
  p('3h12 Eigener Kalender: Buchung -> genau einmal NOW_LEAD + Lead, gleiche ID', await page.evaluate(() => sessionStorage.getItem('fbq')), JSON.stringify([['trackCustom', 'NOW_LEAD', 'id'], ['track', 'Lead', 'id']]));
  p('3h12e Vorwahl: gesendet als +436641234567', gesendet.telefon, '+436641234567');
  await ctx.close();
}
// Vorschau-Modus: Beispielzeiten, keine Anfrage an die Schnittstelle
{
  const ctx = await browser.newContext();
  const api = [];
  await ctx.route('**/*', r => { const u = r.request().url(); if (!u.startsWith(BASIS)) return r.fulfill({ status: 200, body: '' }); if (/\/api\//.test(u)) api.push(u); r.continue(); });
  const page = await ctx.newPage();
  await page.goto(BASIS + '/termin/?demo', { waitUntil: 'networkidle' });
  await page.waitForSelector('#buchung[data-bereit]', { timeout: 8000 }).catch(() => {});
  p('3h13 Vorschau ?demo: Schild, freie Tage, keine Schnittstelle', await page.evaluate(() => !!document.querySelector('.buchung__schild') && document.querySelectorAll('.buchung__tag.ist-frei').length > 0) && api.length === 0, true);
  await ctx.close();
}

// --- 3. Termin nach dem NOW-Erstgespraech-Kit (Lektion 3/4): Calendly erst
//        nach Zustimmung, iframe ohne widget.js, Buchung -> NOW_LEAD + Lead -> /danke/
{
  const ctx = await browser.newContext();
  const anfragen = [];
  // Schnittstelle ohne Schluessel (503): Rueckfall auf die Calendly-Einbettung
  await ctx.route('**/*', r => { const u = r.request().url(); if (!u.startsWith(BASIS)) { anfragen.push(u); return r.fulfill({ status: 200, body: '' }); } if (/\/api\/termine/.test(u)) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"fehler":"kein-token"}' }); r.continue(); });
  const page = await ctx.newPage();
  await page.goto(BASIS + '/termin/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.getElementById('termin-buchen').classList.contains('ist-rueckfall'), null, { timeout: 5000 }).catch(() => {});
  p('3a0 Termin: ohne Schnittstelle sofort zurueck auf die Einbettung', await page.evaluate(() => getComputedStyle(document.getElementById('buchung')).display === 'none' && getComputedStyle(document.getElementById('calendly-embed')).display !== 'none'), true);
  p('3a Termin: kein Calendly vor dem Klick', anfragen.some(u => /calendly/.test(u)), false);
  p('3a2 Termin: Platzhalter mit Direkt-Link', await page.evaluate(() => { const a = document.querySelector('#calendly-embed .media-consent__link'); return !!a && /^https:\/\/calendly\.com\//.test(a.href) && !/embed_/.test(a.href) && a.target === '_blank'; }), true);
  // Seit 09.12.2026 heisst der Termintyp "Kostenloses Erstgespraech"; der alte Link liefert 404
  p('3a3 Termin: Calendly-Link ist erstgespreach (Einbettung und Direkt-Link)', await page.evaluate(() => { const b = document.getElementById('calendly-embed'), a = b && b.querySelector('.media-consent__link'); return !!a && b.getAttribute('data-calendly') === 'https://calendly.com/jetzt/erstgespreach' && a.href === 'https://calendly.com/jetzt/erstgespreach'; }), true);
  await page.click('#calendly-embed .media-consent__btn');
  await page.waitForTimeout(500);
  p('3b Termin: "Kalender laden" stimmt zu', await page.evaluate(() => localStorage.getItem('consent_v1')), 'all');
  const ifr = await page.evaluate(() => { const f = document.querySelector('#calendly-embed iframe'); return f ? f.src : ''; });
  p('3c Termin: iframe mit embed_domain und ohne Calendly-Angaben', /embed_domain=/.test(ifr) && /embed_type=Inline/.test(ifr) && /hide_event_type_details=1/.test(ifr) && /hide_gdpr_banner=1/.test(ifr), true);
  p('3c2 Termin: kein widget.js', anfragen.some(u => /widget\.js/.test(u)), false);
  p('3c3 Termin: kein eigener Kasten um den Kalender', await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('calendly-embed')); return cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none' && cs.boxShadow === 'none'; }), true);
  // Buchung nachstellen: Calendly-Nachricht mit echtem Ursprung, fbq beobachten
  const ergebnis = await page.evaluate(async () => {
    const aufrufe = []; window.fbq = function () { aufrufe.push([...arguments]); };
    const box = document.getElementById('calendly-embed');
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://calendly.com', data: { event: 'calendly.page_height', payload: { height: '2px' } } }));
    const nachKlein = box.style.height;
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://calendly.com', data: { event: 'calendly.page_height', payload: { height: '1036px' } } }));
    const nachGross = box.style.height;
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: { event: 'calendly.event_scheduled' } }));
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled' } }));
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://calendly.com', data: { event: 'calendly.event_scheduled' } }));
    return { nachKlein, nachGross, aufrufe: aufrufe.map(a => [a[0], a[1], a[3] && a[3].eventID ? 'id' : 'keine-id', a[2] && ('value' in a[2]) ? 'value!' : 'ok']) };
  });
  p('3d Termin: Hoehe ignoriert 2 px, uebernimmt 1036 px (+8)', ergebnis.nachKlein + '|' + ergebnis.nachGross, '660px|1044px');
  p('3e Termin: Buchung -> genau einmal NOW_LEAD + Lead, gleiche ID, ohne Wert', JSON.stringify(ergebnis.aufrufe), JSON.stringify([['trackCustom', 'NOW_LEAD', 'id', 'ok'], ['track', 'Lead', 'id', 'ok']]));
  for (let i = 0; i < 25 && !/\/danke\/$/.test(page.url()); i++) await page.waitForTimeout(200);   // Weiterleitung nach 300 ms + Laden
  p('3f Termin: danach weiter auf /danke/', new URL(page.url()).pathname, '/danke/');
  p('3g Danke-Seite: kein zweites Lead-Ereignis, noindex', await page.evaluate(() => !/fbq\(/.test([...document.scripts].map(s => s.textContent).join('')) && /noindex/.test(document.querySelector('meta[name=robots]').content)), true);
  await ctx.close();
}

// --- 5. Bewegung reduziert und ohne JavaScript: alles da, nichts gepinnt
for (const [name, opts] of [['reduzierte Bewegung', { reducedMotion: 'reduce' }], ['ohne JavaScript', { javaScriptEnabled: false }]]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  await ctx.route('**/*', r => r.request().url().startsWith(BASIS) ? r.continue() : r.abort());
  const page = await ctx.newPage();
  await page.goto(BASIS + '/', { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const z = await page.evaluate(() => ({
    h1: parseFloat(getComputedStyle(document.querySelector('h1')).opacity),
    gepinnt: document.querySelector('.schritte').classList.contains('schritte--gepinnt') || document.querySelector('.kunde').classList.contains('kunde--szene'),
    dreht: document.querySelector('.spiegel').classList.contains('spiegel--dreht') || document.querySelector('.welten').classList.contains('welten--lebt'),
    innen: [...document.querySelectorAll('.spiegel__flaeche--innen')].filter(f => f.getBoundingClientRect().height > 40 && getComputedStyle(f).opacity === '1').length,
    schritte: [...document.querySelectorAll('.schritt')].filter(a => a.getBoundingClientRect().height > 50 && getComputedStyle(a).visibility !== 'hidden').length,
    texte: [...document.querySelectorAll('.schritt__text p')].every(p => getComputedStyle(p).opacity === '1'),
    kacheln: [...document.querySelectorAll('.kachel, .blase--du, .blase--berater, .kal__termin')].every(e => getComputedStyle(e).opacity === '1'),
    runde2: [...document.querySelectorAll('.darko__bio, .manifest__signatur, .phase__liste li, .stimmen .testi-card, .fuss__leitsatz span, .section__title')].every(e => getComputedStyle(e).opacity === '1')
      && [...document.querySelectorAll('[data-zaehle]')].map(z => z.textContent).join('/') === '10.000/100.000'
      && !document.querySelector('.titel-woerter'),
  }));
  p(`5 ${name}: Headline sichtbar, nichts gepinnt/gedreht, alle 6 Innen-Saetze, 7 Schritte, Zusammenarbeit und Runde 2 lesbar`,
    `${z.h1}|${z.gepinnt}|${z.dreht}|${z.innen}|${z.schritte}|${z.texte}|${z.kacheln}|${z.runde2}`, '1|false|false|6|7|true|true|true');
  await ctx.close();
}

// --- 4. Arbeitsdateien nicht oeffentlich (nur sinnvoll gegen Netlify)
if (!BASIS.includes('127.0.0.1')) {
  for (const f of ['/README.md', '/CLAUDE.md', '/netlify.toml', '/qa/pruefen.mjs', '/werkzeuge/unterseiten.py', '/notizen/Orienteriungsdokument']) {
    const r = await fetch(BASIS + f);
    p('4 gesperrt: ' + f, r.status, 404);
  }
}

await browser.close();
console.log(`\n${n - schlecht}/${n} bestanden`);
process.exit(schlecht ? 1 : 0);
