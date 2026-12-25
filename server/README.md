# Arcade server (accounts without passwords)

Stage 1 of leaving Supabase. **The live games do not use it yet**: they switch over once scores have moved too.

## What it stores
Usernames, and hashes of random device keys and recovery codes. No passwords, no email addresses.

## Before anything else
Run `../supabase/arcade_hide_emails.sql` in the Supabase SQL editor.

## Install on CookyCentral (user `cooky`)
Data lives on the hard disks, in its own small volume:

    sudo lvcreate -L 2G -n arcade vg_matrix
    sudo mkfs.ext4 /dev/vg_matrix/arcade
    echo '/dev/vg_matrix/arcade /srv/arcade ext4 defaults,nofail 0 2' | sudo tee -a /etc/fstab
    sudo mkdir /srv/arcade && sudo mount /srv/arcade && sudo chown cooky: /srv/arcade

Then, as cooky:

    git clone https://github.com/rcktgrl/nele.pet ~/nele.pet
    cp ~/nele.pet/server/nele-arcade.service ~/.config/systemd/user/
    systemctl --user daemon-reload && systemctl --user enable --now nele-arcade
    ~/.local/node/bin/node ~/nele.pet/server/admin.js import
    curl http://127.0.0.1:8096/api/health

In the Cloudflare dashboard, add the public hostname `arcade.nele.pet` -> `http://localhost:8096` to the tunnel.

## API
JSON. Signed-in calls send `Authorization: Bearer <device key>`.

| Call | Sends | Returns |
|---|---|---|
| `POST /api/register` | `username` | `user`, `key`, `recoveryCode` |
| `POST /api/recover` | `code` | `user`, `key` |
| `POST /api/claim` | `token` (old Supabase session) | `user`, `key`, `recoveryCode`; works once per account |
| `GET /api/me` | | `user` |
| `PATCH /api/me` | `username` | `user` |
| `POST /api/recovery-code` | | `recoveryCode` (replaces the old one) |
| `POST /api/logout` | | `ok` |

## Lost both browser and code
`node admin.js reset <username>` prints a new code and signs that account out everywhere.

Needs Node 22.13 or newer (`~/.local/node/bin/node -v`).
