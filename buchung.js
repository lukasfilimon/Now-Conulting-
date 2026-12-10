/* ============================================================
   BUCHUNG — eigener Kalender auf /termin/ (Lukas, 10.12.2026)
   Statt der Calendly-Einbettung (rund 3 MB, 4 bis 20 s am Handy) baut
   diese Datei den Kalender selbst: schwarze Buehne, freie Tage in Gold,
   Woche ab Montag, dann Uhrzeiten, dann Name, E-Mail, Telefon.

   - Freie Zeiten: GET /api/termine?monat=JJJJ-MM (Netlify-Funktion, fragt
     Calendly). Gebucht wird ueber POST /api/buchen; Calendly verschickt
     Bestaetigung, Einladung und Erinnerungen wie bisher.
   - Antwortet /api/termine beim ersten Mal nicht (kein Schluessel, Calendly
     gestoert, lokaler Testserver), schaltet die Seite auf die bisherige
     Einbettung zurueck: window.terminRueckfall() aus termin.js.
   - Nach der Buchung: NOW_LEAD + Lead (window.nowLeadMelden aus termin.js,
     nur mit geladenem Pixel), dann /danke/.
   - /termin/?demo zeigt Beispielzeiten und bucht nichts (zum Ansehen in
     der Vorschau, solange Calendly nicht verbunden ist).
   ============================================================ */
