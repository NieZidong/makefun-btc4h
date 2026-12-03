import { runBars, USDC_RAW } from './vendor/makefun-bars.ts';

let average = 0;
let peak = 0;
let lastFill = -1;

await runBars({
  onBatch(state, batch) {
    const bar = batch.bars.find(b => b.symbol === 'CBBTC');
    const age = batch.seq - state.warmupBars;
    if (batch.fills.some(f => f.status === 'filled')) lastFill = age;
    if (!bar) return [];
    const price = Number(bar.c);
    average = average ? average + (price - average) / 30 : price;
    if (age < 0 || age % 240 === 239) return [];
    const symbol = bar.symbol;
    const qty = state.positions.get(symbol)?.qty ?? 0n;
    const amount = 105n * USDC_RAW;
    const impact = Number(state.impactBps(symbol, amount));
    const cost = (state.hello.fees.fee_bps + state.hello.fees.slippage_bps + impact + 1) / 10000;
    const discount = average / price - 1;
    const overdue = age - lastFill >= 9;
    const max_slippage_bps = 150;
    if (!qty) peak = price;
    peak = Math.max(peak, price);
    if (state.cash >= amount && ((discount > 2 * cost && state.cash > state.equity / 3n) || (overdue && !qty))) {
      return [{ side: 'buy', symbol, notional_quote_units: amount, max_slippage_bps }];
    }
    if (qty && (discount < -2 * cost || (peak / price > 1.004 && discount < 0) || overdue)) {
      return [{ side: 'sell', symbol, qty, max_slippage_bps }];
    }
    return [];
  },
});
