# Lanternreach

A hex-island settling and trading game for 2 to 6 players. It runs on one computer or server, and friends join from a browser on their phone or laptop by opening a link. Bots can fill empty seats.

The name, theme, artwork, sounds, card text and maps are original to this project.

## Play

1. Double-click **Play Lanternreach.bat**. Your browser opens the game. Keep the black window open while you play.
2. Enter your name and choose **Start a new game**.
3. Tap **Share link** or **QR code** in the lobby. Friends open it, type a name and tap **I’m ready**. Anyone who arrives after the start can watch.
4. Pick a map and any twists, add bots if you like, and start.

It needs [Node.js](https://nodejs.org) 20 or newer. The first launch downloads one small package (`ws`). After that it works without internet.

### Building

The **Build costs** card shows the price of a road, town, castle and reach card, what you still need, and how many you have left. Press **Build**, pick one of the white rings on the board, and press the green tick. Before you confirm, the bar at the bottom shows what that spot would earn.

With five or six players there is also an extra building turn. When someone ends their turn, the third player to their left can build, buy or play a card, and trade with the bank before the next roll.

### Trading

Press **Trade** and choose the bank or the players. With the bank, tap the card you give and the full price is taken for you: 4 of a kind, or 3 or 2 if you have a harbour. Cards you don't have enough of can't be picked. Then tap the card you get.

### If friends cannot connect

- Everyone must be on the same network. Guest Wi-Fi often blocks devices from seeing each other.
- The first time you run it, Windows may ask whether Node.js can use the network. It has to be allowed for the type of network you are on (private or public).
- Other security software on the host computer can block it too.

The Wi-Fi link uses plain `http` and is only meant for a network you trust. To play over the internet, use the steps below instead of opening the port on your router.

## Play over the internet

Lanternreach is an ordinary Node program, so any computer or server that runs Node 20 or newer can host it:

```
npm install --omit=dev
npm start
```

Then put an HTTPS reverse proxy or tunnel in front of port 4780. It has to pass WebSockets through (nginx needs the `Upgrade` and `Connection` headers set for that) and send `X-Forwarded-For`, so that visitors are told apart. With [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), for example, install `cloudflared` and a temporary public address is one command:

```
cloudflared tunnel --url http://localhost:4780
```

Leave that window open and **wait about a minute** before opening the public address it prints. A new address takes a little while to start working, and opening it too early can make your computer remember “not found” for a minute or so. If that happens, wait a minute and reload.

Start the game at that public address, and the share link will be right. If you open the game at `localhost` instead, set `PUBLIC_URL` so that invites use the public address.

That temporary address changes every time the tunnel starts. Old invites then stop working and players lose their seats, so use a tunnel or proxy with a fixed address for games you want to come back to. The game stops when its window closes; on a server, run it as a service or with a process manager.

| Setting | What it does | Usual value |
|---|---|---|
| `PORT` | Port to listen on | 4780 |
| `HOST` | Address to listen on. Use `127.0.0.1` when a proxy on the same machine is the only way in | 0.0.0.0 |
| `PUBLIC_URL` | Address to put in invite links, such as `https://play.example.com` | the address you opened, or your Wi-Fi address if you opened `localhost` |
| `LANTERN_SAVES` | Folder for saved games | `saves` |

Games live in the memory of one process, so run a single copy, not several behind a load balancer. It cannot run on Cloudflare Workers or similar platforms, which do not keep a program running.

Each visitor is limited in how fast they can create, join and act. Empty lobbies close after 3 hours, finished games after 2 days, and unfinished games after 30 days without anyone in them. Closing a game deletes its save.

## Maps

| Map | Players | |
|---|---|---|
| Hearth Isle | 2–4 | One round island |
| The Crescent | 3–4 | A curved shore with many harbours |
| Twin Sisters | 3–4 | Two highlands joined by a neck of land |
| The Long Strand | 3–4 | A thin ribbon |
| The Drowned Crown | 3–4 | A ring with a lagoon |
| Three Embers | 3–4 | Three islands with ferry crossings |
| The Great Reach | 5–6 | A broad landmass |
| The Atoll | 5–6 | A huge ring |
| Wild Coast | 2–6 | A new coastline every game |
| Wild Isles | 3–6 | New islands every game |

Terrain, numbers and harbours are shuffled every time. A board code brings the same board back.

**Twists:** uncharted waters (part of the map starts hidden), shifting tides (numbers move on a 7), gentle fog (protects players who are behind), even dice (less streaky rolls), pure-chance layouts, and a win target from 6 to 16.

## Good to know

- Tips and animations can be turned off in the menu during a game.
- Games save to the `saves` folder as you play. Restart the server and they appear on the home screen of anyone who was in them.
- If someone drops out, the host can open the menu and let a bot play for them. They take over again when they reconnect. If the host drops out for a minute during a game, another player can do this until the host is back.
- To share one computer, open the game in two browser tabs. Each tab is its own player. Browsers cope with up to five tabs; use a second browser beyond that.
- To use a different port, run `set PORT=5000` in Command Prompt or `$env:PORT=5000` in PowerShell, and then `node server.js`.

## For tinkering

| | |
|---|---|
| `public/engine/` | Rules, maps and bots. Shared by the server and the browser |
| `server.js` | Rooms, saving and live updates |
| `public/` | The interface. `app.js` runs the screens, `board.js` draws the board, `motion.js` and `hand.js` animate, `guide.js` holds the tips. `table.css` lays out the game screen, `board.css` styles the board and `style.css` covers the rest |
| `test/` | `npm test` checks the rules and plays full bot games on every map (needs Node 22 or newer) |
