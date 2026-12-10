/* ============================================================
   GET /api/termine?monat=2026-12
   Freie Startzeiten des Calendly-Termintyps "Kostenloses Erstgespraech"
   fuer einen Monat, als UTC-Zeitpunkte: { zeiten: ["2026-12-14T09:00:00Z", ...] }
   Die Seite rechnet sie in die Zeitzone des Besuchers um (buchung.js).

   - Schluessel nur hier auf dem Server: Netlify-Umgebungsvariable
     CALENDLY_TOKEN (persoenliches Zugriffstoken aus Calendly). Fehlt sie,
     antwortet die Funktion mit 503 und die Seite zeigt wie bisher die
     Calendly-Einbettung.
   - Calendly liefert freie Zeiten in Stuecken von hoechstens 7 Tagen; ein
     Monat sind darum bis zu 6 Anfragen, gleichzeitig gestellt.
   - Netlify haelt die Antwort 60 s im CDN: Viele Besucher loesen nicht
     viele Calendly-Anfragen aus (Grenze 50 bis mehrere Hundert pro Minute).
   ============================================================ */
const EVENT_TYPE = process.env.CALENDLY_EVENT_TYPE
  || 'https://api.calendly.com/event_types/be75b8e7-b6f7-44dc-8c81-4ceb0020eced';
const API = 'https://api.calendly.com/event_type_available_times';
const TAG = 24 * 60 * 60 * 1000;

function json(daten, status = 200, kopf = {}) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...kopf },
  });
}

export default async (req) => {
  const token = process.env.CALENDLY_TOKEN;
  if (!token) return json({ fehler: 'kein-token' }, 503);

  const m = /^(\d{4})-(\d{2})$/.exec(new URL(req.url).searchParams.get('monat') || '');
  if (!m) return json({ fehler: 'monat' }, 400);
  const jahr = +m[1], monat = +m[2] - 1;
  if (monat < 0 || monat > 11) return json({ fehler: 'monat' }, 400);

  // Einen Tag Rand auf beiden Seiten: Monatsgrenzen liegen je nach
  // Zeitzone des Besuchers anders. Die Seite filtert selbst.
  const jetzt = Date.now();
  let von = Math.max(Date.UTC(jahr, monat, 1) - TAG, jetzt + 60 * 1000);
  const bis = Date.UTC(jahr, monat + 1, 1) + TAG;
  if (bis <= von) return json({ zeiten: [] }, 200, { 'Netlify-CDN-Cache-Control': 'public, s-maxage=60' });
  if (von - jetzt > 200 * TAG) return json({ fehler: 'zu-weit' }, 400);

  const stuecke = [];
  while (von < bis) {
    const ende = Math.min(von + 7 * TAG - 60 * 1000, bis);
    stuecke.push([new Date(von).toISOString(), new Date(ende).toISOString()]);
    von = ende;
  }

  try {
    const antworten = await Promise.all(stuecke.map(async ([s, e]) => {
      const url = `${API}?event_type=${encodeURIComponent(EVENT_TYPE)}&start_time=${encodeURIComponent(s)}&end_time=${encodeURIComponent(e)}`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error(`Calendly ${r.status}: ${(await r.text()).slice(0, 300)}`);
      return (await r.json()).collection || [];
    }));
    const zeiten = [...new Set(antworten.flat()
      .filter((z) => z && z.status === 'available' && z.start_time)
      .map((z) => new Date(z.start_time).toISOString()))].sort();
    return json({ zeiten }, 200, {
      'Netlify-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
    });
  } catch (fehler) {
    console.error('termine:', fehler.message);
    return json({ fehler: 'calendly' }, 502);
  }
};

export const config = { path: '/api/termine' };
