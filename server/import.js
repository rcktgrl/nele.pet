// Copies names, times, maps, tracks and pawprints from the old system. Safe to run again: it only adds or improves.
export async function importOld(store, data, oldRows) {
  const n = { names: 0, times: 0, maps: 0, tracks: 0, pawprints: 0, skipped: [] };
  for (const r of await oldRows('arcade_names', 'id,username')) if (store.reserve(r.id, r.username)) n.names++;

  function addTime(row, game, track, entry, setAt) {
    // Players whose profile is gone still hold their records, so their names are held too.
    if (store.reserve(row.user_id, row.username)) n.names++;
    const user = store.byOldId(row.user_id);
    if (!user) return n.skipped.push(`${game} ${track} ${row.username}: name not usable`);
    try {
      if (data.submit(user.id, game, track, entry, new Date(setAt).toISOString()).improved) n.times++;
    } catch (e) { n.skipped.push(`${game} ${track} ${row.username}: ${e.message}`); }
  }
  for (const r of await oldRows('turborace_leaderboard', '*')) {
    addTime(r, 'turborace', r.track_id, { timeMs: r.time_ms, car: r.car_name, colour: r.car_hex, ghost: r.ghost_data && JSON.stringify(r.ghost_data) }, r.created_at);
  }
  for (const r of await oldRows('reborn_laps', '*')) {
    addTime(r, 'reborn', r.track, { timeMs: r.time_ms, car: r.car, ghost: r.ghost }, r.set_at);
  }
  for (const r of await oldRows('drive_custom_maps', '*', 'map_id')) n.maps += data.importShared('maps', r.map_id, r.map_data, r.updated_at);
  for (const r of await oldRows('turborace_custom_tracks', '*', 'track_id')) n.tracks += data.importShared('tracks', r.track_id, r.track_data, r.updated_at);
  for (const r of await oldRows('pawprints', 'id,message,created_at')) if (r.message) n.pawprints += data.importPawprint(r.id, r.message, r.created_at);
  return n;
}
