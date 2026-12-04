# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/GGOY123/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/GGOY123/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over a sealed DefiLlama snapshot (758 protocols, 2026-11-14): 198 protocols that record no token and are not wrapped, staked or bridged products of one that trades, ranked by implied launch value. The value model prices each record at the market-cap-per-TVL multiple the market pays for comparable live-token protocols at scale (61 peers, category and sector medians shrunk toward the market median), adjusted for dampened 7-day growth, time run with no token, chain breadth and size, and is held-out tested on peers the fit never saw. A launch-odds model (category launched-share base rates adjusted by scale, growth, age and breadth) gives every row an expected value, and farm priority follows it. Every row carries a range from peer quartiles, a confidence grade, and a seven-step farm plan with costs and times. The dashboard is a static page with a sortable, filterable board, a farm-first view, the live comps behind every multiple, four coverage lanes reconciling all 758 records, a method page stating every constant, and a detail page per protocol that recomputes its own value in the browser.

## Run it

```sh
node main.ts --input <snapshot.json> --output <output-dir>
# writes board.json, data.js, dashboard/, screenshots/ and dossier.json
# then open <output-dir>/dashboard/index.html in a browser (no network needed)
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=ggoy123&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
