globalThis.self = globalThis; require('../vendor/potrace.js'); const E = require('../engine.js'); const fs=require('fs');
function load(n){ const b=fs.readFileSync(__dirname+'/samples/'+n+'.rgba'); const w=b.readUInt32LE(0),h=b.readUInt32LE(4); return {width:w,height:h,data:new Uint8ClampedArray(b.buffer,b.byteOffset+8,w*h*4)}; }
const OUT=process.env.OUT||'/tmp/svgout'; fs.mkdirSync(OUT,{recursive:true});
for (const [k,st,sk] of [[3,false,true],[3,true,true],[3,false,false],[4,false,true]]) { const r=E.process(load('mascot'),{mode:'multi',colors:k,stacked:st,skipBg:sk}); console.log('mascot',k,'stacked',st,'skipBg',sk,r.ms+'ms',r.layers.map(l=>l.color+':'+l.pieces).join(' ')); fs.writeFileSync(OUT+`/mascot_${k}_${st}_${sk}.svg`,r.svg); }
