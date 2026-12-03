import { runBars, USDC_RAW } from './vendor/makefun-bars.ts';

const lot = 105n * USDC_RAW;
const recentFills: number[] = [];
let average = 0;
let highWater = 0n;

await runBars({
  onBatch(state, batch) {
    const age = batch.seq - state.warmupBars;
    for (const fill of batch.fills) {
      if (fill.status === 'filled') recentFills.push(age);
    }
    while (recentFills.length > 20) recentFills.shift();
    const bar = batch.bars.find(b => b.symbol === 'CBBTC');
    if (!bar) return [];
    const price = Number(bar.c);
    average += average ? (price - average) * 2 / 16 : price;
    if (age < 0 || age % 240 === 239) return [];
    if (state.equity > highWater) highWater = state.equity;

    // Leave spare bars for the one-bar delay and occasional recording gaps.
    const due = recentFills.length < 20
      ? age >= 210 + recentFills.length
      : age - recentFills[0] >= 228;
    const symbol = bar.symbol;
    const position = state.positions.get(symbol);
    const qty = position?.qty ?? 0n;
    const value = state.value(symbol, qty);
    const impact = Number(state.impactBps(symbol, lot) ?? 0n);
    const cost = state.hello.fees.fee_bps + state.hello.fees.slippage_bps + impact;
    const dip = (1 - price / average) * 10000;
    const stressed = state.equity * 100n < highWater * 85n;
    const max_slippage_bps = 150;
    if (state.cash >= lot && ((!stressed && dip > 14 + cost) || (due && value < 10n * USDC_RAW))) {
      return [{ side: 'buy', symbol, notional_quote_units: lot, max_slippage_bps }];
    }
    if (!position || !value) return [];
    if (stressed || value * 10000n > position.cost * BigInt(10060 + impact)) {
      return [{ side: 'sell', symbol, qty, max_slippage_bps }];
    }
    if (due) {
      const slice = qty * (50n * USDC_RAW) / value;
      return [{ side: 'sell', symbol, qty: slice < qty ? slice : qty, max_slippage_bps }];
    }
    return [];
  },
});
