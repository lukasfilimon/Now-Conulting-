/* ============================================================
   POST /api/buchen
   Bucht einen Termin im Calendly-Termintyp "Kostenloses Erstgespraech"
   ueber Calendlys Buchungs-Schnittstelle (POST /invitees). Calendly
   verschickt danach wie bei einer Buchung auf seiner Seite Bestaetigung,
   Kalendereinladung, Erinnerungen und die Links zum Verschieben/Absagen.

   Erwartet JSON: { start, name, email, telefon, zeitzone, firma }
   - start: UTC-Zeitpunkt aus /api/termine
   - telefon: mit Laendervorwahl (+43...), NOW ruft an (outbound_call)
   - firma: Honigtopf-Feld, fuer Menschen unsichtbar. Ist es gefuellt,
     antwortet die Funktion "ok", bucht aber nichts.
   Antwort: { ok: true } | { fehler: 'vergeben' | 'eingabe' | 'calendly' | 'kein-token' }
   Persoenliche Daten werden nicht geloggt.
   ============================================================ */
const EVENT_TYPE = process.env.CALENDLY_EVENT_TYPE
  || 'https://api.calendly.com/event_types/be75b8e7-b6f7-44dc-8c81-4ceb0020eced';
const API = 'https://api.calendly.com/invitees';

function json(daten, status = 200) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function zoneOk(z) {
  try { new Intl.DateTimeFormat('de', { timeZone: z }); return true; } catch (e) { return false; }
}

export default async (req) => {
  if (req.method !== 'POST') return json({ fehler: 'methode' }, 405);
  // Nur von der eigenen Seite (Browser schicken Origin bei POST immer mit)
  const herkunft = req.headers.get('origin');
  if (herkunft && new URL(herkunft).host !== new URL(req.url).host) return json({ fehler: 'herkunft' }, 403);

  const token = process.env.CALENDLY_TOKEN;
  if (!token) return json({ fehler: 'kein-token' }, 503);

  let d;
  try { d = await req.json(); } catch (e) { return json({ fehler: 'eingabe' }, 400); }
  if (!d || typeof d !== 'object') return json({ fehler: 'eingabe' }, 400);
  if (d.firma) return json({ ok: true });                       // Honigtopf: still nichts tun

  const name = String(d.name || '').trim().replace(/\s+/g, ' ');
  const email = String(d.email || '').trim();
  const telefon = String(d.telefon || '').replace(/[\s\-/().]/g, '');
  const start = new Date(String(d.start || ''));
  const zeitzone = zoneOk(d.zeitzone) ? d.zeitzone : 'Europe/Vienna';
  const jetzt = Date.now();
  if (name.length < 2 || name.length > 120
      || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200
      || !/^\+[1-9]\d{6,14}$/.test(telefon)
      || isNaN(start) || start.getTime() < jetzt || start.getTime() > jetzt + 200 * 864e5) {
    return json({ fehler: 'eingabe' }, 400);
  }

  const koerper = {
    event_type: EVENT_TYPE,
    start_time: start.toISOString(),
    invitee: { name, email, timezone: zeitzone },
    location: { kind: 'outbound_call', location: telefon },
  };
  // Woher der Besucher kam (utm_* der Termin-Seite), wenn vorhanden
  const t = d.tracking && typeof d.tracking === 'object' ? d.tracking : null;
  if (t && ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].some((k) => t[k])) {
    koerper.tracking = { salesforce_uuid: null };
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
      koerper.tracking[k] = t[k] ? String(t[k]).slice(0, 200) : null;
    }
  }

  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(koerper),
    });
    if (r.ok) return json({ ok: true });
    const text = (await r.text()).slice(0, 600);
    console.error('buchen: Calendly', r.status, text);
    // Zeit inzwischen weg (jemand war schneller): eigene Meldung
    if ([400, 409, 422].includes(r.status) && /availab|no longer|not open|taken|slot|start_time/i.test(text)) {
      return json({ fehler: 'vergeben' }, 409);
    }
    return json({ fehler: 'calendly' }, 502);
  } catch (fehler) {
    console.error('buchen:', fehler.message);
    return json({ fehler: 'calendly' }, 502);
  }
};

export const config = { path: '/api/buchen' };
