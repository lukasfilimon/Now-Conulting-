// Prueft die Netlify-Funktionen /api/termine und /api/buchen ohne Netz:
// fetch wird durch ein Calendly-Double ersetzt.
//   node qa/funktionen.mjs
import termine from '../netlify/functions/termine.mjs';
import buchen from '../netlify/functions/buchen.mjs';

let ok = 0, fehl = 0;
function p(name, ist, soll) {
  const gut = JSON.stringify(ist) === JSON.stringify(soll);
  gut ? ok++ : fehl++;
  console.log(`  ${gut ? 'OK  ' : 'FEHL'} ${name}${gut ? '' : `   (${JSON.stringify(ist)}, erwartet ${JSON.stringify(soll)})`}`);
}

const anfragen = [];
let antwort = () => ({ status: 200, body: { collection: [] } });
globalThis.fetch = async (url, opt = {}) => {
  anfragen.push({ url: String(url), opt });
  const a = antwort(String(url), opt);
  return new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body), { status: a.status });
};
const ruf = (fn, url, opt) => fn(new Request(url, opt));
const BASIS = 'https://now-consulting.at';

// --- termine ---
delete process.env.CALENDLY_TOKEN;
let r = await ruf(termine, BASIS + '/api/termine?monat=2027-01');
p('termine: ohne Token 503', r.status, 503);

process.env.CALENDLY_TOKEN = 'test-token';
r = await ruf(termine, BASIS + '/api/termine?monat=2027-13');
p('termine: falscher Monat 400', r.status, 400);

anfragen.length = 0;
antwort = (url) => {
  const s = new URL(url).searchParams.get('start_time');
  return { status: 200, body: { collection: [
    { status: 'available', start_time: s.slice(0, 10) + 'T09:00:00.000000Z' },
    { status: 'unavailable', start_time: s.slice(0, 10) + 'T10:00:00Z' },
  ] } };
};
r = await ruf(termine, BASIS + '/api/termine?monat=2027-01');
const d = await r.json();
p('termine: 200', r.status, 200);
p('termine: Januar in 7-Tage-Stuecken (33 Tage -> 5 Anfragen)', anfragen.length, 5);
p('termine: Token nur im Kopf, nicht in der Adresse', anfragen.every((a) => a.opt.headers.Authorization === 'Bearer test-token' && !a.url.includes('test-token')), true);
p('termine: jedes Stueck hoechstens 7 Tage', anfragen.every((a) => { const u = new URL(a.url).searchParams; return new Date(u.get('end_time')) - new Date(u.get('start_time')) <= 7 * 864e5; }), true);
p('termine: Stuecke luekenlos', anfragen.every((a, i) => i === 0 || new URL(a.url).searchParams.get('start_time') === new URL(anfragen[i - 1].url).searchParams.get('end_time')), true);
p('termine: nur freie Zeiten, als UTC', d.zeiten.length === 5 && d.zeiten.every((z) => /T09:00:00\.000Z$/.test(z)), true);
p('termine: 60 s im CDN', r.headers.get('netlify-cdn-cache-control'), 'public, s-maxage=60, stale-while-revalidate=120');

antwort = () => ({ status: 401, body: { title: 'Unauthenticated' } });
r = await ruf(termine, BASIS + '/api/termine?monat=2027-01');
p('termine: Calendly-Fehler -> 502', r.status, 502);

r = await ruf(termine, BASIS + '/api/termine?monat=2020-01');
p('termine: vergangener Monat -> leer', [r.status, (await r.json()).zeiten], [200, []]);

// --- buchen ---
const morgen = new Date(Date.now() + 864e5).toISOString();
const gut = { start: morgen, name: 'Erika Muster', email: 'erika@example.com', telefon: '+43 660 123 4567', zeitzone: 'Europe/Vienna' };
const post = (body, kopf = {}) => ruf(buchen, BASIS + '/api/buchen', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASIS, ...kopf }, body: JSON.stringify(body) });

anfragen.length = 0;
antwort = () => ({ status: 201, body: { resource: { uri: 'x' } } });
r = await post(gut);
p('buchen: 200 ok', [r.status, await r.json()], [200, { ok: true }]);
const k = JSON.parse(anfragen[0].opt.body);
p('buchen: an /invitees', anfragen[0].url, 'https://api.calendly.com/invitees');
p('buchen: Termintyp Erstgespraech', k.event_type, 'https://api.calendly.com/event_types/be75b8e7-b6f7-44dc-8c81-4ceb0020eced');
p('buchen: Person', k.invitee, { name: 'Erika Muster', email: 'erika@example.com', timezone: 'Europe/Vienna' });
p('buchen: wir rufen an, Nummer ohne Leerzeichen', k.location, { kind: 'outbound_call', location: '+436601234567' });
p('buchen: ohne utm kein tracking', 'tracking' in k, false);

anfragen.length = 0;
await post({ ...gut, tracking: { utm_source: 'facebook', utm_campaign: 'dez' } });
p('buchen: utm wird weitergegeben', JSON.parse(anfragen[0].opt.body).tracking, { salesforce_uuid: null, utm_source: 'facebook', utm_medium: null, utm_campaign: 'dez', utm_content: null, utm_term: null });

anfragen.length = 0;
// 10.12.2026: Chrome fuellte das versteckte Feld "Firma" aus, die Buchung wurde still verworfen.
// Ein Feld "firma" (z. B. von einer noch zwischengespeicherten alten Seite) darf nichts verhindern.
r = await post({ ...gut, firma: 'NOW Consulting' });
p('buchen: Feld firma ausgefuellt -> wird trotzdem gebucht', [r.status, anfragen.length], [200, 1]);

for (const [name, aenderung] of [['Name fehlt', { name: 'E' }], ['E-Mail falsch', { email: 'erika@' }], ['Telefon ohne Vorwahl', { telefon: '0660 1234567' }], ['Zeit vorbei', { start: '2020-01-01T09:00:00Z' }]]) {
  anfragen.length = 0;
  r = await post({ ...gut, ...aenderung });
  p(`buchen: ${name} -> 400, nichts an Calendly`, [r.status, anfragen.length], [400, 0]);
}

r = await post(gut, { Origin: 'https://fremd.example' });
p('buchen: fremde Seite -> 403', r.status, 403);

r = await ruf(buchen, BASIS + '/api/buchen');
p('buchen: GET -> 405', r.status, 405);

antwort = () => ({ status: 400, body: { title: 'Invalid Argument', message: 'The selected start_time is no longer available.' } });
r = await post(gut);
p('buchen: Zeit vergeben -> 409 vergeben', [r.status, await r.json()], [409, { fehler: 'vergeben' }]);

antwort = () => ({ status: 500, body: 'kaputt' });
r = await post(gut);
p('buchen: Calendly kaputt -> 502', r.status, 502);

delete process.env.CALENDLY_TOKEN;
r = await post(gut);
p('buchen: ohne Token 503', r.status, 503);

console.log(`\n${ok}/${ok + fehl} bestanden`);
process.exit(fehl ? 1 : 0);
