import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {BarsState} from '../vendor/makefun-bars.ts';
import {strategy} from '../strategy.ts';

const kit=path.resolve(process.argv[2]);
const cli=fs.readFileSync(path.join(kit,'cli/makefun.mjs'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bars-test-'));
try {
  // Export the bundled official class from a temporary copy; do not modify its implementation.
  const file=path.join(tmp,'engine.mjs');
  fs.writeFileSync(file,Buffer.concat([cli,Buffer.from('\ninit_engine3(); export {BarsEngine};\n')]));
  const {BarsEngine}=await import(pathToFileURL(file).href);
  const manifest=JSON.parse(fs.readFileSync(path.join(kit,'dataset/manifest.json')));
  const spec=manifest.symbols[0], raw=fs.readFileSync(path.join(kit,'dataset',spec.file));
  if(createHash('sha256').update(raw).digest('hex')!==spec.sha256)throw Error('bar file digest mismatch');
  const bars=gunzipSync(raw).toString().trim().split('\n').map(JSON.parse);
  const {symbol,mint,price_scale,qty_scale}=spec, meta={symbol,mint,price_scale,qty_scale};
  function replay(offset,n){
    const slice=bars.slice(offset,offset+n), first=slice[0].t;
    const ds={interval:'1m',sha256:manifest.dataset_sha256,window:{start_ms:first-60000,end_ms:slice.at(-1).t,bars:n},symbols:[{...meta,bars:slice}]};
    const hello={type:'hello',protocol:'agent-fun/bars-replay/v1',seed:'1',symbols:[meta],capital:{quote:'USDC',quote_scale:6,quote_units:'1000000000'},bar_interval:'1m',first_close_ms:first,caps:{max_open_positions:1,max_orders_per_bar:16,max_weight_bps:10000,shorts:false,leverage:false},fees:{fee_bps:4,slippage_bps:2,min_notional_quote_units:'100000000'},latency_bars:1};
    const engine=new BarsEngine(ds,hello),state=new BarsState(hello),act=strategy();
    for(let b;(b=engine.nextBatch());){state.applyBatch(b);const orders=state.toOrders(act(state,b));state.recordOrders(orders);engine.submit({type:'reply',seq:b.seq,orders});}
    const {run}=engine.finish();if(run.aborted)throw Error(run.aborted);
    let peak=1e9,dd=0;for(const point of run.equity){const e=+point.equity_quote_units;peak=Math.max(peak,e);dd=Math.max(dd,1-e/peak);}
    return {offset,trades:run.per_symbol[0].trades,pnl:Number(run.per_symbol[0].pnl_quote_units)/1e6,drawdown:dd,minBuy:Math.min(...run.resolutions.filter(x=>x.side==='buy'&&x.status==='filled').map(x=>Number(x.notional_quote_units)/1e6)),rejected:run.resolutions.filter(x=>x.status==='rejected').length};
  }
  const full=replay(0,bars.length);console.log({full});
  let runs=[];const stride=Number(process.argv[3]??1);
  for(let i=0;i<=bars.length-240;i+=stride)runs.push(replay(i,240));
  const summary={windows:runs.length,minTrades:Math.min(...runs.map(x=>x.trades)),maxDD:Math.max(...runs.map(x=>x.drawdown)),minBuy:Math.min(...runs.map(x=>x.minBuy)),rejected:runs.reduce((s,x)=>s+x.rejected,0)};
  console.log(summary);console.log(runs.filter(x=>x.offset%240===0));
  if(full.pnl<=0||full.rejected||summary.minTrades<20||summary.maxDD>.25||summary.minBuy<100||summary.rejected)process.exitCode=1;
}finally{fs.unlinkSync(path.join(tmp,'engine.mjs'));fs.rmdirSync(tmp);}
