'use strict';
/* ---------- optional sync through a secret GitHub gist ----------
   Sends marks, picture flags, sub-domain changes, card picks and what was exported. Never sends questions, answers or anything typed.
   One gist file per round, so files stay small. Every device merges: the newer change wins. */
const API='https://api.github.com',HEAD='quizsheet.json',fileOf=r=>`quizsheet-${r}.json`,roundOf=id=>id.split('.')[0];
let syT,syBusy=false,syAgain=false;
const syOn=()=>!!S.meta.sync?.token;
class SyErr extends Error{constructor(m,k){super(m);this.k=k;}}
async function gh(path,o={},token=S.meta.sync?.token){let r;
  try{r=await fetch(API+path,{...o,cache:'no-cache',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,...(o.body?{'Content-Type':'application/json'}:{})}});}
  catch{throw new SyErr('Offline. Your marks are saved here and will sync later.','off');}
  if(r.status===401)throw new SyErr('GitHub refused the token. It may have expired. Turn sync off, then paste a new one.','auth');
  if(r.status===404)throw new SyErr('GitHub could not find the sync gist.','gone');
  if(r.status===429||(r.status===403&&r.headers.get('x-ratelimit-remaining')==='0'))throw new SyErr('GitHub is asking for a pause. Sync will try again later.','wait');
  if(r.status===403)throw new SyErr('This token can’t use gists. It needs the Gists permission, read and write.','auth');
  if(!r.ok)throw new SyErr(`GitHub had a problem (${r.status}). Sync will try again later.`,'wait');
  return r.json();}
async function findGist(token){const hit=[];
  for(let p=1;p<=20;p++){const l=await gh(`/gists?per_page=100&page=${p}`,{},token);hit.push(...l.filter(g=>g.files?.[HEAD]));if(l.length<100)break;}
  return hit.sort((a,b)=>a.created_at.localeCompare(b.created_at))[0]?.id||null;} // every device settles on the oldest
const headText=()=>JSON.stringify({format:'quizsheet-sync',v:1,lastExport:S.meta.lastExport||null});
async function readFile(f){if(!f)return null;let t=f.content;
  if(f.truncated){try{const r=await fetch(f.raw_url,{cache:'no-cache'});if(!r.ok)throw 0;t=await r.text();}catch{throw new SyErr('Could not read all of the synced marks. Sync will try again later.','wait');}}
  try{return JSON.parse(t);}catch{return null;}}
function pack(){const o={},at=id=>o[roundOf(id)]??={m:{},p:{},e:{},s:{},c:{}};
  for(const[i,m]of Object.entries(S.marks))at(i).m[i]=[m.r||0,m.t||0];
  for(const[i,p]of Object.entries(S.pics))at(i).p[i]=[p.v?1:0,p.t||0];
  for(const[i,e]of Object.entries(S.exported))at(i).e[i]=[e.h,e.t||0];
  for(const[i,x]of Object.entries(S.subs))at(i).s[i]=[x.s||0,x.t||0];
  for(const[i,x]of Object.entries(S.cards))at(i).c[i]=[x.v?1:0,x.t||0];
  return o;}
const newer=(a,b)=>!b||a[1]>b[1]||(a[1]===b[1]&&String(a[0])>String(b[0]));
async function syncOnce(){const c=S.meta.sync;
  if(!c.gist){c.gist=await findGist();
    if(!c.gist){await gh('/gists',{method:'POST',body:JSON.stringify({description:'Quiz sheet sync',public:false,files:{[HEAD]:{content:headText()}}})});c.gist=await findGist();if(!c.gist)throw new SyErr('GitHub is still setting up the sync gist. It will try again shortly.','wait');}
    await put('meta','sync',c);}
  const g=await gh('/gists/'+c.gist),remote={};
  for(const[n,f]of Object.entries(g.files)){const m=n.match(/^quizsheet-(.+)\.json$/);if(m)remote[m[1]]=await readFile(f)||{};}
  const head=await readFile(g.files[HEAD]);if(S.meta.sync!==c)return 0; // turned off while waiting
  // take what is newer there
  const W={marks:[],pics:[],exported:[],subs:[],cards:[]};
  const OK={marks:v=>[0,...ORDER].includes(v[0]),pics:()=>true,cards:()=>true,subs:v=>v[0]===0||/^[A-Z]\d+(,[A-Z]\d+)*$/.test(v[0]),exported:v=>typeof v[0]==='string'};
  const un={marks:v=>({r:v[0]||null,t:v[1]}),pics:v=>({v:!!v[0],t:v[1]}),exported:v=>({h:v[0],t:v[1]}),subs:v=>({s:v[0]||null,t:v[1]}),cards:v=>({v:!!v[0],t:v[1]})};
  const L=pack();
  for(const[r,f]of Object.entries(remote))for(const[k,s]of[['m','marks'],['p','pics'],['e','exported'],['s','subs'],['c','cards']])for(const[i,v]of Object.entries(f[k]||{}))
    if(Array.isArray(v)&&typeof v[1]==='number'&&OK[s](v)&&newer(v,L[r]?.[k][i])){S[s][i]=un[s](v);W[s].push(i);}
  let ex=false;if(head?.lastExport?.ids&&(!S.meta.lastExport||head.lastExport.t>S.meta.lastExport.t)){S.meta.lastExport=head.lastExport;ex=true;}
  const got=W.marks.length+W.pics.length+W.exported.length+W.subs.length+W.cards.length;
  if(got||ex)await tx(['marks','pics','exported','subs','cards','meta'],(m,p,e,sb,cd,x)=>{for(const[s,o]of[['marks',m],['pics',p],['exported',e],['subs',sb],['cards',cd]])for(const i of W[s])o.put(S[s][i],i);if(ex)x.put(S.meta.lastExport,'lastExport');});
  // send files where this device has something the gist lacks
  const N=pack(),files={};
  for(const[r,f]of Object.entries(N))if(['m','p','e','s','c'].some(k=>Object.entries(f[k]).some(([i,v])=>newer(v,remote[r]?.[k]?.[i]))))files[fileOf(r)]={content:JSON.stringify(f)};
  if((S.meta.lastExport?.t||0)>(head?.lastExport?.t||0)||!head)files[HEAD]={content:headText()};
  if(Object.keys(files).length)await gh('/gists/'+c.gist,{method:'PATCH',body:JSON.stringify({files})});
  return got+(ex?1:0);}
