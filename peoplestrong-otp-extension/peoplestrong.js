(() => {
  const host=document.createElement('div');host.id='ps-otp-assistant';host.style.cssText='position:fixed;bottom:18px;right:18px;z-index:2147483647;visibility:hidden';
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML=`<style>:host{font:13px system-ui;color:#172554}[hidden]{display:none!important}section{width:290px;box-sizing:border-box;background:#fff;padding:16px;border:1px solid #cbd5e1;border-radius:14px;box-shadow:0 6px 24px #0003}header{display:flex;align-items:center;justify-content:space-between;cursor:move;touch-action:none;user-select:none;margin:-16px -16px 0;padding:12px 10px 8px 16px}strong{font-size:15px}select,button,a{font:inherit;border:1px solid #94a3b8;border-radius:8px;padding:8px 10px;background:white;color:#172554}button,a{cursor:pointer}button:hover,a:hover{background:#f1f5f9}button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #38bdf8}button:disabled{opacity:.55}#close{border:0;font-size:20px;line-height:1;padding:4px 9px}#status{display:flex;gap:9px;line-height:1.4;min-height:36px;margin:6px 0 12px;font-size:14px}#status::before{content:'';flex:none;width:10px;height:10px;margin-top:5px;border-radius:50%;background:#94a3b8}[data-state=working] #status::before{background:#0ea5e9;animation:pulse 1.2s infinite}[data-state=done] #status::before{background:#16a34a}[data-state=attention] #status::before{background:#f59e0b}@keyframes pulse{50%{opacity:.25}}@media(prefers-reduced-motion:reduce){#status::before{animation:none!important}}label{color:#475569}select{width:100%;margin:5px 0 10px}#open{display:block;text-align:center;text-decoration:none;margin-bottom:10px}nav{display:flex;gap:8px}nav button{flex:1}#pill{touch-action:none;font-weight:600;border-radius:20px;padding:9px 14px;background:#172554;color:white;border:0;box-shadow:0 4px 14px #0004}</style><div id="box"><button id="pill" title="Open PeopleStrong OTP" hidden>OTP</button><section id="panel"><header id="header" title="Drag to move"><strong>⠿ PeopleStrong OTP</strong><button id="close" aria-label="Close" title="Close. Autofill keeps working.">×</button></header><p id="status" role="status" aria-live="polite">Starting…</p><label for="tabs">Gmail account</label><select id="tabs"></select><a id="open" href="https://mail.google.com/" target="_blank" rel="noopener" hidden>Open Gmail</a><nav><button id="next">Wait for new OTP</button><button id="stop" hidden>Stop</button><button id="latest" title="Fill the newest OTP email from the last 5 minutes">Use last OTP</button></nav></section></div>`;
  document.body.append(host);
  const $=id=>root.getElementById(id),status=$('status');
  // auto: may start a watch without a click. stopped: the user pressed Stop on this page.
  let activeId=null,busy=false,ready=false,auto=true,stopped=false,account='',closed=false,shown=null;
  const marks={working:'OTP…',done:'OTP ✓',attention:'OTP !',idle:'OTP'};
  function say(text,state){if(status.textContent!==text)status.textContent=text;$('box').dataset.state=state;$('pill').textContent=marks[state];}
  function otpField(){const f=document.getElementById('loginForm:otp1');return f&&!f.disabled&&!f.readOnly&&f.getClientRects().length?f:null;}

  // Position: drag by the title or the small button. Remembered and kept inside the window.
  let spot=null,grab=null,dragged=false;
  function place(x,y){
    spot={x,y};const clamp=(v,max)=>Math.max(0,Math.min(v,max));
    host.style.right=host.style.bottom='auto';
    host.style.left=clamp(x,innerWidth-host.offsetWidth)+'px';host.style.top=clamp(y,innerHeight-host.offsetHeight)+'px';
  }
  for(const handle of [$('header'),$('pill')]){
    handle.onpointerdown=e=>{dragged=false;if(e.button||e.target===$('close'))return;const r=host.getBoundingClientRect();grab={x:e.clientX-r.left,y:e.clientY-r.top,fromX:e.clientX,fromY:e.clientY};handle.setPointerCapture(e.pointerId);};
    handle.onpointermove=e=>{if(!grab)return;if(!dragged&&Math.hypot(e.clientX-grab.fromX,e.clientY-grab.fromY)<4)return;dragged=true;place(e.clientX-grab.x,e.clientY-grab.y);};
    handle.onpointerup=handle.onpointercancel=()=>{if(!grab)return;grab=null;if(dragged){const r=host.getBoundingClientRect();spot={x:r.left,y:r.top};chrome.storage.local.set({panel:spot});}};
  }
  addEventListener('resize',()=>{if(spot)place(spot.x,spot.y);});

  // Full panel on the OTP screen, small button elsewhere or once closed.
  function show(){
    const open=shown??(!closed&&!!otpField());if($('panel').hidden===!open)return;
    $('panel').hidden=!open;$('pill').hidden=open;if(spot)place(spot.x,spot.y);
  }
  function setClosed(value){closed=value;shown=!value;chrome.storage.local.set({closed});show();}
  $('close').onclick=()=>setClosed(true);$('pill').onclick=()=>{if(!dragged)setClosed(false);};

  async function send(m){try{return await chrome.runtime.sendMessage(m);}catch{say('Extension was updated. Reload this page.','attention');return {dead:true};}}
  const emailOf=label=>(label.match(/[^\s<>()]+@[^\s<>()]+/)||[''])[0];
  function remember(){const email=$('tabs').selectedOptions[0]?.dataset.email;if(email&&email!==account){account=email;chrome.storage.local.set({account});}}
  async function tabs(){
    const r=await send({type:'tabs'});if(r.dead)return;
    const previous=$('tabs').value; // read after the wait, so a choice made meanwhile is kept
    const list=(r.tabs||[]).map(t=>({id:String(t.id),label:t.label,email:emailOf(t.label)}));
    // Never guess between accounts: use the current choice, the remembered account, or the only tab.
    const pick=list.find(t=>t.id===previous)||list.find(t=>account&&t.email===account)||(list.length===1&&(!account||!list[0].email)?list[0]:null);
    const option=(value,text,email='')=>{const o=document.createElement('option');o.value=value;o.textContent=text;o.dataset.email=email;return o;};
    $('tabs').replaceChildren(...(pick?[]:[option('',list.length?'Choose your Gmail…':'Gmail is not open')]),...list.map(t=>option(t.id,t.email||t.label,t.email)));
    $('tabs').value=pick?pick.id:'';$('open').hidden=list.length>0;
    if(!pick&&!activeId)say(list.length?'Choose the Gmail that receives your OTP.':'Open Gmail in this window, then come back here.','attention');
    else if(!activeId&&$('box').dataset.state!=='done')say('Ready. Your OTP will fill in by itself.','idle');
  }
  function watching(id){activeId=id;$('stop').hidden=!id;$('next').hidden=!!id;}
  async function arm(mode){
    const gmail=Number($('tabs').value);if(!gmail){await tabs();return;}
    auto=stopped=false;$('next').disabled=$('latest').disabled=true;
    const r=await send({type:'arm',gmail,mode});$('next').disabled=$('latest').disabled=false;
    if(r.error){say(r.error,'attention');return;}
    if(r.job){watching(r.job.id);say(r.job.status,'working');tick();}
  }
  $('next').onclick=()=>arm('next');$('latest').onclick=()=>arm('latest');
  $('stop').onclick=async()=>{const id=activeId;auto=false;stopped=true;watching(null);if(id)await send({type:'stop',id});say('Stopped. Click “Wait for new OTP” to start again.','idle');};
  $('tabs').onchange=async()=>{if(!$('tabs').value)return;remember();if(activeId){const id=activeId;watching(null);await send({type:'stop',id});}if(otpField())arm('next');else say('Ready. Your OTP will fill in by itself.','idle');};
  async function tick(){if(busy)return;busy=true;
    try{const r=await send({type:'poll'});const j=r.job;if(r.dead)return;
      if(!j){if(activeId){watching(null);say('No OTP found. Click “Wait for new OTP” to try again.','attention');}return;}
      watching(j.id);
      if(!j.code){say(j.status,'working');return;}
      const field=otpField();
      if(!field){say('OTP received. Open the OTP screen and it will fill in.','working');return;}
      if(field.value.trim()){say('OTP received. Clear the OTP box and it will fill in.','attention');return;}
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,j.code);
      field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
      if(field.value===j.code){const done=await send({type:'done',id:j.id});if(done.ok){watching(null);auto=true;remember();const s=ms=>Math.round(ms/1000)+'s';say('OTP filled. Check it and click Login.'+(j.timing?` (Email took ${s(j.timing.email)}, extension ${s(j.timing.extension)})`:''),'done');console.info('[PS-OTP] OTP filled (code hidden)');}}
    }finally{busy=false;}
  }
  // An empty OTP field on a visible page starts a watch, once, until a fill or a return to the page.
  function step(){
    show();if(activeId){tick();return;}
    const field=otpField();
    if(ready&&auto&&!document.hidden&&field&&!field.value.trim()&&$('tabs').value)arm('next');
  }
  async function returned(){if(document.hidden||!ready)return;await tabs();if(!stopped)auto=true;step();}
  // Shadow DOM keeps status rendering out of this observer, avoiding a message loop.
  let pending=0;new MutationObserver(()=>{if(!pending)pending=setTimeout(()=>{pending=0;step();},100);}).observe(document.body,{childList:true,subtree:true});
  chrome.runtime.onMessage.addListener(m=>{if(m.type==='fill')tick();});
  document.addEventListener('visibilitychange',returned);addEventListener('focus',returned);
  setInterval(step,1000);
  (async()=>{
    const saved=await chrome.storage.local.get(['panel','closed','account']).catch(()=>({}));
    account=saved.account||'';closed=!!saved.closed;show();if(saved.panel)place(saved.panel.x,saved.panel.y);host.style.visibility='';
    await tabs();await tick();ready=true;step();
  })();
})();
