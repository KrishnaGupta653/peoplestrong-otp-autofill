importScripts('core.js');
let queue=Promise.resolve();
const enqueue=f=>{queue=queue.catch(()=>{}).then(f);return queue;};
async function current(){
  const {job}=await chrome.storage.session.get('job');
  if(job&&Date.now()>job.expires){await stop();return null;}
  return job||null;
}
// The worker reads Gmail's unread feed itself, so a sleeping or never-reloaded Gmail tab does not matter.
// The Gmail tab is only driven (startReader) when the feed is refused or has not produced the code.
const READER_AFTER=5000;
let feedBusy=false,injecting=false;
function wake(job){
  if(!job||job.code)return;
  checkFeed(job);
  if(job.reader)chrome.tabs.sendMessage(job.gmail,{type:'scan'}).catch(()=>inject(job.gmail));
}
// Gmail tabs opened before the extension was installed or updated have no reader yet.
async function inject(tabId){
  if(injecting)return;injecting=true;
  try{await chrome.scripting.executeScript({target:{tabId},files:['core.js','gmail.js']});}catch{}finally{injecting=false;}
}
async function accept(job,{code,sent}){
  if(!/^\d{6}$/.test(code)||!PSOtp.fresh(sent,job))return {error:'Email is old or its send time could not be verified.'};
  // An automatic or 'next' watch must not refill the code that was just used (e.g. after a failed login).
  if(job.mode==='next'&&code===(await chrome.storage.session.get('used')).used)return {error:'This OTP was already filled.'};
  job.code=code;job.status='OTP received.';await chrome.storage.session.set({job});
  chrome.tabs.sendMessage(job.target,{type:'fill'}).catch(()=>{});return {ok:true};
}
async function checkFeed(job){
  // An incognito Gmail session is invisible to the worker; its tab reads the feed instead.
  if(feedBusy||job.incognito||job.feed==='off')return;feedBusy=true;
  try{
    const {state,found}=await PSOtp.fetchFeed(job.mailbox,job);
    await enqueue(async()=>{
      const live=await current();if(!live||live.id!==job.id||live.code)return;
      if(found?.code){
        // Feed times are exact to the second, so the wait can be split into email delivery and extension.
        live.timing={email:Math.max(0,found.sent-live.start),extension:Math.max(0,Date.now()-Math.max(found.sent,live.start))};
        if((await accept(live,found)).ok)return;
        delete live.timing;
      }
      if(state!==live.feed){live.feed=state;if(state==='ok'&&!live.reader)live.status='Connected to Gmail ✓ Waiting for the PeopleStrong email to arrive…';await chrome.storage.session.set({job:live});}
      // found without a code: the email arrived but must be opened to read it.
      if(!live.reader&&((found&&!found.code)||state==='off'||live.mode==='latest'||Date.now()-live.start>READER_AFTER))await startReader(live);
    });
  }finally{feedBusy=false;}
}
async function startReader(job){
  job.reader=true;job.readerAt=Date.now();job.status='Searching your Gmail tab for the OTP…';
  await chrome.storage.session.set({job});
  const query='in:anywhere subject:"PeopleStrong Login OTP" newer_than:1d';
  try{await chrome.tabs.update(job.gmail,{autoDiscardable:false,url:job.mailbox+job.search+'#search/'+encodeURIComponent(query)});}catch{}
  chrome.tabs.sendMessage(job.gmail,{type:'scan'}).catch(()=>inject(job.gmail));
}
async function stop(){const {job}=await chrome.storage.session.get('job');await chrome.storage.session.remove('job');await chrome.alarms.clear('ps-watch');if(job?.reader)try{await chrome.tabs.update(job.gmail,{autoDiscardable:job.wasDiscardable});}catch{}}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='ps-watch')enqueue(async()=>wake(await current()));});
chrome.tabs.onRemoved.addListener(id=>enqueue(async()=>{const j=await current();if(j&&(j.gmail===id||j.target===id))await stop();}));
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  enqueue(async()=>{
    const url=new URL(sender.url||'https://invalid/');
    const ps=url.origin==='https://elevate.peoplestrong.com' && sender.frameId===0;
    const gmail=url.origin==='https://mail.google.com' && sender.frameId===0;
    if(!sender.tab||(!ps&&!gmail))return {};
    let job=await current();
    if(m.type==='tabs'&&ps){
      const tabs=await chrome.tabs.query({url:'https://mail.google.com/*'});
      return {tabs:tabs.filter(t=>t.incognito===sender.tab.incognito).map(t=>({id:t.id,label:(t.title||'Gmail').replace(/\s*-\s*Google Chrome$/,''),discarded:!!t.discarded}))};
    }
    if(m.type==='arm'&&ps){
      const tabs=await chrome.tabs.query({url:'https://mail.google.com/*'});
      const tab=tabs.find(t=>t.id===m.gmail&&t.incognito===sender.tab.incognito);
      if(!tab)return {error:'Select an open Gmail tab in the same Chrome profile and normal/incognito mode.'};
      if(job&&job.target!==sender.tab.id)return {error:'Another PeopleStrong tab is already waiting for the OTP. Close it or press Stop there.'};
      const {pathname:path,search}=new URL(tab.url);
      if(!/^\/mail\/u\/\d+\/?$/.test(path))return {error:'Open a normal signed-in Gmail mailbox tab, then refresh the tab list.'};
      // Replacing a watch: end the old one first so its Gmail tab gets its original sleep setting back.
      const wasDiscardable=job?.reader&&job.gmail===tab.id?job.wasDiscardable:tab.autoDiscardable!==false;
      if(job)await stop();
      job={id:crypto.randomUUID(),target:sender.tab.id,gmail:tab.id,start:Date.now(),expires:Date.now()+PSOtp.MAX_AGE,mode:m.mode==='latest'?'latest':'next',wasDiscardable,
        // search keeps ?tab=rm&ogbl: dropping it makes Chrome fully reload Gmail.
        mailbox:'https://mail.google.com'+path,search,incognito:tab.incognito,feed:'',reader:false,readerAt:0,status:'Checking Gmail…'};
      await chrome.storage.session.set({job});
      await chrome.alarms.create('ps-watch',{periodInMinutes:0.5});
      if(job.incognito)await startReader(job);else checkFeed(job);
      return {job};
    }
    if(m.type==='watch'&&gmail&&job?.gmail===sender.tab.id)return job.code||!job.reader?{}:{job};
    if(m.type==='readerStatus'&&gmail&&job?.gmail===sender.tab.id&&job.id===m.id&&!job.code){
      const statuses={search:'Searching for PeopleStrong OTP emails…',waiting:'Waiting for your OTP email…',date:'Email found, but its full send date is unavailable. Open the email in Gmail and expand the sender details.',old:'Only old OTP emails so far. Waiting for the new one…',body:'Reading the newest OTP email…',format:'Email found, but the expected verification-code text is missing.',ready:'Gmail reader connected.'};
      job.status=statuses[m.status]||statuses.ready;job.readerAt=Date.now();await chrome.storage.session.set({job});return {ok:true};
    }
    if(m.type==='candidate'&&gmail&&job?.gmail===sender.tab.id&&m.id===job.id&&!job.code){
      return accept(job,m);
    }
    if(m.type==='poll'&&ps&&job?.target===sender.tab.id){
      wake(job);
      if(!job.code&&job.reader&&Date.now()-job.readerAt>20000)job.status=job.feed==='ok'?'Connected to Gmail. No new OTP yet. Try Resend OTP.':'Gmail tab is asleep. Click that tab once to wake it.';
      return {job};
    }
    if((m.type==='done'||m.type==='stop')&&ps&&job?.target===sender.tab.id&&m.id===job.id){if(m.type==='done'&&job.code)await chrome.storage.session.set({used:job.code});await stop();return {ok:true};}
    return {};
  }).then(reply,()=>reply({error:'Extension error. Reload Gmail and PeopleStrong.'}));
  return true;
});
