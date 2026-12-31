'use strict';
/* ---------- storage: everything lives in this device's IndexedDB ---------- */
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db;
function openDb(){return new Promise((ok,no)=>{const r=indexedDB.open('quizsheet',2);
  r.onupgradeneeded=()=>{for(const s of['rounds','marks','pics','exported','meta','subs','cards'])if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s);};
  r.onblocked=()=>{app.innerHTML='<h1>Close the other copy</h1><p>Quiz sheet is open somewhere else on this device. Close that tab or window to finish updating.</p>';};
  r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result);};r.onerror=()=>no(r.error);});}
function tx(stores,fn){return new Promise((ok,no)=>{const t=db.transaction(stores,'readwrite');fn(...stores.map(s=>t.objectStore(s)));t.oncomplete=()=>ok();t.onerror=t.onabort=()=>no(t.error||new Error('Storage failed'));});}
function all(s){return new Promise((ok,no)=>{const o={},r=db.transaction(s).objectStore(s).openCursor();r.onsuccess=()=>{const c=r.result;if(c){o[c.key]=c.value;c.continue();}else ok(o);};r.onerror=()=>no(r.error);});}
const put=(s,k,v)=>tx([s],o=>v===undefined?o.delete(k):o.put(v,k)).catch(e=>{toast('Could not save on this phone. Free up space, then back up.');throw e;});

/* ---------- state ---------- */
const S={rounds:{},marks:{},pics:{},exported:{},meta:{},subs:{},cards:{}}; // subs: your sub-domain changes; cards: right answers you want to drill
let Q={},SETS={},CATN={},AREA={},BASE={n:{},total:0},MAP=[];
/* the scale, best to worst. The first three are right answers. Keys 1 to 5. ("s" was "Shaky" in version 2.) */
const MARK={g:'Solid',s:'Educated guess',l:'Lucky stab',a:'Almost had it',m:'Missed'},ORDER=['g','s','l','a','m'],LOSS={g:0,s:.35,l:.7,a:.75,m:1};
const right=r=>r==='g'||r==='s'||r==='l';
const FINE=8,MINA=5; // answered questions needed for a sub-domain / an area to be listed
function index(){
  Q={};SETS={};AREA={};let best=null;
  const rs=Object.values(S.rounds).sort((a,b)=>b.date.localeCompare(a.date));
  for(const r of rs){if(!best||r.mapVersion>best.mapVersion||(r.mapVersion===best.mapVersion&&r.built>best.built))best=r;Object.assign(CATN,r.cats);
    for(const s of r.sets){SETS[s.id]={...s,round:r.id,roundName:r.name};for(const q of s.q){q.set=s.id;Q[q.id]=q;}}}
  if(best){MAP=best.map;BASE=best.baseline;for(const c of MAP)for(const g of c.groups)for(const x of g.subs)AREA[x.id]={...x,g:g.name,c:c.name,gk:c.id+'|'+g.name};}
  return rs;
}
const needsPic=q=>!!S.pics[q.id]?.v; // only your own call takes a question out
const subs=q=>(S.subs[q.id]?.s||q.s).split(','); // one or more ids; several are stored as 'S12,W3'
const areaOf=q=>subs(q).map(x=>AREA[x]).filter(Boolean);
const mark=q=>{const m=S.marks[q.id];return m&&m.r?m.r:null;};
const counts=qs=>{const o={g:0,s:0,l:0,a:0,m:0,n:0,right:0,total:0,pic:0};for(const q of qs){if(needsPic(q)){o.pic++;continue;}o.total++;const r=mark(q);if(r){o[r]++;o.n++;if(right(r))o.right++;}}return o;};
const pct=c=>c.n?Math.round(100*c.right/c.n)+'%':'–';
const pl=(n,w)=>n+' '+w+(n===1?'':'s');
const tally=c=>ORDER.filter(k=>c[k]).map(k=>c[k]+' '+MARK[k].toLowerCase()).join(', ');

/* ---------- checking a typed answer ---------- */
const NUM={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function norm(s){return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/ø/g,'o').replace(/ł/g,'l').replace(/æ/g,'ae').replace(/œ/g,'oe').replace(/đ/g,'d').replace(/ı/g,'i')
  .replace(/&/g,' and ').replace(/['’‘ʼ`.]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').map(w=>w in NUM?String(NUM[w]):w).filter((w,i,a)=>a.length<2||!['the','a','an','and'].includes(w)).join(' ');}
function dist(a,b){const m=a.length,n=b.length;let p2=null,p=[...Array(n+1).keys()];
  for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++){const k=a[i-1]===b[j-1]?0:1;c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+k);
    if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])c[j]=Math.min(c[j],p2[j-2]+1);}p2=p;p=c;}return p[n];}
const RN=/^(?:[ivx]+|\d+)$/;
function near(a,b){if(a===b)return true;const A=a.replace(/ /g,''),B=b.replace(/ /g,'');if(A===B)return true;
  const na=a.split(' ').filter(w=>RN.test(w)||/\d/.test(w)).join(),nb=b.split(' ').filter(w=>RN.test(w)||/\d/.test(w)).join();if(na!==nb)return false;
  const l=Math.min(A.length,B.length),t=l<5?0:l<9?1:l<14?2:3,wa=a.split(' '),wb=b.split(' ');
  if(wa.length===wb.length&&wa.length>1){let n=0;return wa.every((w,i)=>{const v=wb[i];if(w===v)return true;const m=Math.min(w.length,v.length),d=dist(w,v);n+=d;return m>(l<8?3:2)&&w[0]===v[0]&&d<=(m<9?1:2);})&&n<=t;}
  return A[0]===B[0]&&Math.abs(A.length-B.length)<=t&&dist(A,B)<=t;}
