/* ============================================================
   TERMIN — Calendly-Kalender auf /termin/
   Nach dem NOW-Erstgespraech-Kit (now-anleitungs-hub,
   Erstgespraech-Landingpage/Landingpage-Baukasten: LEKTIONEN.md
   Lektion 3 und 4, TRACKING.md Abschnitt 3 und 5). Aenderungen dort
   hier mitziehen.

   - Vor der Zustimmung laedt NICHTS von calendly.com. Im Kasten steht
     der Platzhalter (.media-consent): "Kalender laden" stimmt zu
     (acceptAll aus kern.js), der Direkt-Link bucht ohne Einbettung.
   - loadCalendly() baut das iframe selbst, ohne widget.js, mit
     embed_domain (sonst schickt Calendly keine Nachrichten), ohne
     eigenen Kasten. Startwert 660 px, danach meldet Calendly die Hoehe.
   - Nach der Buchung (calendly.event_scheduled): NOW_LEAD + Lead mit
     derselben eventID, ohne value/currency, dann weiter auf /danke/.
   - Seit Dezember 2026 steht davor der eigene Kalender (buchung.js). Solange
     er laeuft, laedt hier nichts. Antwortet /api/termine nicht, schaltet
     buchung.js auf diese Einbettung zurueck (window.terminRueckfall); kommt
     buchung.js gar nicht hoch, nach 10 s von hier aus.
   ============================================================ */
