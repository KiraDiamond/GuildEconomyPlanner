# Guild Economy Planner

An independent browser app for planning Wynncraft guild territories, upgrades, and hourly resource balances. The project is maintained by KiraDiamond and has no server or build step.

## Use the planner

- **Cards** shows each territory’s production, treasury, and buffs. Add territories individually, import live ownership by guild, or load any of the 16 presets. Search by name, active buff, or produced resource. Double-click the search field to cycle modes or a card to edit it. The Treasury control applies a manual or reported live tier to all territories or the selection.
- **Atlas** draws territory boundaries and connections, with an optional terrain layer. Pan by dragging and use the wheel or map buttons to zoom. Click a territory to inspect its neighbors, or double-click to add it to the claim or edit it.
- **FFA queue** groups the 41 selected FFA territories into connected areas. It estimates the per-territory range and total based on your claim, HQ, and the foreign transit tax you enter.
- **Share plan** creates a compressed link in the browser. Plans also save locally and can be imported or exported as JSON.

## Data and calculation notes

The map catalog contains territory names, locations, connections, and base production derived from a snapshot of the [public Wynncraft territory endpoint](https://docs.wynncraft.com/modules/guild/list-guild-territories). Live guild import reads public territory ownership and reported treasury tiers from [Wynnmap’s territory feed](https://wynnmap.zatzou.com/api/v3/terr/state) when requested. The terrain layer loads world tiles from [Wynntils Static-Storage](https://github.com/Wynntils/Static-Storage/tree/c475178b0dac3f8b31a23b71309b2813fa855f89/Reference/maps) under its [MIT license](WYNNTILS-LICENSE.txt).

The cards take inspiration from dukioooo’s [WynnData](https://forums.wynncraft.com/threads/dern-1-19-map-updated.257040/), which EcoSim credits for the territory box design. The Wynntils notice covers the terrain assets.

The ledger uses the published [Wynncraft guild war rules](https://wynncraft.wiki.gg/wiki/War) for tower upkeep, production upgrades, and attack pricing. Treasury applies a flat planning bonus at the selected tier. For bonus upkeep that has no published rate in those rules, enter the combined in-game hourly cost for that resource under **Extra upkeep per hour**. The ledger marks balances with missing bonus upkeep. The FFA estimator assumes one tax rate for all foreign transit territories and holds ownership constant while pricing an area.

The planner uses its own JSON and share formats. This is a community tool unaffiliated with Wynncraft Studios, Mojang, or Microsoft.

## Run locally

Serve this directory over HTTP and open `index.html`. For example, with Python installed, run `python -m http.server 8000` and open [localhost:8000](http://localhost:8000/). A current browser with native compression streams is required for share links.
