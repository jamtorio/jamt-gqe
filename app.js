'use strict';
/* ---------- storage: everything lives in this device's IndexedDB ---------- */
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let db;
function openDb(){return new Promise((ok,no)=>{const r=indexedDB.open('quizsheet',1);
  r.onupgradeneeded=()=>{for(const s of['rounds','marks','pics','exported','meta'])r.result.createObjectStore(s);};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
function tx(stores,fn){return new Promise((ok,no)=>{const t=db.transaction(stores,'readwrite');fn(...stores.map(s=>t.objectStore(s)));t.oncomplete=()=>ok();t.onerror=t.onabort=()=>no(t.error||new Error('Storage failed'));});}
function all(s){return new Promise((ok,no)=>{const o={},r=db.transaction(s).objectStore(s).openCursor();r.onsuccess=()=>{const c=r.result;if(c){o[c.key]=c.value;c.continue();}else ok(o);};r.onerror=()=>no(r.error);});}
const put=(s,k,v)=>tx([s],o=>v===undefined?o.delete(k):o.put(v,k)).catch(e=>{toast('Could not save on this phone. Free up space, then back up.');throw e;});

/* ---------- state ---------- */
const S={rounds:{},marks:{},pics:{},exported:{},meta:{}};
let Q={},SETS={},CATN={},AREA={},BASE={n:{},total:0},MAP=[];
const MARK={g:'Got it',s:'Shaky',m:'Missed'};
const FINE=8,MINA=5; // answered questions needed for a sub-domain / an area to be listed
function index(){
  Q={};SETS={};AREA={};let best=null;
  const rs=Object.values(S.rounds).sort((a,b)=>b.date.localeCompare(a.date));
  for(const r of rs){if(!best||r.mapVersion>best.mapVersion||(r.mapVersion===best.mapVersion&&r.built>best.built))best=r;Object.assign(CATN,r.cats);
    for(const s of r.sets){SETS[s.id]={...s,round:r.id,roundName:r.name};for(const q of s.q){q.set=s.id;Q[q.id]=q;}}}
  if(best){MAP=best.map;BASE=best.baseline;for(const c of MAP)for(const g of c.groups)for(const x of g.subs)AREA[x.id]={...x,g:g.name,c:c.name,gk:c.id+'|'+g.name};}
  return rs;
}
const needsPic=q=>S.pics[q.id]?S.pics[q.id].v:!!q.p;
const mark=q=>{const m=S.marks[q.id];return m&&m.r?m.r:null;};
const counts=qs=>{const o={g:0,s:0,m:0,n:0,total:0,pic:0};for(const q of qs){if(needsPic(q)){o.pic++;continue;}o.total++;const r=mark(q);if(r){o[r]++;o.n++;}}return o;};
const pct=c=>c.n?Math.round(100*c.g/c.n)+'%':'–';
const pl=(n,w)=>n+' '+w+(n===1?'':'s');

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
const bar=c=>`<div class="bar" aria-hidden="true">${['g','s','m'].map(k=>c.n&&c[k]?`<i class="${k}" style="width:${100*c[k]/c.n}%"></i>`:'').join('')}</div>`;
const KEY=`<div class="key"><span><i style="background:var(--got)"></i>Got it</span><span><i style="background:var(--shaky)"></i>Shaky</span><span><i style="background:var(--miss)"></i>Missed</span></div>`;
let route={v:'sets'};
function go(v,x={}){route={v,...x};if(v==='results'||v==='data')poke(200);render();scrollTo(0,0);}
document.addEventListener('pointerdown',()=>$('#toast').classList.remove('on'));
const TABS=[['sets','Sets'],['mix','Mix'],['results','Results'],['data','Files']];
function render(){
  document.body.classList.toggle('play',route.v==='play'||route.v==='one');
  const cur={set:'sets',play:'',one:''}[route.v]??route.v;
  $('#nav').innerHTML=TABS.map(([k,n])=>`<button data-go="${k}"${k===cur?' aria-current="page"':''}>${n}</button>`).join('');
  V[route.v]();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go,b.dataset.id?{id:b.dataset.id}:{});});
const V={};

/* ---------- Sets ---------- */
function mini(s){const cs=[...new Set(s.q.map(q=>q.c))];return`<span class="sheet" aria-hidden="true">${cs.map(c=>{const x=s.q.filter(q=>q.c===c);return`<span style="display:grid;grid-template-columns:repeat(${x.length},1fr);gap:1px">${x.map(q=>`<i class="${needsPic(q)?'p':mark(q)||''}"></i>`).join('')}</span>`;}).join('')}</span>`;}
V.sets=()=>{const rs=index(),ses=S.meta.session;
  if(!rs.length){app.innerHTML=`<h1>Load your first round</h1><p>Your questions aren't in this app. Pick the round file you saved on this phone, and it stays here for offline use.</p><button class="btn main" id="load">Load round file</button><p class="mute small" style="margin-top:14px">Moving from another phone? Load the round files first, then restore your backup in Files.</p>`;$('#load').onclick=pick;return;}
  const left=ses?queue().length:0;
  app.innerHTML=`<h1>Sets</h1>${S.meta.sync?.k==='auth'?`<p class="note">Sync has stopped. ${esc(S.meta.sync.err)}</p>`:''}${left?`<button class="btn main" id="res">Resume ${esc(ses.name)}: ${left} left</button>`:''}`+rs.map(r=>`<h2>${esc(r.name)}</h2>`+r.sets.map(s=>{const c=counts(s.q),d=c.n===c.total;return`<button class="set${d?' done':''}" data-go="set" data-id="${esc(s.id)}"><b>${esc(s.name)}</b><span class="by">${esc(s.by)}. ${c.n?`${c.n} of ${c.total} answered, ${pct(c)} right`:pl(c.total,'question')}</span>${mini(s)}</button>`;}).join('')).join('');
  if(left)$('#res').onclick=()=>go('play');
};
V.set=()=>{const s=SETS[route.id];if(!s)return go('sets');const c=counts(s.q),cs=[...new Set(s.q.map(q=>q.c))],left=c.total-c.n;
  app.innerHTML=`<button class="link" data-go="sets">Back to sets</button><h1>${esc(s.name)}</h1><p class="mute">${esc(s.by)}. ${esc(s.roundName)}.</p>
  <button class="btn main" id="go"${left?'':' disabled'}>${left?(c.n?`Continue, ${left} left`:`Start, ${left} questions`):'All answered'}</button>
  ${c.pic?`<p class="small mute" style="margin-top:10px">${pl(c.pic,'picture question')} skipped. Tap an outlined number below to read one and bring it back.</p>`:''}
  <h2>Score by category</h2>${KEY}${cs.map(k=>{const x=counts(s.q.filter(q=>q.c===k));return`<div class="score"><div class="row"><span>${esc(CATN[k])}</span><span class="n">${x.n?`${x.g} of ${x.n}, ${pct(x)}`:'Not started'}</span></div>${bar(x)}</div>`;}).join('')}
  <div class="score"><div class="row"><b>Whole set</b><b class="n">${c.n?`${c.g} of ${c.n}, ${pct(c)}`:'Not started'}</b></div></div>
  <h2>Questions</h2>${cs.map(k=>`<p style="margin:12px 0 6px"><b>${esc(CATN[k])}</b></p><div class="sheet big">${s.q.filter(q=>q.c===k).map(q=>{const p=needsPic(q),r=mark(q);return`<button class="${p?'p':r||''}" data-q="${esc(q.id)}" aria-label="Question ${q.n}, ${p?'picture needed':r?MARK[r]:'not answered'}">${q.n}</button>`;}).join('')}</div>`).join('')}
  ${c.n?`<button class="link danger" id="clr" style="margin-top:18px">Clear my answers for this set</button>`:''}`;
  $('#go').onclick=()=>start({type:'set',id:s.id,name:s.name});
  app.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>go('one',{id:b.dataset.q,back:s.id,shown:!!mark(Q[b.dataset.q])}));
  if(c.n)$('#clr').onclick=async()=>{if(!await ask('Clear this set?',`This removes your ${pl(c.n,'answer')} for ${s.name}. Other sets aren't touched.`,'Clear answers'))return;
    const t=Date.now();await tx(['marks'],o=>{for(const q of s.q)if(mark(q)){S.marks[q.id]={r:null,t};o.put(S.marks[q.id],q.id);}});S.meta.undo=[];put('meta','undo',[]);toast('Answers cleared');render();};
};

