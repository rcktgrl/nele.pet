# Arcade server (accounts, best times, maps, guestbook, online rooms)

Live at https://arcade.nele.pet. All games and the guestbook use it. What it stores is also written down for visitors in `pages/privacy.html`: change both.

## What it stores
Usernames, and hashes of random device keys and recovery codes. No passwords, no email addresses, no visitor IP addresses.

Also best times with their ghosts, custom maps and guestbook pawprints. Times and maps need a signed-in player; a map can only be changed by its owner.

## Install on CookyCentral (user `cooky`)
Data lives on the hard disks, in its own small volume:

    sudo lvcreate -L 2G -n arcade vg_matrix
    sudo mkfs.ext4 /dev/vg_matrix/arcade
    echo '/dev/vg_matrix/arcade /srv/arcade ext4 defaults,nofail 0 2' | sudo tee -a /etc/fstab
    sudo mkdir /srv/arcade && sudo mount /srv/arcade && sudo chown cooky: /srv/arcade

Then, as cooky:

    git clone --depth 1 --filter=blob:none --sparse https://github.com/rcktgrl/nele.pet ~/nele-arcade
    cd ~/nele-arcade && git sparse-checkout set --no-cone '/server/'
    (cd server && npm ci)
    cp server/nele-arcade.service ~/.config/systemd/user/
    systemctl --user daemon-reload && systemctl --user enable --now nele-arcade
    curl http://127.0.0.1:8096/api/health

This fetches only `server/`; the whole site is about 500 MB. Update: `git pull`, `npm ci` in `server/`, then `systemctl --user restart nele-arcade`.

In the Cloudflare dashboard, add the public hostname `arcade.nele.pet` -> `http://127.0.0.1:8096` to the tunnel (`vostok-tunnel`).

## API
JSON. Signed-in calls send `Authorization: Bearer <device key>`.

| Call | Sends | Returns |
|---|---|---|
| `POST /api/register` | `username` | `user`, `key`, `recoveryCode` |
| `POST /api/recover` | `code` | `user`, `key` |
| `GET /api/me` | | `user` |
| `PATCH /api/me` | `username` | `user` |
| `POST /api/recovery-code` | | `recoveryCode` (replaces the old one) |
| `POST /api/logout` | | `ok` |
| `GET /api/scores/<game>/<track>?limit=&car=` | | `scores` (fastest first, `hasGhost`) |
| `POST /api/scores/<game>/<track>` | `timeMs`, `lapMs`, `car`, `colour`, `ghost` (text) | `improved`, `bestMs`, `rank` |
| `GET /api/ghosts/<score id>` | | `ghost` |
| `GET /api/maps` | | `maps` (names and owners only) |
| `GET /api/maps/<id>` | | the map |
| `PUT /api/maps/<id>` | the map | `id`, `updatedAt` |
| `GET`, `PUT /api/tracks...` | | the same as maps, for F³ Racing tracks |
| `GET /api/points/<game>` | | `points` (the top 10 totals) |
| `POST /api/points/<game>` | `points` | `total` |
| `GET /api/plays` | | `plays` (times each game was opened from the arcade page) |
| `POST /api/plays/<game>` | | `ok` |
| `GET /api/pawprints?limit=` | | `pawprints` |
| `POST /api/pawprints` | `name`, `message`, `colour` (optional: purple, pink, blue, yellow, green, red) | the pawprint |

Games: `turborace` and `redmesa` keep one time per track, `reborn` one per track and car. New games go in `GAMES` in `data.js`.

## Online rooms
`rooms.js` passes messages between the players in a room over WebSocket and keeps the list of who is there. Nothing is stored. Games use `games/scripts/rooms.js`, which answers to the same calls as a Supabase channel:

    import { rooms } from '../../scripts/rooms.js';
    const channel = rooms.channel('bomberman:ABCD', { config: { presence: { key: myId } } });

A room named `<game>:open` is a game's list of open rooms: hosts put their room in the player list, everyone else just looks.

`channel.send({ event, payload, to: [keys] })` reaches only those players; without `to` it goes to everyone else.

Limits: 32 players per room (200 in `:open`), 200 messages per second per player, 512 KB per message.

## For the owner
Run in `~/nele-arcade/server` with `~/.local/node/bin/node`:

- `admin.js delete <username>` removes an account with its times, points, maps and tracks (when a player asks for it).
- `admin.js reset <username>` prints a new recovery code and signs that account out everywhere.
- `admin.js old-maps <username>` gives the maps from before maps had owners to one player.
- `admin.js unpaw <id>` removes a pawprint.

Needs Node 22.13 or newer (`~/.local/node/bin/node -v`).