function check(typed,q){const t=norm(typed);if(!t)return null;const ts=t.split(' ').sort().join(' ');
  for(const x of[q.a,...q.alt]){const a=norm(x);if(!a)continue;if(near(t,a)||near(ts,a.split(' ').sort().join(' ')))return'g';
    if(a.length>=5&&(' '+t+' ').includes(' '+a+' '))return'g';}
  return'm';}

/* ---------- small UI helpers ---------- */
let tT;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tT);tT=setTimeout(()=>t.classList.remove('on'),2600);}
function ask(title,body,yes,danger){return new Promise(r=>{const d=$('#dlg');d.innerHTML=`<h2>${esc(title)}</h2><p>${esc(body)}</p><button class="btn main" data-y>${esc(yes)}</button><button class="btn" data-n>Cancel</button>`;
  d.querySelector('[data-y]').onclick=()=>{d.close();r(true);};d.querySelector('[data-n]').onclick=()=>{d.close();r(false);};d.oncancel=()=>r(false);d.showModal();});}
const bar=c=>`<div class="bar" aria-hidden="true">${ORDER.map(k=>c.n&&c[k]?`<i class="${k}" style="width:${100*c[k]/c.n}%"></i>`:'').join('')}</div>`;
const KEY=`<div class="key">${ORDER.map(k=>`<span><i class="${k}"></i>${MARK[k]}</span>`).join('')}</div>`;
let route={v:'sets'};
function go(v,x={}){route={v,...x};if(v==='results'||v==='data')poke(200);render();scrollTo(0,0);}
document.addEventListener('pointerdown',()=>$('#toast').classList.remove('on'));
const TABS=[['sets','Sets'],['mix','Mix'],['results','Results'],['data','Files']];
function render(){
  document.body.dataset.v=route.v;document.body.classList.toggle('play',['sheet','mark','done'].includes(route.v));
  const cur={set:'sets',sheet:'',mark:'',done:''}[route.v]??route.v;
  $('#nav').innerHTML=TABS.map(([k,n])=>`<button data-go="${k}"${k===cur?' aria-current="page"':''}>${n}</button>`).join('');
  V[route.v]();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go,b.dataset.id?{id:b.dataset.id}:{});});
const V={};

/* ---------- Sets ---------- */
function mini(s){const cs=[...new Set(s.q.map(q=>q.c))];return`<span class="sheet" aria-hidden="true">${cs.map(c=>{const x=s.q.filter(q=>q.c===c);return`<span style="display:grid;grid-template-columns:repeat(${x.length},1fr);gap:1px">${x.map(q=>`<i class="${needsPic(q)?'p':mark(q)||''}"></i>`).join('')}</span>`;}).join('')}</span>`;}
const SIZES=[[10,'10'],[15,'15'],[0,'Whole category']],size=()=>S.meta.size??0,sheets=()=>S.meta.sheets||(S.meta.sheets={}),typed=()=>S.meta.typed||(S.meta.typed={});
const sizeHtml=()=>`<p class="small mute" style="margin:14px 0 6px">Questions per page</p><div class="chips">${SIZES.map(([v,n])=>`<button class="chip" data-size="${v}" aria-pressed="${size()===v}">${n}</button>`).join('')}</div>`;
const sizeWire=()=>app.querySelectorAll('[data-size]').forEach(b=>b.onclick=()=>{S.meta.size=+b.dataset.size;put('meta','size',S.meta.size);const y=scrollY;render();scrollTo(0,y);});
V.sets=()=>{const rs=index();
  if(!rs.length){app.innerHTML=`<h1>Load your first round</h1><p>Your questions aren't in this app. Pick the round file you saved on this phone, and it stays here for offline use.</p><button class="btn main" id="load">Load round file</button><p class="mute small" style="margin-top:14px">Moving from another phone? Load the round files first, then restore your backup in Files.</p>`;$('#load').onclick=pick;return;}
  const last=Object.values(sheets()).filter(s=>s.shown||pool(s).length).sort((a,b)=>b.t-a.t)[0];
  app.innerHTML=`<h1>Sets</h1>${S.meta.sync?.k==='auth'?`<p class="note">Sync has stopped. ${esc(S.meta.sync.err)}</p>`:''}${last?`<button class="btn main" id="res">Resume ${esc(title(last))}</button>`:''}`+rs.map(r=>`<h2 class="round">${esc(r.name)}</h2><div class="sets">`+r.sets.map(s=>{const c=counts(s.q),d=c.n===c.total,nm=s.name.replace(/: (.+)$/,(m,x)=>r.name.endsWith(x)?'':m);return`<button class="set${d?' done':''}" data-go="set" data-id="${esc(s.id)}"><span class="row"><b>${esc(nm)}</b><span class="n">${c.n?`${d?'':`${c.n} of ${c.total}, `}${pct(c)} right`:c.total}</span></span>${c.n?mini(s):''}</button>`;}).join('')+'</div>').join('');
  if(last)$('#res').onclick=()=>open_(last.k);
};
V.set=()=>{const s=SETS[route.id];if(!s)return go('sets');const c=counts(s.q),cs=[...new Set(s.q.map(q=>q.c))];
  app.innerHTML=`<button class="link" data-go="sets">Back to sets</button><h1>${esc(s.name)}</h1><p class="mute">${s.name.startsWith(s.by)?'':esc(s.by)+'. '}${esc(s.roundName)}.</p>
  <div class="cols"><div><h2>Pick a category</h2>${cs.map(k=>{const x=counts(s.q.filter(q=>q.c===k)),sh=sheets()[s.id+'|'+k],busy=sh?.shown||sh?.ids?.some(i=>typed()[i]);return`<button class="cat" data-c="${k}"><span class="row"><b>${esc(CATN[k])}</b><span class="n">${sh?.shown?'Finish marking':x.n===x.total?`${x.right} of ${x.n}, ${pct(x)}`:busy?'Continue':x.n?`${x.right} of ${x.n}, ${x.total-x.n} left`:'Start'}</span></span>${bar(x)}</button>`;}).join('')}
  ${KEY}<p><b>Whole set:</b> ${c.n?`${c.right} of ${c.n} right, ${pct(c)}. ${tally(c)}.`:'not started.'}${c.pic?` ${pl(c.pic,'picture question')} left out.`:''}</p>${sizeHtml()}</div>
  <div><h2>Questions</h2><p class="small mute">Tap a coloured number to see it again and change its mark.</p>${`<div class="grids">`+cs.map(k=>`<div><p style="margin:12px 0 6px"><b>${esc(CATN[k])}</b></p><div class="sheet big">${s.q.filter(q=>q.c===k).map(q=>{const p=needsPic(q),r=mark(q);return`<button class="${p?'p':r||''}" data-q="${esc(q.id)}" aria-label="Question ${q.n}, ${p?'picture needed':r?MARK[r]:'not answered'}">${q.n}</button>`;}).join('')}</div></div>`).join('')+'</div>'}
  ${c.n?`<button class="link danger" id="clr" style="margin-top:18px">Clear my answers for this set</button>`:''}</div></div>`;
  sizeWire();
  const review=(k,at)=>go('mark',{ids:s.q.filter(q=>q.c===k&&(mark(q)||needsPic(q))).map(q=>q.id),back:s.id,at,name:CATN[k]+', '+s.name});
  app.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{const k=b.dataset.c,x=counts(s.q.filter(q=>q.c===k));x.n===x.total&&!sheets()[s.id+'|'+k]?.shown?review(k):start({type:'set',id:s.id,cat:k});});
  app.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{const q=Q[b.dataset.q];mark(q)||needsPic(q)?review(q.c,q.id):start({type:'set',id:s.id,cat:q.c},q.id);});
  if(c.n)$('#clr').onclick=async()=>{if(!await ask('Clear this set?',`This removes your ${pl(c.n,'answer')} for ${s.name}. Other sets aren't touched.`,'Clear answers'))return;
    const t=Date.now();for(const k of cs)delete sheets()[s.id+'|'+k];for(const q of s.q)delete typed()[q.id];
    await tx(['marks','meta'],(o,x)=>{for(const q of s.q)if(mark(q)){S.marks[q.id]={r:null,t};o.put(S.marks[q.id],q.id);}x.put(sheets(),'sheets');x.put(typed(),'typed');});poke(8000);toast('Answers cleared');render();};
};

