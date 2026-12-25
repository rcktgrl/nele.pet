import { currentUser, loadScores, loadGhost, submitScore } from '../../scripts/account.js';
import { askForName } from '../../scripts/save-prompt.js';
import { sanitizeLeaderboardName, loadArcadeUser } from './user.js';
import { state } from './state.js';
import { fmtT } from './util.js';

const GAME = 'turborace';
export const leaderboardByTrack = new Map();
export let leaderboardAvailable = true;
let currentRaceSubmitted = false;

function sanitizeGhostFrame(frame) {
  if (!frame || typeof frame !== 'object') return null;
  const t = Math.round(Number(frame.t));
  const x = Number(frame.x);
  const y = Number(frame.y);
  const z = Number(frame.z);
  const h = Number(frame.h);
  if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(h)) return null;
  return { t, x, y, z, h };
}

function sanitizeGhostData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const carData = raw.carData && typeof raw.carData === 'object' ? { ...raw.carData } : null;
  const username = sanitizeLeaderboardName(raw.username);
  const frames = Array.isArray(raw.frames) ? raw.frames.map(sanitizeGhostFrame).filter(Boolean) : [];
  if (!carData || frames.length < 2) return null;
  return {
    username,
    carData,
    frames,
    timeMs: Math.max(0, Number(raw.timeMs) || 0)
  };
}

export function isCurrentRaceSubmitted(){
  return currentRaceSubmitted;
}

export function resetCurrentRaceSubmitted(){
  currentRaceSubmitted=false;
}

export function markCurrentRaceSubmitted(){
  currentRaceSubmitted=true;
}

export function normaliseTrackId(trackId, trackName = '') {
  const rawId = trackId === null || trackId === undefined || trackId === '' ? 'unknown' : String(trackId);
  const rawName = trackName;
  const slug = String(rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (!slug) return rawId;
  return `${rawId}:${slug}`;
}

export function leaderboardTimeToSeconds(timeMs) {
  const numeric = Math.max(0, Number(timeMs) || 0);
  if (numeric < 1000) return numeric;
  return numeric / 1000;
}

export function renderLeaderboardRows(container, entries, highlightName) {
  if (!container) return;
  if (!entries || !entries.length) {
    container.innerHTML = '<div class="lb-empty">No leaderboard entries yet for this track.</div>';
    return;
  }
  container.innerHTML = '';
  entries.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = 'lb-row' + (highlightName && entry.username === highlightName ? ' lb-row-you' : '');
    const ghostMarker = entry.hasGhost ? '<span class="lb-ghost-marker" title="Ghost data available" aria-label="Ghost data available">👻</span>' : '';
    const carLabel = entry.car_name ? `<div class="lb-car"><span class="lb-car-dot" style="background:${entry.car_hex || '#fff'}"></span>${entry.car_name}</div>` : '';
    row.innerHTML = `<span class="lb-pos">${idx + 1}</span><span class="lb-name">${entry.username}${ghostMarker}${carLabel}</span><span class="lb-time">${fmtT(leaderboardTimeToSeconds(entry.time_ms))}</span>`;
    container.appendChild(row);
  });
}

export function renderResultsLeaderboard(entries, highlightName) {
  const board = document.getElementById('resultsLeaderboard');
  renderLeaderboardRows(board, entries, highlightName);
}

export function updateTrackCardBestTime(trackId, trackName = '') {
  const key = normaliseTrackId(trackId, trackName);
  const data = leaderboardByTrack.get(key);
  const el = document.querySelector(`[data-track-best="${CSS.escape(key)}"]`);
  if (!el) return;
  if (!leaderboardAvailable) el.textContent = 'Best: leaderboard unavailable';
  else if (!data || !data.best) el.textContent = 'Best: --';
  else el.textContent = `Best: ${fmtT(leaderboardTimeToSeconds(data.best.time_ms))} · ${data.best.username}`;
}

