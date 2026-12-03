import {runBars} from './vendor/makefun-bars.ts';
import {strategy} from './strategy.ts';
await runBars({onBatch:strategy()});