/* ---------- Mix ---------- */
let mix={cats:[],size:20};
V.mix=()=>{index();if(!Object.keys(Q).length)return go('sets');
  const free=()=>Object.values(Q).filter(q=>!mark(q)&&!needsPic(q)&&(!mix.cats.length||mix.cats.includes(q.c)));const n=free().length;
  app.innerHTML=`<h1>Mix by category</h1><p>Unanswered questions from every round on this device, shuffled. Answers count towards their own sets too.</p>
  <h2>Categories</h2><div class="chips">${Object.entries(CATN).map(([k,v])=>`<button class="chip" data-c="${k}" aria-pressed="${mix.cats.includes(k)}">${esc(v)}</button>`).join('')}</div><p class="small mute">${mix.cats.length?'':'None picked means all eight. '}${n} available.</p>
  <h2>How many</h2><div class="chips">${[10,20,30,60].map(x=>`<button class="chip" data-s="${x}" aria-pressed="${mix.size===x}">${x}</button>`).join('')}</div>
  <button class="btn main" id="go"${n?'':' disabled'}>${n?`Start ${Math.min(n,mix.size)} questions`:'Nothing left to answer here'}</button>`;
  app.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{const k=b.dataset.c;mix.cats=mix.cats.includes(k)?mix.cats.filter(x=>x!==k):[...mix.cats,k];V.mix();});
  app.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{mix.size=+b.dataset.s;V.mix();});
  $('#go').onclick=()=>{const p=free();for(let i=p.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[p[i],p[j]]=[p[j],p[i]];}
    start({type:'mix',all:p.slice(0,mix.size).map(q=>q.id)});};
};

/* ---------- Answering: a page of questions, like a written paper ----------
   A sheet is one category of one set, or a mix. Its page of ids is fixed once the answers are showing. */
const keyOf=s=>s.type==='set'?s.id+'|'+s.cat:'mix';
const title=s=>s.type==='set'?`${CATN[s.cat]}, ${SETS[s.id]?.name||''}`:'mix';
const pool=s=>(s.type==='set'?(SETS[s.id]?.q||[]).filter(q=>q.c===s.cat):(s.all||[]).map(i=>Q[i]).filter(Boolean)).filter(q=>!mark(q)&&!needsPic(q));
const keep=()=>tx(['meta'],x=>{x.put(sheets(),'sheets');x.put(typed(),'typed');}).catch(()=>toast('Could not save on this phone. Free up space, then back up.'));
let kT;const keepSoon=()=>{clearTimeout(kT);kT=setTimeout(keep,250);};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&db&&route.v==='sheet'){clearTimeout(kT);keep();}});
function start(s,at){const k=keyOf(s);if(!(s.type==='set'&&sheets()[k]))sheets()[k]={...s,k,shown:false,ids:[]};open_(k,at);}
function open_(k,at){const s=sheets()[k];s.t=Date.now();
  if(!s.shown){const p=pool(s),n=size()||p.length,i=at?p.findIndex(q=>q.id===at):0;s.ids=p.slice(Math.floor(Math.max(0,i)/n)*n).slice(0,n).map(q=>q.id);}
  keep();if(!s.ids.length){delete sheets()[k];return go('sets');}
  s.shown?go('mark',{k,ids:s.ids,name:title(s)}):go('sheet',{k,at});}
