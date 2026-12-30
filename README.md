# Dust Line

A first-person team shooter that runs in the browser: 4 maps, 26 weapons, bots, online play and your own pictures on faces, outfits and guns.

**Play in the browser:** https://mark00s02.github.io/Shooter_Game/

To run your own copy instead:

1. Install [Node.js](https://nodejs.org) (version 20 or newer).
2. Double-click `play.bat`, or run `npm ci` and then `npm start`.

## Modes

- **Team deathmatch:** first team to 40 kills, or the most kills when the match clock runs out.
- **Plant the bomb:** first team to win 5 rounds, or the most rounds when the match clock runs out. Hold `E` at site A or B to plant or defuse. Teams swap sides every 2 rounds.

The match clock can be 3, 5, 7, 10 or 15 minutes. The full key list is in the menu.

## Playing online

Friends only need the link above, or their own copy of the game.

1. One person opens **Online**, chooses **Open a room** and shares the 5-character room code.
2. Friends open **Online**, type the code and join. They can join before or during a match.
3. The host picks the map and mode and starts. Bots fill the empty places.

The match runs in the host's browser, so it ends if the host closes the page. Players connect directly to each other, which lets them see each other's IP address: share codes only with people you know. The public PeerJS server introduces the players. Some strict networks block direct connections.

## Skins

Open **Skins** to put a picture on enemy or teammate faces, outfits and guns, or on your own gun. Pictures stay in your browser: they are not uploaded, and other players do not see them.

## Development

The website is the `gh-pages` branch: the game files plus the libraries from `node_modules`. It does not update when `main` changes, so push it again after a change.

`npm test` plays whole bot matches without graphics on every map and checks the rules. Asset authors and licences are in [CREDITS.md](CREDITS.md).