export async function loadTrackLeaderboard(trackId, { force = false, limit = 10, trackName = '' } = {}) {
  const key = normaliseTrackId(trackId, trackName);
  if (!leaderboardAvailable) return { best: null, entries: [] };
  if (!force && leaderboardByTrack.has(key)) return leaderboardByTrack.get(key);
  let scores;
  try {
    scores = await loadScores(GAME, key, limit);
  } catch (error) {
    console.error('Leaderboard fetch error:', error);
    if (error.status !== 400) leaderboardAvailable = false;
    return { best: null, entries: [] };
  }
  const entries = scores.map((row) => ({
    id: row.id,
    username: sanitizeLeaderboardName(row.username),
    car_name: row.car || '',
    car_hex: row.colour,
    time_ms: row.timeMs,
    hasGhost: row.hasGhost
  }));
  const payload = { best: entries[0] || null, entries };
  leaderboardByTrack.set(key, payload);
  return payload;
}

/** The replay behind one leaderboard entry, or null. */
export async function loadEntryGhost(entry) {
  if (!entry.hasGhost) return null;
  try {
    const ghost = sanitizeGhostData(JSON.parse(await loadGhost(entry.id)));
    return ghost && { ...ghost, username: entry.username };
  } catch (error) {
    console.warn('Ghost could not be loaded:', error);
    return null;
  }
}

export async function submitTrackTime(trackId, timeMs, car, ghostData = null, trackName = '') {
  if (!leaderboardAvailable || !currentUser()) return false;
  const ghost = sanitizeGhostData(ghostData);
  try {
    await submitScore(GAME, normaliseTrackId(trackId, trackName), {
      timeMs: Math.round(Math.max(0, timeMs || 0) * 1000),
      car: car?.name,
      colour: car?.hex,
      ghost: ghost && JSON.stringify(ghost)
    });
    return true;
  } catch (error) {
    console.error('Leaderboard submit error:', error);
    return false;
  }
}

export async function handlePostRaceLeaderboard(notify, ghostData = null) {
  if (currentRaceSubmitted || !state.trkData || !state.pCar || !state.pCar.finTime || !Number.isFinite(state.pCar.finTime)) return;
  currentRaceSubmitted = true;
  const { id, name } = state.trkData, { finTime, data: car } = state.pCar; // the player may start another race meanwhile
  const save = async () => {
    const user = await loadArcadeUser();
    const ok = await submitTrackTime(id, finTime, car, ghostData && { ...ghostData, username: user.name }, name);
    const latest = await loadTrackLeaderboard(id, { force: true, limit: 10, trackName: name });
    if (state.trkData?.id === id) renderResultsLeaderboard(latest.entries, user.name);
    updateTrackCardBestTime(id, name);
    if (currentUser()) notify(ok ? 'Leaderboard time saved!' : 'Your time could not be saved online.');
  };
  const box = document.getElementById('resultsAskName');
  if (box) {
    box.replaceChildren();
    if (!currentUser()) askForName(box, { why: `Put your ${fmtT(finTime)} on the leaderboard?`, done: save });
  }
  await save();
}

export async function openTrackLeaderboardModal(trackId, trackName) {
  const modal = document.getElementById('leaderboardModal');
  const title = document.getElementById('leaderboardModalTitle');
  const list = document.getElementById('leaderboardModalList');
  if (!modal || !title || !list) return;
  title.textContent = `${trackName} Leaderboard`;
  list.innerHTML = '<div class="lb-empty">Loading leaderboard…</div>';
  modal.style.display = 'flex';
  modal.setAttribute('aria-hidden', 'false');
  const data = await loadTrackLeaderboard(trackId, { force: true, limit: 50, trackName });
  renderLeaderboardRows(list, data.entries);
}

export function closeTrackLeaderboardModal() {
  const modal = document.getElementById('leaderboardModal');
  if (!modal) return;
  modal.style.display = 'none';
  modal.setAttribute('aria-hidden', 'true');
}