const leave=()=>{const s=route.k&&sheets()[route.k],id=route.back||(s?.type==='set'?s.id:null);poke(200);id?go('set',{id}):go('sets');};
const picNote=q=>q.p?'<p class="pn">Probably needs its picture. Your call.</p>':q.pm?'<p class="pn">Mentions a picture, but looks answerable without it.</p>':'';
V.sheet=()=>{index();const s=sheets()[route.k];if(!s)return go('sets');const qs=s.ids.map(i=>Q[i]).filter(Boolean),T=typed(),m=s.type==='mix',done=()=>qs.filter(q=>(T[q.id]||'').trim()).length;
  app.innerHTML=`<div class="top"><button id="stop">Stop</button><span class="small mute" id="cnt">${done()} of ${qs.length} filled in</span></div>
  <h1>${esc(m?'Mix':CATN[s.cat])}</h1><p class="mute small">${m?'':esc(SETS[s.id].name)+', '+esc(SETS[s.id].roundName)+'. '}Leave blanks if you like, nothing is marked until you check.</p><p class="keys">Enter: next. Shift+Enter: back. Ctrl+Enter: check.</p>
  <ol class="qs">${qs.map((q,i)=>`<li data-i="${i}"><span class="no">${m?i+1:q.n}</span><div>${m?`<p class="where" style="margin:0 0 3px">${esc(CATN[q.c])}</p>`:''}<p class="q" id="q${i}">${esc(q.q)}</p>${picNote(q)}<input class="type" data-i="${i}" value="${esc(T[q.id]||'')}" aria-labelledby="q${i}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="${i<qs.length-1?'next':'done'}"></div></li>`).join('')}</ol>
  <button class="btn main" id="chk" style="margin-top:18px">Check answers</button>`;
  const prog=()=>{$('#cnt').textContent=`${done()} of ${qs.length} filled in`;$('.top').style.setProperty('--p',done()/qs.length);};prog();
  const inp=[...app.querySelectorAll('input.type')];
  inp.forEach((x,i)=>{x.oninput=()=>{const id=qs[i].id;if(x.value)T[id]=x.value;else delete T[id];prog();keepSoon();};
    x.onkeydown=e=>{if(e.key!=='Enter'||e.isComposing)return;e.preventDefault();if(e.ctrlKey||e.metaKey)return chk();const n=inp[i+(e.shiftKey?-1:1)];if(n){n.focus();n.closest('li').scrollIntoView({block:'center'});}else if(!e.shiftKey){x.blur();$('#chk').focus();}};});
  const chk=()=>{clearTimeout(kT);s.shown=true;keep();go('mark',{k:s.k,ids:s.ids,name:title(s)});};
  $('#chk').onclick=chk;$('#stop').onclick=()=>{clearTimeout(kT);keep();leave();};
  const a=route.at?inp[qs.findIndex(q=>q.id===route.at)]:null;
  if(a)setTimeout(()=>{a.closest('li').scrollIntoView({block:'start'});if(matchMedia('(pointer:fine)').matches)a.focus({preventScroll:true});},0);
  else if(matchMedia('(pointer:fine)').matches)inp.find(x=>!x.value)?.focus({preventScroll:true});
};

/* ---------- Marking: a fresh page, or one opened again later ---------- */
const typedOf=q=>mark(q)?S.marks[q.id].y||'':(typed()[q.id]||'').trim();
const suggest=q=>check(typed()[q.id]||'',q)||(q.p?null:'m'); // a blank picture question waits for your call
function cardHtml(q){const p=needsPic(q),r=p?null:mark(q),sg=p||r?null:suggest(q),y=typedOf(q),st=SETS[q.set],a=areaOf(q),ch=S.subs[q.id]?.s,now=r||sg,ex=!!S.exported[q.id],wrong=now&&!right(now),pickd=!!S.cards[q.id]?.v||!!(r&&also().includes(r));
  const alts=q.alt.filter(x=>norm(x)!==norm(q.a)&&!norm(q.a).includes(norm(x)));
  return`<article class="mk${p?' out':''}" data-id="${esc(q.id)}"><div class="said"><p class="where" >${esc(CATN[q.c])} ${q.n}${sheets()[route.k]?.type==='mix'?`. ${esc(st.name)}`:''}</p><p class="q">${esc(q.q)}</p>${p?'<p class="pn">Picture needed. Left out of scores, and only carded if you say so.</p>':picNote(q)}
  <div class="ans"><p class="a">${esc(q.a)}</p>${alts.length?`<p class="small mute">Also accept: ${alts.map(esc).join('; ')}</p>`:''}<p class="you">${y?`You wrote: <b>${esc(y)}</b>`:'<span class="mute">You left this blank</span>'}</p></div></div><div class="judge">
  ${p?'':`<div class="scale${r?' scored':''}" role="group" aria-label="Mark question ${q.n}">${ORDER.map((k,i)=>`<button class="${k}${r===k?' on':sg===k?' hint':''}" data-m="${k}" aria-pressed="${r===k}"><kbd>${i+1}</kbd>${MARK[k]}</button>`).join('')}</div>`}
  <div class="tools"><button data-sub>${a.length?a.map(x=>esc(x.c+': '+x.name)).join('<br>'):'No sub-domain'}${ch?' (changed)':''}</button>${`<button data-card${ex||wrong?' disabled':` aria-pressed="${pickd}"`}>${ex?'Already in Anki export':wrong?'Will be carded':pickd?'Carded, tap to undo':p?'Card this anyway':'Card this too'}</button>`}<button data-pic>${p?'Bring it back':'Picture needed'}</button></div></div></article>`;}
async function commit(L){const t=Date.now(); // [[question, mark]]
  for(const[q,r]of L){const y=mark(q)?S.marks[q.id].y:typedOf(q);S.marks[q.id]={r,t,...(y?{y}:{})};if(S.pics[q.id]?.v)S.pics[q.id]={v:false,t};}
  await tx(['marks','pics'],(m,p)=>{for(const[q]of L){m.put(S.marks[q.id],q.id);if(S.pics[q.id])p.put(S.pics[q.id],q.id);}}).then(()=>poke(8000)).catch(()=>toast('Could not save on this phone. Free up space, then back up.'));}
let act=0;
V.mark=()=>{index();const s=route.k?sheets()[route.k]:null;if(route.k&&!s)return go('sets');const ids=route.ids.filter(i=>Q[i]);if(!ids.length)return go('sets');
  app.innerHTML=`<div class="top"><button id="stop">${s?'Stop':'Back'}</button><span class="small mute" id="cnt"></span></div><h1>${s?'Mark your answers':'Review'}</h1><p class="mute small">${esc((route.name||'').replace(/^mix/,'Mix'))}. ${s?'An outlined mark is the app’s guess. Change any that are off, then finish.':'Tap a mark to change it.'}</p>
  <p class="keys">1 to 5: mark. ↑ ↓: move. C: card. D: sub-domains. P: picture needed. Enter: finish.</p>
  <div id="cards">${ids.map(i=>cardHtml(Q[i])).join('')}</div><button class="btn main" id="fin" style="margin-top:18px">${s?'Finish marking':'Done'}</button>`;
  const el=id=>app.querySelector(`[data-id="${CSS.escape(id)}"]`);
  const cnt=()=>{const c=counts(ids.map(i=>Q[i]));$('#cnt').textContent=s?`${c.n+c.pic} of ${ids.length} marked`:`${c.right} of ${c.n} right`;$('.top').style.setProperty('--p',s?(c.n+c.pic)/ids.length:0);};
  const setAct=(i,sc)=>{act=Math.max(0,Math.min(ids.length-1,i));app.querySelectorAll('.mk.act').forEach(x=>x.classList.remove('act'));const e=el(ids[act]);e.classList.add('act');if(sc)e.scrollIntoView({block:'nearest'});};
  const redraw=id=>{const e=el(id),f=document.activeElement,k=e.contains(f)?['data-m','data-sub','data-card','data-pic'].find(a=>f.hasAttribute(a)):null,v=k&&f.getAttribute(k);e.outerHTML=cardHtml(Q[id]);if(k)el(id).querySelector(`[${k}${v?`="${v}"`:''}]`)?.focus({preventScroll:true});cnt();setAct(ids.indexOf(id));};
  const doMark=(id,r)=>{commit([[Q[id],r]]);redraw(id);};
  const doPic=id=>{const q=Q[id];S.pics[id]={v:!needsPic(q),t:Date.now()};put('pics',id,S.pics[id]).catch(()=>{});poke(8000);redraw(id);};
  const doCard=id=>{const q=Q[id],b=el(id).querySelector('[data-card]');if(!b||b.disabled)return;if(!needsPic(q)&&mark(q)&&also().includes(mark(q)))return toast(`Every ${MARK[mark(q)].toLowerCase()} is carded. Change that in Results.`);
    S.cards[id]={v:!S.cards[id]?.v,t:Date.now()};put('cards',id,S.cards[id]).catch(()=>{});poke(8000);redraw(id);};
  const doSub=async id=>{const v=await pickSub(Q[id]);if(v===undefined)return;S.subs[id]={s:v===Q[id].s?null:v,t:Date.now()};put('subs',id,S.subs[id]).catch(()=>{});poke(8000);redraw(id);};
  const fin=async()=>{if(!s)return leave();const todo=ids.map(i=>Q[i]).filter(q=>!mark(q)&&!needsPic(q)),stuck=todo.filter(q=>!suggest(q));
    if(stuck.length){setAct(ids.indexOf(stuck[0].id),true);el(stuck[0].id).scrollIntoView({block:'center'});return toast(`${pl(stuck.length,'picture question')} left blank. Mark ${stuck.length===1?'it':'them'}, or tap Picture needed.`);}
    await commit(todo.map(q=>[q,suggest(q)]));for(const i of ids)delete typed()[i];s.shown=false;s.ids=[];if(!pool(s).length)delete sheets()[s.k];await keep();poke(200);go('done',{sh:{...s},ids});};
  $('#cards').onclick=e=>{const c=e.target.closest('.mk');if(!c)return;const id=c.dataset.id,b=e.target.closest('button');setAct(ids.indexOf(id));if(!b||b.disabled)return;
    if(b.dataset.m)doMark(id,b.dataset.m);else if('pic'in b.dataset)doPic(id);else if('card'in b.dataset)doCard(id);else if('sub'in b.dataset)doSub(id);};
  $('#stop').onclick=leave;$('#fin').onclick=fin;cnt();
  const at=route.at?ids.indexOf(route.at):s?Math.max(0,ids.findIndex(i=>!mark(Q[i])&&!needsPic(Q[i]))):0;setAct(at);if(at>0)setTimeout(()=>el(ids[at]).scrollIntoView({block:'start'}),0);
  route.key=e=>{const id=ids[act],k=e.key.toLowerCase();
    if(/^[1-5]$/.test(k)){if(needsPic(Q[id]))return;doMark(id,ORDER[k-1]);if(act<ids.length-1)setAct(act+1,true);else $('#fin').scrollIntoView({block:'nearest'});}
    else if(k==='arrowdown'||k==='j')setAct(act+1,true);else if(k==='arrowup'||k==='k')setAct(act-1,true);
    else if(k==='c')doCard(id);else if(k==='p')doPic(id);else if(k==='d')doSub(id);else if(k==='enter'&&!e.target.closest('button'))fin();else return;e.preventDefault();};
};
document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||e.repeat&&e.key==='Enter'||$('#dlg').open||e.target.matches('input'))return;route.key?.(e);});
/* change the sub-domains: resolves to 'id' or 'id,id', or undefined if closed */
function pickSub(q){return new Promise(ok=>{const d=$('#dlg'),done=v=>{d.close();ok(v);};let on=subs(q).filter(x=>AREA[x]);
  const cats=[...MAP].sort((a,b)=>(b.id===(on[0]||q.s)[0])-(a.id===(on[0]||q.s)[0])||(b.id===q.c)-(a.id===q.c));
  d.innerHTML=`<h2>Sub-domains</h2><p class="small mute" style="margin:0 0 8px">Pick one or more. The question counts in each.</p><div class="picked" id="po"></div><input class="type" id="pf" placeholder="Search to add" aria-label="Search sub-domains" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><div class="pick" id="pl"></div><div class="two"><button class="btn" data-n>Cancel</button><button class="btn main" data-y>Save</button></div>`;
  const draw=()=>{const w=norm($('#pf').value).split(' ').filter(Boolean);
    $('#po').innerHTML=on.map(x=>`<button data-v="${x}" aria-label="Remove ${esc(AREA[x].name)}">${esc(AREA[x].name)}<span aria-hidden="true">×</span></button>`).join('')||'<p class="small mute" style="margin:0">None picked yet.</p>';
    $('#pl').innerHTML=cats.map(c=>{const L=c.groups.flatMap(g=>g.subs.filter(x=>w.every(t=>norm(c.name+' '+g.name+' '+x.name).includes(t))).map(x=>{const y=on.includes(x.id);return`<button data-v="${x.id}" aria-pressed="${y}"${y?' class="on"':''}><span>${esc(x.name)} <span class="small mute">${g.name===x.name?'':esc(g.name)}${x.id===q.s?' (original)':''}</span></span></button>`;}));return L.length?`<h3>${esc(c.name)}</h3>${L.join('')}`:'';}).join('')||'<p class="mute" style="padding:12px 4px">No match.</p>';
    d.querySelector('[data-y]').disabled=!on.length;};
  const flip=v=>{on=on.includes(v)?on.filter(x=>x!==v):[...on,v];const y=$('#pl').scrollTop;draw();$('#pl').scrollTop=y;},save=()=>{if(on.length)done(on.join());};
  draw();$('#pf').oninput=()=>{draw();$('#pl').scrollTop=0;};
  $('#pf').onkeydown=e=>{if(e.key!=='Enter'||e.isComposing)return;e.preventDefault();if(!$('#pf').value.trim())return save();const b=$('#pl').querySelector('button:not(.on)');if(b){$('#pf').value='';flip(b.dataset.v);$('#pl').scrollTop=0;}};
  $('#pl').onclick=$('#po').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;const at=e.currentTarget.id,v=b.dataset.v;flip(v);(document.querySelector(`#${at} [data-v="${v}"]`)||d.querySelector('[data-n]')).focus({preventScroll:true});};
  d.querySelector('[data-y]').onclick=save;d.querySelector('[data-n]').onclick=()=>done(undefined);d.oncancel=()=>ok(undefined);d.showModal();if(!matchMedia('(pointer:fine)').matches)d.querySelector('[data-n]').focus({preventScroll:true});else $('#pf').focus();});}
