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
  // ENTWUERFE (Lukas 10.12.2026, nur Vorschau): ?design=1 Terminbuch (hell,
  // Tag und Uhrzeit nebeneinander), 2 Ticket (dunkel, Abschnitt links fuellt
  // sich), 3 Tagesleiste (nur buchbare Tage, Uhrzeiten gleich darunter).
  // Ohne Parameter bleibt alles wie live.
  var DESIGN = (location.search.match(/[?&]design=([123])(&|$)/) || [])[1] || '';
  if (DESIGN) karte.classList.add('buchung--d' + DESIGN);
  var SPRACHE = 'de-DE';
  var ZONE = 'Europe/Vienna';
  try { ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || ZONE; } catch (e) {}

  // ---------- Datum und Zeit in der Zeitzone des Besuchers ----------
  var fmtSchluessel = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
  var fmtUhr = new Intl.DateTimeFormat(SPRACHE, { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
  var fmtTag = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  var fmtMonat = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', month: 'long', year: 'numeric' });
  var fmtKachel = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  var fmtKurz = new Intl.DateTimeFormat(SPRACHE, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'numeric' });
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
    if (DESIGN === '2') abschnitt();
    if (fokus) {
      var h = buehne.querySelector('.buchung__titel');
      if (h) h.focus({ preventScroll: true });
      // Am Handy liegt der Kartenanfang nach dem Wechsel oft ueber dem Bildschirm
      var r = karte.getBoundingClientRect();
      if (r.top < 70) karte.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  // ---------- Ansicht 1: Tag ----------
  function monatsname(a) {
    var t = fmtMonat.format(new Date(Date.UTC(+a[0], +a[1] - 1, 1, 12)));
    if (DESIGN !== '1' && DESIGN !== '2') return esc(t);
    var i = t.lastIndexOf(' ');
    return '<em>' + esc(t.slice(0, i)) + '</em> <span>' + esc(t.slice(i + 1)) + '</span>';
  }
  function ansichtTag(fokus) {
    if (DESIGN === '3') return ansichtLeiste(fokus);
    stand.schritt = 1;
    var m = stand.monat, a = m.split('-');
    var kopf = (DESIGN === '1' ? '<div class="buchung__spalten"><div class="buchung__spalte">' : '')
      + '<h2 class="buchung__titel" tabindex="-1">Wähle deinen <em>Tag</em></h2>'
      + '<div class="buchung__monat">'
      + '<button type="button" class="buchung__pfeil" data-monat="-1" aria-label="Vorheriger Monat"' + (m <= ERSTER_MONAT ? ' disabled' : '') + '>' + PFEIL_L + '</button>'
      + '<span class="buchung__monatsname">' + monatsname(a) + '</span>'
      + '<button type="button" class="buchung__pfeil" data-monat="1" aria-label="Nächster Monat"' + (m >= LETZTER_MONAT ? ' disabled' : '') + '>' + PFEIL_R + '</button>'
      + '</div>'
      + '<div class="buchung__wochentage" aria-hidden="true"><span>Mo.</span><span>Di.</span><span>Mi.</span><span>Do.</span><span>Fr.</span><span>Sa.</span><span>So.</span></div>';
    var skizze = '';
    for (var i = 0; i < 35; i++) skizze += '<i></i>';
    zeige(kopf + '<div class="buchung__tage buchung__tage--laedt" aria-hidden="true">' + skizze + '</div>'
      + (DESIGN === '1' ? '</div><div class="buchung__spalte buchung__spalte--zeiten"></div></div>' : ''), fokus);
    karte.setAttribute('aria-busy', 'true');

    return holeMonat(m).then(function (tage) {
      if (stand.monat !== m) return;                      // inzwischen weitergeblaettert
      karte.removeAttribute('aria-busy');
      var anzahl = new Date(Date.UTC(+a[0], +a[1], 0)).getUTCDate();
      // Terminbuch: ersten freien Tag gleich waehlen, Uhrzeiten stehen daneben
      if (DESIGN === '1' && !(stand.tag && tage[stand.tag])) stand.tag = Object.keys(tage).sort()[0] || null;
      var erster = (new Date(Date.UTC(+a[0], +a[1] - 1, 1)).getUTCDay() + 6) % 7;   // Montag = 0
      var html = '', frei = 0;
      for (var l = 0; l < erster; l++) html += '<span class="buchung__tag ist-leer" aria-hidden="true"></span>';
      for (var t = 1; t <= anzahl; t++) {
        var k = m + '-' + (t < 10 ? '0' : '') + t;
        var heute = k === HEUTE ? ' ist-heute' : '';
        if (tage[k] && tage[k].length) {
          frei++;
          html += '<button type="button" class="buchung__tag ist-frei' + heute + (k === stand.tag ? ' ist-gewaehlt' : '') + '" data-tag="' + k + '"' + (DESIGN === '1' ? ' aria-pressed="' + (k === stand.tag) + '"' : '') + ' aria-label="' + esc(tagText(k)) + ', freie Termine">' + t + '</button>';
        } else {
          html += '<span class="buchung__tag' + heute + '" aria-hidden="true">' + t + '</span>';
        }
      }
      var raster = buehne.querySelector('.buchung__tage');
      raster.outerHTML = '<div class="buchung__tage">' + html + '</div>'
        + (frei ? '' : '<p class="buchung__leer">In diesem Monat ist kein Termin mehr frei.</p>');
      status.textContent = fmtMonat.format(new Date(Date.UTC(+a[0], +a[1] - 1, 1, 12))) + ': ' + (frei ? frei + ' Tage mit freien Terminen' : 'kein Termin frei');
      karte.setAttribute('data-bereit', '');
      if (DESIGN === '1') spalteZeiten(tage);
      if (m < LETZTER_MONAT) holeMonat(monatPlus(m, 1)).then(null, function () {});   // naechsten Monat schon holen
      return frei;
    });
  }

  function zeitenHtml(zeiten) {
    return '<div class="buchung__zeiten">' + zeiten.map(function (iso) {
      return '<button type="button" class="buchung__zeit" data-zeit="' + iso + '">' + esc(uhr(iso)) + '</button>';
    }).join('') + '</div>';
  }
  function zeitenBlock(tage) {
    var z = (stand.tag && tage[stand.tag]) || [];
    return z.length ? '<h3 class="buchung__titel buchung__titel--zeit">Wähle deine <em>Uhrzeit</em></h3>'
      + '<p class="buchung__datum">' + esc(tagText(stand.tag)) + '</p>' + zeitenHtml(z) : '';
  }
  // Entwurf 1: Uhrzeiten-Spalte neben dem Monat
  function spalteZeiten(tage) {
    var s = buehne.querySelector('.buchung__spalte--zeiten');
    if (s) s.innerHTML = zeitenBlock(tage);
  }
  // Entwurf 1 und 3: Tag waehlen, ohne die Ansicht zu wechseln
  function tagWaehlen(knopf) {
    stand.tag = knopf.getAttribute('data-tag');
    buehne.querySelectorAll('[data-tag]').forEach(function (x) {
      x.classList.toggle('ist-gewaehlt', x === knopf);
      x.setAttribute('aria-pressed', String(x === knopf));
    });
    holeMonat(stand.tag.slice(0, 7)).then(function (tage) {
      var ziel = buehne.querySelector(DESIGN === '1' ? '.buchung__spalte--zeiten' : '.buchung__papier');
      if (!ziel) return;
      ziel.innerHTML = zeitenBlock(tage);
      status.textContent = tagText(stand.tag) + ': ' + (tage[stand.tag] || []).length + ' freie Uhrzeiten';
      var r = ziel.getBoundingClientRect();
      if (r.top > innerHeight - 120) ziel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }

  // ---------- Entwurf 3: Leiste der buchbaren Tage ----------
  function kachel(k) {
    var t = teile(fmtKachel, mittag(k));
    return '<button type="button" class="buchung__kachel' + (k === stand.tag ? ' ist-gewaehlt' : '') + '" data-tag="' + k + '" aria-pressed="' + (k === stand.tag) + '" aria-label="' + esc(tagText(k)) + '">'
      + '<span class="buchung__kachel-wt">' + esc(t.weekday) + '</span><span class="buchung__kachel-zahl">' + esc(t.day) + '</span><span class="buchung__kachel-mon">' + esc(t.month) + '</span></button>';
  }
  function ansichtLeiste(fokus) {
    stand.schritt = 1;
    zeige('<div class="buchung__band"><div class="buchung__band-kopf"><span class="buchung__band-logo"><img src="/now-logo.webp" width="240" height="240" alt="" /></span>'
      + '<h2 class="buchung__titel" tabindex="-1">Wähle deinen <em>Tag</em></h2></div>'
      + '<div class="buchung__leiste buchung__leiste--laedt" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div>'
      + '<div class="buchung__papier"></div>', fokus);
    karte.setAttribute('aria-busy', 'true');
    var liste = [];
    function monat(m, erster) {
      return holeMonat(m).then(function (tage) {
        Object.keys(tage).sort().forEach(function (k) { if (liste.indexOf(k) === -1) liste.push(k); });
        if (erster || liste.length) zeichnen();
        if (liste.length < 8 && m < monatPlus(ERSTER_MONAT, 2)) return monat(monatPlus(m, 1), false);
        return liste.length;
      }, function (f) { if (erster) throw f; zeichnen(); return liste.length; });
    }
    function zeichnen() {
      var band = buehne.querySelector('.buchung__band');
      if (!band) return;
      karte.removeAttribute('aria-busy');
      karte.setAttribute('data-bereit', '');
      if (!stand.tag || liste.indexOf(stand.tag) === -1) stand.tag = liste[0] || null;
      var alt = band.querySelector('.buchung__leiste, .buchung__leer');
      alt.outerHTML = liste.length
        ? '<div class="buchung__leiste" role="group" aria-label="Tage mit freien Terminen">' + liste.map(kachel).join('') + '</div>'
        : '<p class="buchung__leer">In den nächsten Wochen ist kein Termin frei.</p>';
      if (stand.tag) holeMonat(stand.tag.slice(0, 7)).then(function (tage) {
        var p = buehne.querySelector('.buchung__papier');
        if (p && !p.querySelector('.buchung__zeit[data-zeit^="' + stand.tag + '"]')) p.innerHTML = zeitenBlock(tage);
      });
    }
    return monat(ERSTER_MONAT, true);
  }

  // ---------- Entwurf 2: Ticket-Abschnitt links ----------
  var abschnittEl = null;
  function abschnitt() {
    if (!abschnittEl) {
      abschnittEl = document.createElement('aside');
      abschnittEl.className = 'buchung__abschnitt';
      karte.insertBefore(abschnittEl, buehne);
      abschnittEl.appendChild(karte.querySelector('.buchung__logo'));
      abschnittEl.insertAdjacentHTML('beforeend', '<p class="buchung__abschnitt-titel"><em>Erstgespräch</em></p><p class="buchung__abschnitt-info">30 Minuten · Kostenlos</p><ol class="buchung__schritte"></ol>');
    }
    var s = stand.schritt || 1;
    var zeilen = [
      ['Tag', s > 1 && stand.tag ? '<span class="lang">' + esc(tagText(stand.tag)) + '</span><span class="kurz">' + esc(fmtKurz.format(mittag(stand.tag))) + '</span>' : ''],
      ['Uhrzeit', s > 2 && stand.zeit ? esc(uhr(stand.zeit)) + ' Uhr' : ''],
      ['Angaben', '']
    ];
    abschnittEl.querySelector('.buchung__schritte').innerHTML = zeilen.map(function (z, i) {
      var n = i + 1;
      return '<li class="buchung__schritt' + (n === s ? ' ist-jetzt' : n < s ? ' ist-fertig' : '') + '"' + (n === s ? ' aria-current="step"' : '') + '>'
        + '<span class="buchung__schritt-name">' + z[0] + '</span><span class="buchung__schritt-wert">' + z[1] + '</span></li>';
    }).join('');
  }

  // ---------- Ansicht 2: Uhrzeit ----------
  function ansichtZeit() {
    stand.schritt = 2;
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
  // Vorwahl: immer Oesterreich voreingestellt (Lukas 10.12.2026). Zu sehen ist
  // nur "+43", die Laendernamen erst in der aufgeklappten Liste.
  var VORWAHLEN = [['+43', 'Österreich'], ['+49', 'Deutschland'], ['+41', 'Schweiz']];
  function vorwahlZeige(v) { return v || 'Andere'; }
  var gemerkt = { name: '', email: '', vorwahl: '+43', telefon: '' };

  function ansichtDaten() {
    stand.schritt = 3;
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
      + '<div class="buchung__tel"><div class="buchung__vorwahl"><select name="vorwahl" aria-label="Ländervorwahl" autocomplete="tel-country-code">'
      + VORWAHLEN.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === w ? ' selected' : '') + '>' + o[1] + ' ' + o[0] + '</option>'; }).join('')
      + '<option value=""' + (w === '' ? ' selected' : '') + '>Anderes Land</option>'
      + '</select><span class="buchung__vorwahl-zeige" aria-hidden="true">' + esc(vorwahlZeige(w)) + '</span></div><input id="b-tel" name="telefon" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required aria-describedby="b-tel-h b-tel-f" value="' + esc(gemerkt.telefon) + '" /></div>'
      + '<p class="buchung__hinweis" id="b-tel-h">Wir rufen dich zum Termin unter dieser Nummer an.</p>'
      + '<p class="buchung__fehler" id="b-tel-f"></p></div>'
      + '<p class="buchung__meldung" role="alert"></p>'
      + '<button type="submit" class="btn btn--gold btn--large buchung__senden">Erstgespräch buchen</button>'
      + '<p class="buchung__recht">Mit dem Buchen gilt unsere <a href="/datenschutz/">Datenschutzerklärung</a>.</p>'
      + '</form>', true);
  }

  function nummer(vorwahl, roh) {
    var n = String(roh || '').replace(/[\s\-/().]/g, '');
    if (/^00/.test(n)) n = '+' + n.slice(2);
    if (n.charAt(0) !== '+' && vorwahl) n = vorwahl + n.replace(/^0+/, '');
    return n;
  }
  // Steht die Nummer mit Vorwahl im Feld (Google/Apple setzen sie so ein, oder
  // eingefuegt, oder +43/0043 getippt): Land links waehlen, rechts nur die
  // Nummer ohne Vorwahl und ohne fuehrende 0. Andere Laender: Nummer bleibt
  // ganz stehen, links "Andere".
  function aufteilen(form) {
    var feld = form.elements.telefon, wahl = form.elements.vorwahl;
    var roh = feld.value.trim();
    var kurz = roh.replace(/[\s\-/().]/g, '');
    if (/^00/.test(kurz)) kurz = '+' + kurz.slice(2);
    if (kurz.charAt(0) === '+' && kurz.length > 4) {
      var treffer = '';
      VORWAHLEN.forEach(function (o) { if (kurz.indexOf(o[0]) === 0) treffer = o[0]; });
      if (treffer) {
        var rest = roh.replace(/^(\+|00)/, ''), ziffern = 0, i = 0;
        while (i < rest.length && ziffern < treffer.length - 1) { if (/\d/.test(rest.charAt(i))) ziffern++; i++; }
        feld.value = lesbar(treffer, rest.slice(i).replace(/^[\s\-/.]*(\(0\)|0+)?[\s\-/.]*/, ''));
      }
      wahl.value = treffer;
    } else if (/^\d+$/.test(roh)) {
      // Chrome setzt bei getrennter Vorwahl nur die Nummer ein (6641234567)
      feld.value = lesbar(wahl.value, roh);
    }
    zeigeVorwahl(form);
  }
  // Handynummer ohne Leerzeichen lesbar machen: 664 1234567, 151 2345678, 79 123 45 67
  function lesbar(vorwahl, n) {
    if (!/^\d+$/.test(n)) return n;
    if (vorwahl === '+43') return n.replace(/^(0?6\d\d)(\d{4,})$/, '$1 $2');
    if (vorwahl === '+49') return n.replace(/^(0?1[5-7]\d)(\d{4,})$/, '$1 $2');
    if (vorwahl === '+41') return n.replace(/^(0?7[5-9])(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
    return n;
  }
  function zeigeVorwahl(form) {
    var z = form.querySelector('.buchung__vorwahl-zeige');
    if (z) z.textContent = vorwahlZeige(form.elements.vorwahl.value);
  }
  function feldFehler(form, name, text) {
    var f = form.elements[name], p = document.getElementById('b-' + (name === 'telefon' ? 'tel' : name) + '-f');
    if (text) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid');
    if (p) p.textContent = text || '';
    return !text;
  }

  function senden(form) {
    var e = form.elements;
    aufteilen(form);
    gemerkt = { name: e.name.value.trim(), email: e.email.value.trim(), vorwahl: e.vorwahl.value, telefon: e.telefon.value.trim() };
    var tel = nummer(gemerkt.vorwahl, gemerkt.telefon);
    var telFehler = /^\+[1-9]\d{6,14}$/.test(tel) ? ''
      : (!gemerkt.vorwahl && gemerkt.telefon && tel.charAt(0) !== '+') ? 'Bitte gib die Nummer mit Ländervorwahl ein, zum Beispiel +44 …'
      : 'Bitte gib deine Telefonnummer ein.';
    var gut = [
      feldFehler(form, 'name', gemerkt.name.replace(/\s+/g, ' ').length >= 2 ? '' : 'Bitte gib deinen Namen ein.'),
      feldFehler(form, 'email', /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(gemerkt.email) ? '' : 'Bitte gib eine gültige E-Mail-Adresse ein.'),
      feldFehler(form, 'telefon', telFehler)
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
    var daten = { start: stand.zeit, name: gemerkt.name, email: gemerkt.email, telefon: tel, zeitzone: ZONE, tracking: tracking };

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
      if (DESIGN === '1' || DESIGN === '3') { tagWaehlen(b); return; }
      stand.tag = b.getAttribute('data-tag');
      ansichtZeit();
    } else if (b.hasAttribute('data-zeit')) {
      stand.zeit = b.getAttribute('data-zeit');
      ansichtDaten();
    } else if (b.hasAttribute('data-zurueck')) {
      if (buehne.querySelector('.buchung__form')) {
        var f = buehne.querySelector('.buchung__form').elements;
        gemerkt = { name: f.name.value, email: f.email.value, vorwahl: f.vorwahl.value, telefon: f.telefon.value };
        if (DESIGN === '1' || DESIGN === '3') { stand.monat = stand.tag.slice(0, 7); ansichtTag(true).then(null, fehlerMonat); }
        else ansichtZeit();
      } else {
        ansichtTag(true).then(null, fehlerMonat);
      }
    } else if (b.hasAttribute('data-neu')) {
      stand.tag = stand.zeit = null;
      ansichtTag(true);
    }
  });
  // Automatisch ausgefuellt, eingefuegt (kein inputType oder Ersetzen/Einfuegen)
  // oder Feld verlassen: Vorwahl erkennen. Beim Tippen nicht, sonst springt es.
  buehne.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.name === 'telefon' && (!ev.inputType || /^insert(ReplacementText|FromPaste|FromDrop)$/.test(ev.inputType))) aufteilen(t.form);
    else if (t.name === 'vorwahl') zeigeVorwahl(t.form);
  });
  buehne.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.name === 'telefon') aufteilen(t.form);
    else if (t.name === 'vorwahl') zeigeVorwahl(t.form);
  });
  buehne.addEventListener('submit', function (ev) {
    ev.preventDefault();
    senden(ev.target);
  });

  function fehlerMonat() {
    var raster = buehne.querySelector('.buchung__tage, .buchung__leiste');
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
    if (frei === 0 && stand.monat === ERSTER_MONAT && DESIGN !== '3') {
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
