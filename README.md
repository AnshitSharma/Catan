# Lanternreach

A private hex-island settling and trading game for 2 to 6 players. It runs on one computer, and friends on the same Wi-Fi join from a browser on their phone or laptop. Bots can fill empty seats.

The name, theme, artwork, sounds, card text and maps are original to this project.

## Play

1. Double-click **Play Lanternreach.bat**. Your browser opens the game. Keep the black window open while you play.
2. Enter your name and choose **Start a new game**.
3. Send friends the link shown in the lobby, or have them open it and type the four-letter code.
4. Pick a map and any twists, add bots if you like, and start.

It needs [Node.js](https://nodejs.org) 20 or newer. There is nothing else to install, and it works without internet.

### If friends cannot connect

- Everyone must be on the same network. Guest Wi-Fi often blocks devices from seeing each other.
- The first time you run it, Windows may ask whether Node.js can use the network. It has to be allowed for the type of network you are on (private or public).
- Other security software on the host computer can block it too.

The link uses plain `http` and is only meant for a network you trust. Do not open the port to the internet.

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

- Games save to the `saves` folder as you play. Restart the server and they appear on the home screen of anyone who was in them.
- If someone drops out, the host can open the menu and let a bot play for them. They take over again when they reconnect.
- To share one computer, open the game in two browser tabs. Each tab is its own player. Browsers cope with up to five tabs; use a second browser beyond that.
- To use a different port: `set PORT=5000` and then `node server.js`.

## For tinkering

| | |
|---|---|
| `public/engine/` | Rules, maps and bots. Shared by the server and the browser |
| `server.js` | Rooms, saving and live updates |
| `public/` | The interface. `board.js` draws the board and `icons.js` holds the icons |
| `test/` | `npm test` checks the rules and plays full bot games on every map |
