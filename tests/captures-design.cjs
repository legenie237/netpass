const { chromium } = require('playwright');const fs=require('fs');
const [OUT,only]=process.argv.slice(2);const B='http://localhost:3990';fs.mkdirSync(OUT,{recursive:true});
const PW={admin:fs.readFileSync('/tmp/np-admin-pw','utf8').trim(),paul:fs.readFileSync('/tmp/np-paul-pw','utf8').trim(),'awa.ngo-ebe':'awaawa12',zoe:'zoezoe12'};
const JOBS=[['paul','accueil'],['paul','vendre'],['paul','ventes'],['paul','reseau'],['paul','compte'],['awa.ngo-ebe','accueil'],['awa.ngo-ebe','argent'],['admin','accueil'],['admin','reseau'],['admin','compte'],['zoe','vendre']];
(async()=>{const b=await chromium.launch();
for(const theme of ['sombre','clair'])for(const size of [[390,844,'tel'],[1280,860,'pc']]){let cur,ctx,p;
 for(const [who,tab] of JOBS){ if(size[2]==='pc'&&(theme==='sombre'&&0))continue; const name=`${who.split('.')[0]}-${tab}-${size[2]}-${theme}`; if(only&&!new RegExp(only).test(name))continue;
  if(cur!==who){ctx&&await ctx.close();ctx=await b.newContext({viewport:{width:size[0],height:size[1]},deviceScaleFactor:size[2]==='tel'?2:1.5,locale:'fr-FR'});cur=who;
   const r=await ctx.request.post(B+'/api/v1/portal/login',{data:{login:who,password:PW[who]}});if(!r.ok()){console.log('LOGIN',who,r.status(),await r.text());}
   p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',name,e.message));await p.addInitScript(t=>{localStorage.setItem('np_theme',t);localStorage.setItem('np_guide_c_vu','1');localStorage.setItem('np_derniers_numeros',JSON.stringify(['677112233','699123456']))},theme);}
  await p.goto(B+'/revendeur?x='+Math.random()+'#'+tab);await p.waitForTimeout(900);
  await p.screenshot({path:`${OUT}/${name}.png`});
  await p.screenshot({path:`${OUT}/${name}-full.png`,fullPage:true});}
 ctx&&await ctx.close();}
await b.close();})();