V.done=()=>{index();const s=route.sh;if(!s)return go('sets');const c=counts(route.ids.map(i=>Q[i]).filter(Boolean)),left=pool(s).length;let nx=null;
  if(left)nx=[`Next ${Math.min(left,size()||left)} questions`,s];
  else if(s.type==='set'){const cs=[...new Set(SETS[s.id].q.map(q=>q.c))],i=cs.indexOf(s.cat),n=[...cs.slice(i+1),...cs.slice(0,i)].find(k=>pool({type:'set',id:s.id,cat:k}).length);if(n)nx=[`Next: ${CATN[n]}`,{type:'set',id:s.id,cat:n}];}
  app.innerHTML=`<h1>${c.right} of ${c.n} right</h1><p class="mute">${esc(title(s))}</p>${bar(c)}${KEY}<p>${tally(c)}.${c.pic?` ${pl(c.pic,'picture question')} left out.`:''}</p>
  ${nx?`<button class="btn main" id="nx">${esc(nx[0])}</button>`:''}<button class="btn" id="rv">Look at these again</button>${s.type==='set'?`<button class="btn" data-go="set" data-id="${esc(s.id)}">Back to the set</button>`:'<button class="btn" data-go="mix">Another mix</button>'}<button class="btn" data-go="results">Results and Anki export</button>`;
  if(nx)$('#nx').onclick=()=>s.type==='mix'?open_('mix'):start(nx[1]);
  $('#rv').onclick=()=>go('mark',{ids:route.ids,back:s.type==='set'?s.id:null,name:title(s)});
};

