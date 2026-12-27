(() => {
  // The worker may inject this file again; run once unless the earlier copy lost its extension.
  if(globalThis.psOtpReaderAlive?.())return;
  globalThis.psOtpReaderAlive=()=>{try{return !!chrome.runtime.id;}catch{return false;}};
  const REFRESH=2500;
  let busy=false,jobId=null,lastStatus='',lastStatusAt=0,lastRefresh=0,openedAt=0,feedAt=0,feedOff=false;
  const visible=e=>!!e&&e.getClientRects().length>0;
  const send=m=>chrome.runtime.sendMessage(m);
  function dateFor(message){
    const nodes=[message,...message.querySelectorAll('.g3,.xW [title],.xW [data-tooltip]')];
    const values=nodes.flatMap(e=>['data-internal-date','data-timestamp','title','data-tooltip'].map(a=>e.getAttribute(a)));
    return PSOtp.sentTime(values);
  }
  async function report(job,status){
    if(status!==lastStatus||Date.now()-lastStatusAt>10000){lastStatus=status;lastStatusAt=Date.now();await send({type:'readerStatus',id:job.id,status});}
  }
  function searchHash(){return '#search/'+encodeURIComponent('in:anywhere subject:"PeopleStrong Login OTP" newer_than:1d');}
  function refreshResults(){
    if(Date.now()-lastRefresh<=REFRESH)return;
    const refresh=[...document.querySelectorAll('[role="button"]')].find(e=>visible(e)&&/^(refresh|refresh inbox)$/i.test(e.getAttribute('aria-label')||e.getAttribute('data-tooltip')||''));
    if(refresh){refresh.click();lastRefresh=Date.now();}
  }
  // Incognito only: elsewhere the worker reads the feed.
  async function readFeed(job){
    if(feedOff||Date.now()-feedAt<900)return;feedAt=Date.now();
    const {state,found}=await PSOtp.fetchFeed(job.mailbox,job);
    if(state==='off'&&job.id===jobId)feedOff=true;
    if(found?.code)await send({type:'candidate',id:job.id,...found}).catch(()=>{});
  }
  async function tick(){
    if(busy)return;busy=true;
    try{
      const {job}=await send({type:'watch'});if(!job){jobId=null;return;}
      if(job.id!==jobId){jobId=job.id;lastStatus='';lastStatusAt=0;lastRefresh=0;openedAt=0;feedAt=0;feedOff=false;}
      if(job.incognito)readFeed(job);
      const subject=[...document.querySelectorAll('h2,.hP')].find(e=>visible(e)&&e.textContent.trim()==='PeopleStrong Login OTP');
      if(subject){
        const messages=[...document.querySelectorAll('.adn')].filter(visible);
        const newest=Math.max(0,...messages.map(dateFor).filter(t=>PSOtp.fresh(t,job)));
        const candidates=[];let missingDate=false,old=false,missingBody=false;
        for(const message of messages){
          const sent=dateFor(message);
          if(sent===null){missingDate=true;continue;}
          if(!PSOtp.fresh(sent,job)){old=true;continue;}
          if(sent<newest)continue;
          const body=message.querySelector('.a3s');
          if(!visible(body)){
            // Expand only the newest fresh message header, never quoted historical content.
            const header=message.querySelector('.gE,.adf');if(visible(header)){header.click();missingBody=true;}continue;
          }
          const clean=body.cloneNode(true);clean.querySelectorAll('blockquote,.gmail_quote,.gmail_quote_container').forEach(e=>e.remove());
          const code=PSOtp.codeFromText(clean.textContent||'');if(code)candidates.push({sent,code});else missingBody=true;
        }
        candidates.sort((a,b)=>b.sent-a.sent);
        if(candidates.length){const r=await send({type:'candidate',id:job.id,...candidates[0]});if(r.ok){console.info('[PS-OTP] Fresh OTP delivered (code hidden)');return;}old=true;}
        await report(job,missingDate?'date':missingBody?'format':old?'old':'body');
        // Gmail may not update a conversation until returning to its search results.
        if(Date.now()-openedAt>REFRESH&&Date.now()-lastRefresh>REFRESH){location.hash=searchHash();lastRefresh=Date.now();}
        return;
      }
      const rows=[...document.querySelectorAll('tr.zA')].filter(e=>visible(e)&&e.querySelector('.bog')?.textContent.trim()==='PeopleStrong Login OTP');
      if(rows.length){
        // Gmail search normally sorts newest first. Prefer an available absolute row date.
        rows.sort((a,b)=>(dateFor(b)||0)-(dateFor(a)||0));
        // An old email cannot contain the new code: refresh the list instead of opening it.
        const sent=dateFor(rows[0]);
        if(sent!==null&&!PSOtp.fresh(sent,job)){await report(job,'old');refreshResults();return;}
        // The list preview belongs to the newest message and normally shows the code: no need to open the email.
        const code=sent!==null&&PSOtp.codeFromText(rows[0].querySelector('.y2')?.textContent||'');
        if(code){if(!(await send({type:'candidate',id:job.id,sent,code})).ok){await report(job,'old');refreshResults();}return;}
        if(Date.now()-openedAt>3500){await report(job,'body');openedAt=Date.now();rows[0].querySelector('.bog').click();}
        return;
      }
      await report(job,'waiting');
      refreshResults();
    }catch{console.info('[PS-OTP] Reader unavailable; reload Gmail after updating the extension.');}
    finally{busy=false;}
  }
  // With no watch running, Gmail activity costs nothing; the worker's 'scan' message starts one.
  let pending=0;
  new MutationObserver(()=>{if(jobId&&!pending)pending=setTimeout(()=>{pending=0;tick();},150);}).observe(document.body,{childList:true,subtree:true});
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(m.type==='scan'){reply(true);tick();}});
  setInterval(()=>{if(jobId)tick();},2500);document.addEventListener('visibilitychange',()=>{if(jobId)tick();});tick();
  console.info('[PS-OTP] Gmail reader ready (codes never logged)');
})();