/* ---------- Mix ---------- */
let mix={cats:[],size:20};
V.mix=()=>{index();if(!Object.keys(Q).length)return go('sets');
  const pool=()=>Object.values(Q).filter(q=>!mark(q)&&!needsPic(q)&&(!mix.cats.length||mix.cats.includes(q.c)));const n=pool().length;
  app.innerHTML=`<h1>Mix by category</h1><p>Unanswered questions from every round on this phone, shuffled. Answers count towards their own sets too.</p>
  <h2>Categories</h2><div class="chips">${Object.entries(CATN).map(([k,v])=>`<button class="chip" data-c="${k}" aria-pressed="${mix.cats.includes(k)}">${esc(v)}</button>`).join('')}</div><p class="small mute">${mix.cats.length?'':'None picked means all eight. '}${n} available.</p>
  <h2>How many</h2><div class="chips">${[10,20,30,60].map(x=>`<button class="chip" data-s="${x}" aria-pressed="${mix.size===x}">${x}</button>`).join('')}</div>
  <button class="btn main" id="go"${n?'':' disabled'}>${n?`Start ${Math.min(n,mix.size)} questions`:'Nothing left to answer here'}</button>`;
  app.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{const k=b.dataset.c;mix.cats=mix.cats.includes(k)?mix.cats.filter(x=>x!==k):[...mix.cats,k];V.mix();});
  app.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{mix.size=+b.dataset.s;V.mix();});
  $('#go').onclick=()=>{const p=pool();for(let i=p.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[p[i],p[j]]=[p[j],p[i]];}
    start({type:'mix',ids:p.slice(0,mix.size).map(q=>q.id),name:'mix'});};
};

