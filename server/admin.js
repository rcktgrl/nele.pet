// node admin.js import             copy names, times, maps, tracks and pawprints from Supabase (safe to run again)
// node admin.js reset <username>   new recovery code for someone locked out; signs out their devices
// node admin.js old-maps <username>  make this player the owner of the maps and tracks from before those had owners
// node admin.js unpaw <id>         remove a pawprint from the guestbook
import { join } from 'node:path';
import { openStore } from './db.js';
import { openData } from './data.js';
import { importOld } from './import.js';
import { oldRows } from './supabase.js';

const store = openStore(join(process.env.ARCADE_DATA ?? '/srv/arcade', 'arcade.db'));
const data = openData(store.db);
const [command, arg] = process.argv.slice(2);

if (command === 'import') {
  const { skipped, ...added } = await importOld(store, data, oldRows);
  console.log('new or improved:', added);
  for (const s of skipped) console.log('SKIPPED', s);
} else if (command === 'reset' && arg) {
  console.log(`New recovery code for ${arg}: ${store.resetCode(arg)}`);
} else if (command === 'old-maps' && arg) {
  console.log(`${data.giveOldMaps(store.byName(arg).id)} maps and tracks now belong to ${arg}`);
} else if (command === 'unpaw' && arg) {
  console.log(data.removePawprint(arg) ? 'removed' : 'no such pawprint');
} else {
  console.log('usage: node admin.js import | reset <username> | old-maps <username> | unpaw <id>');
  process.exitCode = 1;
}
store.close();
