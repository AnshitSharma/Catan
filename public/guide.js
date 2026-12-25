// Short tips for people who have not played before. Each one shows the first time it matters.

const myself = (v) => v.players[v.me];

const TIPS = [
  {
    id: 'town', title: 'Pick a starting spot',
    when: (v) => v.phase === 'setup' && v.current === v.me && v.setup.vertex === null && v.setup.step < v.players.length,
    text: 'Your town earns cards from the tiles it touches. More dots under a number means it is rolled more often. Gold stars mark the strongest spots left. Pick a ring, then press the green tick.',
  },
  {
    id: 'road', title: 'Point your road somewhere useful',
    when: (v) => v.phase === 'setup' && v.current === v.me && v.setup.vertex !== null,
    text: 'You can only build new towns where your roads reach, and never right next to another town. Aim for your next good spot.',
  },
  {
    id: 'town2', title: 'One more town',
    when: (v) => v.phase === 'setup' && v.current === v.me && v.setup.vertex === null,
    text: 'This one pays you a card for each tile it touches straight away. Try to cover the resources your first town misses.',
  },
  {
    id: 'roll', title: 'Every turn starts with a roll',
    when: (v) => v.phase === 'roll' && v.current === v.me,
    text: 'Tiles with that number pay everyone beside them, so you can earn cards on other people’s turns too.',
  },
  {
    id: 'seven', title: 'A 7 was rolled',
    when: (v) => v.phase === 'fog' && v.current === v.me,
    text: 'Move the fog onto a tile that helps someone else. It stops paying, and you take a card from a player beside it.',
  },
  {
    id: 'extra', title: 'An extra building turn',
    when: (v) => v.phase === 'main' && v.current === v.me && !v.legal.can.offer,
    text: 'With five or six players you get a short turn between your own. Build, buy a card or trade with the bank, then press Done.',
  },
  {
    id: 'build', title: 'You can afford something',
    when: (v) => v.phase === 'main' && v.current === v.me && ['road', 'town', 'castle', 'buy'].some((k) => v.legal.can[k]),
    text: 'A green button on the left means you can pay for it now. Towns are worth 1 point and castles are worth 2.',
  },
  {
    id: 'trade', title: 'Short of something?',
    when: (v) => v.phase === 'main' && v.current === v.me && v.legal.can.offer && myself(v).handSize > 0,
    text: 'Faded pictures in the build costs are cards you still need. Tap Trade to swap for them, or end your turn.',
  },
  {
    id: 'offer', title: 'Someone wants to trade',
    when: (v) => v.trade && v.trade.from !== v.me && !v.trade.replies[v.me],
    text: 'Accept, decline, or send back a different deal. Saying no costs you nothing.',
  },
  {
    id: 'cards', title: 'You hold a reach card',
    when: (v) => v.phase === 'main' && v.current === v.me && v.legal.cards.length > 0,
    text: 'You can play one a turn. Tap it to read what it does.',
  },
  {
    id: 'close', title: 'Nearly there',
    when: (v) => v.phase !== 'over' && myself(v).light >= v.options.target - 2 && v.turn > 0,
    text: 'You win the moment you reach the target on your own turn. Longest road and most Fog Wardens are worth 2 points each.',
  },
];

export const nextTip = (view, seen) => TIPS.find((t) => !seen.has(t.id) && t.when(view)) || null;
