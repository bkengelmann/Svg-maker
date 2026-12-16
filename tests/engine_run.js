globalThis.self = globalThis;
require('../vendor/potrace.js'); const E = require('../engine.js');
const fs = require('fs');
function load(n){ const b=fs.readFileSync(__dirname+'/samples/'+n+'.rgba'); const w=b.readUInt32LE(0),h=b.readUInt32LE(4); return {width:w,height:h,data:new Uint8ClampedArray(b.buffer,b.byteOffset+8,w*h*4)}; }
const cases = [
 ['logo',{}],['logo',{cut:'light'}],['silhouette',{cut:'shape'}],['silhouette',{}],['lineart',{}],['lineart',{weight:2}],
 ['photo',{mode:'multi',colors:4}],['photo',{mode:'multi',colors:4,stacked:true}],['photo',{cut:'shape'}],['sticker',{}],['sticker',{cut:'shape'}],['sticker',{mode:'multi',colors:2}]];
const OUT=process.env.OUT||(__dirname+'/out'); fs.mkdirSync(OUT,{recursive:true});
for (const [n,o] of cases){ const r=E.process(load(n),o); const tag=n+'_'+(Object.entries(o).map(e=>e.join('-')).join('_')||'default');
  if(r.error){console.log(tag,'ERROR',r.error);continue;}
  fs.writeFileSync(OUT+'/'+tag+'.svg',r.svg);
  console.log(tag.padEnd(40), r.ms+'ms', 'pieces',r.pieces,'tiny',r.tiny,'thin',r.thin, r.widthIn.toFixed(2)+'x'+r.heightIn.toFixed(2), 'layers',r.layers.map(l=>l.color+':'+l.pieces).join(' '), (r.svg.length/1024).toFixed(0)+'KB', 'thr',r.threshold);
}
