// node admin.js import            hold every old username (safe to run again)
// node admin.js reset <username>  new recovery code for someone locked out; signs out their devices
import { join } from 'node:path';
import { openStore } from './db.js';
import { oldNames } from './supabase.js';

const store = openStore(join(process.env.ARCADE_DATA ?? '/srv/arcade', 'arcade.db'));
const [command, name] = process.argv.slice(2);

if (command === 'import') {
  let added = 0, seen = 0, rows;
  do {
    rows = await oldNames(seen);
    seen += rows.length;
    for (const r of rows) if (store.reserve(r.id, r.username)) added++;
  } while (rows.length === 1000);
  console.log(`${seen} old accounts, ${added} names newly held`);
} else if (command === 'reset' && name) {
  console.log(`New recovery code for ${name}: ${store.resetCode(name)}`);
} else {
  console.log('usage: node admin.js import | reset <username>');
  process.exitCode = 1;
}
store.close();