/* ---------- Playing ---------- */
function start(s){const o=S.meta.session;if(!(o&&o.type==='set'&&s.type==='set'&&o.id===s.id)){S.meta.session={...s,later:[]};S.meta.draft=null;put('meta','session',S.meta.session);put('meta','draft',null);}go('play');}
function scope(){const s=S.meta.session;return s?(s.type==='set'?(SETS[s.id]?.q||[]):s.ids.map(i=>Q[i]).filter(Boolean)):[];}
function queue(){const s=S.meta.session;if(!s)return[];const u=scope().filter(q=>!mark(q)&&!needsPic(q)),l=s.later||[];return[...u.filter(q=>!l.includes(q.id)),...l.map(i=>Q[i]).filter(q=>q&&u.includes(q))];}
function draft(q){const d=S.meta.draft;if(!d||d.id!==q.id)S.meta.draft={id:q.id,t:'',shown:false};return S.meta.draft;}
async function setMark(q,r,typed,sug){
  const u=S.meta.undo=(S.meta.undo||[]).slice(-49);u.push({id:q.id,m:S.marks[q.id]||null,p:S.pics[q.id]||null,d:{id:q.id,t:typed||'',shown:r!=='p'||!!S.meta.draft?.shown}});
  const t=Date.now();
  if(r==='p')S.pics[q.id]={v:true,t};else{S.marks[q.id]={r,t,...(typed?{y:typed,sg:sug}:{})};if(needsPic(q))S.pics[q.id]={v:false,t};}
  S.meta.draft=null;
  await tx(['marks','pics','meta'],(m,p,x)=>{if(S.marks[q.id])m.put(S.marks[q.id],q.id);if(S.pics[q.id])p.put(S.pics[q.id],q.id);x.put(u,'undo');x.put(null,'draft');}).then(()=>poke(8000)).catch(()=>toast('Could not save on this phone. Free up space, then back up.'));
}
async function undo(){const u=S.meta.undo;if(!u?.length)return;const e=u.pop(),t=Date.now();
  S.marks[e.id]=e.m?{...e.m,t}:{r:null,t};S.pics[e.id]=e.p?{...e.p,t}:{v:!!Q[e.id]?.p,t};S.meta.draft=e.d;
  const s=S.meta.session;if(s&&!(s.type==='set'?Q[e.id]?.set===s.id:s.ids.includes(e.id)))route={v:'one',id:e.id,back:Q[e.id]?.set,shown:true};
  else{if(s){s.front=e.id;s.later=(s.later||[]).filter(x=>x!==e.id);}route={v:'play'};}
  render();
  await tx(['marks','pics','meta'],(m,p,x)=>{m.put(S.marks[e.id],e.id);p.put(S.pics[e.id],e.id);x.put(u,'undo');x.put(S.meta.draft,'draft');x.put(s,'session');});poke(8000);}
