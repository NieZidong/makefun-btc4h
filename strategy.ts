import type {Batch, BarsState, BuyInput, SellInput} from './vendor/makefun-bars.ts';

// Create a new signal history for each independent feed.
export function strategy(){
  let idle=0, age=0, coreEntry=0;
  
  return (s:BarsState,b:Batch):(BuyInput|SellInput)[]=>{
    const bar=b.bars[0]; if(!bar || s.warmingUp)return [];
    const symbol=bar.symbol, close=Number(bar.c), held=s.positions.get(symbol);
    // Orders on the last decision of a four-hour block cannot fill within that block.
    for(const fill of b.fills){
      if(fill.status!=='filled')continue;
      if(fill.side==='buy'){
        age=0;
        if(BigInt(fill.notional_quote_units)>100000000n)coreEntry=Number(fill.price);
      }else {idle=0;coreEntry=0;}
    }
    if(!held)coreEntry=0; if((b.seq+1-(s.hello.warmup_bars??0))%240===0)return [];
    const small=100000000n;
    // Increase exposure on a sharp one-bar selloff. Reserve cash for rounding.
    if(!coreEntry && close<Number(bar.o)*0.9966 && s.cash>small+1000000n){
      const spare=s.cash-1000000n;
      return [{side:'buy',symbol,notional_quote_units:spare<950000000n?spare:950000000n,max_slippage_bps:150}];
    }
    if(held){
      age++;
      if(coreEntry ? age>=15 || close<=coreEntry*0.997 || close>=coreEntry*1.014 : age>=5)
        return [{side:'sell',symbol,qty:held.qty,max_slippage_bps:150}];
    }else if(++idle>=16){
      if(s.cash>=small)return [{side:'buy',symbol,notional_quote_units:small,max_slippage_bps:150}];
    }
    return [];
  };
}


