# D&D Table

A D&D character sheet and a shared drawing board to play on, in the browser.

- **Character page** (`index.html`): a full sheet for the 2014 and 2024 rules. Pick a class,
  species, background, feats and spells from the rules, and everything else is worked out.
  Click things to roll them with 3D dice.
- **Map page** (`map.html`): a drawing board the whole table shares, with tokens, initiative,
  spell areas, notes and monsters. The DM hosts, players join with the room code.

Characters and sessions are saved in your own browser. There is no server and there are no accounts;
players connect to the DM directly (PeerJS).

## Working on it

```
npm install
npm run dev      # start it locally
npm test         # check the rules calculations
npm run build
```

Pushing to `main` publishes the site with GitHub Actions.

- `src/rules/`: the rules, without anything about the page. `sheet.js` works out a character sheet,
  `choices.js` what there is to choose, `play.js` damage, resting and casting.
- `src/sheet/`: the character page.
- `src/map/`: the map page.
- `src/data/`: the rules as data, made by `tools/build-rules.mjs`. Don't edit these by hand.

## Rules content

The site only has what is in the free System Reference Documents, so not every subclass, feat,
background or spell from the books.

This work includes material from the System Reference Document 5.1 ("SRD 5.1") and the System Reference
Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at
<https://www.dndbeyond.com/srd>. The SRD 5.1 and the SRD 5.2.1 are licensed under the Creative Commons
Attribution 4.0 International License, available at
<https://creativecommons.org/licenses/by/4.0/legalcode>. The material was converted and shortened for this site.

The data was put together from [5e-database](https://github.com/5e-bits/5e-database) (MIT license) and
[Open5e](https://open5e.com).

This site is not affiliated with, endorsed or sponsored by Wizards of the Coast.

## Custom content

Players can make their own species, subclasses, backgrounds and feats (Characters → Custom content). They are saved in the browser and shared as an exported file, never published with the site.