function body(q,d,typed){const st=SETS[q.set],a=AREA[q.s],sug=d.shown?check(typed||'',q):null;
  const alts=q.alt.filter(x=>norm(x)!==norm(q.a)&&!norm(q.a).includes(norm(x)));
  return{sug,html:`<p class="where">${esc(CATN[q.c])} ${q.n}. ${esc(st.name)}, ${esc(st.roundName)}</p><p class="q${q.q.length>330?' long':''}">${esc(q.q)}</p>${q.pm&&!d.shown?'<p class="note">This one mentions a picture, but looks answerable without it.</p>':''}
  ${d.shown?`<div class="ans"><p class="a">${esc(q.a)}</p>${alts.length?`<p class="small mute">Also accept: ${alts.map(esc).join('; ')}</p>`:''}${typed?`<p>You typed: ${esc(typed)}</p>`:''}${sug?`<p class="sug ${sug}">${sug==='g'?'Looks right':'Looks wrong'}</p>`:''}<p class="small mute">${a?esc(a.c+': '+a.name):''}</p></div>`:''}`};}
const marksHtml=(on)=>`<div class="marks">${['g','s','m'].map(k=>`<button class="${k}${on===k?' on':''}" data-m="${k}">${MARK[k]}</button>`).join('')}<button class="p${on==='p'?' on':''}" data-m="p">Picture needed</button></div>`;
V.play=()=>{index();const s=S.meta.session;if(!s)return go('sets');let qs=queue();
  if(s.front){const i=qs.findIndex(q=>q.id===s.front);if(i>0)qs.unshift(...qs.splice(i,1));}
  const c=counts(scope()),canU=!!S.meta.undo?.length;
  const top=`<div class="top"><button id="stop">Stop</button><span class="small mute">${c.n} of ${c.total}</span><button id="undo"${canU?'':' disabled'}>Undo</button></div><div class="prog"><i style="width:${c.total?100*c.n/c.total:0}%"></i></div>`;
  const wire=()=>{$('#stop').onclick=()=>{poke(200);s.type==='set'?go('set',{id:s.id}):go('sets');};$('#undo').onclick=undo;};
  if(!qs.length){app.innerHTML=top+`<h1>Finished</h1>${KEY}${bar(c)}<p style="margin-top:10px">${c.g} got, ${c.s} shaky, ${c.m} missed.${c.pic?` ${pl(c.pic,'picture question')} left out.`:''}</p><button class="btn main" data-go="results">See results</button>${s.type==='set'?`<button class="btn" data-go="set" data-id="${esc(s.id)}">See this set</button>`:'<button class="btn" data-go="mix">Another mix</button>'}`;wire();return;}
  const q=qs[0],d=draft(q),b=body(q,d,d.t);
  app.innerHTML=top+b.html+(d.shown?`<div class="foot">${marksHtml(b.sug)}</div>`:`<input class="type" id="ty" value="${esc(d.t)}" placeholder="Type an answer, or just reveal" aria-label="Your answer" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
  <div class="foot"><button class="btn main" id="rev">Reveal answer</button><div class="row"><button class="link" id="later">Leave for later</button><button class="link" id="np">Picture needed</button></div></div>`);
  wire();
  const done=r=>{if(s.front){delete s.front;put('meta','session',s);}setMark(q,r,d.t.trim(),b.sug);render();scrollTo(0,0);};
  if(d.shown)app.querySelectorAll('[data-m]').forEach(x=>x.onclick=()=>done(x.dataset.m));
  else{const ty=$('#ty');let tm;ty.oninput=()=>{d.t=ty.value;clearTimeout(tm);tm=setTimeout(()=>put('meta','draft',S.meta.draft),250);};
    const rev=()=>{clearTimeout(tm);d.t=ty.value;d.shown=true;put('meta','draft',d);render();scrollTo(0,document.body.scrollHeight);};
    ty.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();rev();}};$('#rev').onclick=rev;$('#np').onclick=()=>done('p');
    $('#later').onclick=()=>{delete s.front;s.later=[...(s.later||[]).filter(x=>x!==q.id),q.id];S.meta.draft=null;put('meta','session',s);render();scrollTo(0,0);};}
};
/* one question opened from a set page: change a mark, or bring back a picture question */
V.one=()=>{index();const q=Q[route.id];if(!q)return go('sets');const m=S.marks[q.id],p=needsPic(q),b=body(q,{shown:route.shown},m?.r?m.y:'');
  app.innerHTML=`<div class="top"><button id="bk">Back</button></div>${b.html}${p?'<p class="note">Marked as picture needed, so it is left out of scores and exports.</p>':''}<div class="foot stack">${p?'<button class="btn main" id="un">Can be answered without the picture</button>':''}${route.shown?(p?'':marksHtml(mark(q))):'<button class="btn" id="rv">Reveal answer</button>'}${!p&&!route.shown?'<button class="link" id="np">Picture needed</button>':''}</div>`;
  $('#bk').onclick=()=>go('set',{id:route.back});
  const mk=async r=>{await setMark(q,r,m?.y,m?.sg);toast(r==='p'?'Marked picture needed':'Marked '+MARK[r]);go('set',{id:route.back});};
  app.querySelectorAll('[data-m]').forEach(x=>x.onclick=()=>mk(x.dataset.m));
  if($('#rv'))$('#rv').onclick=()=>{route.shown=true;render();};if($('#np'))$('#np').onclick=()=>mk('p');
  if($('#un'))$('#un').onclick=async()=>{S.pics[q.id]={v:false,t:Date.now()};await put('pics',q.id,S.pics[q.id]);poke(8000);toast('Back in the set');render();};
};

