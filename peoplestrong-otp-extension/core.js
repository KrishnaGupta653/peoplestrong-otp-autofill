/* Pure parsing functions, shared by the reader and worker. */
(function(root) {
  const MAX_AGE = 5 * 60 * 1000;
  function codeFromText(text) {
    const codes=[...text.replace(/\u00a0/g,' ').matchAll(/Use\s+verification\s+code\s+(\d{6})\s+for\s+PeopleStrong\s+authentication/gi)].map(m=>m[1]);
    return codes.length === 1 ? codes[0] : null;
  }
  function sentTime(values) {
    for (const raw of values) {
      if (!raw) continue;
      const value=String(raw).trim();
      if (/^\d{13}$/.test(value)) return Number(value);
      // Prefer absolute date attributes. Relative times alone cannot prove freshness.
      if (!/\b\d{4}\b/.test(value)) continue;
      const parsed=Date.parse(value.replace(/\s*\([^)]*ago[^)]*\)\s*$/i,'').replace(/\bat\b/gi,' '));
      if (Number.isFinite(parsed)) return parsed;
    }
    return null;
  }
  function fresh(sent, job, now=Date.now()) {
    return Number.isFinite(sent) && sent <= now+30000 && now-sent <= MAX_AGE &&
      (job.mode==='latest' || sent >= job.start-60000);
  }
  // Gmail's unread-mail Atom feed: newest fresh OTP entry, or null. Its code is null when the preview
  // does not show it; an older code is never used instead.
  function codeFromFeed(xml, job, now=Date.now()) {
    const tag=(entry,name)=>(entry.match(new RegExp('<'+name+'>([\\s\\S]*?)</'+name+'>'))||[])[1]||'';
    const newest=xml.split('<entry>').slice(1)
      .filter(e=>tag(e,'title').trim()==='PeopleStrong Login OTP')
      .map(e=>({sent:Date.parse(tag(e,'issued')),code:codeFromText(tag(e,'summary'))}))
      .filter(e=>fresh(e.sent,job,now)).sort((a,b)=>b.sent-a.sent)[0];
    return newest||null;
  }
  // state: 'ok' (feed readable), 'off' (Gmail refuses it) or 'retry' (network hiccup or temporary Gmail error).
  async function fetchFeed(mailbox, job) {
    try {
      const r=await fetch(mailbox.replace(/\/?$/,'/')+'feed/atom',{cache:'no-store',credentials:'include',signal:AbortSignal.timeout(3000)});
      if(r.status>=500) return {state:'retry'};
      const xml=await r.text();
      if(!r.ok||!xml.includes('<feed')) return {state:'off'};
      return {state:'ok',found:codeFromFeed(xml,job)};
    } catch { return {state:'retry'}; }
  }
  root.PSOtp={codeFromText,codeFromFeed,fetchFeed,sentTime,fresh,MAX_AGE};
  if(typeof module!=='undefined') module.exports=root.PSOtp;
})(globalThis);
