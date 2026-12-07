const http=require('http'); const fs=require('fs');
const orders={}; const calls=[]; const hooks={}; const crypto=require('crypto');
function deliver(k,ev,secretOverride){ const h=hooks[k]; if(!h) return Promise.resolve(0);
  const body=JSON.stringify(ev); const t=Math.floor(Date.now()/1000);
  const sig=crypto.createHmac('sha256',secretOverride||h.secret).update(t+'.'+body).digest('hex');
  const u=new URL(h.url); return new Promise(r=>{const rq=http.request({host:'127.0.0.1',port:3990,path:u.pathname,method:'POST',headers:{'content-type':'application/json','Geny-Signature':'t='+t+',v1='+sig}},rs=>{rs.resume();r(rs.statusCode)});rq.end(body);}); }
const plansFor=(k)=>({data:[
 {id:'p1',name:(k.includes('AAAA')?'A-':k.includes('BBBB')?'B-':'M-')+'Pass Jour',wholesale_price:800,public_price:1000,customer_price:{min:900,max:2000,default:1000},modes:['direct','wallet'],duration_value:1,duration_unit:'day'},
 {id:'p2',name:'Pass Semaine',wholesale_price:2000,public_price:2500,customer_price:{min:2200,max:5000,default:2500},modes:['direct','wallet'],duration_value:7,duration_unit:'day'}],operators:['mtn','orange']});
