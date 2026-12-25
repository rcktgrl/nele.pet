// The old system, only read by "node admin.js import". The anon key is public (it ships in the games).
const URL_BASE = 'https://lglcvsptwkqxykapepey.supabase.co/rest/v1/';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxnbGN2c3B0d2txeHlrYXBlcGV5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDcwNzQ1NDcsImV4cCI6MjA2MjY1MDU0N30.ci7v2g-5wixuPKnG6wUUO87AsbI1bQ8wzRnHHG9QzIQ';

// Every row of a table, in steps, so the server's row limit never cuts it short.
export async function oldRows(table, columns, key = 'id') {
  const all = [];
  for (;;) {
    const res = await fetch(`${URL_BASE}${table}?select=${columns}&order=${key}&limit=200&offset=${all.length}`, {
      headers: { apikey: ANON, authorization: `Bearer ${ANON}` }, signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
    const rows = await res.json();
    if (!rows.length) return all;
    all.push(...rows);
  }
}
