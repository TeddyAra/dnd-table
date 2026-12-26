# D&D Table

A shared drawing board to play D&D on, in the browser: drawings, tokens, initiative, spell areas,
notes and monsters. The DM hosts, players join with the room code.

Sessions are saved in the DM's own browser. There is no server and there are no accounts;
players connect to the DM directly (PeerJS).

## Working on it

```
npm install
npm run dev      # start it locally
npm run build
```

Pushing to `main` publishes the site with GitHub Actions.

There used to be a character sheet with dice too. It was taken out, and is still in the git history
(commit `070bb3b`).

## Monsters

`src/data/` has the monsters from the free System Reference Documents, so not every monster from the books.

This work includes material from the System Reference Document 5.1 ("SRD 5.1") and the System Reference
Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at
<https://www.dndbeyond.com/srd>. The SRD 5.1 and the SRD 5.2.1 are licensed under the Creative Commons
Attribution 4.0 International License, available at
<https://creativecommons.org/licenses/by/4.0/legalcode>. The material was converted and shortened for this site.

The data was put together from [5e-database](https://github.com/5e-bits/5e-database) (MIT license) and
[Open5e](https://open5e.com).

This site is not affiliated with, endorsed or sponsored by Wizards of the Coast.