/* ---------- Results ---------- */
function areas(){ // sub-domains stand alone once they have FINE answers; the rest of a group is pooled
  const by={};for(const q of Object.values(Q)){const r=mark(q);if(!r||needsPic(q)||!AREA[q.s])continue;(by[q.s]=by[q.s]||[]).push([q,r]);}
  const out=[];
  for(const c of MAP)for(const g of c.groups){const rest=[];let fine=0;
    const mk=(name,subs,sub)=>{const o={name,cat:c.name,group:g.name,sub,g:0,s:0,m:0,n:0,easy:0,ew:0,base:0,z:1};
      for(const x of subs){o.base+=BASE.n[x.id]||0;for(const[q,r]of by[x.id]||[]){o[r]++;o.n++;if(r!=='g'){const w=r==='m'?1:.5;o.ew+=w*[0,1,.6,.25][q.e];if(q.e===1)o.easy++;}}}
      const n=subs.length;o.z=n>3?3:Math.min(3,Math.max(...subs.map(x=>x.z))+(n>1&&subs.every(x=>x.z<3)?.5:0));if(o.n)out.push(o);};
    for(const x of g.subs)if((by[x.id]||[]).length>=FINE){mk(x.name,[x],true);fine++;}else rest.push(x);
    if(rest.length)mk(fine?g.name+', other':g.name,rest,false);}
  const T=out.reduce((a,o)=>(a.w+=o.m+.5*o.s,a.n+=o.n,a),{w:0,n:0}),avg=T.n?T.w/T.n:.5;
  for(const o of out){const w=o.m+.5*o.s;o.weak=(w+6*avg)/(o.n+6);           // pulled towards your average when there's little data
    const perYear=o.base/6;                                                    // 4 WQC + 2 OQL championships
    o.fruit=o.m+o.s>=2?Math.sqrt(perYear)*(o.ew/w)*Math.log2(1+w)/[0,1,1.5,2.1][Math.round(o.z)]:0;o.per=perYear;}
  return out;
}
let openAll={};
V.results=()=>{const rs=index();if(!rs.length)return go('sets');const c=counts(Object.values(Q));
  if(!c.n){app.innerHTML=`<h1>Results</h1><p>Answer some questions and your scores and weak spots show up here.</p><button class="btn main" data-go="sets">Pick a set</button>`;return;}
  const A=areas(),weak=A.filter(o=>o.n>=MINA&&o.m+o.s>0).sort((a,b)=>b.weak-a.weak),fruit=A.filter(o=>o.fruit>0).sort((a,b)=>b.fruit-a.fruit),thin=A.filter(o=>o.n<MINA).length;
  const f=x=>x<.95?'less than once':x<1.5?'about once':'about '+Math.round(x)+' times';
  const list=(k,arr,fn,n)=>arr.slice(0,openAll[k]?999:n).map(fn).join('')+(arr.length>n?`<button class="link" data-more="${k}">${openAll[k]?'Show fewer':`Show all ${arr.length}`}</button>`:'');
  const nx=toExport().length;
  app.innerHTML=`<h1>${pct(c)} right</h1><p>${c.g} got, ${c.s} shaky, ${c.m} missed, out of ${c.n} answered.</p>${bar(c)}${KEY}
  <h2>Low-hanging fruit</h2><p class="small mute">Comes up often in WQC and OQL, looks easy, small to learn, and you've slipped on it more than once.</p>${fruit.length?list('f',fruit,o=>`<div class="area"><b>${esc(o.name)}</b><span class="small mute">${esc(o.cat)}</span><p class="small" style="margin:4px 0 0">${o.m} missed${o.s?`, ${o.s} shaky`:''}${o.easy?`, ${o.easy} of them easy-looking`:''}. Comes up ${f(o.per)} a championship. ${['','Small','Medium-sized','Large'][Math.round(o.z)]} area.</p></div>`,5):'<p>Nothing yet. An area needs at least two slips.</p>'}
  <h2>Weak spots</h2>${weak.length?list('w',weak,o=>`<div class="area"><div class="row"><b>${esc(o.name)}</b><span class="n small">${o.g} of ${o.n} right</span></div><span class="small mute">${esc(o.cat)}${o.sub?', '+esc(o.group):''}</span>${bar(o)}</div>`,8):`<p>Areas are listed after ${MINA} answers.</p>`}
  ${thin?`<p class="small mute" style="margin-top:10px">${pl(thin,'more area')} with fewer than ${MINA} answers. Finer sub-domains split out at ${FINE}.</p>`:''}
  <h2>By category</h2>${Object.entries(CATN).map(([k,n])=>{const x=counts(Object.values(Q).filter(q=>q.c===k));return`<div class="score"><div class="row"><span>${esc(n)}</span><span class="n">${x.n?`${x.g} of ${x.n}, ${pct(x)}`:'Not started'}</span></div>${bar(x)}</div>`;}).join('')}
  <h2>Anki</h2><p>${nx?`${pl(nx,'missed or shaky question')} not exported yet.`:'No new missed or shaky questions to export.'}</p><button class="btn main" id="ex"${nx?'':' disabled'}>Export for Anki</button>${S.meta.lastExport?.ids?.length?'<button class="link" id="re">Send the last export file again</button>':''}`;
  app.querySelectorAll('[data-more]').forEach(b=>b.onclick=()=>{openAll[b.dataset.more]=!openAll[b.dataset.more];V.results();});
  $('#ex').onclick=exportAnki;if($('#re'))$('#re').onclick=()=>save(...ankiFile(S.meta.lastExport.ids.map(i=>Q[i]).filter(Boolean),S.meta.lastExport.t));
};

