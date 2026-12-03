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
  function replay(offset,n,warm=0,gaps=[]){
    const slice=bars.slice(offset,offset+n+warm), first=slice[0].t;
    const ds={interval:'1m',sha256:manifest.dataset_sha256,window:{start_ms:first-60000,end_ms:slice.at(-1).t,bars:n+warm},symbols:[{...meta,bars:slice.filter((_,i)=>!gaps.includes(i-warm))}]};
    const hello={type:'hello',protocol:'agent-fun/bars-replay/v1',seed:'1',symbols:[meta],capital:{quote:'USDC',quote_scale:6,quote_units:'1000000000'},bar_interval:'1m',first_close_ms:first,caps:{max_open_positions:1,max_orders_per_bar:16,max_weight_bps:10000,shorts:false,leverage:false},fees:{fee_bps:4,slippage_bps:2,min_notional_quote_units:'100000000'},...(warm?{warmup_bars:warm}:{}),latency_bars:1};
    const engine=new BarsEngine(ds,hello),state=new BarsState(hello),act=strategy();
    for(let b;(b=engine.nextBatch());){state.applyBatch(b);const orders=state.toOrders(act(state,b));state.recordOrders(orders);engine.submit({type:'reply',seq:b.seq,orders});}
    const {run}=engine.finish();if(run.aborted)throw Error(run.aborted);
    let peak=1e9,dd=0;for(const point of run.equity){const e=+point.equity_quote_units;peak=Math.max(peak,e);dd=Math.max(dd,1-e/peak);}
    return {offset,last:run.action_log.replies.at(-1).orders.length,warmOrders:run.action_log.replies.slice(0,warm).reduce((s,r)=>s+r.orders.length,0),otherReject:run.resolutions.filter(x=>x.status==='rejected'&&x.reason!=='no_bar').length,trades:run.per_symbol[0].trades,pnl:Number(run.per_symbol[0].pnl_quote_units)/1e6,drawdown:dd,minBuy:Math.min(...run.resolutions.filter(x=>x.side==='buy'&&x.status==='filled').map(x=>Number(x.notional_quote_units)/1e6)),rejected:run.resolutions.filter(x=>x.status==='rejected').length};
  }
  const full=replay(0,bars.length);console.log({full});
  for(const [name,warm,gaps] of [
    ['normal',0,[]], ...[1,2,3,4].flatMap(k=>[
      ['gap-spaced-'+k,0,[18,65,111,180].slice(0,k)],
      ['gap-cluster-'+k,0,Array.from({length:k},(_,i)=>18+i)]
    ]),['gap-fill-targets',0,[16,38,60,82]],['tail4',0,[236,237,238,239]],['warm15',15,[]],['warm60',60,[]],['warm15+4',15,[18,65,111,180]]
  ]){
    const rows=[];
    for(let i=0;i<=bars.length-240-warm;i+=Number(process.argv[3]??1))rows.push(replay(i,240,warm,gaps));
    const sum=k=>rows.reduce((a,r)=>a+r[k],0), min=k=>Math.min(...rows.map(r=>r[k]));
    const summary={name,windows:rows.length,minTrades:min('trades'),lastOrders:sum('last'),warmOrders:sum('warmOrders'),rejects:sum('rejected'),nonGapRejects:sum('otherReject'),maxDD:Math.max(...rows.map(r=>r.drawdown)),minBuy:min('minBuy')};
    console.log(JSON.stringify(summary));
    if(summary.minTrades<20||summary.maxDD>.25||summary.minBuy<100||summary.nonGapRejects||summary.warmOrders||summary.lastOrders)process.exitCode=1;
  }
  if(full.pnl<=0||full.rejected)process.exitCode=1;
}finally{fs.unlinkSync(path.join(tmp,'engine.mjs'));fs.rmdirSync(tmp);}