async function sync(){if(!syOn())return;if(syBusy){syAgain=true;return;}
  clearTimeout(syT);syBusy=true;const c=S.meta.sync;let got=0,again=0;
  try{
    try{got=await syncOnce();}catch(e){if(e.k!=='gone')throw e;c.gist=null;got=await syncOnce();} // gist was deleted: make a new one from this device
    c.at=Date.now();c.err=null;c.k=null;
  }catch(e){c.err=e instanceof SyErr?e.message:'Could not save synced marks on this device.';c.k=e.k||'wait';if(c.k==='wait')again=60000;}
  syBusy=false;
  if(S.meta.sync===c){await put('meta','sync',c).catch(()=>{});if(['sets','set','results','data'].includes(route.v)&&(got||route.v==='data'||c.k==='auth'))render();}
  if(syAgain){syAgain=false;poke(500);}else if(again)poke(again);}
function poke(ms){if(!syOn()||S.meta.sync.k==='auth')return;clearTimeout(syT);syT=setTimeout(sync,ms);}
async function syncStart(token){await gh('/gists?per_page=1',{},token);S.meta.sync={token,gist:null,at:null,err:null};await sync();}
const syWhen=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?pl(m,'minute')+' ago':new Date(t).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});};
function syncHtml(){const c=S.meta.sync;
  return`<h2>Sync</h2>`+(syOn()?`<p>On. ${c.at?`Last synced ${syWhen(c.at)}.`:'Not synced yet.'}</p>${c.err?`<p class="note">${esc(c.err)}</p>`:''}<button class="btn" id="sn">Sync now</button><button class="link" id="so">Turn sync off</button>`
    :`<p>Share your marks between devices through a secret gist on your GitHub account.</p><form id="sf"><input class="type" id="tk" type="password" placeholder="GitHub token" aria-label="GitHub token" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn" style="margin-top:10px" id="sy">Turn on sync</button></form>`)
  +`<p class="small mute" style="margin-top:8px">Only your marks, picture flags, sub-domain changes, card picks and export history are sent. Update the app on every device before syncing. Questions and typed answers never are, so load the round files on each device.</p>`;}
function syncWire(){
  if($('#sf'))$('#sf').onsubmit=async e=>{e.preventDefault();const t=$('#tk').value.trim();if(!t)return toast('Paste a token first.');$('#sy').disabled=true;$('#sy').textContent='Connecting…';
    try{await syncStart(t);toast(S.meta.sync.err||'Sync is on');}catch(x){toast(x.k==='auth'?'GitHub didn’t accept that token. It needs the Gists permission, read and write.':x.k==='off'?'You’re offline. Connect, then try again.':x.message);const b=$('#sy');if(b){b.disabled=false;b.textContent='Turn on sync';}return;}render();};
  if($('#sn'))$('#sn').onclick=async()=>{$('#sn').disabled=true;$('#sn').textContent='Syncing…';await sync();if(route.v==='data')render();toast(S.meta.sync?.err||'Synced');};
  if($('#so'))$('#so').onclick=async()=>{if(!await ask('Turn sync off here?','Your marks stay on this device and in the gist. This device forgets the token.','Turn off'))return;clearTimeout(syT);S.meta.sync=null;await put('meta','sync',null);render();};}
addEventListener('online',()=>poke(500));
document.addEventListener('visibilitychange',()=>{if(!syOn())return;if(document.visibilityState==='visible')poke(300);else sync();});