/* ---------- Anki ---------- */
function toExport(){const seen=new Set(Object.values(S.exported).map(x=>x.h)),o=[];
  for(const q of Object.values(Q)){const r=mark(q);if((r==='m'||r==='s')&&!needsPic(q)&&!S.exported[q.id]&&!seen.has(q.h)){seen.add(q.h);o.push(q);}}return o;}
const cell=s=>esc(s).replace(/[\t\r\n]+/g,' ');
const stamp=t=>{const d=new Date(t),p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;};
function ankiFile(qs,t){const L=['#separator:tab','#html:true','#notetype:GQE question','#deck:GQE','#columns:ID\tQuestion\tAnswer\tSub-domain\tCategory\tSource\tMark'];
  for(const q of qs){const a=AREA[q.s],s=SETS[q.set],alt=q.alt.filter(x=>norm(x)!==norm(q.a)&&!norm(q.a).includes(norm(x)));
    L.push([q.id,q.q,q.a+(alt.length?` (also: ${alt.join('; ')})`:''),a?a.name:'',a?a.c:CATN[q.c],`${s.roundName}, ${s.name}, ${CATN[q.c]} ${q.n}`,MARK[mark(q)]||''].map(cell).join('\t'));}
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
  <p class="small mute" style="margin-top:8px">The backup holds your marks, not the questions. Restoring adds to what's here and keeps the newer mark where both have one.</p><p class="small mute" id="ver">Version 2</p>`;
  $('#load').onclick=$('#rs').onclick=pick;syncWire();
  $('#bk').onclick=async()=>{const t=Date.now(),o={format:'quizsheet-backup',v:1,t,marks:S.marks,pics:S.pics,exported:S.exported,lastExport:S.meta.lastExport||null};
    if(await save(`quizsheet_backup_${stamp(t)}.json`,JSON.stringify(o),'application/json')){S.meta.backup=t;put('meta','backup',t);toast('Backup saved');render();}};
};
function pick(){const f=$('#file');f.value='';f.onchange=async()=>{for(const x of f.files)await take(x);render();};f.click();}
async function take(file){let o;try{o=JSON.parse(await file.text());}catch{return toast(`${file.name} isn't a round or backup file.`);}
  try{
    if(o.format==='gqe-round'&&Array.isArray(o.sets)&&o.id&&o.sets.every(s=>s.q?.every(q=>q.id&&q.q&&q.a&&Array.isArray(q.alt)))){await tx(['rounds'],r=>r.put(o,o.id));S.rounds[o.id]=o;index();toast(`Loaded ${o.name}`);navigator.storage?.persist?.();}
    else if(o.format==='quizsheet-backup'&&o.marks){let n=0;
      await tx(['marks','pics','exported','meta'],(m,p,e,x)=>{for(const[k,s,t]of[['marks',m,S.marks],['pics',p,S.pics],['exported',e,S.exported]])for(const[i,v]of Object.entries(o[k]||{}))if(!t[i]||(v.t||0)>(t[i].t||0)){t[i]=v;s.put(v,i);if(k==='marks'&&v.r)n++;}
        if(o.lastExport&&(!S.meta.lastExport||o.lastExport.t>S.meta.lastExport.t)){S.meta.lastExport=o.lastExport;x.put(o.lastExport,'lastExport');}});toast(`Restored ${pl(n,'answer')}`);poke(200);}
    else toast(`${file.name} isn't a round or backup file.`);
  }catch(e){toast('Could not save that file. This phone may be out of space.');}
}

/* ---------- start ---------- */
(async()=>{try{db=await openDb();for(const k of Object.keys(S))S[k]=await all(k);}catch(e){app.innerHTML='<h1>Storage is blocked</h1><p>This app keeps your questions and answers on the phone, and the browser is blocking that. Turn off private browsing, then open it again.</p>';return;}
  if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  render();poke(300);})();