/* ---------- Results ---------- */
function areas(){ // sub-domains stand alone once they have FINE answers; the rest of a group is pooled
  const by={};for(const q of Object.values(Q)){const r=mark(q);if(!r||needsPic(q))continue;for(const a of areaOf(q))(by[a.id]=by[a.id]||[]).push([q,r]);}
  const out=[];
  for(const c of MAP)for(const g of c.groups){const rest=[];let fine=0;
    const mk=(name,subs,sub)=>{const o={name,cat:c.name,group:g.name,sub,g:0,s:0,l:0,a:0,m:0,n:0,right:0,w:0,slip:0,easy:0,ew:0,base:0,z:1},seen=new Set(); // a question with two sub-domains in one pooled area counts once
      for(const x of subs){o.base+=BASE.n[x.id]||0;for(const[q,r]of by[x.id]||[]){if(seen.has(q.id))continue;seen.add(q.id);o[r]++;o.n++;if(right(r))o.right++;if(r!=='g'){const w=LOSS[r];o.w+=w;o.slip++;o.ew+=w*[0,1,.6,.25][q.e];if(q.e===1)o.easy++;}}}
      const n=subs.length;o.z=n>3?3:Math.min(3,Math.max(...subs.map(x=>x.z))+(n>1&&subs.every(x=>x.z<3)?.5:0));if(o.n)out.push(o);};
    for(const x of g.subs)if((by[x.id]||[]).length>=FINE){mk(x.name,[x],true);fine++;}else rest.push(x);
    if(rest.length)mk(fine?g.name+', other':g.name,rest,false);}
  const T=out.reduce((a,o)=>(a.w+=o.w,a.n+=o.n,a),{w:0,n:0}),avg=T.n?T.w/T.n:.5;
  for(const o of out){const w=o.w;o.weak=(w+6*avg)/(o.n+6);           // pulled towards your average when there's little data
    const perYear=o.base/6;                                                    // 4 WQC + 2 OQL championships
    o.fruit=o.slip>=2?Math.sqrt(perYear)*(o.ew/w)*Math.log2(1+w)/[0,1,1.5,2.1][Math.round(o.z)]:0;o.per=perYear;}
  return out;
}
let openAll={};
V.results=()=>{const rs=index();if(!rs.length)return go('sets');const c=counts(Object.values(Q));
  if(!c.n&&!toExport().length){app.innerHTML=`<h1>Results</h1><p>Answer some questions and your scores and weak spots show up here.</p><button class="btn main" data-go="sets">Pick a set</button>`;return;}
  const A=areas(),weak=A.filter(o=>o.n>=MINA&&o.slip>0).sort((a,b)=>b.weak-a.weak),fruit=A.filter(o=>o.fruit>0).sort((a,b)=>b.fruit-a.fruit),thin=A.filter(o=>o.n<MINA).length;
  const f=x=>x<.95?'less than once':x<1.5?'about once':'about '+Math.round(x)+' times';
  const list=(k,arr,fn,n)=>arr.slice(0,openAll[k]?999:n).map(fn).join('')+(arr.length>n?`<button class="link" data-more="${k}">${openAll[k]?'Show fewer':`Show all ${arr.length}`}</button>`:'');
  const nx=toExport().length;
  app.innerHTML=`<h1>${c.n?pct(c)+' right':'Results'}</h1><p>${c.n?`${c.right} right out of ${c.n} answered. ${tally(c)}.`:'Nothing scored yet.'}</p>${bar(c)}${KEY}<div class="cols flip"><div>
  <h2>Low-hanging fruit</h2><p class="small mute">Comes up often in WQC and OQL, looks easy, small to learn, and you've slipped on it more than once.</p>${fruit.length?list('f',fruit,o=>`<div class="area"><b>${esc(o.name)}</b><span class="small mute">${esc(o.cat)}</span><p class="small" style="margin:4px 0 0">${tally({...o,g:0})}${o.easy?`, ${o.easy} of them easy-looking`:''}. Comes up ${f(o.per)} a championship. ${['','Small','Medium-sized','Large'][Math.round(o.z)]} area.</p></div>`,5):'<p>Nothing yet. An area needs at least two slips.</p>'}
  <h2>Weak spots</h2>${weak.length?list('w',weak,o=>`<div class="area"><div class="row"><b>${esc(o.name)}</b><span class="n small">${o.right} of ${o.n} right</span></div><span class="small mute">${esc(o.cat)}${o.sub?', '+esc(o.group):''}</span>${bar(o)}</div>`,8):`<p>Areas are listed after ${MINA} answers.</p>`}
  ${thin?`<p class="small mute" style="margin-top:10px">${pl(thin,'more area')} with fewer than ${MINA} answers. Finer sub-domains split out at ${FINE}.</p>`:''}</div>
  <div><h2>By category</h2>${Object.entries(CATN).map(([k,n])=>{const x=counts(Object.values(Q).filter(q=>q.c===k));return`<div class="score"><div class="row"><span>${esc(n)}</span><span class="n">${x.n?`${x.right} of ${x.n}, ${pct(x)}`:'Not started'}</span></div>${bar(x)}</div>`;}).join('')}
  <h2>Anki</h2><p>${nx?`${pl(nx,'question')} ready to export.`:'Nothing new to export.'} Everything you got wrong is carded, plus any right answer or picture question you tapped Card on.</p>
  <p class="small mute" style="margin-bottom:6px">Also card every:</p><div class="chips">${['s','l'].map(k=>`<button class="chip" data-also="${k}" aria-pressed="${also().includes(k)}">${MARK[k]}</button>`).join('')}</div>
  <button class="btn main" id="ex"${nx?'':' disabled'}>Export for Anki</button>${S.meta.lastExport?.ids?.length?'<button class="link" id="re">Send the last export file again</button>':''}</div></div>`;
  app.querySelectorAll('[data-also]').forEach(b=>b.onclick=()=>{const k=b.dataset.also,a=also();S.meta.also=a.includes(k)?a.filter(x=>x!==k):[...a,k];put('meta','also',S.meta.also);const y=scrollY;V.results();scrollTo(0,y);});
  app.querySelectorAll('[data-more]').forEach(b=>b.onclick=()=>{openAll[b.dataset.more]=!openAll[b.dataset.more];V.results();});
  $('#ex').onclick=exportAnki;if($('#re'))$('#re').onclick=()=>save(...ankiFile(S.meta.lastExport.ids.map(i=>Q[i]).filter(Boolean),S.meta.lastExport.t));
};

