// The only link to the old system, needed while players move over. The anon key is public (it ships in the games).
import { Fail } from './db.js';

const URL_BASE = 'https://lglcvsptwkqxykapepey.supabase.co';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxnbGN2c3B0d2txeHlrYXBlcGV5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDcwNzQ1NDcsImV4cCI6MjA2MjY1MDU0N30.ci7v2g-5wixuPKnG6wUUO87AsbI1bQ8wzRnHHG9QzIQ';

async function get(path, token = ANON) {
  const res = await fetch(URL_BASE + path, { headers: { apikey: ANON, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Fail(res.status === 401 || res.status === 403 ? 401 : 502, 'The old login could not be checked.');
  return res.json();
}

// Needs supabase/arcade_hide_emails.sql to have been run: it creates arcade_names (id and username only).
export const oldNames = (offset) => get(`/rest/v1/arcade_names?select=id,username&order=id&limit=1000&offset=${offset}`);

export async function oldUser(token) {
  const user = await get('/auth/v1/user', token);
  const [row] = await get(`/rest/v1/arcade_names?select=username&id=eq.${encodeURIComponent(user.id)}`);
  // The profile row wins: user_metadata can be edited by the player to any name.
  return { id: user.id, username: row?.username ?? user.user_metadata?.username };
}
