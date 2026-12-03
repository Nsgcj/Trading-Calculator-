import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestZoneStops} from '../public/guide/zones/zone-stops.mjs';
const short={side:'short',entry:7392,low:7391.5,high:7392.5,pattern:'vwap-band',tick:.25,intradayLevel:7398,swingLevel:7674.5};
test('bearish scalp, intraday, and swing use separate structural boundaries',()=>{
 const r=suggestZoneStops(short);
 assert.deepEqual([r.scalp.stop,r.intraday.stop,r.swing.stop],[7392.75,7398.50,7675]);
});
test('long buffers round away and respect a more distant swing wick',()=>{
 const r=suggestZoneStops({side:'long',entry:100,low:99.95,high:100.1,pattern:'fvg',tick:.1,intradayLevel:98.95,swingLevel:96,swingWick:95.9});
 assert.deepEqual([r.scalp.stop,r.intraday.stop,r.swing.stop],[99.8,98.7,95.7]);
});
test('reject incorrect edges and do not invent or reuse an invalid intraday level',()=>{
 assert.match(suggestZoneStops({...short,entry:7400}).error,/inside/);
 const r=suggestZoneStops({...short,intradayLevel:7392.25,swingLevel:null});
 assert.equal(r.intraday,null);assert.equal(r.swing,null);
 assert.equal(suggestZoneStops({...short,tick:null}).scalp.stop,null);
 assert.equal(suggestZoneStops({...short,pattern:'vwap',low:7392,high:7392}).scalp.stop,7392.25);
});