(function () {
  'use strict';
  var box = document.getElementById('calendly-embed');
  if (!box) return;
  var url = box.getAttribute('data-calendly');
  // Akzentfarbe fuer buchbare Tage und Knoepfe (sechs Hex-Stellen, ohne #):
  // dasselbe Gold wie die Knoepfe der Webseite (Kern-Ton von .btn--gold,
  // Lukas 14.11.2026)
  var AKZENT = 'c9a84c';
  // Die dunkle Fassung der Webseite faerbt den Kalender dunkel ein; die
  // helle nutzt Calendlys eigene weisse Karte (Kit: nur primary_color).
  var DUNKEL = !document.body.classList.contains('hell');

  var huelle = document.getElementById('termin-buchen');
  var eigene = document.getElementById('buchung');
  // Der eigene Kalender ist dran, solange JS laeuft und nicht zurueckgeschaltet ist
  function eigenerKalender() {
    return !!(huelle && eigene && document.documentElement.classList.contains('js')
      && !huelle.classList.contains('ist-rueckfall'));
  }

  function zugestimmt() { try { return localStorage.getItem('consent_v1') === 'all'; } catch (e) { return false; } }

  function loadCalendly() {
    if (!url || box.querySelector('iframe')) return;      // nur einmal
    var ph = box.querySelector('.media-consent');
    // Lag der Fokus im Platzhalter (Knopf "Kalender laden"), wandert er in
    // den Kalender statt verloren zu gehen (Pruefung 09.12.2026)
    var hatteFokus = !!(ph && ph.contains(document.activeElement));
    if (ph) ph.remove();
    box.style.height = '660px';                           // Startwert UND Rueckfallebene

    // Calendly braucht 3 bis 8 s (eigene App, rund 3 MB). Bis es sich meldet,
    // steht eine ruhige Kalender-Skizze in der Form seiner Karte da statt
    // eines leeren Kastens (Lukas 10.12.2026: "Kalender schneller")
    box.appendChild(skizze());
    box.setAttribute('aria-busy', 'true');
    setTimeout(skizzeWeg, 30000);                         // falls Calendly nie antwortet

    var ifr = document.createElement('iframe');
    ifr.src = url
      + '?embed_domain=' + encodeURIComponent(location.host)
      + '&embed_type=Inline'
      + '&hide_event_type_details=1&hide_gdpr_banner=1&primary_color=' + AKZENT
      + (DUNKEL ? '&background_color=181410&text_color=f2efe9' : '');
    ifr.title = 'Termin für dein Erstgespräch buchen';
    ifr.style.cssText = 'width:100%;height:100%;border:0;display:block;';
    box.appendChild(ifr);
    if (hatteFokus) ifr.focus();
  }

  function skizze() {
    var k = document.createElement('div');
    k.className = 'kalender__skizze';
    k.setAttribute('aria-hidden', 'true');
    var zellen = '';
    for (var i = 0; i < 35; i++) zellen += '<i></i>';
    var tage = '';
    for (var j = 0; j < 7; j++) tage += '<i></i>';
    k.innerHTML = '<div class="kalender__skizze-karte"><div class="kalender__skizze-spalte">'
      + '<b class="ks-titel"></b><b class="ks-monat"></b>'
      + '<div class="ks-tage">' + tage + '</div><div class="ks-raster">' + zellen + '</div>'
      + '<b class="ks-zone"></b></div></div>';
    return k;
  }
  function skizzeWeg() {
    var k = box.querySelector('.kalender__skizze');
    box.removeAttribute('aria-busy');
    if (!k || k.classList.contains('ist-weg')) return;
    k.classList.add('ist-weg');
    setTimeout(function () { if (k.parentNode) k.parentNode.removeChild(k); }, 450);
  }

  function daten(e) {
    if (e.origin !== 'https://calendly.com') return null;     // Origin-Check, kein Wildcard
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return null; } }
    return d && typeof d.event === 'string' ? d : null;
  }

  // Hoehe von Calendly melden lassen, nicht raten. Beim Laden kommen
  // Zwischenwerte wie 2 px und 26 px: alles unter 300 px ignorieren.
  window.addEventListener('message', function (e) {
    var d = daten(e);
    if (d && d.event === 'calendly.event_type_viewed') skizzeWeg();   // Calendly steht
    if (!d || d.event !== 'calendly.page_height') return;
    var h = parseInt(d.payload && d.payload.height, 10);
    if (!h || h < 300) return;
    box.style.height = (h + 8) + 'px';                    // +8 px Puffer (Absenden-Knopf)
  });

  // NOW-Ziel-Event: genau einmal pro Buchung, nur mit geladenem Pixel
  var nowEventFired = false;
  window.nowLeadMelden = function () { fireNowConversion(); };   // fuer buchung.js
  function fireNowConversion() {
    if (nowEventFired) return;
    if (typeof fbq !== 'function') return;
    nowEventFired = true;
    var eventId = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'now-' + Date.now() + '-' + Math.random().toString(16).slice(2);
    var data = { content_name: 'erstgespraech', content_category: 'now_erstgespraech' };
    fbq('trackCustom', 'NOW_LEAD', data, { eventID: eventId });   // Ziel-Event (Kampagne)
    fbq('track', 'Lead', data, { eventID: eventId });             // Standard-Signal
  }
  window.addEventListener('message', function (e) {
    var d = daten(e);
    if (!d || d.event !== 'calendly.event_scheduled') return;
    fireNowConversion();
    setTimeout(function () { window.location.href = '/danke/'; }, 300);   // erst feuern, dann weiter
  });

  // Ausloeser: Platzhalter-Knopf (stimmt zu), Zustimmung in der Leiste,
  // oder schon gespeicherte Zustimmung
  var knopf = box.querySelector('.media-consent__btn');
  if (knopf) knopf.addEventListener('click', function () {
    if (!zugestimmt() && typeof window.acceptAll === 'function') window.acceptAll();
    loadCalendly();
  });
  var zustimmen = document.getElementById('cookie-accept');
  if (zustimmen) zustimmen.addEventListener('click', function () { if (!eigenerKalender()) loadCalendly(); });

  window.terminRueckfall = function () {
    if (huelle) huelle.classList.add('ist-rueckfall');
    if (zugestimmt()) loadCalendly();
  };
  if (eigenerKalender()) {
    setTimeout(function () {
      if (eigenerKalender() && !eigene.hasAttribute('data-bereit')) window.terminRueckfall();
    }, 10000);
  } else if (zugestimmt()) {
    loadCalendly();
  }
})();