(function () {
  'use strict';
  var huelle = document.getElementById('termin-buchen');
  var karte = document.getElementById('buchung');
  if (!huelle || !karte || !window.fetch || !window.Intl) return;   // sonst Rueckfall nach 10 s (termin.js)
  var buehne = karte.querySelector('.buchung__buehne');

  var DEMO = /[?&]demo(=|&|$)/.test(location.search);
  var SPRACHE = 'de-DE';
  var ZONE = 'Europe/Vienna';
  try { ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || ZONE; } catch (e) {}

  // ---------- Datum und Zeit in der Zeitzone des Besuchers ----------
  var fmtSchluessel = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
  var fmtUhr = new Intl.DateTimeFormat(SPRACHE, { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
  var fmtTag = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  var fmtMonat = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', month: 'long', year: 'numeric' });
  function teile(fmt, d) {
    var o = {};
    fmt.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function schluessel(d) { var t = teile(fmtSchluessel, d); return t.year + '-' + t.month + '-' + t.day; }
  function mittag(k) { var a = k.split('-'); return new Date(Date.UTC(+a[0], +a[1] - 1, +a[2], 12)); }
  function tagText(k) { return fmtTag.format(mittag(k)); }
  function uhr(iso) { return fmtUhr.format(new Date(iso)); }
  function monatPlus(m, n) { var a = m.split('-'); var d = new Date(Date.UTC(+a[0], +a[1] - 1 + n, 1)); return d.toISOString().slice(0, 7); }
  var zonenName = ZONE;
  try {
    zonenName = teile(new Intl.DateTimeFormat(SPRACHE, { timeZone: ZONE, timeZoneName: 'long' }), new Date()).timeZoneName || ZONE;
  } catch (e) {}

  var HEUTE = schluessel(new Date());
  var ERSTER_MONAT = HEUTE.slice(0, 7);
  var LETZTER_MONAT = monatPlus(ERSTER_MONAT, 5);
  var stand = { monat: ERSTER_MONAT, tag: null, zeit: null };
  var monate = {};                                        // 'JJJJ-MM' -> Promise({ 'JJJJ-MM-TT': [iso, ...] })

  // ---------- Daten ----------
  function abrufen(url) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var uhrwerk = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json' } })
      .then(function (r) { clearTimeout(uhrwerk); if (!r.ok) throw new Error('Status ' + r.status); return r.json(); });
  }
  function gruppieren(zeiten) {
    var tage = {}, grenze = Date.now() + 60 * 1000;
    (zeiten || []).forEach(function (iso) {
      var d = new Date(iso);
      if (isNaN(d) || d.getTime() < grenze) return;
      var k = schluessel(d);
      (tage[k] = tage[k] || []).push(d.toISOString());
    });
    Object.keys(tage).forEach(function (k) { tage[k].sort(); });
    return tage;
  }
  function holeMonat(m) {
    if (!monate[m]) {
      var p = DEMO ? Promise.resolve(demoZeiten(m))
                   : abrufen('/api/termine?monat=' + m).then(function (d) { return d.zeiten; });
      monate[m] = p.then(gruppieren);
      monate[m].catch(function () { delete monate[m]; });
    }
    return monate[m];
  }
  // Beispielzeiten fuer ?demo: Mo bis Fr, 9 bis 17 Uhr, nicht jede frei
  function demoZeiten(m) {
    var a = m.split('-'), zeiten = [];
    var tage = new Date(+a[0], +a[1], 0).getDate();
    for (var t = 1; t <= tage; t++) {
      for (var h = 9; h < 18; h++) {
        for (var mi = 0; mi < 60; mi += 30) {
          var d = new Date(+a[0], +a[1] - 1, t, h, mi);
          var wt = d.getDay();
          if (wt === 0 || wt === 6) continue;
          if ((t * 7 + h * 3 + mi) % 5 < 2 || t % 6 === 0) continue;
          zeiten.push(d.toISOString());
        }
      }
    }
    return zeiten;
  }

  // ---------- Bausteine ----------
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var PFEIL_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  var PFEIL_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  var ZURUECK = '<button type="button" class="buchung__zurueck" data-zurueck>' + PFEIL_L + 'Zurück</button>';
  var status = document.createElement('p');
  status.className = 'nur-vorlesen';
  status.setAttribute('aria-live', 'polite');

  function zeige(html, fokus) {
    buehne.innerHTML = '<div class="buchung__ansicht">' + html + '</div>';
    if (fokus) {
      var h = buehne.querySelector('.buchung__titel');
      if (h) h.focus({ preventScroll: true });
      // Am Handy liegt der Kartenanfang nach dem Wechsel oft ueber dem Bildschirm
      var r = karte.getBoundingClientRect();
      if (r.top < 70) karte.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  // ---------- Ansicht 1: Tag ----------
  function ansichtTag(fokus) {
    var m = stand.monat, a = m.split('-');
    var kopf = '<h2 class="buchung__titel" tabindex="-1">Wähle deinen <em>Tag</em></h2>'
      + '<div class="buchung__monat">'
      + '<button type="button" class="buchung__pfeil" data-monat="-1" aria-label="Vorheriger Monat"' + (m <= ERSTER_MONAT ? ' disabled' : '') + '>' + PFEIL_L + '</button>'
      + '<span class="buchung__monatsname">' + esc(fmtMonat.format(new Date(Date.UTC(+a[0], +a[1] - 1, 1, 12)))) + '</span>'
      + '<button type="button" class="buchung__pfeil" data-monat="1" aria-label="Nächster Monat"' + (m >= LETZTER_MONAT ? ' disabled' : '') + '>' + PFEIL_R + '</button>'
      + '</div>'
      + '<div class="buchung__wochentage" aria-hidden="true"><span>Mo.</span><span>Di.</span><span>Mi.</span><span>Do.</span><span>Fr.</span><span>Sa.</span><span>So.</span></div>';
    var skizze = '';
    for (var i = 0; i < 35; i++) skizze += '<i></i>';
    zeige(kopf + '<div class="buchung__tage buchung__tage--laedt" aria-hidden="true">' + skizze + '</div>', fokus);
    karte.setAttribute('aria-busy', 'true');

    return holeMonat(m).then(function (tage) {
      if (stand.monat !== m) return;                      // inzwischen weitergeblaettert
      karte.removeAttribute('aria-busy');
      var anzahl = new Date(Date.UTC(+a[0], +a[1], 0)).getUTCDate();
      var erster = (new Date(Date.UTC(+a[0], +a[1] - 1, 1)).getUTCDay() + 6) % 7;   // Montag = 0
      var html = '', frei = 0;
      for (var l = 0; l < erster; l++) html += '<span class="buchung__tag ist-leer" aria-hidden="true"></span>';
      for (var t = 1; t <= anzahl; t++) {
        var k = m + '-' + (t < 10 ? '0' : '') + t;
        var heute = k === HEUTE ? ' ist-heute' : '';
        if (tage[k] && tage[k].length) {
          frei++;
          html += '<button type="button" class="buchung__tag ist-frei' + heute + (k === stand.tag ? ' ist-gewaehlt' : '') + '" data-tag="' + k + '" aria-label="' + esc(tagText(k)) + ', freie Termine">' + t + '</button>';
        } else {
          html += '<span class="buchung__tag' + heute + '" aria-hidden="true">' + t + '</span>';
        }
      }
      var raster = buehne.querySelector('.buchung__tage');
      raster.outerHTML = '<div class="buchung__tage">' + html + '</div>'
        + (frei ? '' : '<p class="buchung__leer">In diesem Monat ist kein Termin mehr frei.</p>');
      status.textContent = fmtMonat.format(new Date(Date.UTC(+a[0], +a[1] - 1, 1, 12))) + ': ' + (frei ? frei + ' Tage mit freien Terminen' : 'kein Termin frei');
      karte.setAttribute('data-bereit', '');
      if (m < LETZTER_MONAT) holeMonat(monatPlus(m, 1)).then(null, function () {});   // naechsten Monat schon holen
      return frei;
    });
  }

  // ---------- Ansicht 2: Uhrzeit ----------
  function ansichtZeit() {
    holeMonat(stand.tag.slice(0, 7)).then(function (tage) {
      var zeiten = tage[stand.tag] || [];
      if (!zeiten.length) { stand.tag = null; ansichtTag(true); return; }
      zeige(ZURUECK
        + '<h2 class="buchung__titel" tabindex="-1">Wähle deine <em>Uhrzeit</em></h2>'
        + '<p class="buchung__datum">' + esc(tagText(stand.tag)) + '</p>'
        + '<div class="buchung__zeiten">' + zeiten.map(function (iso) {
          return '<button type="button" class="buchung__zeit" data-zeit="' + iso + '">' + esc(uhr(iso)) + '</button>';
        }).join('') + '</div>', true);
    });
  }

  // ---------- Ansicht 3: Angaben ----------
  function vorwahlStandard() {
    var l = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).join(',');
    if (/-CH\b/i.test(l)) return '+41';
    if (/-DE\b/i.test(l)) return '+49';
    return '+43';
  }
  var gemerkt = { name: '', email: '', vorwahl: vorwahlStandard(), telefon: '' };

  function ansichtDaten() {
    var w = gemerkt.vorwahl;
    zeige(ZURUECK
      + '<h2 class="buchung__titel" tabindex="-1">Deine <em>Angaben</em></h2>'
      + '<p class="buchung__wahl">' + esc(tagText(stand.tag)) + ' · ' + esc(uhr(stand.zeit)) + ' Uhr</p>'
      + '<form class="buchung__form" novalidate>'
      + '<div class="buchung__feld"><label for="b-name">Vor- und Nachname</label>'
      + '<input id="b-name" name="name" autocomplete="name" maxlength="120" required aria-describedby="b-name-f" value="' + esc(gemerkt.name) + '" />'
      + '<p class="buchung__fehler" id="b-name-f"></p></div>'
      + '<div class="buchung__feld"><label for="b-email">E-Mail</label>'
      + '<input id="b-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="200" required aria-describedby="b-email-f" value="' + esc(gemerkt.email) + '" />'
      + '<p class="buchung__fehler" id="b-email-f"></p></div>'
      + '<div class="buchung__feld"><label for="b-tel">Telefonnummer</label>'
      + '<div class="buchung__tel"><select name="vorwahl" aria-label="Ländervorwahl">'
      + ['+43|AT +43', '+49|DE +49', '+41|CH +41'].map(function (o) { var v = o.split('|'); return '<option value="' + v[0] + '"' + (v[0] === w ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('')
      + '</select><input id="b-tel" name="telefon" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required aria-describedby="b-tel-h b-tel-f" value="' + esc(gemerkt.telefon) + '" /></div>'
      + '<p class="buchung__hinweis" id="b-tel-h">Wir rufen dich zum Termin unter dieser Nummer an.</p>'
      + '<p class="buchung__fehler" id="b-tel-f"></p></div>'
      + '<div class="buchung__honig" aria-hidden="true"><label for="b-firma">Firma</label><input id="b-firma" name="firma" tabindex="-1" autocomplete="off" /></div>'
      + '<p class="buchung__meldung" role="alert"></p>'
      + '<button type="submit" class="btn btn--gold btn--large buchung__senden">Erstgespräch buchen</button>'
      + '<p class="buchung__recht">Mit dem Buchen gilt unsere <a href="/datenschutz/">Datenschutzerklärung</a>.</p>'
      + '</form>', true);
  }

  function nummer(vorwahl, roh) {
    var n = String(roh || '').replace(/[\s\-/().]/g, '');
    if (/^00/.test(n)) n = '+' + n.slice(2);
    if (n.charAt(0) !== '+') n = vorwahl + n.replace(/^0+/, '');
    return n;
  }
  function feldFehler(form, name, text) {
    var f = form.elements[name], p = document.getElementById('b-' + (name === 'telefon' ? 'tel' : name) + '-f');
    if (text) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid');
    if (p) p.textContent = text || '';
    return !text;
  }

  function senden(form) {
    var e = form.elements;
    gemerkt = { name: e.name.value.trim(), email: e.email.value.trim(), vorwahl: e.vorwahl.value, telefon: e.telefon.value.trim() };
    var tel = nummer(gemerkt.vorwahl, gemerkt.telefon);
    var gut = [
      feldFehler(form, 'name', gemerkt.name.replace(/\s+/g, ' ').length >= 2 ? '' : 'Bitte gib deinen Namen ein.'),
      feldFehler(form, 'email', /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(gemerkt.email) ? '' : 'Bitte gib eine gültige E-Mail-Adresse ein.'),
      feldFehler(form, 'telefon', /^\+[1-9]\d{6,14}$/.test(tel) ? '' : 'Bitte gib deine Telefonnummer ein.')
    ];
    if (gut.indexOf(false) !== -1) {
      var erster = form.querySelector('[aria-invalid="true"]');
      if (erster) erster.focus();
      return;
    }
    var knopf = form.querySelector('.buchung__senden'), meldung = form.querySelector('.buchung__meldung');
    knopf.disabled = true;
    knopf.setAttribute('aria-busy', 'true');
    meldung.textContent = '';
    var tracking = {};
    location.search.replace(/[?&](utm_(?:source|medium|campaign|content|term))=([^&]*)/g, function (_, k, v) {
      try { tracking[k] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (x) {}
    });
    var daten = { start: stand.zeit, name: gemerkt.name, email: gemerkt.email, telefon: tel, zeitzone: ZONE, firma: e.firma.value, tracking: tracking };

    var anfrage = DEMO
      ? new Promise(function (ok) { setTimeout(function () { ok({ ok: true, demo: true }); }, 900); })
      : fetch('/api/buchen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten) })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d.status = r.status; return d; }); });

    anfrage.then(function (d) {
      if (d.ok && d.demo) { ansichtDemoFertig(); return; }
      if (d.ok) {
        if (typeof window.nowLeadMelden === 'function') window.nowLeadMelden();
        setTimeout(function () { window.location.href = '/danke/'; }, 300);   // erst melden, dann weiter
        return;
      }
      knopf.disabled = false;
      knopf.removeAttribute('aria-busy');
      if (d.fehler === 'vergeben') {
        delete monate[stand.tag.slice(0, 7)];                // frische Zeiten holen
        meldung.textContent = 'Diese Uhrzeit wurde gerade vergeben. Bitte wähle eine andere.';
      } else {
        meldung.innerHTML = 'Das hat leider nicht geklappt. Versuch es bitte noch einmal oder schreib uns an <a href="mailto:office@now-academy.at?subject=Erstgespr%C3%A4ch">office@now-academy.at</a>.';
      }
    }, function () {
      knopf.disabled = false;
      knopf.removeAttribute('aria-busy');
      meldung.innerHTML = 'Das hat leider nicht geklappt. Versuch es bitte noch einmal oder schreib uns an <a href="mailto:office@now-academy.at?subject=Erstgespr%C3%A4ch">office@now-academy.at</a>.';
    });
  }

  function ansichtDemoFertig() {
    zeige('<h2 class="buchung__titel" tabindex="-1">Vorschau: <em>gebucht</em></h2>'
      + '<p class="buchung__datum">' + esc(tagText(stand.tag)) + ' · ' + esc(uhr(stand.zeit)) + ' Uhr</p>'
      + '<p class="buchung__demo-text">Hier wäre der Termin jetzt in Calendly eingetragen und es ginge weiter zur Danke-Seite. In der Vorschau wird nichts gebucht.</p>'
      + '<button type="button" class="buchung__zurueck buchung__zurueck--mitte" data-neu>Noch einmal ansehen</button>', true);
  }

  // ---------- Bedienung ----------
  buehne.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (b.hasAttribute('data-monat')) {
      stand.monat = monatPlus(stand.monat, +b.getAttribute('data-monat'));
      ansichtTag(false).then(null, fehlerMonat);
      var neu = buehne.querySelector('[data-monat="' + b.getAttribute('data-monat') + '"]');
      if (neu && !neu.disabled) neu.focus();
    } else if (b.hasAttribute('data-tag')) {
      stand.tag = b.getAttribute('data-tag');
      ansichtZeit();
    } else if (b.hasAttribute('data-zeit')) {
      stand.zeit = b.getAttribute('data-zeit');
      ansichtDaten();
    } else if (b.hasAttribute('data-zurueck')) {
      if (buehne.querySelector('.buchung__form')) {
        var f = buehne.querySelector('.buchung__form').elements;
        gemerkt = { name: f.name.value, email: f.email.value, vorwahl: f.vorwahl.value, telefon: f.telefon.value };
        ansichtZeit();
      } else {
        ansichtTag(true).then(null, fehlerMonat);
      }
    } else if (b.hasAttribute('data-neu')) {
      stand.tag = stand.zeit = null;
      ansichtTag(true);
    }
  });
  buehne.addEventListener('submit', function (ev) {
    ev.preventDefault();
    senden(ev.target);
  });

  function fehlerMonat() {
    var raster = buehne.querySelector('.buchung__tage');
    karte.removeAttribute('aria-busy');
    // Direkt-Link aus der Einbettung darunter: eine Stelle fuer die Calendly-Adresse
    var box = document.getElementById('calendly-embed');
    var direkt = (box && box.getAttribute('data-calendly')) || 'https://calendly.com/jetzt/erstgespreach';
    if (raster) raster.outerHTML = '<p class="buchung__leer">Die Termine konnten gerade nicht geladen werden. <a href="' + esc(direkt) + '" target="_blank" rel="noopener">Oder direkt bei Calendly buchen →</a></p>';
  }

  // ---------- Start ----------
  karte.appendChild(status);
  if (DEMO) {
    var schild = document.createElement('p');
    schild.className = 'buchung__schild';
    schild.textContent = 'Vorschau mit Beispielzeiten. Es wird nichts gebucht.';
    karte.insertBefore(schild, karte.firstChild);
  }
  var zone = document.createElement('p');
  zone.className = 'buchung__zone';
  zone.textContent = 'Zeiten in deiner Zeitzone: ' + zonenName;
  karte.appendChild(zone);

  ansichtTag(false).then(function (frei) {
    // Im laufenden Monat nichts mehr frei: gleich den naechsten zeigen
    if (frei === 0 && stand.monat === ERSTER_MONAT) {
      holeMonat(monatPlus(ERSTER_MONAT, 1)).then(function (tage) {
        if (Object.keys(tage).length && stand.monat === ERSTER_MONAT && !stand.tag) {
          stand.monat = monatPlus(ERSTER_MONAT, 1);
          ansichtTag(false).then(null, fehlerMonat);
        }
      }, function () {});
    }
  }, function () {
    // Schnittstelle antwortet nicht: bisherige Calendly-Einbettung
    if (typeof window.terminRueckfall === 'function') window.terminRueckfall();
    else huelle.classList.add('ist-rueckfall');
  });
})();
