import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';
import { openStore } from './db.js';
import { openData } from './data.js';
import { attachRooms } from './rooms.js';

const dir = process.env.ARCADE_DATA ?? '/srv/arcade';
mkdirSync(dir, { recursive: true });
const store = openStore(join(dir, 'arcade.db'));
const port = Number(process.env.PORT ?? 8096);
const origins = (process.env.ORIGINS ?? 'https://nele.pet').split(',');

const server = createApp(store, openData(store.db), { origins });
const rooms = attachRooms(server, { origins });
server.listen(port, '127.0.0.1', () => console.log(`arcade server on 127.0.0.1:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { rooms.close(); store.close(); setTimeout(() => process.exit(0), 200); });
