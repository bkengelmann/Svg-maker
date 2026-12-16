const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
(async()=>{ const b=await chromium.launch({executablePath:process.env.CHROME}); const p=await b.newPage({viewport:{width:500,height:500}});
 const dir=process.argv[2]; const files=fs.readdirSync(dir).filter(f=>f.endsWith('.svg'));
 let html='<body style="margin:0;background:#ddd;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:6px;width:1250px">';
 for(const f of files){ const svg=fs.readFileSync(path.join(dir,f),'utf8').replace(/<\?xml[^>]*>/,'').replace(/width="[^"]*in" height="[^"]*in"/,'width="300" height="240" preserveAspectRatio="xMidYMid meet"');
   html+=`<div style="background:#fff;padding:4px"><div>${f}</div>${svg}</div>`; }
 await p.setContent(html); await p.setViewportSize({width:1260,height:500}); await p.screenshot({path:path.join(dir,'_contact.png'),fullPage:true}); await b.close(); })();
