/* AKAZI HUB demo backend.
   On claude.ai the page uses Claude's built-in services (sign-in, shared database, AI).
   On a normal website those are missing, so this file provides a stand-in that keeps
   all data in the visitor's own browser (localStorage). Nothing is sent to a server. */
(function(){
  if (window.claude) return; // running inside Claude: use the real services
  window.__AKAZI_DEMO = true;
  var KEY='akazi-demo-db-v1', UKEY='akazi-demo-user';
  var PERSONAS={
    'demo-seeker':{name:'Amina Uwase (job seeker)',owner:false,edit:false},
    'demo-employer':{name:'Kigali Fresh Bakery (employer)',owner:false,edit:false},
    'demo-board':{name:'Eric (board team)',owner:false,edit:true},
    'demo-admin':{name:'Admin (board owner)',owner:true,edit:true}
  };
  var uid='demo-seeker';
  try{uid=localStorage.getItem(UKEY)||uid}catch(e){}
  if(!PERSONAS[uid])uid='demo-seeker';
  var H=3600e3,D=24*H;
  function seed(){
    var now=Date.now(),s={};
    s['posters/sample-1']={org:'Sample: Umucyo Café & Bakery',sample:true,tin:'000000001',reg:'RDB',activity:'Café and bakery',district:'Kigali',contact:'Sample contact',jobs:[
      {id:'s1a',title:'Barista (part-time)',cat:'Hospitality & tourism',type:'Part-time',mode:'On-site',location:'Kigali, Kimihurura',deadline:now+10*H,posted:now-2*D,desc:'Serve coffee and pastries to guests, keep the counter clean and handle mobile money payments.\nWeekend and evening shifts. Training provided.',skills:'Customer service, English or French, punctuality',applyUrl:''},
      {id:'s1b',title:'Social media assistant',cat:'Design & media',type:'Internship',mode:'Hybrid',location:'Kigali',deadline:now+5*D,posted:now-1*D,desc:'Plan and post photos and short videos of our menu on Instagram and TikTok. 3-month paid internship with a transport allowance.',skills:'Phone photography, Canva, writing in Kinyarwanda and English',applyUrl:''}]};
    s['posters/sample-2']={org:'Sample: Inzira Tech Hub',sample:true,tin:'000000002',reg:'RDB',activity:'Software and IT support',district:'Huye',contact:'Sample contact',jobs:[
      {id:'s2a',title:'Junior web developer',cat:'Technology',type:'Full-time',mode:'Hybrid',location:'Huye',deadline:now+9*D,posted:now-3*D,desc:'Build and maintain websites for local businesses with a small team. Mentoring from senior developers.',skills:'HTML, CSS, JavaScript; Git is a plus',applyUrl:''},
      {id:'s2b',title:'Farm data collector',cat:'Agriculture',type:'Gig / short task',mode:'On-site',location:'Southern Province',deadline:now+14*D,posted:now-5*D,desc:'Two-week task visiting cooperatives to record harvest data on a phone app. Paid per day.',skills:'Smartphone use, Kinyarwanda, able to travel',applyUrl:''}]};
    s['verify/sample-1']={status:'approved',note:'Sample listing',at:now};
    s['verify/sample-2']={status:'approved',note:'Sample listing',at:now};
    var N=function(id,title,source,url,date,summary,kind){s['notices/'+id]={title:title,source:source,url:url,date:date,summary:summary,kind:kind,at:now}};
    N('rib-fake-recruiters','RIB arrests two conmen over fake “job recruitment”','RIB','https://www.rib.gov.rw/updates/news/news-detail/rib-arrests-two-conmen-over-fake-job-recruitment','','RIB arrested two men who promised people jobs in various institutions and took money from them as application, identification and insurance fees. Any fee to get a job is a scam sign.','warning');
    N('rib-report-166','RIB public notice: report scams on toll-free 166','RIB','https://www.rib.gov.rw/updates/news/news-detail/public-notice-3','','Report scams or suspicious activity at the nearest RIB station or on the toll-free number 166. Be careful with sudden requests to send money by Mobile Money.','guidance');
    N('mifotra-erecruitment','Public-service jobs are recruited through MIFOTRA’s e-recruitment portal','MIFOTRA','https://www.mifotra.gov.rw/news-detail/recruitment-of-public-servants-digitized-in-rwanda','','Public servants are recruited online on recruitment.mifotra.gov.rw. A government job advert asking you to apply another way, or to pay, is suspicious.','guidance');
    N('nisr-fake-recruitment','NISR warns of impostors using its name in fake recruitment','NISR','https://statistics.gov.rw/index.php/node/871','2026-07-31','NISR condemned impostors using its name for fake recruitment and says its jobs are applied for through the MIFOTRA portal.','warning');
    N('rdb-register','RDB Office of the Registrar General: official business register','RDB','https://org.rdb.rw/','','Check that an employer really exists, and that its name and TIN match the advert, on org.rdb.rw before applying.','guidance');
    N('ursb-eregistry','URSB eRegistry: Uganda’s official company register','URSB (Uganda)','https://eregistry.ursb.go.ug/search','','For a Ugandan employer, search the company name or registration number on the URSB eRegistry before applying.','guidance');
    s['accounts/demo-employer']={role:'poster',name:'Jean Claude Mugisha',phone:'+250 788 000 000',email:'jobs@example.com',created:now,updated:now};
    s['posters/demo-employer']={org:'Kigali Fresh Bakery Ltd',tin:'123456789',reg:'RDB',activity:'Bakery',district:'Kigali',contact:'jobs@example.com',jobs:[
      {id:'kfb1',title:'Cashier',cat:'Business & sales',type:'Full-time',mode:'On-site',location:'Kigali, Remera',deadline:now+7*D,posted:now-6*H,desc:'Handle cash and mobile money payments, serve customers and keep daily sales records.',skills:'Cash handling, customer service, basic Excel',applyUrl:''}]};
    s['verify/demo-employer']={status:'approved',note:'Demo employer',at:now};
    s['accounts/demo-board']={role:'founder',name:'Eric Habimana',created:now,updated:now};
    s['accounts/demo-admin']={role:'admin',name:'Board owner',created:now,updated:now};
    return s;
  }
  var store;
  try{store=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){store=null}
  if(!store){store=seed();save()}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(store))}catch(e){}}
  function ensureDemoKey(id){
    if(store['keys/'+id]||!(window.crypto&&crypto.subtle))return;
    crypto.subtle.generateKey({name:'RSA-OAEP',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['encrypt','decrypt']).then(function(kp){
      return Promise.all([crypto.subtle.exportKey('jwk',kp.privateKey),crypto.subtle.exportKey('jwk',kp.publicKey)])}).then(function(r){
      var pub={kty:'RSA',n:r[1].n,e:r[1].e};store['data/users/'+id+'/keys']={priv:r[0],pub:pub,at:Date.now()};store['keys/'+id]={pub:pub,at:Date.now()};save();notify()}).catch(function(){});
  }
  var subs=[];
  function notify(){subs.slice().forEach(function(f){try{f()}catch(e){console.error(e)}})}
  window.addEventListener('storage',function(e){if(e.key===KEY){try{store=JSON.parse(e.newValue||'{}')}catch(x){}notify()}});
  var clone=function(o){return o==null?o:JSON.parse(JSON.stringify(o))};
  var meta={fromCache:false,hasPendingWrites:false};
  function snapDoc(p){var ex=Object.prototype.hasOwnProperty.call(store,p);return{id:p.split('/').pop(),exists:ex,data:function(){return ex?clone(store[p]):undefined},metadata:meta}}
  function parent(k){return k.split('/').slice(0,-1).join('/')}
  function snapCol(c){var docs=Object.keys(store).filter(function(k){return parent(k)===c}).sort().map(snapDoc);return{docs:docs,size:docs.length,empty:!docs.length,metadata:meta,docChanges:function(){return[]}}}
  function later(f){setTimeout(f,0)}
  function doc(p){return{id:p.split('/').pop(),path:p,
    get:function(){return Promise.resolve(snapDoc(p))},
    set:function(d){store[p]=clone(d);save();later(notify);return Promise.resolve()},
    update:function(d){if(!(p in store))return Promise.reject({code:'invalid_argument',message:'missing'});store[p]=Object.assign({},store[p],clone(d));save();later(notify);return Promise.resolve()},
    delete:function(){delete store[p];save();later(notify);return Promise.resolve()},
    onSnapshot:function(n){var f=function(){n(snapDoc(p))};subs.push(f);later(f);return function(){subs=subs.filter(function(x){return x!==f})}},
    collection:function(c){return col(p+'/'+c)}}}
  function col(c){return{path:c,doc:function(id){return doc(c+'/'+(id||Date.now().toString(36)+Math.random().toString(36).slice(2,8)))},
    onSnapshot:function(n){var f=function(){n(snapCol(c))};subs.push(f);later(f);return function(){subs=subs.filter(function(x){return x!==f})}},
    get:function(){return Promise.resolve(snapCol(c))}}}
  var db={doc:doc,collection:col};
  ensureDemoKey('demo-employer');
  var user={id:function(){return Promise.resolve(uid)},me:function(){return Promise.resolve({id:uid,name:PERSONAS[uid].name})},
    isOwner:function(){return Promise.resolve(PERSONAS[uid].owner)},canEdit:function(){return Promise.resolve(PERSONAS[uid].edit)},can:function(){return Promise.resolve(null)},
    profiles:function(ids){var o={};(ids||[]).forEach(function(i){var a=store['accounts/'+i];o[i]={id:i,name:(a&&a.name)||(PERSONAS[i]&&PERSONAS[i].name)||''}});return Promise.resolve(o)}};
  var downloads={save:function(r){var b=r.data instanceof Blob?r.data:new Blob([r.data]);var u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=r.filename||'file';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},5000);return Promise.resolve({status:'saved'})}};
  window.claude={use:function(n){return Promise.resolve(n==='db'?db:n==='user'?user:n==='downloads'?downloads:null)}};

  // Demo bar: switch persona, reset data
  function bar(){
    var b=document.createElement('div');b.id='demoBar';
    b.setAttribute('role','region');b.setAttribute('aria-label','Demo mode');
    b.innerHTML='<style>#demoBar{position:fixed;left:12px;bottom:12px;z-index:80;background:#0d3b26;color:#fff;border:2px solid #fad201;border-radius:14px;padding:10px 12px;font:14px/1.4 Inter,system-ui,sans-serif;display:flex;gap:8px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 24px);box-shadow:0 12px 30px -12px rgba(0,0,0,.5)}#demoBar b{color:#fad201}#demoBar select,#demoBar button{font:inherit;min-height:36px;border-radius:10px;border:1px solid #fad201;background:#fff;color:#141414;padding:4px 8px}#demoBar button{background:transparent;color:#fff;cursor:pointer}#demoBar .x{border:0;min-height:30px}</style>'+
      '<b>Demo</b><span>Data stays in this browser. You are:</span>';
    var sel=document.createElement('select');sel.setAttribute('aria-label','Demo account');
    Object.keys(PERSONAS).forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent=PERSONAS[k].name;if(k===uid)o.selected=true;sel.appendChild(o)});
    sel.onchange=function(){try{localStorage.setItem(UKEY,sel.value)}catch(e){}location.reload()};
    var rs=document.createElement('button');rs.type='button';rs.textContent='Reset demo';
    rs.onclick=function(){if(rs.dataset.sure){try{localStorage.removeItem(KEY)}catch(e){}location.reload()}else{rs.dataset.sure=1;rs.textContent='Tap again to reset'}};
    var x=document.createElement('button');x.type='button';x.className='x';x.setAttribute('aria-label','Hide demo bar');x.textContent='×';x.onclick=function(){b.remove()};
    b.appendChild(sel);b.appendChild(rs);b.appendChild(x);document.body.appendChild(b);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bar);else bar();
})();