/* ---------- Anki ---------- */
const also=()=>S.meta.also||[],carded=q=>{if(needsPic(q))return!!S.cards[q.id]?.v;const r=mark(q);return!!r&&(!right(r)||also().includes(r)||!!S.cards[q.id]?.v);};
function toExport(){const seen=new Set(Object.values(S.exported).map(x=>x.h)),o=[];
  for(const q of Object.values(Q)){if(carded(q)&&!S.exported[q.id]&&!seen.has(q.h)){seen.add(q.h);o.push(q);}}return o;}
const cell=s=>esc(s).replace(/[\t\r\n]+/g,' ');
const stamp=t=>{const d=new Date(t),p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;};
function ankiFile(qs,t){const L=['#separator:tab','#html:true','#notetype:GQE question','#deck:GQE','#columns:ID\tQuestion\tAnswer\tSub-domain\tCategory\tSource\tMark'];
  for(const q of qs){const a=areaOf(q),s=SETS[q.set],alt=q.alt.filter(x=>norm(x)!==norm(q.a)&&!norm(q.a).includes(norm(x)));
    L.push([q.id,q.q,q.a+(alt.length?` (also: ${alt.join('; ')})`:''),a.map(x=>x.name).join('; '),[...new Set(a.map(x=>x.c))].join('; ')||CATN[q.c],`${s.roundName}, ${s.name}, ${CATN[q.c]} ${q.n}`,needsPic(q)?'Picture needed':MARK[mark(q)]||''].map(cell).join('\t'));}
  return[`gqe_anki_${stamp(t)}.txt`,L.join('\n')+'\n','text/plain'];}
