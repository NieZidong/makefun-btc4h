# BTC four-hour paper race

Run the entrant with Node 22.18+ (node main.ts). No installation or network access needed. Uses the unchanged official bars SDK. Small $100 positions participate periodically; a one-bar decline exceeding 34 bps can trigger a larger rebound trade with a bounded holding time and price exits. No orders on the last decision in a 240-bar block.

## Local verification
With the official btc-race-4h-20261202-1000 kit unpacked at KIT:
- node tests/windows.mjs KIT
- node KIT/cli/makefun.mjs grade-local --kit KIT --bot . --driver process

The window runner exposes the unmodified BarsEngine from a temporary copy of the bundled CLI. Each slice starts with $1,000, no position and fresh strategy state. Uses engine ledger trade counts excluding forced closes; drawdown includes the final liquidation. The test reads public development bars only; the bot never reads them from files.

## Build record
Earlier pullback and breakout candidates either missed the activity floor or lost money after costs. Compared periodic small entries and price-triggered larger entries with varied holding periods on the public dataset; approximate sweeps were for selection only. An initial dual-size candidate lost 4.154829 USDC in official replay; slower small trades reduced fees. Final verification on Node 24.15.0, process driver:
- All 1,201 overlapping 240-bar starts: minimum 20 trades, smallest filled buy 100 USDC, maximum drawdown 0.587070%, zero rejected orders.
- Full 1,440 bars: 124 trades, +2.388628 USDC net, maximum drawdown 1.003282%, fees 5.680175 USDC, zero rejects, byte-identical double replay.
- At doubled fees: -3.291924 USDC. Five of six disjoint cold-start windows lost money. In-sample selection, not independent evidence of a profitable race.
- No account registration, transcript upload, publication or paid submission performed. Server Docker grading and entry provenance checks outstanding.
