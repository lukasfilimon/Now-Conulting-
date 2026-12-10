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
  var geladen = {};                                       // 'JJJJ-MM' -> schon angekommene Tage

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
      monate[m].then(function (t) { geladen[m] = t; }, function () { delete monate[m]; });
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

  // Weicher Wechsel zwischen den Ansichten (Lukas 10.12.2026: "alles soll
  // smooth sein"): die alte Ansicht gleitet zur Seite und blendet aus, die
  // neue kommt aus der Gegenrichtung, die Kartenhoehe gleitet mit. Vorwaerts
  // (Tag -> Uhrzeit -> Angaben) nach links, Zurueck nach rechts. Ohne
  // Richtung (erstes Zeichnen) und bei reduzierter Bewegung: sofort.
  var RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
  var ansicht = buehne.querySelector('.buchung__ansicht');   // erst die Skizze aus dem HTML
  var wechselUhr = 0;
  function zeige(html, fokus, richtung) {
    var neu = document.createElement('div');
    neu.className = 'buchung__ansicht';
    neu.innerHTML = html;
    var alt = ansicht;
    clearTimeout(wechselUhr);
    Array.prototype.forEach.call(buehne.querySelectorAll('.buchung__ansicht.ist-weg'), function (x) { x.remove(); });
    if (!richtung || !alt || RUHIG.matches || !buehne.offsetParent) {
      buehne.textContent = '';
      buehne.appendChild(neu);
      buehne.classList.remove('ist-im-wechsel');
      buehne.style.height = '';
    } else {
      buehne.classList.remove('ist-im-wechsel');
      buehne.style.height = buehne.getBoundingClientRect().height + 'px';
      alt.classList.remove('ist-neu');
      alt.classList.add('ist-weg');
      alt.setAttribute('inert', '');
      alt.setAttribute('aria-hidden', 'true');
      alt.style.setProperty('--weg', (richtung > 0 ? -1 : 1) * 22 + 'px');
      neu.classList.add('ist-neu');
      neu.style.setProperty('--her', (richtung > 0 ? 1 : -1) * 26 + 'px');
      buehne.insertBefore(neu, alt);
      buehne.classList.add('ist-im-wechsel');
      buehne.style.height = neu.offsetHeight + 'px';         // liest das Layout: Start- und Zielhoehe stehen fest
      wechselUhr = setTimeout(function () {
        alt.remove();
        buehne.classList.remove('ist-im-wechsel');
        buehne.style.height = '';
        neu.classList.remove('ist-neu');
      }, 600);
    }
    ansicht = neu;
    if (fokus) {
      var h = neu.querySelector('.buchung__titel');
      if (h) h.focus({ preventScroll: true });
      // Am Handy liegt der Kartenanfang nach dem Wechsel oft ueber dem Bildschirm
      var r = karte.getBoundingClientRect();
      if (r.top < 70) karte.scrollIntoView({ block: 'start', behavior: RUHIG.matches ? 'auto' : 'smooth' });
    }
  }
  // Erst zeigen, dass der Klick ankam (Knopf wird gold), dann wechseln
  var besetzt = false;
  function nachKurzem(knopf, weiter) {
    if (besetzt) return;
    besetzt = true;
    if (knopf) knopf.classList.add('ist-gewaehlt');
    setTimeout(function () { besetzt = false; weiter(); }, RUHIG.matches ? 0 : 120);
  }

  // ---------- Ansicht 1: Tag ----------
  function monatsText(m) { var a = m.split('-'); return fmtMonat.format(new Date(Date.UTC(+a[0], +a[1] - 1, 1, 12))); }
  var SKIZZE = '<div class="buchung__tage buchung__tage--laedt" aria-hidden="true">' + new Array(36).join('<i></i>') + '</div>';
  function ansichtTag(fokus, richtung) {
    var m = stand.monat;
    var kopf = '<h2 class="buchung__titel" tabindex="-1">Wähle deinen <em>Tag</em></h2>'
      + '<div class="buchung__monat">'
      + '<button type="button" class="buchung__pfeil" data-monat="-1" aria-label="Vorheriger Monat"' + (m <= ERSTER_MONAT ? ' disabled' : '') + '>' + PFEIL_L + '</button>'
      + '<span class="buchung__monatsname' + (richtung ? '' : ' ist-frisch') + '">' + esc(monatsText(m)) + '</span>'
      + '<button type="button" class="buchung__pfeil" data-monat="1" aria-label="Nächster Monat"' + (m >= LETZTER_MONAT ? ' disabled' : '') + '>' + PFEIL_R + '</button>'
      + '</div>'
      + '<div class="buchung__wochentage" aria-hidden="true"><span>Mo.</span><span>Di.</span><span>Mi.</span><span>Do.</span><span>Fr.</span><span>Sa.</span><span>So.</span></div>';
    // Monat schon da (zurueck aus den Uhrzeiten): gleich fertig zeichnen, sonst Skizze
    zeige(kopf + (geladen[m] ? raster(m, geladen[m]).html : SKIZZE), fokus, richtung);
    return rasterFuellen(m, 0);
  }
  // Nur Monatsname, Pfeile und Raster wechseln; Titel und Wochentage bleiben stehen
  function monatWechseln(schritt) {
    var m = monatPlus(stand.monat, schritt);
    if (m < ERSTER_MONAT || m > LETZTER_MONAT) return;
    stand.monat = m;
    var name = ansicht.querySelector('.buchung__monatsname');
    if (!name) { ansichtTag(false).then(null, fehlerMonat); return; }
    name.textContent = monatsText(m);
    name.classList.remove('ist-frisch');
    void name.offsetWidth;                                  // Einblenden neu starten
    name.classList.add('ist-frisch');
    ansicht.querySelector('[data-monat="-1"]').disabled = m <= ERSTER_MONAT;
    ansicht.querySelector('[data-monat="1"]').disabled = m >= LETZTER_MONAT;
    rasterFuellen(m, schritt).then(null, fehlerMonat);
  }
  // Raster tauschen: altes gleitet weg, neues kommt aus der Blaetterrichtung.
  // Reihenfolge wichtig: erst Lage messen und das neue einsetzen, dann das alte
  // herausnehmen. Andersherum ist die Seite einen Augenblick kuerzer und der
  // Browser springt am Seitenende nach oben (gesehen am Handy, 10.12.2026).
  function rasterTauschen(html, richtung) {
    Array.prototype.forEach.call(ansicht.querySelectorAll('.buchung__tage.ist-weg, .buchung__leer.ist-weg'), function (x) { x.remove(); });
    var alt = ansicht.querySelector('.buchung__tage');
    var leer = ansicht.querySelector('.buchung__leer');
    var huelleR = document.createElement('div');
    huelleR.innerHTML = html;
    var neu = huelleR.firstChild;
    var gleiten = alt && richtung && !RUHIG.matches;
    var weg = gleiten ? [alt, leer].filter(Boolean).map(function (x) { return [x, x.offsetTop]; }) : [];
    if (alt) alt.parentNode.insertBefore(neu, alt); else ansicht.appendChild(neu);
    while (huelleR.firstChild) {
      var dazu = huelleR.lastChild;
      if (gleiten && dazu.nodeType === 1) dazu.classList.add('ist-frisch');
      neu.parentNode.insertBefore(dazu, neu.nextSibling);
    }
    if (gleiten) {
      neu.classList.add('ist-gleitet');
      neu.style.setProperty('--her', (richtung > 0 ? 1 : -1) * 26 + 'px');
      weg.forEach(function (x) {
        x[0].classList.add('ist-weg');
        x[0].style.top = x[1] + 'px';
        x[0].style.setProperty('--weg', (richtung > 0 ? -1 : 1) * 22 + 'px');
        setTimeout(function () { x[0].remove(); }, 400);
      });
    } else {
      if (alt && !RUHIG.matches) neu.classList.add('ist-frisch');
      if (alt) alt.remove();
      if (leer) leer.remove();
    }
  }
  function rasterFuellen(m, richtung) {
    var sofort = geladen[m];
    if (!sofort) {
      karte.setAttribute('aria-busy', 'true');
      if (richtung) rasterTauschen(SKIZZE, richtung);
    }
    return holeMonat(m).then(function (tage) {
      if (stand.monat !== m) return;                      // inzwischen weitergeblaettert
      karte.removeAttribute('aria-busy');
      var r = raster(m, tage);
      // Schon gezeichnet (Monat war geladen und ohne Blaettern): nichts tauschen
      if (!(sofort && !richtung)) rasterTauschen(r.html, sofort ? richtung : 0);
      status.textContent = monatsText(m) + ': ' + (r.frei ? r.frei + ' Tage mit freien Terminen' : 'kein Termin frei');
      karte.setAttribute('data-bereit', '');
      if (m < LETZTER_MONAT) holeMonat(monatPlus(m, 1)).then(null, function () {});   // naechsten Monat schon holen
      return r.frei;
    });
  }
  function raster(m, tage) {
    var a = m.split('-');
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
    return { frei: frei, html: '<div class="buchung__tage">' + html + '</div>'
      + (frei ? '' : '<p class="buchung__leer">In diesem Monat ist kein Termin mehr frei.</p>') };
  }

  // ---------- Ansicht 2: Uhrzeit ----------
  function ansichtZeit(richtung) {
    holeMonat(stand.tag.slice(0, 7)).then(function (tage) {
      var zeiten = tage[stand.tag] || [];
      if (!zeiten.length) { stand.tag = null; ansichtTag(true, -1); return; }
      zeige(ZURUECK
        + '<h2 class="buchung__titel" tabindex="-1">Wähle deine <em>Uhrzeit</em></h2>'
        + '<p class="buchung__datum">' + esc(tagText(stand.tag)) + '</p>'
        + '<div class="buchung__zeiten">' + zeiten.map(function (iso) {
          return '<button type="button" class="buchung__zeit" data-zeit="' + iso + '">' + esc(uhr(iso)) + '</button>';
        }).join('') + '</div>', true, richtung || 1);
    });
  }

  // ---------- Ansicht 3: Angaben ----------
  // Vorwahl: immer Oesterreich voreingestellt (Lukas 10.12.2026). Zu sehen ist
  // nur "+43", die Laendernamen erst in der aufgeklappten Liste.
  // Die Liste hat ALLE Laender (Region + Vorwahl, aus libphonenumber 9.0.45).
  // Grund: iPhone und Chrome stellen beim automatischen Ausfuellen die Vorwahl
  // links ein und setzen rechts nur die Nummer ohne Vorwahl ein. Fehlte das
  // Land in der Liste, blieb +43 stehen und die Nummer waere falsch gebucht
  // worden (Lukas, 10.12.2026, Dubai-Nummer am iPhone). Oesterreich,
  // Deutschland, Schweiz stehen oben.
  var LAENDER = 'AC247 AD376 AE971 AF93 AG1 AI1 AL355 AM374 AO244 AR54 AS1 AT43 AU61 AW297 AX358 AZ994 BA387 BB1 BD880 BE32 BF226 BG359 BH973 BI257 BJ229 BL590 BM1 BN673 BO591 BQ599 BR55 BS1 BT975 BW267 BY375 BZ501 CA1 CC61 CD243 CF236 CG242 CH41 CI225 CK682 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CW599 CX61 CY357 CZ420 DE49 DJ253 DK45 DM1 DO1 DZ213 EC593 EE372 EG20 EH212 ER291 ES34 ET251 FI358 FJ679 FK500 FM691 FO298 FR33 GA241 GB44 GD1 GE995 GF594 GG44 GH233 GI350 GL299 GM220 GN224 GP590 GQ240 GR30 GT502 GU1 GW245 GY592 HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IM44 IN91 IO246 IQ964 IR98 IS354 IT39 JE44 JM1 JO962 JP81 KE254 KG996 KH855 KI686 KM269 KN1 KP850 KR82 KW965 KY1 KZ7 LA856 LB961 LC1 LI423 LK94 LR231 LS266 LT370 LU352 LV371 LY218 MA212 MC377 MD373 ME382 MF590 MG261 MH692 MK389 ML223 MM95 MN976 MO853 MP1 MQ596 MR222 MS1 MT356 MU230 MV960 MW265 MX52 MY60 MZ258 NA264 NC687 NE227 NF672 NG234 NI505 NL31 NO47 NP977 NR674 NU683 NZ64 OM968 PA507 PE51 PF689 PG675 PH63 PK92 PL48 PM508 PR1 PS970 PT351 PW680 PY595 QA974 RE262 RO40 RS381 RU7 RW250 SA966 SB677 SC248 SD249 SE46 SG65 SH290 SI386 SJ47 SK421 SL232 SM378 SN221 SO252 SR597 SS211 ST239 SV503 SX1 SY963 SZ268 TA290 TC1 TD235 TG228 TH66 TJ992 TK690 TL670 TM993 TN216 TO676 TR90 TT1 TV688 TW886 TZ255 UA380 UG256 US1 UY598 UZ998 VA39 VC1 VE58 VG1 VI1 VN84 VU678 WF681 WS685 XK383 YE967 YT262 ZA27 ZM260 ZW263';
  var HAUPTLAND = { 1: 'US', 7: 'RU', 39: 'IT', 44: 'GB', 47: 'NO', 61: 'AU', 212: 'MA', 262: 'RE', 290: 'SH', 358: 'FI', 590: 'GP', 599: 'CW' };
  var OBEN = { AT: 'Österreich', DE: 'Deutschland', CH: 'Schweiz' };
  var NULL_BLEIBT = { '+39': 1, '+378': 1, '+379': 1 };      // Italien: die 0 gehoert zur Nummer
  var liste = null;
  function vorwahlListe() {
    if (liste) return liste;
    var namen = null;
    try { namen = new Intl.DisplayNames(['de'], { type: 'region' }); } catch (x) {}
    var alle = LAENDER.split(' ').map(function (x) {
      var r = x.slice(0, 2), name = OBEN[r];
      if (!name) { try { name = namen && namen.of(r); } catch (x) {} }
      return { land: r, code: '+' + x.slice(2), name: name || r };
    });
    var codes = {};
    alle.forEach(function (o) { codes[o.code] = 1; });
    liste = {
      oben: ['AT', 'DE', 'CH'].map(function (r) { return alle.filter(function (o) { return o.land === r; })[0]; }),
      rest: alle.filter(function (o) { return !OBEN[o.land]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'de'); }),
      codes: codes
    };
    return liste;
  }
  // Land zu einer Vorwahl; bei geteilten Vorwahlen (+1, +44, +7 ...) das Hauptland
  function landZu(code) {
    if (!code || !vorwahlListe().codes[code]) return '';
    if (HAUPTLAND[code.slice(1)]) return HAUPTLAND[code.slice(1)];
    var o = liste.oben.concat(liste.rest).filter(function (x) { return x.code === code; })[0];
    return o ? o.land : '';
  }
  function landVon(wahl) { var o = wahl.options[wahl.selectedIndex]; return (o && o.getAttribute('data-land')) || ''; }
  function waehleVorwahl(wahl, code) {
    var land = landZu(code), o = land && wahl.querySelector('option[data-land="' + land + '"]');
    if (o) o.selected = true; else wahl.value = '';
  }
  function vorwahlZeige(v) { return v || 'Andere'; }
  var gemerkt = { name: '', email: '', vorwahl: '+43', land: 'AT', telefon: '' };

  function ansichtDaten() {
    var w = gemerkt.vorwahl, land = gemerkt.land, l = vorwahlListe();
    function option(o) { return '<option value="' + o.code + '" data-land="' + o.land + '"' + (o.land === land ? ' selected' : '') + '>' + esc(o.name) + ' ' + o.code + '</option>'; }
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
      + l.oben.map(option).join('') + '<option disabled>──────────</option>' + l.rest.map(option).join('')
      + '<option value=""' + (land === '' ? ' selected' : '') + '>Anderes Land</option>'
      + '</select><span class="buchung__vorwahl-zeige" aria-hidden="true">' + esc(vorwahlZeige(w)) + '</span></div><input id="b-tel" name="telefon" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required aria-describedby="b-tel-h b-tel-f" value="' + esc(gemerkt.telefon) + '" /></div>'
      + '<p class="buchung__hinweis" id="b-tel-h">Wir rufen dich zum Termin unter dieser Nummer an.</p>'
      + '<p class="buchung__fehler" id="b-tel-f"></p></div>'
      + '<p class="buchung__meldung" role="alert"></p>'
      + '<button type="submit" class="btn btn--gold btn--large buchung__senden">Erstgespräch buchen</button>'
      + '<p class="buchung__recht">Mit dem Buchen gilt unsere <a href="/datenschutz/">Datenschutzerklärung</a>.</p>'
      + '</form>', true, 1);
  }

  function nummer(vorwahl, roh) {
    var n = String(roh || '').replace(/[\s\-/().]/g, '');
    if (/^00/.test(n)) n = '+' + n.slice(2);
    if (n.charAt(0) !== '+' && vorwahl) n = vorwahl + (NULL_BLEIBT[vorwahl] ? n : n.replace(/^0+/, ''));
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
      // Vorwahlen sind praefixfrei: hoechstens eine passt (1 bis 3 Ziffern)
      var codes = vorwahlListe().codes, treffer = '';
      for (var lang = 1; lang <= 3 && !treffer; lang++) if (codes['+' + kurz.substr(1, lang)]) treffer = '+' + kurz.substr(1, lang);
      if (treffer) {
        var rest = roh.replace(/^(\+|00)/, ''), ziffern = 0, i = 0;
        while (i < rest.length && ziffern < treffer.length - 1) { if (/\d/.test(rest.charAt(i))) ziffern++; i++; }
        var null_ = NULL_BLEIBT[treffer] ? /^[\s\-/.]*(\(0\))?[\s\-/.]*/ : /^[\s\-/.]*(\(0\)|0+)?[\s\-/.]*/;
        feld.value = lesbar(treffer, rest.slice(i).replace(null_, ''));
      }
      waehleVorwahl(wahl, treffer);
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
    var z = form.querySelector('.buchung__vorwahl-zeige'), wahl = form.elements.vorwahl;
    if (wahl.selectedIndex < 0) wahl.value = '';            // Browser wollte ein Land ohne Eintrag: dann "Andere"
    if (z) z.textContent = vorwahlZeige(wahl.value);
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
    gemerkt = { name: e.name.value.trim(), email: e.email.value.trim(), vorwahl: e.vorwahl.value, land: landVon(e.vorwahl), telefon: e.telefon.value.trim() };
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
      + '<button type="button" class="buchung__zurueck buchung__zurueck--mitte" data-neu>Noch einmal ansehen</button>', true, 1);
  }

  // ---------- Bedienung ----------
  buehne.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (b.closest('.ist-weg') || besetzt) return;
    if (b.hasAttribute('data-monat')) {
      monatWechseln(+b.getAttribute('data-monat'));
      if (b.disabled) {                                     // am Ende: Fokus auf den anderen Pfeil
        var anderer = ansicht.querySelector('.buchung__pfeil:not(:disabled)');
        if (anderer) anderer.focus();
      }
    } else if (b.hasAttribute('data-tag')) {
      Array.prototype.forEach.call(ansicht.querySelectorAll('.buchung__tag.ist-gewaehlt'), function (x) { x.classList.remove('ist-gewaehlt'); });
      stand.tag = b.getAttribute('data-tag');
      nachKurzem(b, function () { ansichtZeit(1); });
    } else if (b.hasAttribute('data-zeit')) {
      stand.zeit = b.getAttribute('data-zeit');
      nachKurzem(b, ansichtDaten);
    } else if (b.hasAttribute('data-zurueck')) {
      var form = ansicht.querySelector('.buchung__form');
      if (form) {
        var f = form.elements;
        gemerkt = { name: f.name.value, email: f.email.value, vorwahl: f.vorwahl.value, land: landVon(f.vorwahl), telefon: f.telefon.value };
        ansichtZeit(-1);
      } else {
        stand.monat = stand.tag ? stand.tag.slice(0, 7) : stand.monat;
        ansichtTag(true, -1).then(null, fehlerMonat);
      }
    } else if (b.hasAttribute('data-neu')) {
      stand.tag = stand.zeit = null;
      ansichtTag(true, -1);
    }
  });
  // Automatisch ausgefuellt, eingefuegt (kein inputType oder Ersetzen/Einfuegen)
  // oder Feld verlassen: Vorwahl erkennen. Beim Tippen nicht, sonst springt es.
  buehne.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.name === 'telefon' && (!ev.inputType || /^insert(ReplacementText|FromPaste|FromDrop)$/.test(ev.inputType))) {
      aufteilen(t.form);
      // Beim automatischen Ausfuellen stellt der Browser die Vorwahl manchmal
      // erst danach oder ohne Ereignis ein: Anzeige kurz darauf nachziehen
      setTimeout(function () { if (t.form) zeigeVorwahl(t.form); }, 80);
    } else if (t.name === 'vorwahl') zeigeVorwahl(t.form);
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
    var raster = ansicht && ansicht.querySelector('.buchung__tage');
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
  var zone = karte.querySelector('.buchung__zone');
  if (!zone) {
    zone = document.createElement('p');
    zone.className = 'buchung__zone';
    karte.appendChild(zone);
  }
  zone.textContent = 'Zeiten in deiner Zeitzone: ' + zonenName;

  ansichtTag(false).then(function (frei) {
    // Im laufenden Monat nichts mehr frei: gleich den naechsten zeigen
    if (frei === 0 && stand.monat === ERSTER_MONAT) {
      holeMonat(monatPlus(ERSTER_MONAT, 1)).then(function (tage) {
        if (Object.keys(tage).length && stand.monat === ERSTER_MONAT && !stand.tag) {
          monatWechseln(1);
        }
      }, function () {});
    }
  }, function () {
    // Schnittstelle antwortet nicht: bisherige Calendly-Einbettung
    if (typeof window.terminRueckfall === 'function') window.terminRueckfall();
    else huelle.classList.add('ist-rueckfall');
  });
})();
