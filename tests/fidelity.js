// Render each traced SVG back to pixels and compare with the mask it should match.
const { chromium } = require('playwright'); const fs = require('fs');
globalThis.self = globalThis; require('../vendor/potrace.js'); const E = require('../engine.js');
function load(n){ const b=fs.readFileSync(__dirname+'/samples/'+n+'.rgba'); const w=b.readUInt32LE(0),h=b.readUInt32LE(4); return {width:w,height:h,data:new Uint8ClampedArray(b.buffer,b.byteOffset+8,w*h*4)}; }
const cases=[['logo',{smooth:0,cleanup:0}],['sticker',{cut:'shape',smooth:0,cleanup:0}],['silhouette',{smooth:0,cleanup:0}],['logo',{}],['silhouette',{cut:'shape'}]];
(async()=>{ const b=await chromium.launch({executablePath:process.env.CHROME}); const p=await b.newPage(); let fails=0;
 for(const [n,o] of cases){ const img=load(n); const r=E.process(img,o);
   // expected mask, same crop
   let m; const t=E._t;
   if(o.cut==='shape') m=t.shapeMask(img,30); else { const th=r.threshold; m=new Uint8Array(img.width*img.height); for(let i=0;i<m.length;i++){const d=img.data; const L=0.2126*d[i*4]+0.7152*d[i*4+1]+0.0722*d[i*4+2]; m[i]=d[i*4+3]>=128&&L<=th?1:0;} }
   let x0=1e9,y0=1e9,x1=-1,y1=-1; for(let y=0;y<img.height;y++)for(let x=0;x<img.width;x++)if(m[y*img.width+x]){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
   const W=r.px.w,H=r.px.h;
   const got=await p.evaluate(async({svg,W,H})=>{ const s=svg.replace(/width="[^"]*" height="[^"]*"/,`width="${W}" height="${H}"`); const im=new Image(); im.src='data:image/svg+xml;base64,'+btoa(s); await im.decode(); const c=document.createElement('canvas'); c.width=W;c.height=H; const x=c.getContext('2d'); x.drawImage(im,0,0); return Array.from(x.getImageData(0,0,W,H).data.filter((v,i)=>i%4===3)); },{svg:r.svg,W,H});
   let inter=0,uni=0; for(let y=0;y<H;y++)for(let x=0;x<W;x++){ const a=got[y*W+x]>=128?1:0; const e=m[(y+y0)*img.width+x+x0]||0; if(a&&e)inter++; if(a||e)uni++; }
   const iou=inter/uni; const pass=iou>(o.smooth===0?0.97:0.94); if(!pass)fails++;
   console.log((pass?'ok   ':'FAIL ')+n+' '+JSON.stringify(o)+' IoU '+iou.toFixed(4)+' crop '+W+'x'+H+' vs '+(x1-x0+1)+'x'+(y1-y0+1));
 }
 await b.close(); process.exit(fails?1:0); })();
