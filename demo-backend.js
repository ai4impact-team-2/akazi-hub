/* AKAZI HUB client.
   On claude.ai the page uses Claude's built-in services. On the AKAZI HUB website it uses
   this site's own backend (/api: database, accounts, AI). If the backend isn't connected yet,
   it falls back to a demo that keeps data in the visitor's browser. */
(function(){
if (window.claude) return; // running inside Claude: use the real services
window.__AKAZI_DEMO = true;   // "not on claude.ai" (used for links to jobs on this site)
var ready = fetch('/api/auth',{credentials:'same-origin',cache:'no-store'}).then(function(r){return r.ok?r.json():null}).catch(function(){return null});
var services = ready.then(function(j){
  if (j && j.ready) { window.__AKAZI_METHODS = j.methods || {}; return startServer(j.user); }
  return startDemo(j ? 'The database isn’t connected yet, so data stays in this browser.' : 'Data stays in this browser.');
});
window.claude = { use: function(n){ return services.then(function(s){ return s[n] || null; }); } };

function startDemo(reason){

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
  var api={db:db,user:user,downloads:downloads};

  // Demo bar: switch persona, reset data
  function bar(){
    var b=document.createElement('div');b.id='demoBar';
    b.setAttribute('role','region');b.setAttribute('aria-label','Demo mode');
    b.innerHTML='<style>#demoBar{position:fixed;left:12px;bottom:12px;z-index:80;background:#0d3b26;color:#fff;border:2px solid #fad201;border-radius:14px;padding:10px 12px;font:14px/1.4 Inter,system-ui,sans-serif;display:flex;gap:8px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 24px);box-shadow:0 12px 30px -12px rgba(0,0,0,.5)}#demoBar b{color:#fad201}#demoBar select,#demoBar button{font:inherit;min-height:36px;border-radius:10px;border:1px solid #fad201;background:#fff;color:#141414;padding:4px 8px}#demoBar button{background:transparent;color:#fff;cursor:pointer}#demoBar .x{border:0;min-height:30px}</style>'+
      '<b>Demo</b><span>'+(reason||'Data stays in this browser.')+' You are:</span>';
    var sel=document.createElement('select');sel.setAttribute('aria-label','Demo account');
    Object.keys(PERSONAS).forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent=PERSONAS[k].name;if(k===uid)o.selected=true;sel.appendChild(o)});
    sel.onchange=function(){try{localStorage.setItem(UKEY,sel.value)}catch(e){}location.reload()};
    var rs=document.createElement('button');rs.type='button';rs.textContent='Reset demo';
    rs.onclick=function(){if(rs.dataset.sure){try{localStorage.removeItem(KEY)}catch(e){}location.reload()}else{rs.dataset.sure=1;rs.textContent='Tap again to reset'}};
    var x=document.createElement('button');x.type='button';x.className='x';x.setAttribute('aria-label','Hide demo bar');x.textContent='×';x.onclick=function(){b.remove()};
    b.appendChild(sel);b.appendChild(rs);b.appendChild(x);document.body.appendChild(b);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bar);else bar();
  return api;
}

