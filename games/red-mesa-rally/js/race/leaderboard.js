'use strict';
/* Red Mesa Rally · Online leaderboard: every arcade driver's best time per event, kept on the arcade server.
   Reading is open to everyone; posting needs an arcade account, and the server only ever keeps the faster time. */

const LB_GAME = 'redmesa', LB_TOP = 10, LB_EVENT_TOP = 5, LB_FRESH = 60000;

const Leaderboard = {
  cache: new Map(), // event id → { at, rows }
  async user() {
    try { return (await arcadeAccount()).currentUser(); } catch (e) { return null; }
  },
  async top(evId, force) {
    const hit = this.cache.get(evId);
    if (!force && hit && performance.now() - hit.at < LB_FRESH) return hit.rows;
    const scores = await (await arcadeAccount()).loadScores(LB_GAME, evId, LB_TOP);
    const rows = scores.map((r) => ({ name: cleanName(r.username) || 'Player', vehicle: VEHICLES[r.car] ? r.car : null, time: r.timeMs / 1000 }));
    this.cache.set(evId, { at: performance.now(), rows });
    return rows;
  },
  async submit(evId, time, vehicle, bestLap) {
    const { improved, bestMs, rank } = await (await arcadeAccount()).submitScore(LB_GAME, evId, {
      timeMs: Math.round(time * 1000), car: vehicle, lapMs: isFinite(bestLap) && bestLap > 0 ? Math.round(bestLap * 1000) : null,
    });
    this.cache.delete(evId);
    return { improved, best: bestMs / 1000, rank };
  },
};

Object.assign(Game.prototype, {
  onlineRows(rows, me) {
    return rows.map((r, i) => `<tr class="${me && r.name === me.name ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td class="muted">${r.vehicle ? VEHICLES[r.vehicle].name : ''}</td><td class="t">${fmtTime(r.time)}</td></tr>`).join('');
  },
  /* the event screen: the online top few before you start */
  async eventOnline(ev) {
    const el = $('evOnline'), tok = this.lbTok = (this.lbTok || 0) + 1;
    el.innerHTML = '<tr><td class="muted">Loading online times…</td></tr>';
    try {
      const [rows, user] = await Promise.all([Leaderboard.top(ev.id), Leaderboard.user()]);
      if (tok !== this.lbTok) return;
      el.innerHTML = rows.length ? this.onlineRows(rows.slice(0, LB_EVENT_TOP), user) : '<tr><td class="muted">No online times yet. Set the first one.</td></tr>';
    } catch (e) {
      console.warn('leaderboard', e);
      if (tok === this.lbTok) el.innerHTML = '<tr><td class="muted">Online leaderboard unavailable</td></tr>';
    }
  },
  /* the results screen: post your time (without an account: offer to make one first), then show the board */
  async resultsOnline(ev, time, bestLap, vehicle, asked) {
    const el = $('resOnline'), note = $('resOnlineNote'), tok = this.lbTok = (this.lbTok || 0) + 1;
    el.innerHTML = ''; note.textContent = 'Loading online times…'; if (!asked) $('resAskName').replaceChildren(); // else it shows the new player's recovery code
    try {
      const user = await Leaderboard.user();
      let msg = '';
      if (user && time > 0) {
        const r = await Leaderboard.submit(ev.id, time, vehicle, bestLap);
        msg = r.improved ? `New online best · #${r.rank} on the board` : `Your online best ${fmtTime(r.best)} · #${r.rank}`;
      }
      const rows = await Leaderboard.top(ev.id, true);
      if (tok !== this.lbTok) return;
      el.innerHTML = this.onlineRows(rows, user);
      note.textContent = msg || (rows.length ? '' : 'No online times yet.');
      const { askForName } = user || !(time > 0) ? {} : await import('../../../scripts/save-prompt.js');
      if (askForName && tok === this.lbTok) askForName($('resAskName'), { why: `Put your ${fmtTime(time)} on the leaderboard?`, done: () => { this.profile = undefined; if (tok === this.lbTok) this.resultsOnline(ev, time, bestLap, vehicle, true); else Leaderboard.submit(ev.id, time, vehicle, bestLap).catch((e) => console.warn('leaderboard', e)); } });
    } catch (e) {
      console.warn('leaderboard', e);
      if (tok === this.lbTok) { el.innerHTML = ''; note.textContent = 'Online leaderboard unavailable'; }
    }
  },
});