http.createServer((req,res)=>{
  let b=''; req.on('data',c=>b+=c); req.on('end',()=>{
  const k=(req.headers.authorization||'').replace('Bearer ','');
  const tag=k.slice(-4); calls.push(tag+' '+req.method+' '+req.url); fs.writeFileSync(process.argv[2],calls.join('\n'));
  const send=(c,o)=>{res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(o));};
  if(req.url.startsWith('/__emit')){ const q=new URL('http://x'+req.url).searchParams;
    const ev={id:'evt_'+Math.random().toString(36).slice(2),type:q.get('type'),data:{object:{order_ref:q.get('ref')}}};
    if(q.get('setpending')){const o=orders[q.get('key')][q.get('ref')]; if(o){o.status='succeeded';o.final=true;o.code='GENY-TEST-HOOK';}}
    return deliver(q.get('key'),ev,q.get('wrong')?'whsec_wrong':null).then(c=>send(200,{delivered:c}));}
  if(!k) return send(401,{code:'invalid_api_key'});
  orders[k]=orders[k]||{};
  const u=req.url.split('?')[0];
  if(k.startsWith('gk_pay_')){
    if(!u.startsWith('/payouts')) return send(403,{code:'wrong_key_type',error:'Clé de retrait sur une route de vente'});
    if(k.includes('BADK')) return send(401,{code:'invalid_api_key',error:'Clé invalide'});
    if(k.includes('DISA')) return send(403,{code:'payout_api_disabled',error:'Retraits par API non activés'});
    if(k.includes('IPPE')) return send(403,{code:'payout_ip_pending',error:'Adresses IP changées il y a moins d’1 heure'});
    globalThis.P=globalThis.P||{}; const P=globalThis.P; P[k]=P[k]||{};
    if(u==='/payouts'&&req.method==='GET') return send(200,{object:'list',data:Object.values(P[k])});
    if(u==='/payouts'&&req.method==='POST'){ const bd=JSON.parse(b||'{}');
      if(bd.amount>50000) return send(422,{code:'amount_out_of_range',error:'Retrait hors de 500 … 50000',min:500,max:50000});
      if(String(bd.phone).endsWith('9')) return send(402,{code:'insufficient_balance',error:'Gains insuffisants',balance:100,required:bd.amount});
      if(k.includes('SLOW')&&!P[k][bd.payout_ref]){ P[k][bd.payout_ref]={object:'payout',payout_ref:bd.payout_ref,reference:'PO-'+bd.payout_ref,status:'queued',amount:bd.amount,sent:bd.amount-80,fee:80,currency:'XAF',phone:'237'+bd.phone,failure:null,_n:0}; return setTimeout(()=>send(504,{code:'timeout'}),10); }
      if(P[k][bd.payout_ref]) return send(200,P[k][bd.payout_ref]);
      const o={object:'payout',payout_ref:bd.payout_ref,reference:'PO-'+bd.payout_ref,status:'queued',amount:bd.amount,sent:bd.amount-80,fee:80,currency:'XAF',phone:'237'+bd.phone,operator:'mtn',failure:null,_n:0};
      P[k][bd.payout_ref]=o; return send(201,o);}
    const pm=u.match(/^\/payouts\/([^/]+)$/);
    if(pm){ const o=P[k][decodeURIComponent(pm[1])]; if(!o) return send(404,{code:'payout_not_found'});
      o._n++; if(o.status==='queued'||o.status==='processing'){ if(o.phone.endsWith('2')){o.status='failed';o.failure={code:'payout_refused',message:'Numéro refusé par l’opérateur'};} else o.status='succeeded'; }
      return send(200,o);}
    return send(404,{code:'not_found'});
  }
  if(u==='/account') return send(200,{object:'account',id:'pt_'+tag,livemode:false,modes:{direct:true,wallet:true},balances:{currency:'XAF',wallet:50000,earnings:12500},limits:{wallet_spent_today:3000,wallet_daily_cap:null,direct_opened_today:42,direct_daily_cap:500},webhook:{url:'https://netpass01.com/api/webhooks/geny',enabled:true}});
  if(u==='/orders'&&req.method==='GET') return send(200,{object:'list',data:Object.values(orders[k]),has_more:false});
  if(u==='/ledger'||u==='/events') return send(200,{object:'list',data:[],has_more:false});
  if(u==='/plans') return send(200,plansFor(k));
  if(u==='/orders'&&req.method==='POST'){
    const body=JSON.parse(b); const plan=plansFor(k).data.find(p=>p.id===body.plan_id);
    const ph=(body.customer&&body.customer.phone)||'';
    const cp=body.mode==='direct'?(body.customer_price||plan.customer_price.default):plan.public_price;
    const o={order_ref:body.order_ref,reference:'GENY-'+body.order_ref,mode:body.mode,plan:{id:plan.id},wholesale_price:plan.wholesale_price,customer_price:body.mode==='direct'?cp:null,margin:body.mode==='direct'?cp-plan.wholesale_price:0,payment:{requires_otp:false},code:null,failure:null};
    if(ph.endsWith('2')){o.status='failed';o.final=true;o.failure={code:'payment_refused',message:'Refusé'};orders[k][o.order_ref]=o;return send(402,{error:'Paiement refusé',code:'payment_refused',order:o});}
    if(ph.endsWith('5')){o.status='pending';o.final=false;orders[k][o.order_ref]=o;return send(201,o);}
    o.status='succeeded';o.final=true;o.code='GENY-TEST-'+Math.random().toString(36).slice(2,8).toUpperCase();
    orders[k][o.order_ref]=o; return send(201,o);
  }
  const m=u.match(/^\/orders\/([^/]+)$/);
  if(m){const o=orders[k][decodeURIComponent(m[1])]; if(!o) return send(404,{code:'order_not_found'});
     return send(200,o);}
  if(u==='/webhook'&&req.method==='PUT'){const bd=JSON.parse(b||'{}'); hooks[k]={url:bd.url,secret:'whsec_'+crypto.randomBytes(16).toString('hex')}; return send(200,{url:bd.url,enabled:true,secret:hooks[k].secret});}
  if(u==='/webhook'&&req.method==='DELETE'){delete hooks[k]; return send(200,{ok:true});}
  if(u==='/webhook/test'){ if(!hooks[k]) return send(409,{code:'webhook_not_configured'}); deliver(k,{id:'evt_ping'+Date.now(),type:'ping',data:{object:{object:'ping'}}}).then(c=>{calls.push(tag+' PING-DELIVERED '+c);fs.writeFileSync(process.argv[2],calls.join('\n'));}); return send(202,{event_id:'evt_x'});}
  if(u==='/codes/lookup'){ const bd=JSON.parse(b||'{}'); const c=String(bd.code||''); if(c.endsWith('X')) return send(422,{code:'topup_refused',error:'Ce code a expiré.'});
    return send(200,{object:'code',rechargeable:true,owner:tag,balance:{plan_name:'Semaine 5 Go',status:'active',quota_bytes:5e9,remaining_bytes:3.1e9,expires_at:Math.floor(Date.now()/1000)+5*86400,trial:false,devices_online:2,device_limit:3,devices:[{name:'Galaxy A14',system:'Android 14',app_version:'2.1.0',activated_at:Math.floor(Date.now()/1000)-86400,last_seen:Math.floor(Date.now()/1000)-30},{name:'Tecno Spark 20',system:'Android 13',app_version:'2.1.0',activated_at:Math.floor(Date.now()/1000)-80000,last_seen:Math.floor(Date.now()/1000)-60},{name:'iPhone 12',system:'iOS 18',app_version:'2.0.4',activated_at:Math.floor(Date.now()/1000)-70000,last_seen:Math.floor(Date.now()/1000)-50000}]},plans:[]});}
  send(404,{code:'not_found'});
  });
}).listen(18093);