function startServer(me){
  window.__AKAZI_SERVER = true;
  var clone=function(o){return o==null?o:JSON.parse(JSON.stringify(o))};
  var meta={fromCache:false,hasPendingWrites:false};
  var docSubs={}, colSubs={}, last={}, timer=null, inflight=null;
  function api(path,opts){return fetch(path,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opts||{})).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok){var e={code:j.code||(r.status===403?'invalid_argument':r.status===429?'rate_limited':'unavailable'),message:j.error||('HTTP '+r.status),status:r.status};throw e}return j})})}
  function docSnap(p,v){return{id:p.split('/').pop(),exists:v!=null,data:function(){return v==null?undefined:clone(v)},metadata:meta}}
  function colSnap(items){var docs=items.map(function(d){return{id:d.id,exists:true,data:function(){return clone(d.data)},metadata:meta}});return{docs:docs,size:docs.length,empty:!docs.length,metadata:meta,docChanges:function(){return[]}}}
  function poll(){
    var docs=Object.keys(docSubs).filter(function(k){return docSubs[k].length}),cols=Object.keys(colSubs).filter(function(k){return colSubs[k].length});
    if(!docs.length&&!cols.length)return Promise.resolve();
    if(inflight)return inflight;
    inflight=api('/api/db',{method:'POST',body:JSON.stringify({op:'batch',docs:docs,cols:cols})}).then(function(r){
      docs.forEach(function(p){var v=r.docs?r.docs[p]:null,k='d:'+p,s=JSON.stringify(v);if(last[k]!==s){last[k]=s;(docSubs[p]||[]).forEach(function(f){f(docSnap(p,v))})}});
      cols.forEach(function(c){var v=(r.cols&&r.cols[c])||[],k='c:'+c,s=JSON.stringify(v);if(last[k]!==s){last[k]=s;(colSubs[c]||[]).forEach(function(f){f(colSnap(v))})}});
    }).catch(function(e){console.warn('AKAZI sync',e)}).then(function(){inflight=null});
    return inflight;
  }
  var soon=null;function pollSoon(){clearTimeout(soon);soon=setTimeout(poll,40)}
  setInterval(function(){if(!document.hidden)poll()},5000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)poll()});
  function sub(map,key,fn,initial){(map[key]=map[key]||[]).push(fn);var k=(map===docSubs?'d:':'c:')+key;if(k in last){var v=JSON.parse(last[k]);setTimeout(function(){fn(map===docSubs?docSnap(key,v):colSnap(v||[]))},0)}pollSoon();return function(){map[key]=(map[key]||[]).filter(function(x){return x!==fn})}}
  function write(op,p,data){return api('/api/db',{method:'POST',body:JSON.stringify({op:op,path:p,data:data})}).then(function(){var k='d:'+p;delete last[k];var par=p.split('/').slice(0,-1).join('/');delete last['c:'+par];return poll()}).then(function(){})}
  function doc(p){return{id:p.split('/').pop(),path:p,
    get:function(){return api('/api/db',{method:'POST',body:JSON.stringify({op:'batch',docs:[p]})}).then(function(r){return docSnap(p,r.docs?r.docs[p]:null)})},
    set:function(d){return write('set',p,clone(d))},
    update:function(d){return doc(p).get().then(function(s){if(!s.exists)throw{code:'invalid_argument',message:'missing'};return write('set',p,Object.assign(s.data(),clone(d)))})},
    delete:function(){return write('delete',p)},
    onSnapshot:function(n,err){return sub(docSubs,p,n)},
    collection:function(c){return col(p+'/'+c)}}}
  function col(c){return{path:c,doc:function(id){return doc(c+'/'+(id||Date.now().toString(36)+Math.random().toString(36).slice(2,8)))},
    onSnapshot:function(n,err){return sub(colSubs,c,n)},
    get:function(){return api('/api/db',{method:'POST',body:JSON.stringify({op:'batch',cols:[c]})}).then(function(r){return colSnap((r.cols&&r.cols[c])||[])})}}}
  var db={doc:doc,collection:col};
  var user={id:function(){return Promise.resolve(me?me.id:null)},me:function(){return Promise.resolve(me?{id:me.id,name:me.name,email:me.email||''}:{id:null,name:''})},
    isOwner:function(){return Promise.resolve(!!(me&&me.owner))},canEdit:function(){return Promise.resolve(!!(me&&me.admin))},can:function(){return Promise.resolve(null)},
    profiles:function(ids){return api('/api/profiles',{method:'POST',body:JSON.stringify({ids:ids})}).then(function(r){return r.profiles||{}}).catch(function(){return{}})}};
  var downloads={save:function(r){var b=r.data instanceof Blob?r.data:new Blob([r.data]);var u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=r.filename||'file';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},5000);return Promise.resolve({status:'saved'})}};
  function toDataUrl(blob){return new Promise(function(res,rej){var img=new Image(),u=URL.createObjectURL(blob);img.onload=function(){var m=1600,s=Math.min(1,m/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',.85))};img.onerror=function(){rej({code:'image_rejected',message:'bad image'})};img.src=u})}
  function ask(input,opts,asJson){
    opts=opts||{};
    if(!me){openAuth('login','Log in to use the AI assistant.');return Promise.reject({code:'cancelled',message:'login required'})}
    var msgs=typeof input==='string'?[{role:'user',content:input}]:input.map(function(m){return{role:m.role,content:m.content}});
    var imgs=opts.images?(opts.images instanceof Blob?[opts.images]:Array.prototype.slice.call(opts.images)):[];
    var ctl=new AbortController();if(opts.signal){if(opts.signal.aborted)return Promise.reject({code:'cancelled'});opts.signal.addEventListener('abort',function(){ctl.abort()})}
    return Promise.all(imgs.slice(0,1).map(toDataUrl)).then(function(urls){
      return api('/api/ai',{method:'POST',signal:ctl.signal,body:JSON.stringify({messages:msgs,images:urls,json:!!asJson,maxTokens:opts.maxTokens||undefined})});
    }).then(function(r){if(opts.onText)try{opts.onText({text:r.text,delta:r.text})}catch(e){}return{text:r.text,truncated:!!r.truncated,modelTierApplied:'default'}},function(e){if(ctl.signal.aborted)throw{code:'cancelled'};throw e});
  }
  function parseJson(t){try{return JSON.parse(t)}catch(e){}var f=/```(?:json)?\s*([\s\S]*?)```/.exec(t);if(f){try{return JSON.parse(f[1])}catch(e){}}var a=t.search(/[\[{]/),b=Math.max(t.lastIndexOf('}'),t.lastIndexOf(']'));if(a>=0&&b>a){try{return JSON.parse(t.slice(a,b+1))}catch(e){}}throw{code:'invalid_json',text:t}}
  var sample=function(input,opts){return ask(input,opts,false)};
  sample.json=function(input,opts){return ask(input,opts,true).then(function(r){return parseJson(r.text)})};
  sample.limits=function(){return Promise.resolve({maxPromptBytes:262144,images:{maxCount:1,maxInputBytes:20e6,mediaTypes:['image/png','image/jpeg','image/webp']}})};
  setupAuthUi(me);
  return{db:db,user:user,downloads:downloads,sample:sample};
}

/* ---- sign up / log in UI for the website ---- */
var authBox=null;
function openAuth(mode,note){
  if(window.__akaziAuthUi){window.__akaziAuthUi(mode==='login'?'login':'signup',note);return}
  if(!authBox){
    authBox=document.createElement('div');authBox.id='akaziAuth';authBox.className='modal';authBox.setAttribute('role','dialog');authBox.setAttribute('aria-modal','true');authBox.setAttribute('aria-labelledby','akAuthT');
    authBox.innerHTML='<div class="box" style="max-width:440px"><button class="x" type="button" data-akx aria-label="Close">×</button><h3 id="akAuthT">Log in</h3><p class="note" id="akNote" style="margin:0"></p>'+
      '<div class="tabs" role="tablist"><button role="tab" type="button" data-akm="login">Log in</button><button role="tab" type="button" data-akm="signup">Create account</button></div>'+
      '<form class="f" id="akForm" novalidate><label id="akNameL">Full name<input id="akName" autocomplete="name" maxlength="80"></label><label>Email<input id="akEmail" type="email" autocomplete="email" maxlength="200" required></label>'+
      '<label>Password<input id="akPw" type="password" autocomplete="current-password" minlength="8" required></label><p class="msg hide" id="akErr" role="alert" style="margin:0"></p><button class="btn hot" type="submit" id="akGo">Log in</button>'+
      '<p class="note" style="margin:0">Passwords are stored only as secure hashes. The first person to create an account becomes the board owner (Admin).</p></form></div>';
    document.body.appendChild(authBox);
    authBox.addEventListener('click',function(e){var t=e.target;if(t===authBox||t.closest('[data-akx]')){authBox.classList.add('hide');return}var m=t.closest('[data-akm]');if(m)setMode(m.dataset.akm)});
    authBox.querySelector('#akForm').addEventListener('submit',function(e){e.preventDefault();var mode=authBox.dataset.mode,btn=authBox.querySelector('#akGo'),err=authBox.querySelector('#akErr');err.classList.add('hide');btn.disabled=true;
      fetch('/api/auth',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:mode,name:authBox.querySelector('#akName').value,email:authBox.querySelector('#akEmail').value,password:authBox.querySelector('#akPw').value})})
      .then(function(r){return r.json().then(function(j){if(!r.ok)throw j;location.hash=mode==='signup'?'login':(location.hash||'');location.reload()})})
      .catch(function(j){err.textContent=(j&&j.error)||'Something went wrong. Please try again.';err.classList.remove('hide');btn.disabled=false})});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&authBox&&!authBox.classList.contains('hide'))authBox.classList.add('hide')});
  }
  function setMode(m){authBox.dataset.mode=m;authBox.querySelector('#akAuthT').textContent=m==='signup'?'Create your AKAZI HUB account':'Log in to AKAZI HUB';authBox.querySelector('#akGo').textContent=m==='signup'?'Create account':'Log in';authBox.querySelector('#akNameL').classList.toggle('hide',m!=='signup');authBox.querySelector('#akPw').autocomplete=m==='signup'?'new-password':'current-password';authBox.querySelectorAll('[data-akm]').forEach(function(b){b.setAttribute('aria-selected',String(b.dataset.akm===m))})}
  setMode(mode||'login');authBox.querySelector('#akNote').textContent=note||'';authBox.classList.remove('hide');setTimeout(function(){(authBox.querySelector(mode==='signup'?'#akName':'#akEmail')).focus()},30);
}
function setupAuthUi(me){
  function onReady(f){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',f);else f()}
  onReady(function(){
    var nav=document.querySelector('nav .links');
    if(me&&nav&&!document.getElementById('akOut')){var o=document.createElement('button');o.type='button';o.id='akOut';o.className='btn sm';o.textContent='Log out';o.onclick=function(){fetch('/api/auth',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{"action":"logout"}'}).then(function(){location.hash='';location.reload()})};nav.appendChild(o)}
    if(me)return;
    document.addEventListener('click',function(e){var a=e.target.closest('#navLogin,[data-role],[href="#login"],[data-akopen]');if(!a||a.closest('#akaziAuth')||a.closest('#aBody'))return;e.preventDefault();if(window.__akaziAuthUi){window.__akaziAuthUi(a.dataset.akopen==='login'?'login':'signup','',a.dataset.role);return}openAuth(a.dataset.akopen||'signup',a.dataset.akopen?'':'Create a free account to continue, or log in if you already have one.')},true);
    var fix=function(){
      var w=document.querySelector('#aBody .welcome');
      if(w&&!w.dataset.ak){w.dataset.ak=1;w.innerHTML='<b>Log in or create your free AKAZI HUB account</b><p class="mut" style="margin:0">Job seekers, employers and the board team all start here. After that you choose your account type.</p><div class="row"><button class="btn hot" type="button" data-akopen="signup">Create account</button><button class="btn" type="button" data-akopen="login">Log in</button></div>'}
      var d=document.querySelector('#dBody .empty');
      if(d&&/save jobs, apply and post/.test(d.textContent)&&!d.dataset.ak){d.dataset.ak=1;d.innerHTML='Log in to save jobs, apply and post. You can still browse the jobs above.<br><br><button class="btn hot" type="button" data-akopen="login">Log in</button> <button class="btn" type="button" data-akopen="signup">Create account</button>'}
    };
    new MutationObserver(fix).observe(document.body,{childList:true,subtree:true});fix();
  });
}
})();
