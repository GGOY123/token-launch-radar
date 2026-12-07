# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/GGOY123/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/GGOY123/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over a sealed DefiLlama snapshot (758 protocols, 2026-11-14): 198 protocols that record no token and are not wrapped, staked or bridged products of one that trades, ranked by implied launch value. The value model prices each record on a size curve: the market-cap-per-TVL multiple fitted by least squares to 61 live-token peers at scale falls as TVL grows (log10 multiple = 3.1211 − 0.4909 × log10 TVL), shifted by a per-sector offset shrunk toward the curve, then adjusted only by terms that survived the held-out tests — a split-half test (median error ×2.81) and a walk-forward test on later-listed peers (×2.41) gate the terms, and a third test, leave-one-category-out cross-validation (×3.25), is reported alongside. Terms are kept only when removing them worsens both gating tests; a hash-noise placebo swung as wide as the strongest real term is run through the same gate and refused (kept 4 of 8 terms: growth and size for value, growth and age for odds; maturity, chain breadth, odds scale and odds breadth were dropped). A launch-odds model (category launched-share base rates with the kept growth and age terms) gives every row an expected value, and each row carries a costed farm verdict — expected reward (5% farmer allocation, farmers holding 2% of TVL) minus nine-step plan gas minus 4.3% T-bill carry — graded Farm, Thin or Skip with net dollars per hour, plus a sensitivity band showing how the verdict counts move if the farmer allocation were 2.5% or 10%. Every row carries a range from the curve's residual quartiles, a confidence grade, and a nine-step dated farm plan with day, cost, time and transaction count per step. The dashboard is a static page with a self-check strip on the cover (758/758 accounted, watchlist 40/40, all three held-out errors, terms kept), a sortable, filterable board, a farm-verdicts view with a budget slider that re-prices every verdict at the reader's capital, the live comps behind every multiple, four coverage lanes reconciling all 758 records, a method page stating every constant and all three tests, and a detail page per protocol that recomputes its own value and verdict in the browser.

## Run it

```sh
node main.ts --input <snapshot.json> --output <output-dir>
# writes board.json, data.js, dashboard/, screenshots/ and dossier.json
# then open <output-dir>/dashboard/index.html in a browser (no network needed)
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=ggoy123&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
