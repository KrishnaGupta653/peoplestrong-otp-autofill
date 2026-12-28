// Regression tests for the delays fixed in 2.2. Run: node tests/speed.cjs
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(process.env.EXT_ROOT||path.join(__dirname,'..'),'peoplestrong-otp-extension');
const PSOtp=require(path.join(dir,'core.js')),src=f=>fs.readFileSync(path.join(dir,f),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
const body=n=>'Use verification code '+n+' for PeopleStrong authentication';
const entry=(t,n,title='PeopleStrong Login OTP')=>`<entry><title>${title}</title><summary>${body(n)}</summary><issued>${new Date(t).toISOString()}</issued></entry>`;
const feed=(...e)=>'<?xml version="1.0"?><feed><title>Gmail - Inbox</title>'+e.join('')+'</feed>';

async function gmail({job,rowSent,xml,status=200,preview='',accept=true}){
  const calls=[],clicks=[],urls=[];let mutate,scan;const box={getClientRects:()=>[{}]};
  const row={...box,getAttribute:a=>a==='data-internal-date'?String(rowSent):null,querySelectorAll:()=>[],querySelector:s=>s==='.y2'?{textContent:preview}:({textContent:'PeopleStrong Login OTP',click:()=>clicks.push('open')})};
  const refresh={...box,getAttribute:a=>a==='aria-label'?'Refresh':null,click:()=>clicks.push('refresh')};
  const document={body:{},addEventListener(){},querySelectorAll:s=>s==='tr.zA'&&rowSent?[row]:s==='[role="button"]'?[refresh]:[]};
  globalThis.fetch=async u=>{urls.push(u);return {ok:status===200,text:async()=>xml||feed()};};
  vm.runInNewContext(src('gmail.js'),{PSOtp,document,Date,location:{pathname:'/mail/u/1/'},setInterval(){},setTimeout:f=>{f();return 1;},clearTimeout(){},
    MutationObserver:class{constructor(f){mutate=f;}observe(){}},console:{info(){}},
    chrome:{runtime:{onMessage:{addListener:f=>scan=()=>f({type:'scan'},{},()=>{})},sendMessage:async m=>{calls.push(m);return m.type==='watch'?{job}:{ok:m.type!=='candidate'||accept};}}}});
  await settle();return {calls,clicks,urls,mutate,scan};
}

async function peoplestrong(job,{onScreen=true,labels=['Inbox - me@x.com - Gmail'],saved={}}={}){
  const calls=[],store={...saved};let message,mutate,interval;class HTMLInputElement{get value(){return this.v||'';}set value(v){this.v=v;}getClientRects(){return onScreen?[{}]:[];}dispatchEvent(){}}
  const field=new HTMLInputElement(),els={},el=()=>({style:{},dataset:{},options:[],append(){},replaceChildren(...o){this.options=o;},get selectedOptions(){return this.options.filter(o=>o.value===this.value);},attachShadow:()=>({getElementById:id=>els[id]??=el()})});
  const document={hidden:false,body:{append(){}},createElement:el,getElementById:()=>field,addEventListener(){}};
  vm.runInNewContext(src('peoplestrong.js'),{document,HTMLInputElement,Event:class{},console:{info(){}},addEventListener(){},setTimeout:f=>{f();return 1;},clearTimeout(){},setInterval:f=>interval=f,
    MutationObserver:class{constructor(f){mutate=f;}observe(){}},
    chrome:{storage:{local:{get:async()=>store,set:async o=>Object.assign(store,o)}},runtime:{onMessage:{addListener:f=>message=f},sendMessage:async m=>{calls.push(m);
      if(m.type==='arm')job.now={id:'j',mode:m.mode,status:'waiting'};if(m.type==='stop'||m.type==='done')job.now=undefined;
      return m.type==='tabs'?{tabs:labels.map((label,i)=>({id:i+2,label}))}:m.type==='poll'||m.type==='arm'?{job:job.now}:{ok:true};}}}});
  await settle();return {calls,field,els,store,armed:()=>calls.filter(m=>m.type==='arm'),mutate:()=>mutate(),interval:()=>interval(),message:m=>message?.(m)};
}

async function worker({xml=feed(),status=200,reader=true}={}){
  const injected=[];let hits=0;globalThis.fetch=async()=>{const s=Array.isArray(status)?status[Math.min(hits,status.length-1)]:status;hits++;return {ok:s===200,status:s,text:async()=>xml};};
  let listener,storage={};const updates=[],sent=[];
  const tab={id:2,incognito:false,url:'https://mail.google.com/mail/u/0/?tab=rm&ogbl#inbox',title:'Gmail'};
  vm.runInNewContext(src('background.js'),{URL,PSOtp,importScripts(){},crypto:require('node:crypto').webcrypto,Date,chrome:{runtime:{onMessage:{addListener:f=>listener=f}},alarms:{create:async()=>{},clear:async()=>{},onAlarm:{addListener(){}}},
    tabs:{query:async()=>[{...tab}],update:async(id,p)=>{updates.push(p);if('autoDiscardable' in p)tab.autoDiscardable=p.autoDiscardable;},sendMessage:async(id,m)=>{sent.push([id,m.type]);if(id===2&&!reader)throw new Error('Receiving end does not exist');},onRemoved:{addListener(){}}},scripting:{executeScript:async o=>injected.push(o)},
    storage:{session:{get:async()=>structuredClone(storage),set:async o=>Object.assign(storage,structuredClone(o)),remove:async k=>delete storage[k]}}}});
  const ps={url:'https://elevate.peoplestrong.com/altLogin.jsf',frameId:0,tab:{id:1,incognito:false}},gm={url:tab.url,frameId:0,tab};
  return {updates,sent,injected,tab,hits:()=>hits,ps:m=>new Promise(r=>listener(m,ps,r)),gm:m=>new Promise(r=>listener(m,gm,r))};
}

const now=Date.now(),job={id:'j',mode:'next',start:now,mailbox:'https://mail.google.com/mail/u/1/'},incognito={...job,incognito:true},tests={
  'worker reads the feed and fills without touching the Gmail tab':async()=>{const w=await worker({xml:feed(entry(Date.now(),'222222')),reader:false});await w.ps({type:'arm',gmail:2});await settle();
    assert.equal((await w.ps({type:'poll'})).job.code,'222222');assert.deepEqual(w.updates,[]);},
  'a healthy feed with no mail yet leaves the Gmail tab alone':async()=>{const w=await worker();await w.ps({type:'arm',gmail:2});await settle();
    assert.deepEqual(w.updates,[]);assert.match((await w.ps({type:'poll'})).job.status,/Connected to Gmail/);},
  'a fresh email whose preview hides the code is opened at once':async()=>{const w=await worker({xml:feed(entry(Date.now(),'xx'))});await w.ps({type:'arm',gmail:2});await settle();assert.equal(w.updates.length,1);},
  'a Gmail tab without a reader gets one injected':async()=>{const w=await worker({status:401,reader:false});await w.ps({type:'arm',gmail:2});await settle();assert.equal(w.injected[0]?.target.tabId,2);},
  'incognito reads the feed from the Gmail tab':async()=>{const g=await gmail({job:incognito,xml:feed(entry(now,'222222'),entry(now-600000,'111111'))});
    assert.equal(g.calls.find(m=>m.type==='candidate')?.code,'222222');assert.deepEqual(g.urls,['https://mail.google.com/mail/u/1/feed/atom']);assert(!g.clicks.includes('open'));},
  'feed ignores stale mail, other subjects and an unreadable newest mail':async()=>{
    assert.equal(PSOtp.codeFromFeed(feed(entry(now-600000,'111111')),job,now),null);
    assert.equal(PSOtp.codeFromFeed(feed(entry(now,'111111','Hello')),job,now),null);
    assert.equal(PSOtp.codeFromFeed(feed(entry(now,'xx'),entry(now-20000,'111111')),job,now).code,null);},
  'an unavailable feed is not retried and the page reader continues':async()=>{const g=await gmail({job:incognito,rowSent:now,status:401});assert(g.clicks.includes('open'));
    const real=Date.now;Date.now=()=>real()+2000;try{g.scan();await settle();}finally{Date.now=real;}assert.equal(g.urls.length,1);},
  'an old result is refreshed, not opened':async()=>{const g=await gmail({job,rowSent:now-3600000});assert.deepEqual(g.clicks,['refresh']);},
  'idle Gmail activity sends no messages':async()=>{const g=await gmail({job:undefined});const n=g.calls.length;g.mutate();await settle();assert.equal(g.calls.length,n);},
  'idle PeopleStrong activity sends no messages':async()=>{const p=await peoplestrong({},{onScreen:false});const n=p.calls.length;p.mutate();p.interval();await settle();assert.equal(p.calls.length,n);},
  'a pushed code fills immediately':async()=>{const j={now:{...job,status:'waiting'}},p=await peoplestrong(j);assert.equal(p.field.value,'');j.now={...job,code:'333333'};p.message({type:'fill'});await settle();assert.equal(p.field.value,'333333');},
  'an empty OTP field starts one watch without a click':async()=>{const p=await peoplestrong({});assert.equal(p.armed().length,1);assert.equal(p.armed()[0].mode,'next');p.interval();await settle();assert.equal(p.armed().length,1);},
  'Stop is respected; no automatic restart':async()=>{const p=await peoplestrong({});await p.els.stop.onclick();p.interval();await settle();assert.equal(p.armed().length,1);},
  'two Gmail accounts: ask first, then remember the choice':async()=>{const labels=['Inbox - a@x.com - Gmail','Inbox - b@y.com - Gmail'];const p=await peoplestrong({},{labels});assert.equal(p.armed().length,0);
    p.els.tabs.value='3';await p.els.tabs.onchange();await settle();assert.equal(p.store.account,'b@y.com');const q=await peoplestrong({},{labels,saved:p.store});assert.equal(q.armed()[0].gmail,3);},
  'closing hides the panel but autofill still works':async()=>{const j={},p=await peoplestrong(j);p.els.close.onclick();assert(p.els.panel.hidden&&!p.els.pill.hidden&&p.store.closed);j.now={...job,code:'444444'};p.message({type:'fill'});await settle();assert.equal(p.field.value,'444444');},
  'a used code is not refilled automatically, only on request':async()=>{const w=await worker({xml:feed(entry(Date.now(),'222222'))});let {job:j}=await w.ps({type:'arm',gmail:2});await settle();await w.ps({type:'done',id:j.id});
    await w.ps({type:'arm',gmail:2});await settle();assert(!(await w.ps({type:'poll'})).job.code);await settle();await w.ps({type:'arm',gmail:2,mode:'latest'});await settle();assert.equal((await w.ps({type:'poll'})).job.code,'222222');},
  'the wait is split into email delivery and extension time':async()=>{const w=await worker({xml:feed(entry(Date.now()+8000,'222222'))});await w.ps({type:'arm',gmail:2});await settle();
    const {email,extension}=(await w.ps({type:'poll'})).job.timing;assert(email>6000&&email<=8000);assert.equal(extension,0);},
  'the list preview gives the code without opening the email':async()=>{const g=await gmail({job,rowSent:now,preview:' - Dear user, Use verification code 555555 for PeopleStrong \nauthentication. (This OTP'});
    assert.equal(g.calls.find(m=>m.type==='candidate')?.code,'555555');assert.deepEqual(g.clicks,[]);},
  'a used code in the preview refreshes the list instead':async()=>{const g=await gmail({job,rowSent:now,preview:body('555555'),accept:false});assert.deepEqual(g.clicks,['refresh']);},
  'replacing a watch still lets the Gmail tab sleep afterwards':async()=>{const w=await worker({status:401});w.tab.autoDiscardable=true;await w.ps({type:'arm',gmail:2});await settle();assert.equal(w.tab.autoDiscardable,false);
    const {job:j}=await w.ps({type:'arm',gmail:2,mode:'latest'});await settle();await w.ps({type:'stop',id:j.id});assert.equal(w.tab.autoDiscardable,true);},
  'a temporary Gmail error does not turn off the fast check':async()=>{const w=await worker({xml:feed(entry(Date.now(),'222222')),status:[503,200]});await w.ps({type:'arm',gmail:2});await settle();
    await w.ps({type:'poll'});await settle();assert.equal(w.hits(),2);assert.equal((await w.ps({type:'poll'})).job.code,'222222');assert.deepEqual(w.updates,[]);},
  'arming keeps the Gmail query string, so Gmail does not reload':async()=>{const w=await worker({status:401});await w.ps({type:'arm',gmail:2});await settle();assert(w.updates[0].url.startsWith('https://mail.google.com/mail/u/0/?tab=rm&ogbl#search/'));},
  'worker pushes the code and Gmail then stops scanning':async()=>{const w=await worker({status:401}),{job:j}=await w.ps({type:'arm',gmail:2});await settle();await w.gm({type:'candidate',id:j.id,code:'123456',sent:j.start});
    assert.deepEqual(w.sent.at(-1),[1,'fill']);assert(!(await w.gm({type:'watch'})).job);},
};
(async()=>{let failed=0;for(const [name,f] of Object.entries(tests))try{await f();console.log('PASS',name);}catch(e){failed++;console.log('FAIL',name,'-',String(e.message).split('\n')[0]);}process.exitCode=failed?1:0;})();