async function exportAnki(){const qs=toExport();if(!qs.length)return;const t=Date.now(),f=ankiFile(qs,t);if(!await save(...f))return;
  S.meta.lastExport={t,ids:qs.map(q=>q.id)};await tx(['exported','meta'],(o,m)=>{for(const q of qs){S.exported[q.id]={t,h:q.h};o.put(S.exported[q.id],q.id);}m.put(S.meta.lastExport,'lastExport');});poke(200);toast(`Exported ${pl(qs.length,'question')}`);render();}
async function save(name,text,type){const file=new File([text],name,{type});
  const touch=matchMedia('(pointer:coarse)').matches;
  if(touch&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return true;}catch(e){if(e.name==='AbortError')return false;}}
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return true;}

/* ---------- Files: rounds, backup, restore ---------- */
V.data=()=>{const rs=index(),n=Object.values(S.marks).filter(m=>m.r).length;
  app.innerHTML=`<h1>Files</h1><h2>Rounds on this device</h2>${rs.map(r=>`<div class="score row"><span>${esc(r.name)}</span><span class="n mute">${pl(r.sets.length,'set')}</span></div>`).join('')||'<p>None yet.</p>'}
  <button class="btn main" id="load" style="margin-top:14px">Load round file</button><p class="small mute" style="margin-top:8px">Loading a round again updates its questions. Your answers stay.</p>
  ${syncHtml()}
  <h2>Backup</h2><p>${n?`${pl(n,'answer')} saved. ${S.meta.backup?`Last backup ${new Date(S.meta.backup).toLocaleDateString()}.`:'Not backed up yet.'}`:'Nothing to back up yet.'}</p>
  <button class="btn" id="bk"${n||Object.keys(S.pics).length?'':' disabled'}>Back up progress</button><button class="btn" id="rs">Restore a backup</button>
  <p class="small mute" style="margin-top:8px">The backup holds your marks, card picks and sub-domain changes${Object.values(S.subs).filter(x=>x.s).length?` (${Object.values(S.subs).filter(x=>x.s).length})`:''}, not the questions. Restoring adds to what's here and keeps the newer mark where both have one.</p><p class="small mute" id="ver">Version 6</p>`;
  $('#load').onclick=$('#rs').onclick=pick;syncWire();
  $('#bk').onclick=async()=>{const t=Date.now(),o={format:'quizsheet-backup',v:1,t,marks:S.marks,pics:S.pics,exported:S.exported,subs:S.subs,cards:S.cards,lastExport:S.meta.lastExport||null};
    if(await save(`quizsheet_backup_${stamp(t)}.json`,JSON.stringify(o),'application/json')){S.meta.backup=t;put('meta','backup',t);toast('Backup saved');render();}};
};
function pick(){const f=$('#file');f.value='';f.onchange=async()=>{for(const x of f.files)await take(x);render();};f.click();}
async function take(file){let o;try{o=JSON.parse(await file.text());}catch{return toast(`${file.name} isn't a round or backup file.`);}
  try{
    if(o.format==='gqe-round'&&Array.isArray(o.sets)&&o.id&&o.sets.every(s=>s.q?.every(q=>q.id&&q.q&&q.a&&Array.isArray(q.alt)))){await tx(['rounds'],r=>r.put(o,o.id));S.rounds[o.id]=o;index();toast(`Loaded ${o.name}`);navigator.storage?.persist?.();}
    else if(o.format==='quizsheet-backup'&&o.marks){let n=0;
      await tx(['marks','pics','exported','subs','cards','meta'],(m,p,e,sb,cd,x)=>{for(const[k,s,t]of[['marks',m,S.marks],['pics',p,S.pics],['exported',e,S.exported],['subs',sb,S.subs],['cards',cd,S.cards]])for(const[i,v]of Object.entries(o[k]||{}))if(!t[i]||(v.t||0)>(t[i].t||0)){t[i]=v;s.put(v,i);if(k==='marks'&&v.r)n++;}
        if(o.lastExport&&(!S.meta.lastExport||o.lastExport.t>S.meta.lastExport.t)){S.meta.lastExport=o.lastExport;x.put(o.lastExport,'lastExport');}});toast(`Restored ${pl(n,'answer')}`);poke(200);}
    else toast(`${file.name} isn't a round or backup file.`);
  }catch(e){toast('Could not save that file. This phone may be out of space.');}
}

/* ---------- start ---------- */
(async()=>{try{db=await openDb();for(const k of Object.keys(S))S[k]=await all(k);}catch(e){app.innerHTML='<h1>Storage is blocked</h1><p>This app keeps your questions and answers on the phone, and the browser is blocking that. Turn off private browsing, then open it again.</p>';return;}
  if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  render();poke(300);})();
