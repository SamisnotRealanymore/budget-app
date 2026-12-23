// The budget screens (Overview, Activity, Budget, Insights, Goals, Trash).
// Ported from the Google Apps Script version (App.html). The only real change:
// `call()` now goes to the on-device backend (backend.js) instead of the Sheet.
/* eslint-disable */
import { readBudgetSheet } from './sheetImport.js';
import { WHATS_NEW, LATEST } from './whatsnew.js';
import { localDay, localStamp } from './dates.js';
export function mountBudget(ctx){
/* ================= data (filled from the sheet by getAll) ================= */
let NEWS_SHOWN=false,DEBTS=[],SETUP_DONE=true,SETUP_OFFERED=false;const SIDE="On the side";
let PREFS={},BUDGET_START="",TODAY="",ACCOUNTS=[],WINDOW=[],GROUPS=[],cats=[],txns=[],budgets={},defaults={},rules=[],goals=[],idN=1,trash=[],SLOTS={};
const GPAL=["var(--c1)","var(--c2)","var(--c4)","var(--c5)","var(--c3)","var(--c6)"];
function ingest(d){
  TODAY=d.today;ACCOUNTS=d.accounts||[];BUDGET_START=d.budgetStart||"";if(d.prefs&&d.prefs.theme&&JSON.stringify(d.prefs)!==JSON.stringify(PREFS)){PREFS=ctx.applyPrefs(d.prefs)}setFormat(ctx.prefs());WINDOW=d.window||[];defaults=d.defaults||{};budgets=d.budgets||{};rules=d.rules||[];
  const isSide=c=>c.kind==="expense"&&!!c.side;   /* e.g. tuition: recorded, but kept out of spending */
  const eg=[];d.cats.forEach(c=>{if(c.kind==="expense"&&!isSide(c)&&!eg.includes(c.group))eg.push(c.group)});
  GROUPS=eg.map((g,i)=>({g,k:"expense",color:GPAL[i%GPAL.length]})).concat([{g:SIDE,k:"side"},{g:"Savings goals",k:"savings"},{g:"Income",k:"income"},{g:"Transfers",k:"transfer"}]);
  DEBTS=d.debts||[];
  SETUP_DONE=d.setupDone!==false;
  cats=d.cats.map((c,i)=>({name:c.name,fixed:!!c.fixed,archived:c.archived||"",realGroup:c.group,group:isSide(c)?SIDE:c.kind==="expense"?c.group:c.kind==="income"?"Income":c.kind==="savings"?"Savings goals":"Transfers",color:"var(--c"+(i%10+1)+")"}));
  goals=[];(d.goals||[]).forEach(g=>{if(cats.some(c=>c.name===g.name&&c.group==="Savings goals"))goals.push({name:g.name,target:+g.target||0,monthly:+g.monthly||0,due:g.due||"",start:+g.start||0})});
  cats.filter(c=>c.group==="Savings goals").forEach(c=>{if(!goals.find(g=>g.name===c.name))goals.push({name:c.name,target:0,monthly:0,due:"",start:0})});
  idN=1;txns=d.tx.map(r=>({id:idN++,row:r[0],date:r[1],cat:r[2],desc:r[3],amount:r[4],account:r[5],notes:r[6],source:r[7],bank:r[8]}));
  trash=(d.trash||[]).map(r=>({tid:r[0],at:r[1],date:r[2],cat:r[3],desc:r[4],amount:r[5],account:r[6],notes:r[7],source:r[8],bank:r[9]}));SLOTS=d.slots||{};
  if(!S.month)S.month=TODAY.slice(0,7);
  S.sel.clear();
}
const G=n=>GROUPS.find(x=>x.g===n)||{g:n,k:"expense",color:"var(--c9)"};

/* ================= state ================= */
const S={month:"",tab:"overview",act:{when:"month",kind:"all",uncat:false,q:"",cat:"",sort:"date_desc"},selecting:false,sel:new Set(),ov:null,
  bdraft:{},bnote:null,bedit:false,ovr:"m",ins:"trends",bview:"budget",range:12,cmp:"year",cmpYear:0,cmpA:"",cmpB:"",overlay:{},hidden:{},loaded:false};
let UNDO=[],toastTimer=null;   /* undo stack: newest last; a change that can't be undone clears it */
const clearUndo=()=>{UNDO.length=0};const pushUndo=u=>{UNDO.push(u);if(UNDO.length>20)UNDO.shift()};
S.pinned=(()=>{try{return localStorage.getItem("budget-side")!=="hidden"}catch(e){return true}})();S.sideYears=null;
const isDesk=()=>window.matchMedia?window.matchMedia("(min-width:1000px)").matches:(window.innerWidth>=1000);
function applySide(){const on=!!S.pinned;document.body.classList.toggle("pinned",on);document.documentElement.classList.toggle("pinned",on);if(on)document.body.classList.remove("sideopen")}
/* every close button uses this drawn X (a typed × sits off-centre and changes with the font) */
const CLOSE='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',BACK='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const PIN_ICON='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/></svg>';
const HIDE_ICON='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/><path d="M20 6l-6 6 6 6" opacity=".45"/></svg>';

/* ================= helpers ================= */
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let LOC="en-CA",CUR="CAD";const NF={};
const money=(n,dec=true)=>{const neg=n<0;const k=LOC+CUR+dec;const f=NF[k]||(NF[k]=new Intl.NumberFormat(LOC,{style:"currency",currency:CUR,currencyDisplay:"narrowSymbol",minimumFractionDigits:dec?2:0,maximumFractionDigits:dec?2:0}));return (neg?"−":"")+f.format(Math.abs(n))};
function setFormat(p){if(!p)return;LOC=p.locale||"en-CA";CUR=p.currency||"CAD"}
const kfmt=v=>{const a=Math.abs(v);return (v<0?"−":"")+"$"+(a>=1000?(a/1000).toFixed(a>=10000?0:1).replace(/\.0$/,"")+"k":Math.round(a))};
const pct=v=>Math.round(v)+"%";
const catBy=n=>cats.find(c=>c.name===n);
const live=c=>!c.archived;   /* archived: no longer used from that month on, but its history stays */
const kindOfCat=n=>{const c=catBy(n);return c?G(c.group).k:""};
const kindOfTx=t=>t.cat?kindOfCat(t.cat):"";
const MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const mName=(ym,short)=>{const [y,m]=ym.split("-").map(Number);return short?MON[m-1]:new Date(y,m-1,1).toLocaleDateString(LOC,{month:"long",year:"numeric"})};
const mShort=ym=>MON[+ym.slice(5,7)-1]+" "+ym.slice(0,4);
const shiftMonth=(ym,d)=>{let [y,m]=ym.split("-").map(Number);m+=d;while(m<1){m+=12;y--}while(m>12){m-=12;y++}return y+"-"+String(m).padStart(2,"0")};
const monthsBack=(ym,n)=>Array.from({length:n},(_,i)=>shiftMonth(ym,i-n+1));
const monthDiff=(a,b)=>{const [y1,m1]=a.split("-").map(Number),[y2,m2]=b.split("-").map(Number);return (y2-y1)*12+(m2-m1)};
const dName=d=>{const [y,m,dd]=d.split("-").map(Number);return new Date(y,m-1,dd).toLocaleDateString(LOC,{weekday:"short",month:"short",day:"numeric"})};
const dayNum=s=>Math.round(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5);
const curYm=()=>TODAY.slice(0,7);
/* the app can stay open past midnight: keep "today" on the device's own clock */
function freshDay(){const t=localDay();if(t===TODAY)return false;TODAY=t;return true}
const shown=t=>t.desc||t.bank||"(no description)";
const budgetFor=(ym,c)=>{const a=catBy(c)?.archived;if(a&&ym>=a)return 0;const b=budgets[ym];if(b&&c in b)return b[c];if(WINDOW.length&&ym<WINDOW[0])return 0;return defaults[c]??0};  /* past months: only budgets you actually set */
const expCats=()=>cats.filter(c=>G(c.group).k==="expense");
const expGroups=()=>GROUPS.filter(g=>g.k==="expense");
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);const m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
const isIn=t=>{const k=kindOfTx(t);return k==="income"||t.amount<0||(!t.cat&&t.notes==="Money in")};
const isNeedGroup=g=>/essential|debt|school|need/i.test(g);
const isFixedCat=n=>!!catBy(n)?.fixed;   /* each category's own "fixed bill" setting (rent, insurance, loan payments) */
const SMALL=10;

/* one pass over all transactions, cached until the next change — keeps every screen fast */
let AGG=null;const STATS={};
function agg(){
  if(AGG)return AGG;const m={};
  for(const t of txns){const ym=t.date.slice(0,7);const o=m[ym]||(m[ym]={n:0,need:0,cat:{},cnt:{}});o.n++;
    if(!t.cat)o.need++;else{o.cat[t.cat]=(o.cat[t.cat]||0)+t.amount;o.cnt[t.cat]=(o.cnt[t.cat]||0)+1}}
  return AGG=m;
}
function invalidate(){AGG=null;for(const k in STATS)delete STATS[k]}
function stats(ym){
  if(STATS[ym])return STATS[ym];const a=agg()[ym]||{need:0,cat:{},cnt:{}};
  const st={spent:0,income:0,saved:0,need:a.need,cats:{}};
  expCats().forEach(c=>{const sp=a.cat[c.name]||0;st.cats[c.name]={name:c.name,group:c.group,color:c.color,spent:sp,count:a.cnt[c.name]||0,budget:budgetFor(ym,c.name)};st.spent+=sp});
  cats.forEach(c=>{const k=G(c.group).k;const v=a.cat[c.name]||0;if(k==="income")st.income+=v;else if(k==="savings")st.saved+=v});
  st.budget=Object.values(st.cats).reduce((s,c)=>s+c.budget,0);
  const [y,m]=ym.split("-").map(Number);st.dim=new Date(y,m,0).getDate();
  st.isCurrent=ym===curYm();st.daysLeft=st.isCurrent?st.dim-Number(TODAY.slice(8))+1:0;
  return STATS[ym]=st;
}
const catSpent=(ym,name)=>(agg()[ym]?.cat[name])||0;
const hasData=ym=>!!agg()[ym];const needIn=ym=>(agg()[ym]?.need)||0;
const firstYm=()=>Object.keys(agg()).sort()[0]||S.month;
function rangeMonths(){
  if(S.range==="all"){let n=1,m=S.month;const f=firstYm();while(m>f&&n<600){m=shiftMonth(m,-1);n++}return monthsBack(S.month,Math.max(2,n))}
  const f=firstYm();let ms=monthsBack(S.month,S.range).filter(x=>x>=f);if(ms.length<2)ms=monthsBack(S.month,2);return ms;
}
const fullMonthsBefore=(ym,n)=>monthsBack(shiftMonth(ym,-1),n);
function bar(spent,budget){
  if(budget<=0)return `<div class="meter"><i class="nb" style="width:${spent>0?100:0}%"></i></div>`;
  const p=spent/budget;return `<div class="meter"><i class="${p>1?"red":p>=.9?"amber":""}" style="width:${Math.min(100,Math.round(p*100))}%"></i></div>`;
}
function toast(msg,canUndo){
  clearTimeout(toastTimer);document.querySelectorAll(".toast").forEach(n=>n.remove());
  const el=document.createElement("div");el.className="toast";el.setAttribute("role","status");
  el.innerHTML=`<span>${esc(msg)}</span>${canUndo&&UNDO.length?'<button data-a="undo">Undo</button>':""}`;
  document.body.appendChild(el);toastTimer=setTimeout(()=>el.remove(),canUndo?6000:4000);
}
const norm=s=>String(s).toUpperCase().replace(/\*/g," ").replace(/\s+/g," ");
const matchRule=d=>{const x=" "+norm(d).trim()+" ";return rules.find(r=>x.includes(norm(r.kw)))};
const genericBank=b=>!b||/^(interac debit|e-?transfer|abm|purchase|deposit|bill payment|refund|interac)$/i.test(String(b).trim());
const storeKey=b=>String(b).toUpperCase().replace(/[#].*$/,"").replace(/\*/g," ").replace(/\d+/g," ").replace(/\s+/g," ").trim().split(" ").slice(0,2).join(" ");
const placeKey=t=>{const s=(t.desc&&!genericBank(t.desc)?t.desc:t.bank||t.desc||"").replace(/\s+#?\d{2,}.*$/,"").trim();return s};
const topCats=()=>{const f={};txns.slice(-300).forEach(t=>{if(t.cat&&kindOfTx(t)==="expense")f[t.cat]=(f[t.cat]||0)+1});return Object.keys(f).sort((a,b)=>f[b]-f[a]).slice(0,5)};
function transferHint(t){
  const txt=(t.desc+" "+t.bank).toLowerCase();
  if(/\b(tfr|transfer to|transfer from|from savings|to savings|from chequing|to chequing|mb-?transfer|between accounts)\b/.test(txt))return "Looks like money moved between your own accounts";
  const a=Math.abs(t.amount).toFixed(2),d=dayNum(t.date),inn=isIn(t);
  const m=txns.find(u=>u.id!==t.id&&Math.abs(u.amount).toFixed(2)===a&&u.account!==t.account&&Math.abs(dayNum(u.date)-d)<=2&&isIn(u)!==inn);
  return m?`Same amount ${inn?"left":"arrived in"} ${m.account||"another account"} on ${dName(m.date)} — probably a transfer`:"";
}
function quickFor(t){
  const inc=cats.filter(c=>G(c.group).k==="income").map(c=>c.name);
  let list=isIn(t)?["Transfer",...inc]:topCats();
  if(!isIn(t)&&transferHint(t))list=["Transfer",...list.filter(x=>x!=="Transfer")];
  return list.filter(n=>catBy(n)).slice(0,6);
}
function amtHTML(t){
  const k=kindOfTx(t);
  if(k==="income")return t.amount<0?`<span class="amt">−${money(-t.amount)}</span>`:`<span class="amt inc">+${money(t.amount)}</span>`;
  if(k==="transfer")return `<span class="amt xfer">⇄ ${money(Math.abs(t.amount))}</span>`;
  if(k==="side")return `<span class="amt xfer">−${money(t.amount)}</span>`;
  if(k==="savings")return `<span class="amt xfer">${t.amount<0?"from goal ":"to goal "}${money(Math.abs(t.amount))}</span>`;
  if(t.amount<0)return `<span class="amt inc">+${money(-t.amount)} back</span>`;
  if(!t.cat&&t.notes==="Money in")return `<span class="amt inc">+${money(t.amount)}</span>`;
  return `<span class="amt">−${money(t.amount)}</span>`;
}

/* goals */
const goalBy=n=>goals.find(g=>g.name===n);
const goalTx=g=>txns.filter(t=>t.cat===g.name);
const goalBal=g=>g.start+goalTx(g).reduce((s,t)=>s+t.amount,0);
const goalAdded=(g,ym)=>catSpent(ym,g.name);
function goalPlan(g){
  const bal=goalBal(g),rem=g.target-bal;
  const recent=avg(fullMonthsBefore(curYm(),3).map(ym=>Math.max(0,goalAdded(g,ym))));
  const rate=g.monthly||recent;const o={bal,rem,rate,fromPlan:!!g.monthly};
  if(g.target>0&&rem<=0)o.done=true;
  else if(g.target>0&&rate>0){o.months=Math.ceil(rem/rate);o.when=shiftMonth(curYm(),o.months)}
  if(g.due&&g.target>0&&rem>0){const ml=Math.max(1,monthDiff(curYm(),g.due)+1);o.need=rem/ml;o.dueLeft=ml}
  return o;
}
const savingsAcct=()=>ACCOUNTS.find(a=>/sav/i.test(a))||ACCOUNTS[0]||"";

/* ================= talking to the sheet ================= */
const Q=[];let busy=false,syncing=false,syncTimer=null,gen=0,pendingData=null;
function call(fn,args){return ctx.backend.call(fn,args)}
function enqueue(fn,args,onOk){gen++;lastSig="";Q.push({fn,args,onOk});setStatus();pump()}
function pump(){
  if(busy||!Q.length)return;busy=true;const job=Q[0];setStatus();
  call(job.fn,job.args).then(r=>{Q.shift();busy=false;try{job.onOk&&job.onOk(r)}catch(e){}setStatus();if(Q.length)pump();else scheduleSync(1500)})
  .catch(e=>{busy=false;Q.length=0;const m=String(e&&e.message||e).replace(/^.*?NOT_FOUND:\s*/,"");toast("Couldn't save: "+m);clearUndo();resync(true)});
}
function scheduleSync(ms){clearTimeout(syncTimer);syncTimer=setTimeout(()=>resync(false),ms)}
/* don't redraw under someone who is scrolling or typing; redraw only when the sheet actually changed */
let lastSig="",lastScroll=0,scrollT=null;
const scrolling=()=>Date.now()-lastScroll<900;
document.addEventListener("scroll",()=>{lastScroll=Date.now();clearTimeout(scrollT);scrollT=setTimeout(tryPending,1000)},{passive:true,capture:true});
function busyUI(){const a=document.activeElement;return !!$("#layer").innerHTML||(a&&/INPUT|SELECT|TEXTAREA/.test(a.tagName))||scrolling()}
function resync(force){
  if(Q.length||busy){scheduleSync(1500);return}
  if(!force&&busyUI()){scheduleSync(2500);return}
  syncing=true;setStatus();const g0=gen;
  call("getAll",[]).then(d=>{
    syncing=false;
    if(Q.length||busy||gen!==g0){scheduleSync(1500);setStatus();return}
    if(S.loaded&&busyUI()){pendingData={d,g:g0};setStatus();return}
    applyData(d);
  }).catch(e=>{syncing=false;setStatus();if(!S.loaded)showLoadError(e)});
}
function applyData(d){
  pendingData=null;const sig=JSON.stringify(d);
  if(S.loaded&&sig===lastSig){setStatus();return}   /* nothing changed in the sheet: leave the page alone */
  lastSig=sig;ingest(d);S.loaded=true;invalidate();
  refresh();setStatus();
  if(!SETUP_DONE&&!SETUP_OFFERED){SETUP_OFFERED=true;seenVersion(LATEST);openSetup()}
  else if(SETUP_DONE&&!NEWS_SHOWN){NEWS_SHOWN=true;showWhatsNew()}
}
function tryPending(){if(pendingData)setTimeout(()=>{const p=pendingData;if(!p||busyUI())return;if(Q.length||busy||gen!==p.g){pendingData=null;scheduleSync(1500);return}applyData(p.d)},0)}
document.addEventListener("focusout",()=>setTimeout(tryPending,50));
function refOf(t){return {row:t.row||0,date:t.date,amount:t.amount,account:t.account,bank:t.bank,desc:t.desc}}
function payload(t){return {date:t.date,cat:t.cat,desc:t.desc,amount:t.amount,account:t.account,notes:t.notes,source:t.source,bank:t.bank}}
/* changes: [{before, after}] — before null = new, after null = delete */
function commit(changes,msg,learn,noUndo){
  changes.forEach(c=>{
    if(c.before&&c.after){const i=txns.findIndex(t=>t.id===c.before.id);if(i>=0)txns[i]=c.after}
    else if(!c.before)txns.push(c.after);
    else txns=txns.filter(t=>t.id!==c.before.id);
  });
  const nowIso=localStamp();
  changes.forEach(c=>{if(c.before&&!c.after){c.tid=c.tid||("t"+Date.now().toString(36)+Math.random().toString(36).slice(2,7));trash.unshift({...payload(c.before),tid:c.tid,at:nowIso})}});
  const list=changes.map(c=>({ref:c.before?refOf(c.before):null,tx:c.after?payload(c.after):null,tid:c.tid||null}));
  if(learn)rules.push({row:0,kw:learn.kw,cat:learn.cat,rename:learn.rename||""});
  const onlyDel=changes.length&&changes.every(c=>c.before&&!c.after);
  if(!noUndo)pushUndo(onlyDel?{restore:changes.map(c=>c.tid),msg}:{tx:changes.map(c=>({before:c.after,after:c.before})),msg});
  enqueue("applyChanges",[list,learn||null]);
  refresh();if(msg)toast(msg,!noUndo);
}
function restoreTrash(tids,msg){const set=new Set(tids);const back=trash.filter(t=>set.has(t.tid));if(!back.length)return;
  trash=trash.filter(t=>!set.has(t.tid));back.forEach(t=>txns.push({id:idN++,row:0,date:t.date,cat:t.cat,desc:t.desc,amount:t.amount,account:t.account,notes:t.notes,source:t.source,bank:t.bank}));
  clearUndo();enqueue("restoreFromTrash",[tids],()=>scheduleSync(400));refresh();toast(msg||`Restored ${back.length} transaction${back.length>1?"s":""}`)}
function purgeTrashNow(tids){const n=tids?tids.length:trash.length;if(!n)return;if(tids){const s=new Set(tids);trash=trash.filter(t=>!s.has(t.tid))}else trash=[];
  clearUndo();enqueue("purgeTrash",[tids||null]);refresh();toast(tids?`Deleted for good`:`Trash emptied`)}
function undo(){
  const u=UNDO.pop();if(!u)return;const rest=UNDO.slice();
  const after=()=>{UNDO.length=0;UNDO.push(...rest);if(UNDO.length)toast(`Undone. Tap Undo again for: ${UNDO[UNDO.length-1].msg||"the change before"}`,true)};
  if(u.tx){commit(u.tx,"Undone",null,true);after();return}
  if(u.restore){restoreTrash(u.restore,"Undone");after();return}
  if(u.arch){const c=catBy(u.arch);if(c){c.archived="";refresh();toast(`${c.name} is back`);enqueue("archiveCategory",[c.name,false],()=>scheduleSync(300))}after();return}
  if(u.readd){const r=u.readd;cats.push({name:r.name,fixed:r.fixed,archived:"",realGroup:r.group,group:r.group,color:r.color});if(r.def)defaults[r.name]=r.def;refresh();toast(`${r.name} is back`);enqueue("addCategory",[r.name,"expense",r.group],()=>{if(r.def)enqueue("setDefaultBudgets",[{[r.name]:r.def}]);scheduleSync(300)});after();return}
  if(u.budget){budgets[u.budget.m]=Object.assign(budgets[u.budget.m]||{},u.budget.prev);enqueue("saveBudgetApp",[u.budget.m,u.budget.prev]);refresh();toast("Undone");after()}
}
function setStatus(){
  const el=$("#mlabel small");if(!el)return;
  if(Q.length||busy){el.textContent="Saving…";el.className="saving";return}
  if(syncing&&S.loaded){el.textContent="Updating…";el.className="";return}
  {const ss=ctx.syncState();if(ss==="offline"){el.textContent="offline · saved on this device";el.className="";return}if(ss==="error"){el.textContent="can't reach the server · retrying";el.className="saving";return}}
  el.className="";el.textContent=S.month===curYm()?"current month":"tap to change month";
}

/* ================= interactive charts ================= */
const CH={};let chSeq=0,activeChart=null;
function hiddenSet(key){return S.hidden[key]||(S.hidden[key]=new Set())}
function niceStep(span,ticks){const raw=span/ticks||1;const p=Math.pow(10,Math.floor(Math.log10(raw)));const m=raw/p;return (m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*p}
function chartW(big){const vw=document.documentElement.clientWidth||window.innerWidth||640;const m=$("#main");let base=(m&&m.clientWidth)||vw;if(big)base=Math.min(base,1000);return Math.round(Math.max(290,Math.min(1400,base-34)))}
function frame(o,vis){
  const W=chartW(o.h>260),H=o.h||220,L=46,R=10,T=12,B=26;
  let mx=0,mn=0;vis.forEach(s=>s.vals.forEach(v=>{if(v==null)return;if(v>mx)mx=v;if(v<mn)mn=v}));if(mx<=0&&mn>=0)mx=1;
  const step=niceStep(mx-mn,4);const hi=Math.ceil(mx/step)*step,lo=Math.floor(mn/step)*step;const ph=H-T-B,pw=W-L-R;
  const y=v=>T+ph*(1-(Math.max(lo,Math.min(hi,v))-lo)/((hi-lo)||1));
  let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria||"")}">`;
  for(let v=lo;v<=hi+step/1000;v+=step){const yy=y(v).toFixed(1);s+=`<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" class="gl"${Math.abs(v)<1e-9?' style="stroke:var(--line)"':""}/><text x="${L-8}" y="${(+yy+4).toFixed(1)}" class="ax" text-anchor="end">${(o.yfmt||kfmt)(v)}</text>`}
  return {W,H,L,R,T,B,pw,ph,y,s};
}
function xLabels(o,f,xAt){const n=o.labels.length;const every=Math.max(1,Math.ceil(n/Math.max(3,Math.floor((f.pw)/58))));let s="";o.labels.forEach((lb,i)=>{if((n-1-i)%every)return;s+=`<text x="${xAt(i).toFixed(1)}" y="${f.H-6}" class="ax" text-anchor="middle">${esc(lb)}</text>`});return s}
function lineChart(o){
  const id="c"+(++chSeq);const hid=o.key?hiddenSet(o.key):new Set();const vis=o.series.filter(s=>!hid.has(s.of||s.k));
  const f=frame(o,vis);const n=o.labels.length;const x=i=>f.L+(n<2?f.pw/2:i*f.pw/(n-1));let s=f.s+xLabels(o,f,x);
  vis.forEach(se=>{const segs=[];let pts=[];se.vals.forEach((v,i)=>{if(v==null){if(pts.length)segs.push(pts);pts=[]}else pts.push(`${x(i).toFixed(1)},${f.y(v).toFixed(1)}`)});if(pts.length)segs.push(pts);
    if(o.area&&vis.length===1&&segs.length===1&&segs[0].length>1){const p=segs[0];s+=`<polygon points="${p[0].split(",")[0]},${f.y(0).toFixed(1)} ${p.join(" ")} ${p[p.length-1].split(",")[0]},${f.y(0).toFixed(1)}" style="fill:${se.color}" opacity=".12"/>`}
    segs.forEach(p=>{s+=p.length===1?`<circle data-s="${esc(se.k)}" cx="${p[0].split(",")[0]}" cy="${p[0].split(",")[1]}" r="2.5" style="fill:${se.color}"/>`:`<polyline data-s="${esc(se.k)}" points="${p.join(" ")}" fill="none" style="stroke:${se.color}" stroke-width="${se.w||2}"${se.dash?' stroke-dasharray="5 5"':""} stroke-linecap="round" stroke-linejoin="round"/>`});
  });
  s+=`<line class="xh" x1="0" x2="0" y1="${f.T}" y2="${f.T+f.ph}" visibility="hidden"/><g class="dots"></g></svg>`;
  CH[id]={type:"line",o,vis,x,f,n};
  return `<div class="ichart${o.drill?" pickable":""}" data-id="${id}"${o.drill?' data-a="chartpick"':""}>${s}<div class="tip" hidden></div></div>`;
}
function barChart(o){
  const id="c"+(++chSeq);const hid=o.key?hiddenSet(o.key):new Set();const vis=o.series.filter(s=>!hid.has(s.of||s.k));
  const f=frame(o,vis);const n=o.labels.length;const bw=f.pw/n;const x=i=>f.L+(i+.5)*bw;let s=f.s+`<rect class="band" x="0" y="${f.T}" width="0" height="${f.ph}" visibility="hidden"/>`+xLabels(o,f,x);
  const gw=Math.min(bw*.74,46),w=gw/Math.max(1,vis.length);
  vis.forEach((se,j)=>se.vals.forEach((v,i)=>{if(v==null)return;const y0=f.y(0),y1=f.y(v);const sel=o.sel===i;
    s+=`<rect data-s="${esc(se.k)}" x="${(x(i)-gw/2+j*w+.5).toFixed(1)}" y="${Math.min(y0,y1).toFixed(1)}" width="${Math.max(1,w-1).toFixed(1)}" height="${Math.max(0,Math.abs(y1-y0)).toFixed(1)}" rx="2" style="fill:${se.color}" opacity="${se.op!=null?se.op:o.sel==null||sel?1:.5}"/>`}));
  s+=`</svg>`;CH[id]={type:"bar",o,vis,x,f,n,bw};const clk=o.pick||o.drill;
  return `<div class="ichart${clk?" pickable":""}" data-id="${id}"${clk?' data-a="chartpick"':""}>${s}<div class="tip" hidden></div></div>`;
}
function showTip(w,e){
  const c=CH[w.dataset.id];if(!c)return;const svg=w.querySelector("svg");const r=svg.getBoundingClientRect();if(!r.width)return;
  const vx=(e.clientX-r.left)/r.width*c.f.W,vy=(e.clientY-r.top)/r.height*c.f.H;
  let i0=c.type==="line"?(c.n<2?0:Math.round((vx-c.f.L)/(c.f.pw/(c.n-1)))):Math.floor((vx-c.f.L)/c.bw);
  const i=Math.max(0,Math.min(c.n-1,i0));c.prevI=c.lastI;c.lastI=i;
  let hl=null;
  if(c.type==="line"){let best=22;c.vis.forEach(s=>{const v=s.vals[i];if(v==null)return;const d=Math.abs(c.f.y(v)-vy);if(d<best){best=d;hl=s.k}})}
  c.lastHl=hl;if(activeChart&&activeChart!==w)hideTip(activeChart);activeChart=w;
  if(c.type==="line"){
    const xh=svg.querySelector(".xh");xh.setAttribute("x1",c.x(i));xh.setAttribute("x2",c.x(i));xh.setAttribute("visibility","visible");
    svg.querySelector(".dots").innerHTML=c.vis.map(s=>{const v=s.vals[i];return v==null?"":`<circle cx="${c.x(i).toFixed(1)}" cy="${c.f.y(v).toFixed(1)}" r="${s.k===hl?5:3.5}" style="fill:${s.color};stroke:var(--surface);stroke-width:2"/>`}).join("");
    svg.querySelectorAll("[data-s]").forEach(p=>{p.style.opacity=hl&&p.dataset.s!==hl?".18":""});
  }else{const b=svg.querySelector(".band");b.setAttribute("x",(c.f.L+i*c.bw).toFixed(1));b.setAttribute("width",c.bw.toFixed(1));b.setAttribute("visibility","visible")}
  const rows=c.vis.map(s=>({s,v:s.vals[i]})).filter(q=>q.v!=null);
  if(c.type==="line")rows.sort((a,b)=>b.v-a.v);
  if(hl){const k=rows.findIndex(q=>q.s.k===hl);if(k>0)rows.unshift(rows.splice(k,1)[0])}
  const fm=c.o.tfmt||(v=>money(v));
  const tip=w.querySelector(".tip");
  tip.innerHTML=`<div class="t">${esc(c.o.tips?c.o.tips[i]:c.o.labels[i])}</div>`+rows.slice(0,12).map(q=>`<div class="r ${q.s.k===hl?"hl":hl?"dim":""}"><span><i class="dot" style="background:${q.s.color}"></i>${esc(q.s.name)}</span><span class="num">${fm(q.v)}</span></div>`).join("")+(c.o.extra?`<div class="tipx">${c.o.extra(i)}</div>`:"")+(c.o.drill||c.o.pick?`<div class="tipx"><span style="opacity:.75">${lastPtr==="touch"?"Tap again":"Click"} to ${c.o.drill?(hl&&c.type==="line"?"see these "+esc(String(hl).replace(/\|prev$/,""))+" transactions":"see the transactions"):"open "+esc(mName(c.o.pick[i]))}</span></div>`:"");
  tip.hidden=false;
  const px=c.x(i)/c.f.W*r.width,tw=tip.offsetWidth;
  let left=px+14;if(left+tw>r.width)left=px-14-tw;if(left<0)left=Math.max(0,Math.min(r.width-tw,px-tw/2));
  tip.style.left=left+"px";
}
function hideTip(w){const svg=w.querySelector("svg");if(!svg)return;const t=w.querySelector(".tip");if(t)t.hidden=true;
  const xh=svg.querySelector(".xh");if(xh)xh.setAttribute("visibility","hidden");const d=svg.querySelector(".dots");if(d)d.innerHTML="";
  const b=svg.querySelector(".band");if(b)b.setAttribute("visibility","hidden");svg.querySelectorAll("[data-s]").forEach(p=>p.style.opacity="")}
let lastPtr="mouse";
document.addEventListener("pointermove",e=>{const w=e.target.closest&&e.target.closest(".ichart");if(w)showTip(w,e);else if(activeChart){hideTip(activeChart);activeChart=null}},{passive:true});
document.addEventListener("pointerdown",e=>{lastPtr=e.pointerType||"mouse";const w=e.target.closest&&e.target.closest(".ichart");if(w)showTip(w,e);else if(activeChart){hideTip(activeChart);activeChart=null}});
document.addEventListener("pointerover",e=>{const b=e.target.closest&&e.target.closest(".lg button[data-s]");if(!b)return;const card=b.closest(".chart");const svg=card&&card.querySelector(".ichart svg");if(!svg)return;svg.querySelectorAll("[data-s]").forEach(p=>{p.style.opacity=p.dataset.s!==b.dataset.s?".18":""})});
document.addEventListener("pointerout",e=>{const b=e.target.closest&&e.target.closest(".lg button[data-s]");if(!b)return;const card=b.closest(".chart");const svg=card&&card.querySelector(".ichart svg");if(svg)svg.querySelectorAll("[data-s]").forEach(p=>p.style.opacity="")});
function legendHTML(key,series,extra){return `<div class="lg">${series.map(s=>`<button data-a="lg" data-key="${key}" data-s="${esc(s.k)}" aria-pressed="${!hiddenSet(key).has(s.k)}"><i class="dot" style="background:${s.color}"></i>${esc(s.name)}</button>`).join("")}${extra||""}</div>`}
const EXPAND='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
function chartCard(name){const c=CHARTS[name];return `<div class="card chart"><div class="ch-head"><div><h4>${esc(c.title)}</h4>${c.sub?`<span class="sub">${c.sub()}</span>`:""}</div><button class="xbtn" data-a="expand" data-chart="${name}" aria-label="Open ${esc(c.title)} full screen">${EXPAND}</button></div><div class="chbody" data-ch="${name}" data-big="0">${c.render(false)}</div></div>`}
function redrawCharts(){const bodies=document.querySelectorAll(".chbody[data-ch]");if(!bodies.length){refresh();return}
  activeChart=null;bodies.forEach(b=>{b.querySelectorAll(".ichart[data-id]").forEach(w=>delete CH[w.dataset.id]);b.innerHTML=CHARTS[b.dataset.ch].render(b.dataset.big==="1")})}
const tickLabel=ms=>{const multi=ms[0].slice(0,4)!==ms[ms.length-1].slice(0,4);return ms.map(ym=>mName(ym,true)+(multi?" ’"+ym.slice(2,4):""))};

/* optional "Compare" overlay on the trend charts: draw the same months N years earlier. Off by default. */
const chgPct=(a,b)=>{if(!b)return "";const d=(a-b)/Math.abs(b)*100;return `<span class="${d>0.5?"up":d<-0.5?"down":""}">${d>=0?"+":"−"}${Math.abs(Math.round(d))}%</span>`};
const ovYears=(ms,k)=>{const a=shiftMonth(ms[0],-12*k).slice(0,4),b=shiftMonth(ms[ms.length-1],-12*k).slice(0,4);return a===b?a:a+"–"+b};
function ovMax(ms){const f=firstYm();let k=0;while(k<15&&shiftMonth(ms[ms.length-1],-12*(k+1))>=f)k++;return k}
function ovK(ch,ms){const k=S.overlay[ch]||0;return k&&k<=ovMax(ms)?k:0}
function overlaySel(ch,ms){const mx=ovMax(ms);if(!mx)return "";const k=ovK(ch,ms);
  return `<label class="ovsel"><span>Compare</span><select data-a="overlay" data-ch="${ch}" aria-label="Compare with the same months in an earlier year"><option value="0">Off</option>${Array.from({length:mx},(_,j)=>j+1).map(n=>`<option value="${n}" ${n===k?"selected":""}>Same months in ${ovYears(ms,n)}</option>`).join("")}</select></label>`}

/* click a month on a chart → the transactions behind that number */
function openDrill(sp){openOv("drill",sp)}
function drillTx(sp,ym){const set=sp.cats?new Set(sp.cats):null;const kinds=sp.kinds||["expense"];const q=sp.q?sp.q.toLowerCase():"";
  return txns.filter(t=>t.date.startsWith(ym)&&t.cat&&(set?set.has(t.cat):kinds.includes(kindOfTx(t)))&&(!q||placeKey(t).toLowerCase().includes(q))&&(!sp.max||(t.amount>0&&t.amount<sp.max))).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id)}
const tsum=l=>l.reduce((s,t)=>s+t.amount,0);
function drillTitle(sp){return (sp.q?sp.q+" · ":sp.max?"Under "+money(sp.max,false)+" · ":sp.cats&&sp.cats.length===1?sp.cats[0]+" · ":"")+mName(sp.ym)}
function drillGroups(tx){const by={};tx.forEach(t=>(by[t.cat]=by[t.cat]||[]).push(t));
  return Object.keys(by).sort((a,b)=>Math.abs(tsum(by[b]))-Math.abs(tsum(by[a]))).map(k=>{const c=catBy(k);const inc=kindOfCat(k)==="income";const v=tsum(by[k]);
    return `<div class="mdiv"><button class="mlink" data-a="catdetail" data-c="${esc(k)}" title="Open ${esc(k)}"><i class="dot" style="background:${c?c.color:"var(--c9)"}"></i>${esc(k)} · ${by[k].length} ›</button><span class="num">${inc?"+":""}${money(v)}</span></div><div class="list">${by[k].map(t=>txRowHTML(t,false)).join("")}</div>`}).join("")}
function drillHTML(sp){
  const tx=drillTx(sp,sp.ym);const both=!sp.cats&&(sp.kinds||[]).includes("income");const one=sp.cats&&sp.cats.length===1?sp.cats[0]:"";
  const spent=tsum(tx.filter(t=>kindOfTx(t)==="expense")),inc=tsum(tx.filter(t=>kindOfTx(t)==="income"));
  const ctx=sp.cmp?drillTx(sp,sp.cmp):null;const cspent=ctx?tsum(ctx.filter(t=>kindOfTx(t)==="expense")):0,cinc=ctx?tsum(ctx.filter(t=>kindOfTx(t)==="income")):0;
  const cells=both?[["Spent",money(spent)],["Income",`<span class="incv">${money(inc)}</span>`],["Left over",money(inc-spent)]]
    :[[one?"Total":"Total of what's shown",money(spent+inc)],["Transactions",String(tx.length)]].concat(ctx?[[mShort(sp.cmp),`${money(cspent+cinc)} ${chgPct(spent+inc,cspent+cinc)}`]]:[]);
  let h=`<div class="crumbs">${sp.cats&&sp.cats.length>1?`<span class="sub">${sp.cats.length} categories shown on the chart</span>`:""}<span class="sp"></span>${sp.month?`<button class="btn sm" data-a="go" data-t="overview" data-o="m" data-m="${sp.ym}">Open ${esc(mName(sp.ym))} overview</button>`:""}<button class="btn sm" data-a="actopen" data-m="${sp.ym}"${one?` data-c="${esc(one)}"`:""}>Open in Activity</button></div>`;
  h+=`<div class="card trio">${cells.map(([l,v])=>`<div><span class="l">${l}</span><span class="v num">${v}</span></div>`).join("")}</div>`;
  if(ctx&&both)h+=`<div class="notebox">${esc(mName(sp.cmp))}: spent ${money(cspent)} ${chgPct(spent,cspent)}, income ${money(cinc)}.</div>`;
  h+=`<div class="h4"><h3>${esc(mName(sp.ym))}</h3><span class="note">${tx.length} · tap one to edit</span></div>`;
  h+=tx.length?drillGroups(tx):`<div class="card empty">Nothing here for ${esc(mName(sp.ym))}.</div>`;
  if(ctx){h+=`<div class="h4" style="margin-top:14px"><h3>Same in ${esc(mName(sp.cmp))}</h3><span class="note">${ctx.length}</span></div>`;
    h+=ctx.length?drillGroups(ctx):`<div class="card empty">Nothing in ${esc(mName(sp.cmp))}.</div>`}
  return h;
}

/* ================= What's changed: patterns that are hard to see by eye =================
   Looks at the last 6 full months (3 recent vs 3 before) plus this month so far. Only non-essential
   categories get flagged; rent, groceries, bills, debt, transport and health are context, never "cut this". */
const isEssential=n=>{const c=catBy(n);return !!c&&(isFixedCat(n)||isNeedGroup(c.group)||/grocer|phone|bill|utilit|insur|internet|hydro|transport|transit|health|medic|pharm|tuition/i.test(n))};
let CHG=null;
function changes(){
  if(CHG&&CHG.at===AGG)return CHG;
  const R=curYm(),F=fullMonthsBefore(R,6),L3=F.slice(3),P3=F.slice(0,3),n=F.filter(hasData).length;
  const out={at:agg(),F,n,flags:[],ess:[],down:[]};if(n<4)return CHG=out;
  const st=stats(R),day=+TODAY.slice(8),pm=shiftMonth(R,-1),win=new Set(F.concat([R]));
  const mer={},wd={},small={},smallAmt={};
  txns.forEach(t=>{const ym=t.date.slice(0,7);if(!win.has(ym)||kindOfTx(t)!=="expense"||t.amount<=0)return;
    const k=placeKey(t);if(k&&!genericBank(k)){const key=t.cat+"|"+k.toLowerCase();const o=mer[key]||(mer[key]={name:k,cat:t.cat,by:{},amts:{}});o.by[ym]=(o.by[ym]||0)+t.amount;(o.amts[ym]=o.amts[ym]||[]).push(t.amount)}
    if(ym===R)return;
    const w=wd[t.cat]||(wd[t.cat]={n:0,amt:0,fs:0});const dw=new Date(t.date+"T12:00:00").getDay();w.n++;w.amt+=t.amount;if(dw===5||dw===6)w.fs+=t.amount;
    if(t.amount<SMALL&&!isEssential(t.cat)){small[ym]=(small[ym]||0)+1;smallAmt[ym]=(smallAmt[ym]||0)+t.amount;const sc=small[t.cat+"|"]||(small[t.cat+"|"]={});sc[ym]=(sc[ym]||0)+1}});
  const cnt=(ym,c)=>(agg()[ym]?.cnt[c])||0,mAvg=(o,ms)=>avg(ms.map(ym=>o.by[ym]||0));
  expCats().forEach(c=>{const nm=c.name,E=isEssential(nm);const v=F.map(ym=>catSpent(ym,nm));const a3=avg(v.slice(3)),p3=avg(v.slice(0,3)),d=a3-p3;
    const rising=(p3>0&&a3>p3*1.2&&d>=20)||(p3<5&&a3>=40&&v.slice(3).filter(x=>x>0).length>=2);
    if(rising&&E)out.ess.push({c,a3,p3});
    else if(rising){
      const run=v[3]>0&&v[3]<v[4]&&v[4]<v[5];
      const n3=avg(L3.map(ym=>cnt(ym,nm))),np=avg(P3.map(ym=>cnt(ym,nm))),t3=n3?a3/n3:0,tp=np?p3/np:0;
      let why="";
      if(np>=1&&n3>=np*1.25&&t3<=tp*1.15)why=`You're going more often: about ${Math.round(n3)} times a month vs ${Math.round(np)}, at roughly ${money(t3,false)} each.`;
      else if(np>=1&&t3>=tp*1.2&&n3<=np*1.15)why=`Each purchase got bigger: about ${money(t3,false)} vs ${money(tp,false)}, same number of times.`;
      else if(np>=1)why=`Both went up: ${Math.round(np)} → ${Math.round(n3)} times a month, ${money(tp,false)} → ${money(t3,false)} each.`;
      const top=Object.values(mer).filter(o=>o.cat===nm).map(o=>({o,d:mAvg(o,L3)-mAvg(o,P3)})).sort((x,y)=>y.d-x.d)[0];
      const store=top&&top.d>=15&&top.d>=d*.5?top:null;
      out.flags.push({type:"up",c,score:d*12,title:run?`${nm} has gone up 3 months in a row`:p3>=5?`${nm} is up ${Math.round(d/p3*100)}%`:`${nm} is new spending`,
        nums:run?v.slice(3).map(x=>money(x,false)).join(" → "):`${money(p3,false)} → ${money(a3,false)} a month`,
        lines:[why,store?`Mostly ${esc(store.o.name)}: ${money(mAvg(store.o,P3),false)} → ${money(mAvg(store.o,L3),false)} a month.`:""].filter(Boolean),
        drill:{ym:F[5],cats:[nm],cmp:F[2]}});
    } else if(!E&&p3>=40&&a3<p3*.75)out.down.push({c,a3,p3});
    if(!E&&day>=3&&day<28){const upTo=ym=>txns.filter(t=>t.cat===nm&&t.date.startsWith(ym)&&+t.date.slice(8)<=day).reduce((s,t)=>s+t.amount,0);const cur=upTo(R),prev=upTo(pm);
      if(cur-prev>=25&&cur>prev*1.4&&!out.flags.some(f=>f.c===c))out.flags.push({type:"now",c,score:(cur-prev)*6,title:`${nm} is running ahead of last month`,
        nums:`${money(cur,false)} by day ${day} vs ${money(prev,false)} at this point in ${mName(pm,true)}`,lines:[],drill:{ym:R,cats:[nm],cmp:pm}})}
  });
  Object.values(mer).forEach(o=>{const c=catBy(o.cat);if(!c)return;const has=ym=>(o.by[ym]||0)>0;
    if(!isEssential(o.cat)&&L3.every(has)&&!P3.some(has)){const vals=L3.map(ym=>o.by[ym]);if(Math.max(...vals)<=Math.min(...vals)*1.25){const m=median(vals);
      out.flags.push({type:"newrec",c,score:m*12,title:`New repeat charge: ${o.name}`,nums:`about ${money(m)} a month since ${mName(L3[0],true)}`,lines:[`${money(m*12,false)} a year if it keeps going. Still using it?`],drill:{ym:F[5],cats:[o.cat],q:o.name}})}}
    const one=F.filter(ym=>(o.amts[ym]||[]).length===1).map(ym=>o.amts[ym][0]);const bills=/phone|bill|utilit|insur|internet|hydro|subscri|membership|gym|streaming/i.test(o.cat);
    if(one.length>=4&&F.slice(4).every(has)&&(bills||!isEssential(o.cat))&&(()=>{const e=one.slice(0,-2);return Math.max(...e)<=Math.min(...e)*1.06})()){const old=median(one.slice(0,-2)),nw=one[one.length-1];
      if(nw>old*1.04&&nw-old>=1)out.flags.push({type:"price",c,score:(nw-old)*12,title:`${o.name} costs more now`,nums:`${money(old)} → ${money(nw)} a month`,lines:[`Same charge, ${money((nw-old)*12,false)} more a year.`],drill:{ym:F[5],cats:[o.cat],q:o.name}})}
  });
  const s3=avg(L3.map(ym=>small[ym]||0)),sp=avg(P3.map(ym=>small[ym]||0)),sa3=avg(L3.map(ym=>smallAmt[ym]||0)),sap=avg(P3.map(ym=>smallAmt[ym]||0));
  /* skip if one category already flagged explains most of the jump (no double counting) */
  const explained=out.flags.some(f=>f.type==="up"&&(()=>{const sc=small[f.c.name+"|"]||{};return avg(L3.map(ym=>sc[ym]||0))-avg(P3.map(ym=>sc[ym]||0))>=(s3-sp)*.7})());
  if(!explained&&s3>=sp*1.3&&s3-sp>=4)out.flags.push({type:"small",c:{name:"",color:"var(--c9)"},score:Math.max(0,sa3-sap)*12,title:"Small purchases are piling up",
    nums:`${Math.round(sp)} → ${Math.round(s3)} a month under ${money(SMALL,false)}`,lines:[`Each one is tiny; together it's ${money(sa3,false)} a month now vs ${money(sap,false)}.`],drill:{ym:F[5],kinds:["expense"],max:SMALL}});
  Object.entries(wd).filter(([nm,w])=>catBy(nm)&&!isEssential(nm)&&w.n>=8&&w.fs/w.amt>=.6).sort((a,b)=>b[1].amt-a[1].amt).slice(0,2).forEach(([nm,w])=>
    out.flags.push({type:"when",c:catBy(nm),score:0,title:`${nm} is mostly a weekend thing`,nums:`${Math.round(w.fs/w.amt*100)}% of it on Fridays and Saturdays`,lines:["That's 2 days out of 7, so that's where a limit would actually bite."],drill:{ym:F[5],cats:[nm]}}));
  out.flags=out.flags.filter(f=>f.c).sort((a,b)=>b.score-a.score);
  return CHG=out;
}
function flagHTML(f){return `<button class="idea" data-a="drillspec" data-spec="${esc(JSON.stringify(f.drill))}"><i class="dot" style="background:${f.c.color}"></i><span><b>${esc(f.title)}</b><span>${f.nums}</span>${f.lines.map(l=>`<span>${l}</span>`).join("")}</span><span class="amt num">${f.score>=12?`+${money(f.score,false)}<small>/yr</small>`:""}</span></button>`}
function insChanges(){
  const r=changes();
  if(r.n<4)return `<div class="card empty">This needs about 4 months of history to spot patterns. You have ${r.n} so far.</div>`;
  let h=`<p class="sub" style="margin:0">${mShort(r.F[3])} – ${mShort(r.F[5])} compared with the 3 months before, plus ${mName(curYm())} so far. The $/yr is how much more each one costs you if it keeps going. Rent, groceries, bills, debt, transport and health aren't flagged.</p>`;
  h+=`<div class="h4"><h3>Worth a look</h3><span class="note">${r.flags.length} · biggest yearly impact first · tap for transactions</span></div>`;
  h+=r.flags.length?`<div class="ideas">${r.flags.map(flagHTML).join("")}</div>`:`<div class="card empty">Nothing non-essential has crept up lately.</div>`;
  const rows=(list,dir)=>`<div class="card">${list.map(x=>`<button class="ins insb" data-a="catdetail" data-c="${esc(x.c.name)}"><span class="t"><span><i class="dot" style="background:${x.c.color};margin-right:6px"></i>${esc(x.c.name)}</span><span class="num ${dir}">${money(x.p3,false)} → ${money(x.a3,false)}<span class="sub">/mo</span></span></span></button>`).join("")}</div>`;
  if(r.ess.length)h+=`<div class="h4"><h3>Essentials that went up</h3><span class="note">not something to cut, just so you know</span></div>`+rows(r.ess,"up");
  if(r.down.length)h+=`<div class="h4"><h3>Going down</h3><span class="note">recent 3 months vs the 3 before</span></div>`+rows(r.down,"down");
  return h;
}

const CHARTS={
  cashflow:{title:"Spending vs income",sub:()=>`${rangeMonths().length} months to ${mShort(S.month)} · click a month to see its transactions`,
    render(big){const ms=rangeMonths();const sp=ms.map(ym=>stats(ym).spent),inc=ms.map(ym=>stats(ym).income),sv=ms.map(ym=>stats(ym).saved);
      const k=ovK("cashflow",ms),yl=k?ovYears(ms,k):"";const back=ym=>shiftMonth(ym,-12*k);
      const series=[{k:"sp",name:"Spent",color:"var(--fg)",vals:sp}];
      if(k)series.push({k:"sp0",name:"Spent · "+yl,color:"var(--fg)",op:.28,vals:ms.map(ym=>stats(back(ym)).spent)});
      series.push({k:"in",name:"Income",color:"var(--income)",vals:inc});
      if(k)series.push({k:"in0",name:"Income · "+yl,color:"var(--income)",op:.28,vals:ms.map(ym=>stats(back(ym)).income)});
      return `<div class="chtools"><div class="legend"><span><b style="background:var(--fg)"></b>Spent</span><span><b style="background:var(--income)"></b>Income</span>${k?`<span><b style="background:var(--fg);opacity:.28"></b>faded = ${esc(yl)}</span>`:""}</div>${overlaySel("cashflow",ms)}</div>`+
      barChart({drill:i=>openDrill({ym:ms[i],kinds:["expense","income"],month:true,cmp:k?back(ms[i]):""}),labels:tickLabel(ms),tips:ms.map(x=>mName(x)),h:big?360:210,sel:k?null:ms.indexOf(S.month),aria:"Spending and income by month",series,
        extra:i=>{const net=inc[i]-sp[i]-sv[i];const rate=inc[i]>0?(inc[i]-sp[i])/inc[i]*100:null;const p=k?stats(back(ms[i])).spent:0;
          return `<div class="r"><span>Net after saving</span><span class="num">${money(net)}</span></div>${rate!=null?`<div class="r"><span>Savings rate</span><span class="num">${pct(rate)}</span></div>`:""}${k&&p?`<div class="r"><span>Spent vs ${esc(mShort(back(ms[i])))}</span><span class="num">${chgPct(sp[i],p)}</span></div>`:""}`}})}},
  cattrend:{title:"Categories over time",sub:()=>"Tap a name to show or hide it · click a month to see its transactions",
    render(big){const ms=rangeMonths();const series=expCats().map(c=>({k:c.name,name:c.name,color:c.color,vals:ms.map(ym=>catSpent(ym,c.name))})).filter(s=>s.vals.some(v=>v));
      if(!S.hiddenInit&&series.length){S.hiddenInit=true;const avgs=series.map(s=>avg(s.vals));const md=median(avgs);series.forEach((s,i)=>{if(avgs[i]>Math.max(3*md,1))hiddenSet("cattrend").add(s.k)})}
      if(!series.length)return `<div class="sub">No spending in this period.</div>`;
      const k=ovK("cattrend",ms),yl=k?ovYears(ms,k):"";const back=ym=>shiftMonth(ym,-12*k);
      const all=k?series.concat(series.map(s=>({k:s.k+"|prev",of:s.k,name:s.name+" · "+yl,color:s.color,dash:true,w:1.4,vals:ms.map(ym=>catSpent(back(ym),s.k))}))):series;
      return `<div class="chtools">${legendHTML("cattrend",series,`<button class="lgx" data-a="lgall" data-key="cattrend">All</button><button class="lgx" data-a="lgnone" data-key="cattrend">None</button>`)}${overlaySel("cattrend",ms)}</div>`+(k?`<p class="sub" style="margin:-4px 0 10px">Dashed lines = the same months in ${esc(yl)}</p>`:"")+
        lineChart({key:"cattrend",labels:tickLabel(ms),tips:ms.map(x=>mName(x)),series:all,h:big?380:230,aria:"Spending by category over time",
          drill:(i,hl,vis)=>{const names=hl?[String(hl).replace(/\|prev$/,"")]:[...new Set(vis.map(s=>s.of||s.k))];openDrill({ym:ms[i],cats:names,cmp:k?back(ms[i]):""})}})}},
  pace:{title:"This month's pace",sub:()=>paceText(),
    render(big){const ym=S.month,st=stats(ym),dim=st.dim;const labels=Array.from({length:dim},(_,i)=>String(i+1));
      const today=st.isCurrent?+TODAY.slice(8):dim;const pm=shiftMonth(ym,-1),ly=shiftMonth(ym,-12);
      const series=[{k:"cur",name:mShort(ym),color:"var(--accent)",vals:cumulative(ym,dim).map((v,i)=>i<today?v:null),w:2.6}];
      if(hasData(pm))series.push({k:"pm",name:mShort(pm),color:"var(--chart-muted)",vals:cumulative(pm,dim),w:2});
      if(hasData(ly))series.push({k:"ly",name:mShort(ly),color:"var(--c2)",vals:cumulative(ly,dim),w:1.6});
      if(st.budget>0)series.push({k:"bud",name:"Even budget pace",color:"var(--fg)",vals:labels.map((_,i)=>st.budget*(i+1)/dim),dash:true,w:1.3});
      return legendHTML("pace",series)+lineChart({key:"pace",labels,tips:labels.map(d=>mName(ym,true)+" "+d),series,h:big?360:220,aria:"Cumulative spending this month"})}},
  dow:{title:"Flexible spending by weekday",sub:()=>"Average per day · rent and debt payments left out",
    render(big){const ms=new Set(rangeMonths());const sum=Array(7).fill(0),days=Array(7).fill(0);
      ms.forEach(ym=>{const [y,m]=ym.split("-").map(Number);const dim=new Date(y,m,0).getDate();const lim=ym===curYm()?+TODAY.slice(8):ym>curYm()?0:dim;for(let d=1;d<=lim;d++)days[new Date(y,m-1,d).getDay()]++});
      txns.forEach(t=>{if(ms.has(t.date.slice(0,7))&&kindOfTx(t)==="expense"&&t.amount>0&&!isFixedCat(t.cat))sum[new Date(t.date+"T12:00:00").getDay()]+=t.amount});
      const order=[1,2,3,4,5,6,0],names=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],full=["Sundays","Mondays","Tuesdays","Wednesdays","Thursdays","Fridays","Saturdays"];
      const vals=order.map(d=>days[d]?sum[d]/days[d]:0);
      return barChart({labels:order.map(d=>names[d]),tips:order.map(d=>full[d]),h:big?320:190,aria:"Average spending by weekday",series:[{k:"d",name:"Average",color:"var(--c6)",vals}]})}},
  srate:{title:"Savings rate",sub:()=>"Share of income you didn't spend",
    render(big){const ms=rangeMonths();const vals=ms.map(ym=>{const s=stats(ym);return s.income>0?(s.income-s.spent)/s.income*100:null});
      if(!vals.some(v=>v!=null))return `<div class="sub">No income logged in this period.</div>`;
      return lineChart({labels:tickLabel(ms),tips:ms.map(x=>mName(x)),h:big?320:190,yfmt:pct,tfmt:pct,area:true,aria:"Savings rate by month",series:[{k:"r",name:"Savings rate",color:"var(--accent)",vals,w:2.2}]})}}
};
function cumulative(ym,len){const daily=Array(31).fill(0);txns.forEach(t=>{if(t.date.startsWith(ym)&&kindOfTx(t)==="expense")daily[+t.date.slice(8)-1]+=t.amount});const out=[];let s=0;for(let i=0;i<len;i++){s+=daily[i];out.push(s)}return out}
/* Where the month will land. Flexible spending keeps its daily pace; fixed bills (rent, debt, school) count at
   their budget until they're paid — or the real amount if more was paid. No budget set → your usual amount. */
function projectMonth(ym){const st=stats(ym);if(!st.isCurrent)return {proj:st.spent,pending:0};
  const day=+TODAY.slice(8);const past=monthsBack(shiftMonth(ym,-1),6).filter(hasData);let proj=0,pending=0;
  Object.values(st.cats).forEach(c=>{if(isFixedCat(c.name)){const exp=c.budget>0?c.budget:(past.length?median(past.map(m=>catSpent(m,c.name))):0);const v=Math.max(c.spent,exp);pending+=v-c.spent;proj+=v}
    else proj+=c.spent/Math.max(1,day)*st.dim});
  return {proj,pending}}
function paceText(){const st=stats(S.month);if(!st.isCurrent)return `${mName(S.month)} finished at ${money(st.spent,false)}${st.budget?` of ${money(st.budget,false)}`:""}`;
  const proj=projectMonth(S.month).proj;return `On pace for ${money(proj,false)} by the ${st.dim}${st.dim===31?"st":"th"}${st.budget?` · budget ${money(st.budget,false)}`:""}`}

/* ================= shell ================= */
const ICONS={report:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg>',help:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>',add:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',acct:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
 categories:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4z"/><circle cx="16.5" cy="17" r="3"/></svg>',
 search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>',
 trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
 overview:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12l6 6"/></svg>',
 activity:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
 budget:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M3.5 10h17M8 15h3"/></svg>',
 insights:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="M5 15l4-5 4 3 6-7"/></svg>',
 debt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="M3.5 10h17M7 14.5h4"/><path d="M16 14.5h1.5"/></svg>',
 goals:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>'};
function renderNav(){
  $("#nav").innerHTML=[["overview","Overview"],["activity","Activity"],["budget","Budget"],["insights","Insights"],["goals","Goals"]].map(([k,l])=>`<button data-a="tab" data-t="${k}" ${S.tab===k?'aria-current="page"':""}>${ICONS[k]}${l}</button>`).join("");
}
function renderSide(){
  const el=$("#side");if(!el||!S.loaded)return;
  el.innerHTML=`<div class="side-top"><b>Budget</b><button class="pinbtn" data-a="pin" aria-label="${S.pinned?"Hide the sidebar":"Keep the sidebar open"}" title="${S.pinned?"Hide sidebar":"Keep sidebar open"}">${S.pinned?HIDE_ICON:PIN_ICON}</button></div>
   <button class="side-find" data-a="find"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg><span>Search</span><kbd>${KEYMOD}K</kbd></button>
   <button class="side-add" data-a="add"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Add transaction</button>
   <nav class="side-nav" aria-label="Sections">${[["overview","Overview"],["activity","Activity"],["budget","Budget"],["insights","Insights"],["goals","Goals"]].map(([k,l])=>`<button data-a="tab" data-t="${k}" ${S.tab===k?'aria-current="page"':""}>${ICONS[k]}${l}</button>`).join("")}</nav>
   <nav class="side-nav side-tools" aria-label="Manage">${[["debt","Debt"],["trash","Trash"]].map(([k,l])=>`<button data-a="tab" data-t="${k}" ${S.tab===k?'aria-current="page"':""}>${ICONS[k]}${l}${k==="trash"&&trash.length?`<span class="cnt">${trash.length}</span>`:""}</button>`).join("")}<button data-a="tab" data-t="settings" ${S.tab==="settings"?'aria-current="page"':""}>${ICONS.settings}Settings</button><button data-a="report">${ICONS.report}Monthly report</button><button data-a="tab" data-t="help" ${S.tab==="help"?'aria-current="page"':""}>${ICONS.help}Help</button></nav>
`;
}
function closeSideOverlay(){document.body.classList.remove("sideopen","peek")}
function refresh(){
  if(!S.loaded)return;const keepY=window.scrollY||0;invalidate();for(const k in CH)delete CH[k];activeChart=null;applySide();
  $("#mlabel").innerHTML=`<b>${mName(S.month)}<i class="caret" aria-hidden="true"></i></b><small></small>`;setStatus();renderNav();
  {const tb=$("#todaybtn");if(tb){const cm=curYm();tb.hidden=S.month===cm;tb.dataset.m=cm;tb.textContent=isDesk()?"Back to "+mName(cm):"Today";tb.setAttribute("aria-label","Back to "+mName(cm))}}
  if(S.tab==="categories"){S.tab="budget";S.bview="cats"}
  const f={overview:renderOverview,activity:renderActivity,budget:renderBudget,insights:renderInsights,goals:renderGoals,debt:renderDebt,trash:renderTrash,settings:renderSettings,help:renderHelp}[S.tab]||renderOverview;
  $("#main").innerHTML=f();
  if(S.tab==="activity")drawActList();
  renderBulk();renderSaveBar();renderSide();updHist();
  if(S.ov)drawOv();
  if(keepY&&Math.abs((window.scrollY||0)-keepY)>1)window.scrollTo(0,keepY);   /* stay where you were */
}
function showLoadError(e){$("#main").innerHTML=`<div class="empty"><b>Couldn't load your budget.</b><br>${esc(e&&e.message||e)}<br><br><button class="btn" data-a="retry">Try again</button></div>`}

/* ================= overview ================= */
function ovMonths(){const m=S.month;
  if(S.ovr==="m")return [m];
  if(S.ovr==="ytd"){const y=m.slice(0,4);return Array.from({length:+m.slice(5,7)},(_,i)=>y+"-"+String(i+1).padStart(2,"0"))}
  if(S.ovr==="all"){const end=curYm()>m?curYm():m;let n=1,x=end;const f0=firstYm();while(x>f0&&n<600){x=shiftMonth(x,-1);n++}return monthsBack(end,n)}
  return monthsBack(m,+S.ovr)}
function ovPrev(ms){if(S.ovr==="all")return null;if(S.ovr==="ytd")return ms.map(x=>shiftMonth(x,-12));return ms.map(x=>shiftMonth(x,-ms.length))}
function delta(a,b,goodUp,label){if(!b)return "";const d=(a-b)/Math.abs(b)*100;if(!isFinite(d))return "";const cls=Math.abs(d)<1?"":(d>0)===goodUp?"down":"up";return `<span class="${cls}">${d>=0?"+":""}${Math.round(d)}%</span> ${label}`}
function sumGrid(items){return `<div class="card sumgrid">${items.map(i=>`<div><span class="l">${i.l}</span><span class="v ${i.cls||""}">${i.v}</span>${i.s?`<span class="s">${i.s}</span>`:""}</div>`).join("")}</div>`}
function renderOverview(){
  const chips=[["m","Month"],["3","3M"],["6","6M"],["12","1Y"],["ytd","YTD"],["all","All"]];
  const seg=`<div class="seg mini" role="group" aria-label="Summary period">${chips.map(([k,l])=>`<button aria-selected="${S.ovr===k}" data-a="ovr" data-v="${k}">${l}</button>`).join("")}</div>`;
  const rym=S.month===curYm()&&hasData(shiftMonth(S.month,-1))?shiftMonth(S.month,-1):S.month;
  const welcome=txns.length?"":`<button class="cl rlink welcome" data-a="tab" data-t="help"><span class="cl-n">${tile("?","var(--accent)")}New here? Start with the guide</span><span class="cl-v">›</span><span class="cl-s">Install on your phone, turn on Face ID, and set up bank alerts so purchases show up by themselves.</span></button>`;
  return `<div class="story">`+welcome+(S.ovr==="m"?storyMonth(seg):storyPeriod(seg))+(hasData(rym)?`<button class="cl rlink" data-a="report" data-m="${rym}"><span class="cl-n">${tile("R","var(--accent)")}${esc(mName(rym))} report</span><span class="cl-v">›</span><span class="cl-s">Budget vs actual, trends, habits, and a plan for next month.</span></button>`:"")+`</div>`;
}

/* ================= home: one story, top to bottom =================
   1. Where you stand (one number + one sentence)   2. What needs you now (max 3)
   3. How to spend less (concrete, with $/yr)        4. Where it's going (top categories, pace)
   5. The rest of the picture (income, net, saved)   6. Latest transactions                      */
function stSec(label,body,link){return `<section class="st-sec"><div class="st-h"><h3>${label}</h3>${link||""}</div>${body}</section>`}
function stLink(txt,attrs){return `<button class="st-link" ${attrs}>${txt} →</button>`}
function paceBar(spent,budget,expect){if(!(budget>0))return "";const p=Math.min(100,spent/budget*100),e=expect!=null?Math.min(100,expect/budget*100):null;const cls=spent>budget?"over":expect!=null&&spent>expect*1.05?"ahead":"";
  return `<div class="pbar ${cls}"><i style="width:${p}%"></i>${e!=null?`<b style="left:${e}%" title="Where an even pace would be today"></b>`:""}</div>`}
function catLine(c,st){const day=st.isCurrent?+TODAY.slice(8):st.dim;const flex=!isFixedCat(c.name);const exp=st.isCurrent&&flex&&c.budget>0?c.budget*day/st.dim:null;const left=c.budget-c.spent;
  let note;if(c.budget<=0)note=`${c.count} purchase${c.count===1?"":"s"} · ${pct(st.spent?c.spent/st.spent*100:0)} of spending`;else if(left<0)note=`<span class="over">${money(-left,false)} over</span>`;
  else if(st.isCurrent&&st.daysLeft>0&&flex)note=`${money(left,false)} left · about ${money(left/st.daysLeft,false)}/day`;else note=`${money(left,false)} left`;
  return `<button class="cl" data-a="catdetail" data-c="${esc(c.name)}"><span class="cl-n">${tile(c.name,c.color)}${esc(c.name)}</span><span class="cl-v num">${money(c.spent,false)}${c.budget>0?` <span class="sub">/ ${money(c.budget,false)}</span>`:""}</span>${c.budget>0?paceBar(c.spent,c.budget,exp):`<div class="pbar share"><i style="width:${st.spent?Math.min(100,c.spent/st.spent*100):0}%;background:${c.color}"></i></div>`}<span class="cl-s">${note}</span></button>`}
function storyMonth(seg){
  const st=stats(S.month),cur=st.isCurrent,day=cur?+TODAY.slice(8):st.dim;const B=st.budget,left=B-st.spent;
  const flexSpent=Object.values(st.cats).filter(c=>!isFixedCat(c.name)).reduce((s,c)=>s+c.spent,0),fixedSpent=st.spent-flexSpent;
  const flexB=Object.values(st.cats).filter(c=>!isFixedCat(c.name)).reduce((s,c)=>s+c.budget,0);
  const expect=cur&&B>0?fixedSpent+flexB*day/st.dim:null;   // fixed bills count in full, the rest spread evenly
  const PJ=projectMonth(S.month),proj=PJ.proj,billsNote=PJ.pending>=1?` (counting ${money(PJ.pending,false)} in fixed bills still to come)`:"";
  const past=monthsBack(shiftMonth(S.month,-1),6).filter(hasData);const usual=past.length?median(past.map(ym=>stats(ym).spent)):0;
  // 1 — where you stand
  let status="",head="",lede="";
  if(B>0){
    if(left<0){status=`<span class="pill2 bad">Over budget</span>`;head=`${money(-left,false)} over budget`;lede=cur?`You've spent ${money(st.spent,false)} of ${money(B,false)} with ${st.daysLeft} day${st.daysLeft===1?"":"s"} to go. Anything more this month adds to the gap.`:`${mName(S.month)} cost ${money(st.spent,false)} against a ${money(B,false)} budget.`}
    else if(cur){const ahead=expect!=null&&st.spent>expect*1.05;status=ahead?`<span class="pill2 warn">Ahead of pace</span>`:`<span class="pill2 ok">On track</span>`;
      head=`${money(left,false)} left to spend`;lede=`That's about <b>${money(left/Math.max(1,st.daysLeft),false)} a day</b> for the next ${st.daysLeft} day${st.daysLeft===1?"":"s"}. `+(proj>B?`At this pace you'd finish near ${money(proj,false)}${billsNote}, <span class="over">${money(proj-B,false)} over</span>.`:`At this pace you'll finish near ${money(proj,false)}${billsNote}, ${money(B-proj,false)} under budget.`)}
    else{status=`<span class="pill2 ok">Under budget</span>`;head=`${money(left,false)} under budget`;lede=`${mName(S.month)} cost ${money(st.spent,false)} against a ${money(B,false)} budget${usual?`, ${st.spent<usual?`${money(usual-st.spent,false)} less`:`${money(st.spent-usual,false)} more`} than a typical month`:""}.`}
  }else{head=`${money(st.spent,false)} spent`;lede=`There's no budget for ${mName(S.month)}${usual?`. A typical month costs you about ${money(usual,false)}`:""}.`}
  // the dark card: how much is left, at a glance
  const over=B>0&&left<0;
  const lbl=B>0?(over?"Over budget":cur?"Left to spend":"Under budget"):"Spent";
  const bigV=B>0?Math.abs(left):st.spent;
  const fill=B>0?Math.min(100,st.spent/B*100):0;
  const foot=B>0?`<span>${money(st.spent,false)} spent</span><span>${over?(cur?`${st.daysLeft} day${st.daysLeft===1?"":"s"} to go`:""):cur?`about ${money(left/Math.max(1,st.daysLeft),false)} a day`:""}</span>`:`<span>No budget set</span><span>${usual?`usual ${money(usual,false)}`:""}</span>`;
  let h=`<div class="ovtop"><span class="eyebrow">${cur?`Day ${day} of ${st.dim}`:mName(S.month)}</span>${seg}</div>
   <button class="hero ovhero" data-a="go" data-t="budget" aria-label="Open the budget">
    <span class="lbl">${lbl}</span>
    <span class="ovbig"><b class="num ${over?"overv":""}">${money(bigV,false)}</b>${B>0?`<small>${over?`over your ${money(B,false)} budget`:`of ${money(B,false)}`}</small>`:""}</span>
    ${B>0?`<span class="meter ovmeter"><i class="${over?"red":""}" style="width:${fill}%"></i>${expect!=null?`<em style="left:${Math.min(100,expect/B*100)}%" title="Even pace today"></em>`:""}</span>`:""}
    <span class="ovfoot">${foot}</span></button>`;
  if(B>0&&lede)h+=`<p class="st-note ovlede">${status}${lede}</p>`;
  const netTop=st.income-st.spent-st.saved;
  h+=`<div class="ovtiles"><button class="card ovtile" data-a="go" data-t="activity" data-s="income"><span>Income</span><b class="num incv">${money(st.income,false)}</b></button><button class="card ovtile" data-a="go" data-t="goals"><span>Saved</span><b class="num">${money(st.saved,false)}</b></button></div>`;
  // 2 — what needs you now
  const att=[];
  if(st.need)att.push(`<button class="att" data-a="needs"><span class="att-i warn">!</span><span><b>${st.need} transaction${st.need>1?"s":""} without a category</b><span>Sort them so the numbers above are complete.</span></span><span class="go">Sort →</span></button>`);
  const cs=Object.values(st.cats);
  cs.filter(c=>c.budget>0&&c.spent>c.budget).sort((a,b)=>(b.spent-b.budget)-(a.spent-a.budget)).slice(0,2).forEach(c=>att.push(`<button class="att" data-a="catdetail" data-c="${esc(c.name)}"><span class="att-i bad">↑</span><span><b>${esc(c.name)} is ${money(c.spent-c.budget,false)} over</b><span>${money(c.spent,false)} spent of ${money(c.budget,false)}.${cur?" Pause it for the rest of the month if you can.":""}</span></span><span class="go">See →</span></button>`));
  if(cur&&day<28)cs.filter(c=>c.budget>0&&c.spent<=c.budget&&c.count>=3&&!isFixedCat(c.name)&&c.spent/Math.max(1,day)*st.dim>c.budget*1.08).sort((a,b)=>b.spent/b.budget-a.spent/a.budget).slice(0,2).forEach(c=>{const p=c.spent/Math.max(1,day)*st.dim;
    att.push(`<button class="att" data-a="catdetail" data-c="${esc(c.name)}"><span class="att-i warn">→</span><span><b>${esc(c.name)} is heading for ${money(p,false)}</b><span>Budget ${money(c.budget,false)}. Keep it to ${money((c.budget-c.spent)/Math.max(1,st.daysLeft),false)} a day to stay on track.</span></span><span class="go">See →</span></button>`)});
  if(att.length)h+=stSec("Needs your attention",`<div class="attl">${att.slice(0,3).join("")}</div>`);
  // 3 — what's changed (patterns), or for a past month what made it different
  // (the "What's changed" list lives on the Insights tab only)
  if(!cur&&past.length){const diffs=cs.map(c=>{const typ=median(past.map(ym=>catSpent(ym,c.name)));return {c,typ,d:c.spent-typ}}).filter(x=>Math.abs(x.d)>=15);
    const up=diffs.filter(x=>x.d>0).sort((a,b)=>b.d-a.d).slice(0,3),down=diffs.filter(x=>x.d<0).sort((a,b)=>a.d-b.d).slice(0,1);
    if(up.length||down.length)h+=stSec("What made it different",`<p class="st-note">Each category against your typical month (the ${past.length} months before).</p><div class="ideas">${up.concat(down).map(x=>`<button class="idea" data-a="catdetail" data-c="${esc(x.c.name)}"><i class="dot" style="background:${x.c.color}"></i><span><b>${esc(x.c.name)}</b><span>${money(x.c.spent,false)} vs a typical ${money(x.typ,false)}</span></span><span class="amt num ${x.d>0?"over":"good"}">${x.d>0?"+":"−"}${money(Math.abs(x.d),false)}</span></button>`).join("")}</div>`)}
  // 4 — where it's going
  const top=cs.filter(c=>c.spent>0||c.budget>0).sort((a,b)=>b.spent-a.spent).slice(0,6);
  h+=stSec("Categories",top.length?`<div class="cll">${top.map(c=>catLine(c,st)).join("")}</div>`:`<p class="st-note">Nothing spent yet.</p>`,stLink(`All ${cs.length} categories`,'data-a="go" data-t="budget"'));
  // 5 — the rest of the picture
  const net=st.income-st.spent-st.saved;const rate=st.income>0?(st.income-st.spent)/st.income*100:null;
  h+=stSec("The rest of the picture",`<div class="facts">
    <button class="fact" data-a="go" data-t="insights" data-i="trends"><span>Left after spending${st.saved?" & goals":""}</span><b class="num ${net<0?"over":""}">${money(net,false)}</b><small>${rate!=null?`${pct(rate)} of income kept`:""}</small></button>
    ${(()=>{const v=cur?proj:st.spent,d=v-usual;return `<button class="fact" data-a="go" data-t="insights" data-i="compare" title="${cur?"Flexible spending at today's pace, plus fixed bills at their budget":""}"><span>${cur?"On pace for":"Spent"}</span><b class="num">${money(v,false)}</b><small>${usual?`<span class="${d>0?"over":"good"}">${money(Math.abs(d),false)} ${d>0?"more":"less"}</span> than your usual ${money(usual,false)}`:""}${cur&&PJ.pending>=1?` · incl. ${money(PJ.pending,false)} bills still to come`:""}</small></button>`})()}</div>`+streakHTML());
  // 6 — latest
  h+=stSec("Latest",recentHTML([S.month]),stLink("All activity",'data-a="go" data-t="activity"'));
  return h;
}
function storyPeriod(seg){
  const ms=ovMonths();const partial=ms.length>1&&ms[ms.length-1]===curYm();const mf=partial?ms.slice(0,-1):ms;   // averages use full months only
  const A=sumMonths(mf);const pv=S.ovr==="all"?null:S.ovr==="ytd"?mf.map(x=>shiftMonth(x,-12)):mf.map(x=>shiftMonth(x,-mf.length));const P=pv?sumMonths(pv):null;const pHas=P&&pv.some(hasData);
  const n=Math.max(1,mf.filter(hasData).length);const label=`${mName(mf[0])} – ${mName(mf[mf.length-1])}${partial?` · full months`:""}`;
  const bms=mf.filter(ym=>stats(ym).budget>0);const within=bms.filter(ym=>stats(ym).spent<=stats(ym).budget).length;
  const rate=A.income>0?(A.income-A.spent)/A.income*100:null;const vs=S.ovr==="ytd"?"the same months last year":"the period before";
  const d=pHas&&P.spent?(A.spent-P.spent)/P.spent*100:null;
  let h=`<header class="st-hero"><div class="st-top"><span class="eyebrow">${label}</span>${seg}</div>
   <h1 class="st-big">${money(A.spent/n,false)} a month</h1>${d!=null?`<span class="pill2 ${d>3?"bad":d<-3?"ok":""}">${d>=0?"+":""}${Math.round(d)}% vs ${vs}</span>`:""}
   <p class="lede">You spent <b>${money(A.spent,false)}</b> over ${n} month${n>1?"s":""}${A.income?` and earned ${money(A.income,false)}, keeping ${rate!=null?pct(rate):"—"} of it`:""}.${bms.length?` You stayed on budget in ${within} of ${bms.length} budgeted month${bms.length>1?"s":""}.`:""}</p></header>`;
  // biggest changes = where to look for cuts
  if(pHas){const ch=Object.keys(Object.assign({},A.cats,P.cats)).map(k=>({k,d:(A.cats[k]||0)-(P.cats[k]||0),a:A.cats[k]||0,p:P.cats[k]||0})).filter(x=>Math.abs(x.d)>=20);
    const up=ch.filter(x=>x.d>0).sort((a,b)=>b.d-a.d).slice(0,3),down=ch.filter(x=>x.d<0).sort((a,b)=>a.d-b.d).slice(0,2);
    const line=x=>{const c=catBy(x.k);return `<button class="idea" data-a="catdetail" data-c="${esc(x.k)}"><i class="dot" style="background:${c?c.color:"var(--c9)"}"></i><span><b>${esc(x.k)}</b><span>${money(x.p/n,false)} → ${money(x.a/n,false)} a month</span></span><span class="amt num ${x.d>0?"over":"good"}">${x.d>0?"+":"−"}${money(Math.abs(x.d),false)}</span></button>`};
    if(up.length||down.length)h+=stSec("What changed",`<p class="st-note">Compared with ${vs}. The ones that grew are the first place to look for savings.</p><div class="ideas">${up.map(line).join("")}${down.map(line).join("")}</div>`)}
  const sm=ms.map(stats);
  h+=stSec("Month by month",`<div class="st-chart">${barChart({pick:ms,labels:tickLabel(ms),tips:ms.map(x=>mName(x)),h:210,aria:"Spending and income by month",series:[{k:"sp",name:"Spent",color:"var(--fg)",vals:sm.map(x=>x.spent)},{k:"in",name:"Income",color:"var(--income)",vals:sm.map(x=>x.income)}],extra:i=>{const b=sm[i].budget;return b>0?`<div class="r"><span>Budget</span><span class="num">${money(b,false)}</span></div>`:""}})}</div><div class="mkey"><span><i style="background:var(--fg)"></i>Spent</span><span><i style="background:var(--income)"></i>Income</span><span>Click a month to open it</span></div>`);
  const top=Object.entries(A.cats).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,6);
  h+=stSec("Where it went",`<div class="cll">${top.map(([k,v])=>{const c=catBy(k);const share=A.spent?v/A.spent*100:0;return `<button class="cl" data-a="catdetail" data-c="${esc(k)}"><span class="cl-n"><i class="dot" style="background:${c?c.color:"var(--c9)"}"></i>${esc(k)}</span><span class="cl-v num">${money(v/n,false)}<span class="sub">/mo</span></span><div class="pbar share"><i style="width:${share}%;background:${c?c.color:"var(--c9)"}"></i></div><span class="cl-s">${pct(share)} of spending · ${money(v,false)} total</span></button>`}).join("")}</div>`,stLink("Trends",'data-a="go" data-t="insights" data-i="trends"'));
  if(bms.length)h+=stSec("Months on budget",`<div class="mstrip">${ms.map(ym=>{const s=stats(ym);const k=s.budget<=0?"nb":s.spent<=s.budget?"ok":"bad";return `<button class="mcell ${k}" data-a="gomonth" data-ovr="m" data-m="${ym}" title="${mName(ym)}"><span>${mName(ym,true)}${ms[0].slice(0,4)!==ms[ms.length-1].slice(0,4)?` ’${ym.slice(2,4)}`:""}</span><b class="num">${kfmt(s.spent)}</b></button>`}).join("")}</div><div class="mkey"><span><i class="ok"></i>within budget</span><span><i class="bad"></i>over</span><span><i class="nb"></i>no budget</span></div>`);
  return h;
}
/* ---------- dashboard building blocks ---------- */
function kspark(vals,color,fmt){const v=vals.map(x=>x==null?0:x);if(v.length<2||!v.some(x=>x))return "";const W=100,H=30,mx=Math.max(...v),mn=Math.min(0,...v),sp=(mx-mn)||1;
  const y=x=>(H-2-(x-mn)/sp*(H-6)).toFixed(1),pts=v.map((x,i)=>`${(i/(v.length-1)*W).toFixed(1)},${y(x)}`);
  return `<svg class="kspark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${H} ${pts.join(" ")} ${W},${H}" style="fill:${color}" opacity=".12"/><polyline points="${pts.join(" ")}" fill="none" style="stroke:${color}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`}
function ring(p,cls){const r=30,c=2*Math.PI*r,v=Math.max(0,Math.min(1,p));const col=p>1?"var(--danger)":p>=.9?"var(--warn)":"var(--hero-accent)";
  return `<svg class="ring ${cls||""}" width="78" height="78" viewBox="0 0 78 78" aria-hidden="true"><circle cx="39" cy="39" r="${r}" fill="none" style="stroke:var(--hero-track)" stroke-width="8"/><circle cx="39" cy="39" r="${r}" fill="none" style="stroke:${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c*v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 39 39)"/><text x="39" y="44" text-anchor="middle" style="fill:var(--hero-fg);font:600 15px var(--f-body)">${Math.round(p*100)}%</text></svg>`}
function kpi(o){if(o.go)return `<button class="kpi clicky ${o.cls||""}" ${o.go}>`+kpiIn(o)+`</button>`;return `<div class="kpi ${o.cls||""}">`+kpiIn(o)+`</div>`}
function kpiIn(o){return `<span class="l">${o.l}</span><div class="kv"><span class="v ${o.vcls||""}">${o.v}</span>${o.side||""}</div>${o.s?`<span class="s">${o.s}</span>`:""}${o.spark||""}`}
function donutHTML(parts,center,sub){const tot=parts.reduce((s,p)=>s+p.v,0);if(tot<=0)return `<div class="sub">Nothing spent yet.</div>`;let acc=0;
  const stops=parts.map(p=>{const a0=acc;acc+=p.v/tot*100;return `${p.color} ${a0.toFixed(2)}% ${acc.toFixed(2)}%`}).join(",");
  return `<div class="dn"><div class="dnc" style="background:conic-gradient(${stops})"><div><b>${center}</b><span>${sub}</span></div></div><div class="dnl">${parts.map(p=>`<button ${p.name==="Everything else"?'data-a="go" data-t="budget"':`data-a="catdetail" data-c="${esc(p.name)}"`}><span><i class="dot" style="background:${p.color}"></i>${esc(p.name)}</span><span class="num">${money(p.v,false)} <span class="sub">${Math.round(p.v/tot*100)}%</span></span></button>`).join("")}</div></div>`}
function topParts(map,n){const e=Object.entries(map).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);const top=e.slice(0,n).map(([k,v])=>({name:k,v,color:catBy(k)?.color||"var(--c9)"}));const rest=e.slice(n).reduce((s,[,v])=>s+v,0);if(rest>0)top.push({name:"Everything else",v:rest,color:"var(--chart-muted)"});return top}
function panel(cls,title,link,body){return `<section class="panel ${cls}"><div class="ph"><h4>${title}</h4>${link||""}</div>${body}</section>`}
function recentHTML(ms){const set=new Set(ms);const list=txns.filter(t=>set.has(t.date.slice(0,7))).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id).slice(0,7);
  if(!list.length)return `<div class="sub">No transactions yet.</div>`;
  return `<div class="rec">${list.map(t=>{const c=catBy(t.cat);return `<button class="recr" data-a="row" data-id="${t.id}"><i class="dot" style="background:${c?c.color:"var(--warn)"}"></i><span class="rd"><b>${esc(shown(t))}</b><span>${dName(t.date)} · ${esc(t.cat||"needs a category")}</span></span>${amtHTML(t)}</button>`}).join("")}</div>`}

function streakHTML(){const start=shiftMonth(S.month,stats(S.month).isCurrent?-1:0);let n=0,ym=start;while(n<120){const s=stats(ym);if(!(s.budget>0)||s.spent>s.budget)break;n++;ym=shiftMonth(ym,-1)}
  return n>=2?`<div class="streak"><b>${n} months in a row</b> on budget, up to ${mName(start)}.</div>`:""}
function ovMonth(){
  const st=stats(S.month);const left=st.budget-st.spent;const net=st.income-st.spent-st.saved;
  const rate=st.income>0?(st.income-st.spent)/st.income*100:null;
  const perDay=st.isCurrent&&st.daysLeft>0?Math.max(0,left)/st.daysLeft:st.spent/st.dim;
  const six=monthsBack(S.month,6);const s6=six.map(stats);
  const pm=stats(shiftMonth(S.month,-1));
  let h=`<div class="dgrid"><div class="krow">`;
  h+=kpi({go:'data-a="go" data-t="budget"',cls:"main kpi-wide",l:st.isCurrent?"Spent this month":"Spent in "+mName(S.month,true),v:money(st.spent),side:st.budget>0?ring(st.spent/st.budget):"",
    s:`${st.budget>0?`${money(st.budget,false)} budget · ${left>=0?money(left,false)+" left":'<span class="over">'+money(-left,false)+" over</span>"}`:"No budget set"}${st.isCurrent?` · ${st.daysLeft} days to go · ${money(perDay,false)}/day left`:""}`,
    spark:st.isCurrent?`<span class="pace">${esc(paceText())}</span>`:""});
  h+=kpi({go:'data-a="go" data-t="activity" data-s="income"',l:"Income",v:money(st.income,false),s:st.isCurrent?"so far this month":delta(st.income,pm.income,true,"vs month before"),spark:kspark(s6.map(x=>x.income),"var(--income)")});
  h+=kpi({go:'data-a="go" data-t="insights" data-i="trends"',l:"Net cash flow",v:money(net,false),vcls:net<0?"over":"",s:`after ${money(st.saved,false)} to goals`,spark:kspark(s6.map(x=>x.income-x.spent-x.saved),"var(--c5)")});
  h+=kpi({go:'data-a="go" data-t="insights" data-i="save"',l:"Savings rate",v:rate==null?"—":pct(rate),s:"share of income not spent",spark:kspark(s6.map(x=>x.income>0?(x.income-x.spent)/x.income*100:0),"var(--c6)")})+`</div>`;
  if(st.need)h+=`<button class="inbox s12" data-a="needs"><span>${st.need} transaction${st.need>1?"s":""} need${st.need>1?"":"s"} a category</span><span class="go">Sort them →</span></button>`;
  h+=`<div class="s8">${chartCard("pace")}</div>`;
  // budget health
  const day=+TODAY.slice(8);const cs=Object.values(st.cats).filter(c=>c.budget>0||c.spent>0);
  const over=cs.filter(c=>c.budget>0&&c.spent>c.budget),ok=cs.filter(c=>c.budget>0&&c.spent<=c.budget);
  const risk=st.isCurrent?cs.filter(c=>c.budget>0&&c.spent<=c.budget&&c.count>=3&&!isFixedCat(c.name)&&c.spent/Math.max(1,day)*st.dim>c.budget*1.08):[];
  const map={};Object.values(st.cats).forEach(c=>map[c.name]=c.spent);
  h+=panel("s4","Budget health",`<button class="link" data-a="ins-save">Where to save →</button>`,
    donutHTML(topParts(map,4),money(st.spent,false),"spent")+
    `<div class="hstat"><button class="hs" data-a="go" data-t="budget"><b class="good">${ok.length}</b> on track</button><button class="hs" data-a="go" data-t="budget"><b class="over">${over.length}</b> over</button>${risk.length?`<span><b style="color:var(--warn)">${risk.length}</b> at risk</span>`:""}</div>`+streakHTML()+
    (over.concat(risk).slice(0,4).map(c=>`<button class="hrow" data-a="catdetail" data-c="${esc(c.name)}"><span>${esc(c.name)}</span><span class="num ${c.spent>c.budget?"over":""}">${money(c.spent,false)} / ${money(c.budget,false)}</span>${bar(c.spent,c.budget)}</button>`).join("")));
  const top=Object.values(st.cats).filter(c=>c.spent>0).sort((a,b)=>b.spent-a.spent).slice(0,6);
  h+=panel("s7 flush","Top categories",`<button class="link" data-a="tab" data-t="budget">All categories →</button>`,top.length?`<div class="clist">${top.map(catRowHTML).join("")}</div>`:`<div class="sub" style="padding:0 16px 16px">Nothing spent yet.</div>`);
  h+=panel("s5","Recent",`<button class="link" data-a="tab" data-t="activity">All activity →</button>`,recentHTML([S.month]));
  return h+`</div>`;
}
function ovPeriod(){
  const ms=ovMonths();const A=sumMonths(ms);const pv=ovPrev(ms);const P=pv?sumMonths(pv):null;const pHas=P&&pv.some(hasData);
  const active=ms.filter(hasData);const n=Math.max(1,active.length);
  const bms=ms.filter(ym=>stats(ym).budget>0);const budget=bms.reduce((s,ym)=>s+stats(ym).budget,0);const spentB=bms.reduce((s,ym)=>s+stats(ym).spent,0);const left=budget-spentB;
  const net=A.income-A.spent-A.saved;const rate=A.income>0?(A.income-A.spent)/A.income*100:null;
  const label=`${mShort(ms[0])} – ${mShort(ms[ms.length-1])}`;const vs=S.ovr==="ytd"?"vs same time last year":"vs the period before";
  const sm=ms.map(stats);
  let h=`<div class="dgrid"><div class="krow">`;
  h+=kpi({go:'data-a="go" data-t="insights" data-i="trends"',cls:"main kpi-wide",l:"Spent · "+esc(label),v:money(A.spent,false),side:budget>0?ring(spentB/budget):"",
    s:`${budget>0?`${money(budget,false)} budgeted${bms.length<ms.length?` (${bms.length} of ${ms.length} months)`:""} · ${left>=0?money(left,false)+" under":'<span class="over">'+money(-left,false)+" over</span>"}`:"No budgets set for these months"}`,
    spark:pHas?`<span class="pace">${delta(A.spent,P.spent,false,vs)} · ${money(A.spent/n,false)} a month on average</span>`:`<span class="pace">${money(A.spent/n,false)} a month on average</span>`});
  h+=kpi({go:'data-a="go" data-t="activity" data-s="income"',l:"Income",v:money(A.income,false),s:pHas?delta(A.income,P.income,true,"vs before"):`${money(A.income/n,false)}/mo`,spark:kspark(sm.map(x=>x.income),"var(--income)")});
  h+=kpi({go:'data-a="go" data-t="insights" data-i="trends"',l:"Net cash flow",v:money(net,false),vcls:net<0?"over":"",s:`after ${money(A.saved,false)} to goals`,spark:kspark(sm.map(x=>x.income-x.spent-x.saved),"var(--c5)")});
  h+=kpi({go:'data-a="go" data-t="insights" data-i="save"',l:"Savings rate",v:rate==null?"—":pct(rate),s:"share of income not spent",spark:kspark(sm.map(x=>x.income>0?(x.income-x.spent)/x.income*100:0),"var(--c6)")})+`</div>`;
  const chart=barChart({pick:ms,labels:tickLabel(ms),tips:ms.map(x=>mName(x)),h:230,aria:"Spending and income by month",series:[{k:"sp",name:"Spent",color:"var(--fg)",vals:sm.map(x=>x.spent)},{k:"in",name:"Income",color:"var(--income)",vals:sm.map(x=>x.income)}],
    extra:i=>{const b=sm[i].budget;return b>0?`<div class="r"><span>Budget</span><span class="num">${money(b,false)}</span></div>`:""}});
  h+=panel("s8","Month by month",`<span class="legend" style="margin:0"><span><b style="background:var(--fg)"></b>Spent</span><span><b style="background:var(--income)"></b>Income</span></span>`,chart);
  h+=panel("s4","Where it went","",donutHTML(topParts(A.cats,5),money(A.spent,false),"spent"));
  const top=Object.entries(A.cats).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,7);
  h+=panel("s7 flush","Categories",`<span class="note sub">total · per month</span>`,top.length?`<div class="clist">`+top.map(([name,v])=>{const c=catBy(name);const share=A.spent>0?v/A.spent*100:0;
    return `<button class="crow" data-a="catdetail" data-c="${esc(name)}"><div class="top"><span class="name"><i class="dot" style="background:${c?c.color:"var(--c9)"}"></i>${esc(name)}</span><span class="num">${money(v,false)} <span class="sub">· ${money(v/n,false)}/mo</span></span></div><div class="meter"><i style="width:${share}%;background:${c?c.color:"var(--c9)"}"></i></div><span class="sub">${pct(share)} of spending${P&&P.cats[name]?` · ${delta(v,P.cats[name],false,"vs before")}`:""}</span></button>`}).join("")+`</div>`:`<div class="sub" style="padding:0 16px 16px">No spending in this period.</div>`);
  const within=bms.filter(ym=>stats(ym).spent<=stats(ym).budget).length;
  h+=panel("s5","Months on budget",`<span class="note sub">${bms.length?`${within} of ${bms.length}`:"no budgets set"}</span>`,`<div class="mstrip">${ms.map(ym=>{const s=stats(ym);const st=s.budget<=0?"nb":s.spent<=s.budget?"ok":"bad";return `<button class="mcell ${st}" data-a="gomonth" data-ovr="m" data-m="${ym}" title="${mName(ym)}"><span>${mName(ym,true)}${ms.length>12||ms[0].slice(0,4)!==ms[ms.length-1].slice(0,4)?` ’${ym.slice(2,4)}`:""}</span><b class="num">${kfmt(s.spent)}</b></button>`}).join("")}</div><div class="mkey"><span><i class="ok"></i>within budget</span><span><i class="bad"></i>over</span><span><i class="nb"></i>no budget</span></div>`);
  return h+`</div>`;
}
function catRowHTML(c){
  const left=c.budget-c.spent;
  return `<button class="crow" data-a="catdetail" data-c="${esc(c.name)}"><div class="top"><span class="name"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}</span><span class="num">${money(c.spent)} <span class="sub">/ ${money(c.budget,false)}</span></span></div>${bar(c.spent,c.budget)}
   <span class="sub">${c.count} purchase${c.count===1?"":"s"} · ${c.budget<=0?"no budget":left>=0?money(left)+" left":'<span class="over">'+money(-left)+" over</span>"}</span></button>`;
}
function goalMini(g){const p=goalPlan(g);const pc=g.target>0?Math.min(100,p.bal/g.target*100):0;
  return `<button class="gmini" data-a="goal" data-g="${esc(g.name)}"><span><b style="font-weight:500">${esc(g.name)}</b></span><span class="num">${money(p.bal,false)}${g.target?` <span class="sub">/ ${money(g.target,false)}</span>`:""}</span><div class="meter"><i style="width:${pc}%"></i></div></button>`}

/* ================= activity ================= */
/* two filter rows that work together: WHEN (a month, stepped with ‹ ›, or all time) × WHAT (type), plus a "needs a category" toggle */
function renderActivity(){
  const A=S.act;const need=txns.filter(t=>!t.cat&&(A.when!=="month"||t.date.startsWith(S.month))).length;
  const when=`<button class="chip mnav" data-a="actmonth" data-d="-1" aria-label="Previous month">‹</button><button class="chip" aria-pressed="${A.when==="month"}" data-a="actwhen" data-w="month">${mShort(S.month)}</button><button class="chip mnav" data-a="actmonth" data-d="1" aria-label="Next month">›</button><button class="chip" aria-pressed="${A.when==="all"}" data-a="actwhen" data-w="all">All time</button>`;
  const kinds=[["all","Everything"],["expense","Expenses"],["income","Income"],["transfer","Transfers"]];
  const what=kinds.map(([k,l])=>`<button class="chip" aria-pressed="${A.kind===k}" data-a="actkind" data-k="${k}">${l}</button>`).join("")+`<span class="chipsep" aria-hidden="true"></span><button class="chip" aria-pressed="${A.uncat}" data-a="actuncat">Needs a category <span class="cnt">${need}</span></button>`;
  return `<div class="filters"><div class="scope" role="group" aria-label="When">${when}</div><div class="scope" role="group" aria-label="Type">${what}</div>
   <div class="row2"><label class="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="Search description, store, amount" value="${esc(A.q)}" aria-label="Search"></label>
    <button class="btn ${S.selecting?"on":""}" data-a="select-toggle">${S.selecting?"Done":"Select"}</button><button class="btn" data-a="add" aria-label="Add a transaction">Add</button></div>
   <div class="row2"><select class="sel" id="fcat" aria-label="Category filter"><option value="">All categories</option>${GROUPS.map(g=>{const cs=cats.filter(c=>c.group===g.g);return cs.length?`<optgroup label="${esc(g.g)}">${cs.map(c=>`<option ${A.cat===c.name?"selected":""}>${esc(c.name)}</option>`).join("")}</optgroup>`:""}).join("")}</select>
    <select class="sel" id="fsort" aria-label="Sort">${[["date_desc","Newest first"],["date_asc","Oldest first"],["amt_desc","Amount: high to low"],["amt_asc","Amount: low to high"]].map(([v,l])=>`<option value="${v}" ${A.sort===v?"selected":""}>${l}</option>`).join("")}</select></div></div>
   <div id="actlist"></div>`;
}
function actRows(){
  const A=S.act;const q=A.q.toLowerCase();
  const list=txns.filter(t=>{
    if(A.when==="month"&&!t.date.startsWith(S.month))return false;
    if(A.uncat&&t.cat)return false;
    if(A.kind!=="all"){
      if(t.cat){if(kindOfTx(t)!==A.kind)return false}
      else if(!A.uncat||A.kind==="transfer"||(A.kind==="income")!==isIn(t))return false;   /* uncategorized: guess money in vs out */
    }
    if(A.cat&&t.cat!==A.cat)return false;
    if(q&&![t.desc,t.bank,t.cat,t.notes,t.account,Math.abs(t.amount).toFixed(2)].join(" ").toLowerCase().includes(q))return false;
    return true});
  const s=A.sort;
  list.sort((a,b)=>s==="date_desc"?(b.date.localeCompare(a.date)||b.id-a.id):s==="date_asc"?(a.date.localeCompare(b.date)||a.id-b.id):s==="amt_desc"?Math.abs(b.amount)-Math.abs(a.amount):Math.abs(a.amount)-Math.abs(b.amount));
  return list;
}
/* a soft coloured tile with the category's first letter */
const EMOJI=[[/grocer|supermarket|food/i,"🛒"],[/eat|restaurant|dining|take.?out|coffee|caf/i,"🍜"],[/transport|transit|bus|gas|fuel|car|uber|parking/i,"🚌"],[/rent|housing|mortgage|home/i,"🏠"],[/utilit|hydro|electric|water|heat/i,"💡"],[/phone|internet|mobile|wifi/i,"📱"],[/shop|cloth|amazon/i,"🛍️"],[/entertain|movie|fun|game|concert/i,"🎬"],[/subscri|stream|netflix|spotify|apple/i,"🔁"],[/health|medic|pharm|dental|gym|fitness/i,"🩺"],[/gift|donat|charit/i,"🎁"],[/travel|trip|flight|hotel|vacation/i,"✈️"],[/tuition|school|book|course|student/i,"🎓"],[/amex|visa|credit|debt|loan|payment/i,"💳"],[/insur/i,"🛡️"],[/pet|vet/i,"🐾"],[/beauty|hair|personal|care/i,"💈"],[/kid|child|baby/i,"🧸"],[/save|saving|fund|emergency/i,"🏦"],[/pay|salary|income|wage|bursary/i,"💵"],[/misc|other/i,"🧾"]];
const emojiFor=n=>{for(const [r,e] of EMOJI)if(r.test(n))return e;return ""};
const tile=(name,color)=>{const e=emojiFor(String(name||""));return `<i class="tile${e?" emo":""}" style="--cc:${color}" aria-hidden="true">${e||esc((String(name||"?").match(/[\p{L}\p{N}]/u)||["?"])[0].toUpperCase())}</i>`};
function txRowHTML(t,quick){
  const c=catBy(t.cat);const picked=S.sel.has(t.id);
  const pill=c?`<i class="dot" style="background:${c.color}"></i><span>${esc(c.name)}</span>`:t.cat?`<i class="dot" style="background:var(--c9)"></i><span>${esc(t.cat)}?</span>`:"<span>Pick category</span>";
  const hint=quick&&!t.cat&&!S.selecting?transferHint(t):"";
  return `<div class="tx ${picked?"picked":""}" data-a="row" data-id="${t.id}" tabindex="0">
    <div>${S.selecting&&quick?`<span class="check" aria-hidden="true">✓</span>`:tile(c?c.name:t.cat||"?",c?c.color:t.cat?"var(--c9)":"var(--warn)")}</div>
    <div class="main"><span class="desc">${esc(shown(t))}</span><span class="meta">${dName(t.date)} · ${esc(t.account||"no account")}${t.bank&&t.bank!==t.desc&&!genericBank(t.bank)?` · ${esc(t.bank)}`:""}${t.notes&&t.notes!=="Money in"?` · ${esc(t.notes)}`:""}</span></div>
    <div class="right">${amtHTML(t)}<button class="pill ${t.cat?"":"need"}" data-a="pick" data-id="${t.id}">${pill}</button></div>
    ${hint?`<div class="hintline">${esc(hint)}</div>`:!t.cat&&t.notes==="Money in"&&quick?`<div class="moneyin">Money in: income, a refund, or a transfer from your own account?</div>`:""}
    ${quick&&!t.cat&&!S.selecting?`<div class="quick">${quickFor(t).map(qc=>`<button class="qchip" data-a="quick" data-id="${t.id}" data-c="${esc(qc)}"><i class="dot" style="background:${catBy(qc).color}"></i>${esc(qc)}</button>`).join("")}</div>`:""}
  </div>`;
}
const LIMIT=300;let actShown=LIMIT;
function drawActList(){
  const box=$("#actlist");if(!box)return;const all=actRows();const A=S.act;
  if(!all.length){box.innerHTML=`<div class="list"><div class="empty">${A.q||A.cat?"Nothing matches that search.":A.uncat?"Everything here has a category.":`No ${A.kind==="all"?"transactions":{expense:"expenses",income:"income",transfer:"transfers"}[A.kind]} ${A.when==="month"?"in "+mName(S.month):"yet"}.`}</div></div>`;return}
  const list=all.slice(0,actShown);
  const sumK=(arr,k)=>arr.filter(t=>kindOfTx(t)===k).reduce((s,t)=>s+t.amount,0);
  const inc=sumK(all,"income"),out=sumK(all,"expense");
  const lbl=[A.when==="month"?mName(S.month):"All time",A.kind!=="all"?{expense:"Expenses",income:"Income",transfer:"Transfers"}[A.kind]:"",A.uncat?"Needs a category":"",A.cat].filter(Boolean).join(" · ");
  let h=`<div class="actsum"><b>${esc(lbl)}</b><span><b class="num">${all.length}</b> transaction${all.length===1?"":"s"}</span>${inc?`<span>In <b class="num incv">+${money(inc)}</b></span>`:""}${out?`<span>Spent <b class="num">${money(out)}</b></span>`:""}${A.cat&&catBy(A.cat)?`<button class="st-link" style="font-size:.82rem;padding:0" data-a="catdetail" data-c="${esc(A.cat)}">${esc(A.cat)} trends →</button>`:""}${A.cat||A.q||A.uncat||A.kind!=="all"?`<button class="st-link" style="font-size:.82rem;padding:0;color:var(--muted)" data-a="actclear">Clear filters</button>`:""}</div>`;
  if(A.sort.startsWith("date")){
    const gk=A.when==="month"?(t=>t.date):(t=>t.date.slice(0,7));const groups=[];list.forEach(t=>{const k=gk(t);const g=groups[groups.length-1];if(g&&g.k===k)g.items.push(t);else groups.push({k,items:[t]})});
    groups.forEach(g=>{const o=sumK(g.items,"expense"),i=sumK(g.items,"income");const tot=A.kind==="income"?(i?"+"+money(i):""):o?"−"+money(o):i?"+"+money(i):"";
      h+=`<div class="mdiv"><span>${A.when==="month"?dName(g.k):mName(g.k)}</span><span class="num">${tot}</span></div><div class="list">${g.items.map(t=>txRowHTML(t,true)).join("")}</div>`});
  } else h+=`<div class="list" style="margin-top:8px">${list.map(t=>txRowHTML(t,true)).join("")}</div>`;
  if(all.length>actShown)h+=`<button class="btn wide" style="margin-top:12px" data-a="more">Show more (${all.length-actShown} left)</button>`;
  box.innerHTML=h;
}
function renderBulk(){
  document.querySelectorAll(".bulkbar:not(.savebar)").forEach(n=>n.remove());
  if(!(S.tab==="activity"&&S.selecting))return;
  const n=S.sel.size;const el=document.createElement("div");el.className="bulkbar";
  el.innerHTML=`<b>${n} selected</b><button data-a="selall">Select all</button><button class="solid" data-a="bulkcat" ${n?"":"disabled"}>Set category</button><button data-a="bulkdel" ${n?"":"disabled"}>Delete</button>`;
  document.body.appendChild(el);
}

/* ================= budget (categories + plan) ================= */
const bval=(ym,c)=>{const d=S.bdraft[ym];return d&&c in d?d[c]:budgetFor(ym,c)};
const bdirty=ym=>{const d=S.bdraft[ym];return !!d&&Object.keys(d).some(c=>d[c]!==budgetFor(ym,c))};
const inWindow=()=>true;
function budgetSeg(){return `<div class="seg" role="tablist">${[["budget",`${mName(S.month)} budget`],["cats","Categories & rules"]].map(([k,l])=>`<button role="tab" aria-selected="${S.bview===k}" data-a="bview" data-v="${k}">${l}</button>`).join("")}</div>`}
function renderBudget(){
  if(S.bview==="cats")return budgetSeg()+renderCategories();
  const st=stats(S.month);const ok=inWindow(S.month);const ed=S.bedit&&ok;
  const total=expCats().reduce((s,c)=>s+bval(S.month,c.name),0);const left=total-st.spent;
  let h=budgetSeg()+`<div class="h4"><h3>${mName(S.month)}</h3>${ok?`<button class="btn ${ed?"on":""}" data-a="bedit">${ed?"Done editing":"Edit budgets"}</button>`:""}</div>`;
  h+=`<div class="card trio"><div><span class="l">Budget</span><span class="v num" id="btotal">${money(total,false)}</span></div><div><span class="l">Spent</span><span class="v num">${money(st.spent,false)}</span></div><div><span class="l">${left>=0?"Left":"Over"}</span><span class="v num ${left<0?"over":""}">${money(Math.abs(left),false)}</span></div></div>`;
  if(!ok)h+=`<div class="notebox">${mName(S.month)} is outside your 12-month budget planner${WINDOW.length?` (${mShort(WINDOW[0])} – ${mShort(WINDOW[WINDOW.length-1])})`:""}, so it uses your default budgets. To plan it, move "Budget year starts" on the Setup tab.</div>`;
  if(ed)h+=`<div class="row2"><button class="btn on" data-a="estimate">Estimate from previous months</button><button class="btn" data-a="copy-budget">Copy ${mName(shiftMonth(S.month,-1),true)}</button><button class="btn" data-a="default-budget" ${bdirty(S.month)?'disabled title="Save first"':""}>Make these my defaults</button></div>${S.bnote&&S.bnote.m===S.month?`<div class="notebox">${S.bnote.t}</div>`:""}`;
  h+=debtBudgetCard();
  h+=`<div class="gridcards">`;
  expGroups().forEach(gr=>{const g=gr.g;const cs=Object.values(st.cats).filter(c=>c.group===g&&(c.spent||!catBy(c.name)?.archived||S.month<catBy(c.name).archived));if(!cs.length)return;
    const gs=cs.reduce((s,c)=>s+c.spent,0),gb=cs.reduce((s,c)=>s+bval(S.month,c.name),0);
    h+=`<div class="col"><div class="h4"><h3>${esc(g)}</h3><span class="note num">${money(gs,false)} of ${money(gb,false)}</span></div><div class="card ${ed?"blist":"clist"}">`;
    if(!ed){const sorted=cs.slice().sort((a,b)=>{const pa=a.budget>0?a.spent/a.budget:(a.spent>0?9:0),pb=b.budget>0?b.spent/b.budget:(b.spent>0?9:0);return pb-pa});h+=sorted.map(catRowHTML).join("")}
    else cs.forEach(c=>{const b=bval(S.month,c.name);const changed=b!==c.budget;const over=b>0&&c.spent>b;
      h+=`<div class="brow"><span class="bname"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}${changed?' <span class="tag was">was '+money(c.budget,false)+'</span>':""}</span>
        <label class="binput ${changed?"changed":""}"><span class="num" aria-hidden="true">$</span><input class="num" id="b-${esc(c.name)}" inputmode="decimal" data-a="budget" data-c="${esc(c.name)}" value="${Math.round(b)}" aria-label="${esc(c.name)} budget"></label>
        <span class="bnums">${money(c.spent)} spent · ${over?`<span class="over">${money(c.spent-b)} over</span>`:`${money(Math.max(0,b-c.spent))} left`}</span>${bar(c.spent,b)}</div>`});
    h+=`</div></div>`;
  });
  h+=`</div>`;
  h+=sideHTML();
  return h;
}
/* ================= first time: a short tour, then pick your categories step by step ================= */
const CATALOG=[
 ["Housing","Where you live.",[["Rent / housing",1,1],["Home insurance",0,1],["Repairs & upkeep",0,0]]],
 ["Bills","Paid separately from rent, about the same each month.",[["Utilities",1,1],["Phone & internet",1,1],["Insurance",0,1],["Car payment",0,1],["Childcare",0,1]]],
 ["Essentials","Other things you need every month.",[["Groceries",1,0],["Transportation",1,0],["Health",1,0]]],
 ["Non-essentials","Nice to have. Where most savings come from.",[["Eating out",1,0],["Coffee",0,0],["Shopping",1,0],["Entertainment",1,0],["Subscriptions",1,1],["Personal care",0,0],["Travel",0,0],["Hobbies",0,0],["Alcohol & going out",0,0]]],
 ["Other","Everything else.",[["Gifts",1,0],["Pets",0,0],["Kids",0,0],["Donations",0,0],["Household",0,0],["Miscellaneous",1,0]]]];
const SCHOOL=[["Tuition",1,1,1],["Books & supplies",1,0,0],["School fees",0,1,0]];   /* name, picked, fixed, on the side */
const SIDE_IDEAS=[["Work expenses (paid back)","Things your job pays you back for"],["Money lent to others","So you remember who owes you"],["Shared bills I'm paid back for","Your share counts, the rest doesn't"]];
let SU=null;
function setupState(){
  const picks={};const have=new Set(cats.filter(c=>live(c)&&G(c.group).k==="expense"||G(c.group).k==="side").map(c=>c.name.toLowerCase()));
  const fresh=!txns.length;
  CATALOG.forEach(([g,,list])=>list.forEach(([n,on,fx])=>{const nm=n==="Rent / housing"&&have.has("rent")?"Rent":n;picks[nm]={name:nm,group:g,on:fresh?(have.has(nm.toLowerCase())||!!on):have.has(nm.toLowerCase()),fixed:!!fx,side:false,def:defaults[nm]||0}}));
  // keep anything the person already has that isn't in the list
  cats.filter(c=>live(c)&&(G(c.group).k==="expense"||G(c.group).k==="side")).forEach(c=>{if(!picks[c.name]&&!SCHOOL.some(x=>x[0]===c.name))picks[c.name]={name:c.name,group:c.realGroup||c.group,on:true,fixed:!!c.fixed,side:G(c.group).k==="side",def:defaults[c.name]||0}});
  if(picks.Rent)picks.Rent.group="Housing";
  const school={};SCHOOL.forEach(([n,on,fx,side])=>{const had=have.has(n.toLowerCase());school[n]={name:n,group:"School",on:had||!!on,fixed:!!fx,side:!!side,def:defaults[n]||0}});
  const schoolOn=SCHOOL.some(([n])=>have.has(n.toLowerCase()));
  SIDE_IDEAS.forEach(([n])=>{if(!picks[n])picks[n]={name:n,group:"Other",on:false,fixed:false,side:true,def:0,idea:true}});
  return {step:0,picks,school,schoolOn,income:cats.filter(c=>c.group==="Income").map(c=>c.name),extra:""};
}
const TOUR=[
 ["Your budget, private","Everything you type is locked on your phone before it's saved. Nobody else can read it, not even the person who runs the app.","🔒"],
 ["Put it on your home screen","",  "📲", ()=>installHTML()],
 ["Overview","The dark card shows what's left to spend this month and about how much a day. Below it: what needs your attention and each category.","🏠"],
 ["Activity, Budget and Goals","Activity is every transaction. Budget is your plan for the month. Goals is what you're saving for. Debt (in the menu) tracks what you owe.","📊"],
 ["Transactions come in by themselves","Connect your Gmail bank alerts and purchases show up within minutes. You can also add one by hand or import a statement.","✉️"]];
/* installing: show the steps for this device (and a one-tap button where the browser offers one) */
let INSTALL_EVT=null;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();INSTALL_EVT=e});
function deviceKind(){const ua=navigator.userAgent||"";const touchMac=/Macintosh/.test(ua)&&navigator.maxTouchPoints>1;
  if(/iPhone|iPad|iPod/.test(ua)||touchMac)return /CriOS|FxiOS|EdgiOS/.test(ua)?"ios-other":"ios";
  if(/Android/.test(ua))return "android";
  if(/Macintosh/.test(ua)&&/Safari/.test(ua)&&!/Chrome|Chromium|Edg|Firefox/.test(ua))return "mac-safari";
  if(/Firefox/.test(ua))return "firefox";return "desktop-chrome"}
const installed=()=>{try{return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true}catch{return false}};
const INSTALL_STEPS={
 ios:"<b>iPhone or iPad (Safari):</b> tap the Share button <span aria-hidden=\"true\">(the square with an arrow)</span>, scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b>.",
 "ios-other":"<b>iPhone or iPad:</b> open this page in <b>Safari</b> first (other browsers on iPhone can't install it), then tap Share → <b>Add to Home Screen</b>.",
 android:"<b>Android (Chrome):</b> tap <b>⋮</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.",
 "mac-safari":"<b>Mac (Safari):</b> in the menu bar choose <b>File → Add to Dock</b>.",
 "desktop-chrome":"<b>Computer (Chrome or Edge):</b> click the install icon at the right end of the address bar <span aria-hidden=\"true\">(a little screen with an arrow)</span>, or open the ⋮ / … menu and choose <b>Install</b> (Chrome: Cast, save and share → Install page as app).",
 firefox:"<b>Firefox:</b> it can't install apps. Open this page in Chrome, Edge or Safari to install it, or just bookmark it."};
function installHTML(){
  if(installed())return `<p>You're already using the installed app. 🎉</p><p class="sub">On another device? Open the same address there and Help → Install shows how.</p>`;
  const k=deviceKind();const others=Object.keys(INSTALL_STEPS).filter(x=>x!==k&&x!=="ios-other"&&x!=="firefox");
  return `<p>It opens full screen like a normal app, and Face ID unlock works best this way.</p>
   ${INSTALL_EVT?`<button class="btn primary" data-a="installnow">Install now</button>`:""}
   <p class="instmain">${INSTALL_STEPS[k]}</p>
   <details class="instmore"><summary>On a different device</summary>${others.map(x=>`<p>${INSTALL_STEPS[x]}</p>`).join("")}</details>`}
function openTour(thenSetup){SU=SU||{};SU.tour=0;SU.thenSetup=thenSetup;drawTour()}
function drawTour(){
  const i=SU.tour,[t,b,e,fn]=TOUR[i],last=i===TOUR.length-1;
  $("#layer").innerHTML=`<div class="onb" role="dialog" aria-modal="true" aria-label="Welcome tour"><div class="onbin">
   <div class="onbtop"><span class="dots">${TOUR.map((_,k)=>`<i class="${k===i?"on":""}"></i>`).join("")}</span><button class="link" data-a="tourskip">${SU.thenSetup?"Skip tour":"Close"}</button></div>
   <div class="onbhero"><span class="onbemo" aria-hidden="true">${e}</span><h2>${esc(t)}</h2>${fn?`<div class="onbtext">${fn()}</div>`:`<p>${esc(b)}</p>`}</div>
   <div class="onbbtns">${i?`<button class="btn" data-a="tourback">Back</button>`:"<span></span>"}<button class="btn primary" data-a="tournext">${last?(SU.thenSetup?"Set up my budget":"Done"):"Next"}</button></div></div></div>`;
}
function openSetup(){SU=setupState();openTour(true)}
const SETUP_STEPS=["cats","school","side","fixed","money","finish"];
function suList(){return Object.values(SU.picks).filter(p=>p.on).concat(SU.schoolOn?Object.values(SU.school).filter(p=>p.on):[])}
function drawSetup(){
  const st=SETUP_STEPS[SU.step];let body="",title="",sub="";
  const chk=(p,key,where)=>`<label class="pick ${p.on?"on":""}"><input type="checkbox" data-a="supick" data-w="${where}" data-n="${esc(p.name)}" ${p.on?"checked":""}><span>${esc(p.name)}</span></label>`;
  if(st==="cats"){title="Pick your categories";sub="Tick what you spend on. You can rename, add or remove any of these later.";
    body=CATALOG.map(([g,note])=>{const ps=Object.values(SU.picks).filter(p=>p.group===g&&!p.idea);return `<section class="sugrp"><h3>${esc(g)}</h3><p class="sub">${esc(note)}</p><div class="picks">${ps.map(p=>chk(p,"on","picks")).join("")}</div></section>`}).join("")
      +(()=>{const own=Object.values(SU.picks).filter(p=>!CATALOG.some(([g])=>g===p.group)&&!p.idea);return own.length?`<section class="sugrp"><h3>Yours</h3><div class="picks">${own.map(p=>chk(p,"on","picks")).join("")}</div></section>`:""})()
      +`<form class="suadd" data-a="suadd"><input class="in" id="su-new" placeholder="Add your own, e.g. Gym" autocomplete="off"><select class="in" id="su-newg">${CATALOG.map(([g])=>`<option>${g}</option>`).join("")}</select><button class="btn" type="submit">Add</button></form>`}
  if(st==="school"){title="Are you in school?";sub="Off unless you need it. Turn it on to track tuition and school costs.";
    body=`<label class="bigtoggle"><input type="checkbox" data-a="suschool" ${SU.schoolOn?"checked":""}><span><b>I'm a student</b><small>Adds a School group</small></span></label>`+(SU.schoolOn?`<div class="picks">${Object.values(SU.school).map(p=>chk(p,"on","school")).join("")}</div><p class="sub">Tuition is kept <b>on the side</b> by default: it's tracked, but not counted in your monthly spending, since it's usually paid from loans or savings. You can change that on the next step.</p>`:"")}
  if(st==="side"){title="Track it, but don't count it";sub="Some money you want to see, but not inside your monthly budget. Those are kept on the side: they get their own summary and stay out of your spending totals.";
    const list=suList().filter(p=>!p.idea);
    body=`<div class="rows">${list.map(p=>`<label class="trow"><span>${esc(p.name)}</span><input type="checkbox" class="sw" data-a="suflag" data-f="side" data-n="${esc(p.name)}" ${p.side?"checked":""} aria-label="Keep ${esc(p.name)} on the side"></label>`).join("")}</div>
      <h3 class="suh">Ideas</h3><div class="rows">${SIDE_IDEAS.map(([n,why])=>{const p=SU.picks[n];return `<label class="trow"><span>${esc(n)}<small>${esc(why)}</small></span><input type="checkbox" class="sw" data-a="supick" data-w="picks" data-n="${esc(n)}" ${p.on?"checked":""} aria-label="Track ${esc(n)}"></label>`}).join("")}</div>`}
  if(st==="fixed"){title="Which are fixed bills?";sub="The usual ones are already switched on, so just check them. A fixed bill costs about the same every month, like rent, insurance or a loan payment. The app counts those in full when it guesses where your month will land, and never tells you to cut them. Everything else is spread across the month.";
    body=`<div class="rows">${suList().filter(p=>!p.side).map(p=>`<label class="trow"><span>${esc(p.name)}</span><input type="checkbox" class="sw" data-a="suflag" data-f="fixed" data-n="${esc(p.name)}" ${p.fixed?"checked":""} aria-label="${esc(p.name)} is a fixed bill"></label>`).join("")}</div>`}
  if(st==="money"){title="Your monthly budget";sub="Roughly how much for each, per month. Leave any blank and fill it in later from Budget → Edit budgets.";
    const list=suList().filter(p=>!p.side);const tot=list.reduce((s,p)=>s+(+p.def||0),0);
    body=`<div class="field"><label for="su-inc">Usual monthly income (optional)</label><input class="in num" id="su-inc" inputmode="decimal" value="${SU.inc||""}" placeholder="e.g. 2000" data-a="suinc"></div>
      <div class="rows">${list.map(p=>`<label class="trow"><span>${esc(p.name)}${p.fixed?"<small>fixed bill</small>":""}</span><span class="suamt"><span>$</span><input class="num" inputmode="decimal" data-a="sudef" data-n="${esc(p.name)}" value="${p.def||""}" placeholder="0" aria-label="${esc(p.name)} budget"></span></label>`).join("")}</div>
      <p class="sutot" id="su-tot">${sutot(tot)}</p>`}
  if(st==="finish"){title="Almost done";sub="Two optional extras. You can do both later from the menu and Settings.";
    body=`<div class="rows"><button class="trow linkrow" data-a="sudone" data-then="debt"><span>💳 Add your debts<small>Credit cards, student loans, car loans. See what's due and when you'll be debt-free.</small></span><span>›</span></button>
      <button class="trow linkrow" data-a="sudone" data-then="alerts"><span>✉️ Connect bank alerts from Gmail<small>Purchases show up by themselves. Best done on a computer, about 5 minutes.</small></span><span>›</span></button></div>`}
  const n=SETUP_STEPS.length,last=st==="finish";
  $("#layer").innerHTML=`<div class="onb" role="dialog" aria-modal="true" aria-label="Set up your budget"><div class="onbin wide">
   <div class="onbtop"><span class="sustep">Step ${SU.step+1} of ${n}</span><button class="link" data-a="suskip">Skip setup</button></div>
   <div class="meter suprog"><i style="width:${(SU.step+1)/n*100}%"></i></div>
   <h2>${esc(title)}</h2><p class="sub">${sub}</p><div class="subody">${body}</div>
   <div class="onbbtns">${SU.step?`<button class="btn" data-a="suback">Back</button>`:"<span></span>"}<button class="btn primary" data-a="${last?"sudone":"sunext"}">${last?"Start using the app":"Next"}</button></div></div></div>`;
}
function sutot(tot){const inc=+SU.inc||0;return `Total ${money(tot,false)} a month${inc?` · ${tot<=inc?`${money(inc-tot,false)} left over from your income`:`<span class="over">${money(tot-inc,false)} more than your income</span>`}`:""}`}
function suFind(n){return SU.picks[n]||SU.school[n]}
function finishSetup(then){
  const list=suList().map(p=>({name:p.name,group:p.group,def:+p.def||0,side:!!p.side,fixed:!!p.fixed}));
  closeLayer();SETUP_DONE=true;
  clearUndo();enqueue("applySetup",[{cats:list,income:SU.income.length?SU.income:["Paycheque","Other income"]}],()=>{scheduleSync(100);toast("Your budget is set up")});
  if(then==="debt"){S.tab="debt";refresh()}
  else if(then==="alerts"){S.tab="settings";refresh();setTimeout(()=>openAlertSetup(),400)}
  SU=null;
}
function billsCandidates(){if(GROUPS.some(g=>g.g==="Bills"))return [];return cats.filter(c=>G(c.group).k==="expense"&&/utilit|hydro|electric|phone|internet|insurance|bills?\b/i.test(c.name)&&!/home insurance/i.test(c.name))}
/* "The app was updated": shown once per update, on each device */
function seenVersion(v){try{if(v)localStorage.setItem("budget.seenVersion",v);return localStorage.getItem("budget.seenVersion")||""}catch{return LATEST}}
function newsHTML(list){return list.map(n=>`<section class="newsitem"><h3>${esc(n.title)}</h3><ul>${n.items.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></section>`).join("")}
function showWhatsNew(all){
  const seen=all?"":seenVersion();
  if(!all&&seen===LATEST)return;
  let list=all?WHATS_NEW:WHATS_NEW.filter(n=>n.v>seen);if(!all&&!seen)list=WHATS_NEW.slice(0,1);
  if(!list.length)return;
  if(!all&&$("#layer").innerHTML.trim()){setTimeout(()=>showWhatsNew(),1500);return}
  seenVersion(LATEST);draft=null;
  $("#layer").innerHTML=sheetHTML(all?"What's new":"The app was updated",`<div class="news">${newsHTML(list.slice(0,all?20:4))}</div><div class="btnrow"><button class="btn primary" type="button" data-a="close">Got it</button></div>`,"newsform");
}
function sideHTML(){
  return cats.filter(c=>G(c.group).k==="side").map(c=>{
    const tx=txns.filter(t=>t.cat===c.name).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);if(!tx.length)return "";
    const school=/tuition|school|course/i.test(c.name);
    const yr=d=>{const y=+d.slice(0,4),m=+d.slice(5,7);if(!school)return String(y);const s=m>=9?y:y-1;return `${s}–${String(s+1).slice(2)}`};
    const by={};tx.forEach(t=>{const k=yr(t.date);by[k]=(by[k]||0)+t.amount});
    const total=tx.reduce((s,t)=>s+t.amount,0);const cur=yr(TODAY);
    return `<div class="h4"><h3>${esc(c.name)}</h3><span class="note">tracked on the side · not counted in spending</span></div>
     <div class="card trio"><div><span class="l">All time</span><span class="v num">${money(total,false)}</span></div><div><span class="l">${school?"School year "+cur:"This year"}</span><span class="v num">${money(by[cur]||0,false)}</span></div><div><span class="l">Payments</span><span class="v num">${tx.length}</span></div></div>
     ${Object.keys(by).length>1?`<div class="card tablewrap"><table class="mt"><tr><th>${school?"School year (Sep–Aug)":"Year"}</th><th>Paid</th></tr>${Object.keys(by).sort().reverse().map(k=>`<tr><td>${k}</td><td class="num">${money(by[k])}</td></tr>`).join("")}</table></div>`:""}
     <div class="list">${tx.slice(0,50).map(t=>txRowHTML(t,false)).join("")}</div>`}).join("");
}

/* ---------- debts: what you owe, what's due, when it's paid off ----------
   A debt's payments are transactions in its linked budget category (e.g. "Amex payment"),
   so they're already in the budget once; nothing here adds them a second time. */
function debtShare(d){return Math.max(1,DEBTS.filter(x=>x.cat&&x.cat===d.cat).length)}
function debtInfo(d){
  const cm=curYm(),r=d.rate/1200;
  const since=d.asOf?Math.max(0,monthDiff(d.asOf.slice(0,7),cm)):0;
  const paid=d.cat?txns.filter(t=>t.cat===d.cat&&t.date>d.asOf).reduce((s,t)=>s+t.amount,0)/debtShare(d):0;
  const bal=Math.max(0,d.balance*Math.pow(1+r,since)-paid);
  const planned=d.cat?budgetFor(cm,d.cat)/debtShare(d):0;
  const pay=Math.max(d.min,planned);
  const paidNow=d.cat?Math.max(0,catSpent(cm,d.cat)/debtShare(d)):0;
  let months=null;
  if(bal<=0.005)months=0;
  else if(pay>0){if(r>0){months=pay<=bal*r?Infinity:Math.ceil(-Math.log(1-r*bal/pay)/Math.log(1+r))}else months=Math.ceil(bal/pay)}
  const interest=months!=null&&isFinite(months)?Math.max(0,pay*months-bal):null;
  const [y,m]=cm.split("-").map(Number);const dim=new Date(y,m,0).getDate();
  const dueDay=d.due?Math.min(d.due,dim):0;
  return {bal,pay,paidNow,months,interest,paidOff:bal<=0.005,est:since>0||paid!==0,dueDay,monthly:bal*r,
    payoff:months!=null&&isFinite(months)?shiftMonth(cm,Math.max(0,months-1)):null,left:Math.max(0,Math.min(pay,bal)-paidNow)};
}
function debtTotals(){
  const xs=DEBTS.map(d=>({d,i:debtInfo(d)}));
  const owe=xs.reduce((s,x)=>s+x.i.bal,0),due=xs.reduce((s,x)=>s+(x.i.paidOff?0:Math.min(x.i.pay,x.i.bal)),0),paid=xs.reduce((s,x)=>s+x.i.paidNow,0),interest=xs.reduce((s,x)=>s+x.i.monthly,0);
  const open=xs.filter(x=>!x.i.paidOff);
  const never=open.some(x=>x.i.months==null||!isFinite(x.i.months));
  const free=!open.length?curYm():never?null:open.map(x=>x.i.payoff).sort().pop();
  return {xs,owe,due,paid,interest,free,never};
}
function renderDebt(){
  const T=debtTotals();
  let h=`<div class="pagehead"><div><h2>Debt</h2><p class="sub">What you owe, what's due this month, and when you'll be done.</p></div><button class="btn primary" data-a="debtnew">+ Add a debt</button></div>`;
  if(!DEBTS.length)return h+`<div class="card empty">No debts added. Add a credit card, student loan, car loan or anything else you're paying down. Its payments go in a budget category, so the budget and this page always agree.</div>`;
  h+=`<section class="hero"><span class="lbl">You owe</span><span class="big">${money(T.owe)}</span><span class="sub">${T.free?(T.owe>0?`Debt-free by ${mName(T.free)} at your current payments`:"All paid off"):"Some payments don't cover the interest yet, so there's no end date"}</span></section>`;
  h+=`<div class="card trio"><div><span class="l">Due this month</span><span class="v num">${money(T.due,false)}</span></div><div><span class="l">Paid this month</span><span class="v num">${money(T.paid,false)}</span></div><div><span class="l">Interest a month</span><span class="v num ${T.interest>0?"over":""}">${money(T.interest,false)}</span></div></div>`;
  h+=`<div class="gridcards">${T.xs.map(({d,i})=>debtCard(d,i)).join("")}</div>`;
  h+=`<p class="sub dnote">Balances are estimated: the balance you entered, plus interest each month, minus what you've filed under the debt's category since. Edit a debt any time to put in the real balance from your statement. Payments are already part of your budget through their category, so they're never counted twice.</p>`;
  return h;
}
function debtCard(d,i){
  const pc=d.balance>0?Math.min(100,Math.max(0,(1-i.bal/d.balance)*100)):100;
  const ord=n=>n+(n%10===1&&n!==11?"st":n%10===2&&n!==12?"nd":n%10===3&&n!==13?"rd":"th");
  const dueLine=i.paidOff?`<span class="good">Paid off</span>`:i.pay<=0?`Add a minimum payment to plan it`:i.left<=0.005?`<span class="good">This month's ${money(Math.min(i.pay,i.bal))} is paid.</span>`:`${money(i.left)} left to pay this month${i.dueDay?` · due the ${ord(i.dueDay)}`:""}`;
  const endLine=i.paidOff?"":i.months==null?"":!isFinite(i.months)?`<span class="over">${money(i.pay,false)}/mo doesn't cover the ${money(i.monthly)} interest</span>`:`Paid off by ${mName(i.payoff)}${i.interest>0.5?` · about ${money(i.interest,false)} interest to go`:""}`;
  return `<div class="card goal debt"><button class="gt" data-a="debtedit" data-r="${esc(d.row)}"><b>${esc(d.name)}</b><span class="sub">${d.rate?d.rate+"% · ":""}Edit ›</span></button>
    <div class="gbal">${money(i.bal)}${i.est?`<small>estimated · was ${money(d.balance,false)}</small>`:""}</div>
    <div class="meter"><i style="width:${pc}%"></i></div>
    <span class="sub">${dueLine}</span>${endLine?`<span class="sub">${endLine}</span>`:""}
    <span class="sub">${i.pay>0?`${money(i.pay,false)}/mo${i.pay>d.min&&d.min>0?` (minimum ${money(d.min,false)})`:""} · `:""}${d.cat?`payments filed under <button class="link" data-a="catdetail" data-c="${esc(d.cat)}">${esc(d.cat)}</button>`:"not linked to a budget category"}</span></div>`;
}
function debtBudgetCard(){
  if(!DEBTS.length)return "";const T=debtTotals();
  return `<button class="card debtsum" data-a="tab" data-t="debt"><span><b>Debt</b><small>${money(T.owe,false)} owed${T.free&&T.owe>0?` · free by ${mShort(T.free)}`:""}</small></span><span class="num">${T.due>0&&T.paid>=T.due-0.005?"This month's payments are in":`${money(Math.max(0,T.due-T.paid),false)} still to pay this month`} ›</span></button>`;
}
function openDebtSheet(row){
  const d=DEBTS.find(x=>x.row===row)||{name:"",balance:"",asOf:TODAY,rate:"",min:"",due:"",cat:"+"};
  const opts=`<option value="+" ${d.cat==="+"?"selected":""}>Make a new category for it</option><option value="" ${d.cat===""?"selected":""}>Don't link it</option>`+expGroups().map(g=>{const cs=cats.filter(c=>c.group===g.g);return cs.length?`<optgroup label="${esc(g.g)}">${cs.map(c=>`<option ${c.name===d.cat?"selected":""}>${esc(c.name)}</option>`).join("")}</optgroup>`:""}).join("");
  draft=null;$("#layer").innerHTML=sheetHTML(row?"Edit debt":"Add a debt",`<input type="hidden" id="d-row" value="${esc(row||"")}">
   <div class="field"><label for="d-name">Name</label><input class="in" id="d-name" value="${esc(d.name)}" placeholder="e.g. Amex, Student loan" autocomplete="off" required></div>
   <div class="two"><div class="field"><label for="d-bal">Balance ($)</label><input class="in num" id="d-bal" inputmode="decimal" value="${d.balance===""?"":Math.round(debtInfo(d).bal*100)/100}" placeholder="2400"></div><div class="field"><label for="d-rate">Interest rate (% a year)</label><input class="in num" id="d-rate" inputmode="decimal" value="${d.rate||""}" placeholder="20.99"></div></div>
   <div class="two"><div class="field"><label for="d-min">Minimum payment ($/mo)</label><input class="in num" id="d-min" inputmode="decimal" value="${d.min||""}" placeholder="60"></div><div class="field"><label for="d-due">Due day of the month</label><input class="in num" id="d-due" inputmode="numeric" value="${d.due||""}" placeholder="15"></div></div>
   <div class="field"><label for="d-cat">Payments are filed under</label><select class="in" id="d-cat">${opts}</select><small class="sub">Already budgeting for it (like Amex in Debt Management)? Pick that category, so it's counted once.</small></div>
   <div class="actions">${row?`<button type="button" class="btn danger" data-a="debtdel" data-r="${esc(row)}">Delete</button>`:""}<div class="grow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">${row?"Save":"Add debt"}</button></div></div>`,"debtform");
  setTimeout(()=>$("#d-name")?.focus(),30);
}
function saveDebtForm(){
  const n=v=>Math.max(0,parseFloat(String(v).replace(/[$,%\s]/g,""))||0);
  const row=$("#d-row").value||null;
  const d={name:$("#d-name").value.trim(),balance:n($("#d-bal").value),asOf:TODAY,rate:n($("#d-rate").value),min:n($("#d-min").value),due:Math.round(n($("#d-due").value)),cat:$("#d-cat").value};
  if(!d.name){toast("Give the debt a name");$("#d-name").focus();return}
  if(d.due>31){toast("The due day is a day of the month, 1 to 31");return}
  if(d.cat==="+"){const nm=catBy(d.name)?d.name+" payment":d.name;if(catBy(nm)){toast(`${nm} already exists. Pick it from the list.`);return}}
  closeLayer();
  const old=DEBTS.find(x=>x.row===row);
  if(d.cat==="+"){const nm=catBy(d.name)?d.name+" payment":d.name;cats.push({name:nm,realGroup:"Debt",group:"Debt",color:"var(--c"+(cats.length%10+1)+")"});if(!GROUPS.find(g=>g.g==="Debt")){const k=GROUPS.findIndex(g=>g.k!=="expense");GROUPS.splice(k<0?GROUPS.length:k,0,{g:"Debt",k:"expense",color:GPAL[GROUPS.length%GPAL.length]})}if(!defaults[nm])defaults[nm]=d.min;
    if(old)Object.assign(old,{...d,cat:nm});else DEBTS.push({...d,cat:nm,row:"pending"})}
  else{if(d.cat&&!(defaults[d.cat]>0))defaults[d.cat]=d.min;if(old)Object.assign(old,d);else DEBTS.push({...d,row:"pending"})}
  clearUndo();refresh();toast(row?"Debt saved":`Added ${d.name}`);enqueue("saveDebt",[row,d],()=>scheduleSync(300));
}
function renderSaveBar(){
  document.querySelectorAll(".savebar").forEach(n=>n.remove());
  if(S.tab!=="budget"||!bdirty(S.month))return;
  const d=S.bdraft[S.month];const n=Object.keys(d).filter(c=>d[c]!==budgetFor(S.month,c)).length;
  const el=document.createElement("div");el.className="bulkbar savebar";
  el.innerHTML=`<b>${n} unsaved change${n>1?"s":""}</b><button data-a="bdiscard">Discard</button><button class="solid" data-a="bsave">Save budget</button>`;
  document.body.appendChild(el);
}
function estimate(){
  const prev=fullMonthsBefore(S.month,3).filter(ym=>stats(ym).spent>0);
  const d=S.bdraft[S.month]=S.bdraft[S.month]||{};
  expCats().forEach(c=>{const v=prev.length?prev.reduce((s,ym)=>s+catSpent(ym,c.name),0)/prev.length:(defaults[c.name]||0);d[c.name]=Math.max(0,Math.round(v/5)*5)});
  S.bnote={m:S.month,t:prev.length?`Filled in from the average of ${prev.map(m=>mName(m,true)).join(", ")}. Nothing is saved until you tap Save.`:"No spending history before this month yet, so these are your defaults. Nothing is saved until you tap Save."};
  refresh();
}
function saveBudgetNow(){
  const m=S.month,d=S.bdraft[m];if(!d)return;
  const changed={},prev={};Object.keys(d).forEach(c=>{if(d[c]!==budgetFor(m,c)){changed[c]=d[c];prev[c]=budgetFor(m,c)}});
  budgets[m]=Object.assign(budgets[m]||{},changed);delete S.bdraft[m];S.bnote=null;S.bedit=false;
  pushUndo({budget:{m,prev},msg:`budget for ${mName(m)}`});enqueue("saveBudgetApp",[m,changed]);refresh();toast(`Budget saved for ${mName(m)}`,true);
}

/* ================= insights ================= */
function rangeChips(){const R=[[3,"3M"],[6,"6M"],[12,"1Y"],[24,"2Y"],[48,"4Y"],["all","All"]];return `<div class="scope" role="group" aria-label="Time range">${R.map(([v,l])=>`<button class="chip" aria-pressed="${S.range===v}" data-a="range" data-r="${v}">${l}</button>`).join("")}</div>`}
function renderInsights(){
  const segs=[["trends","Trends"],["save","What's changed"],["compare","Compare"],["patterns","Patterns"]];
  let h=`<div class="seg" role="tablist">${segs.map(([k,l])=>`<button role="tab" aria-selected="${S.ins===k}" data-a="ins" data-v="${k}">${l}</button>`).join("")}</div>`;
  return h+({trends:insTrends,compare:insCompare,patterns:insPatterns,save:insChanges}[S.ins]||insTrends)();
}
function insTrends(){
  const ms=fullMonthsBefore(curYm(),12).filter(hasData);
  let h=rangeChips()+chartCard("cashflow")+chartCard("cattrend");
  const series=expCats().map(c=>{const vals=monthsBack(S.month,12).map(ym=>catSpent(ym,c.name));const act=vals.filter(v=>v>0);return {c,vals,avg:avg(act)}}).filter(x=>x.vals.some(v=>v>0));
  h+=`<div class="h4"><h3>Every category, last 12 months</h3><span class="note">avg counts months with spending</span></div><div class="card clist">`;
  series.sort((a,b)=>b.vals[11]-a.vals[11]).forEach(x=>{const last=x.vals[11],diff=x.avg>0?(last-x.avg)/x.avg:0;
    h+=`<button class="crow" data-a="catdetail" data-c="${esc(x.c.name)}"><div class="sparkrow"><div><span class="name"><i class="dot" style="background:${x.c.color}"></i>${esc(x.c.name)}</span><span class="sub">avg ${money(x.avg,false)}/mo${x.avg>.01?` · ${mName(S.month,true)} <span class="${diff>.05?"up":diff<-.05?"down":""}">${diff>=0?"+":""}${Math.round(diff*100)}%</span> vs avg`:""}</span></div>${spark(x.vals,x.c.color)}</div></button>`});
  if(!series.length)h+=`<div class="empty">Not enough history yet.</div>`;
  return h+`</div>`;
}
function spark(vals,color){const W=120,H=34,max=Math.max(1,...vals);const y=v=>(H-Math.max(0,v)/max*H*.85-2).toFixed(1);const pts=vals.map((v,i)=>`${(i/11*W).toFixed(1)},${y(v)}`);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="overflow:visible;flex:none"><polyline points="${pts.join(" ")}" fill="none" style="stroke:${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${W}" cy="${y(vals[11])}" r="3" style="fill:${color}"/></svg>`}

function sumMonths(ms,avgIt,cut){const r={spent:0,income:0,saved:0,cats:{},n:ms.length,has:ms.some(hasData)};
  if(cut){const set=new Set(ms);txns.forEach(t=>{const ym=t.date.slice(0,7);if(!set.has(ym)||!t.cat)return;if(cut[ym]&&+t.date.slice(8)>cut[ym])return;const k=kindOfTx(t);
      if(k==="expense"){r.spent+=t.amount;r.cats[t.cat]=(r.cats[t.cat]||0)+t.amount}else if(k==="income")r.income+=t.amount;else if(k==="savings")r.saved+=t.amount})}
  else ms.forEach(ym=>{const st=stats(ym);r.spent+=st.spent;r.income+=st.income;r.saved+=st.saved;Object.values(st.cats).forEach(c=>{r.cats[c.name]=(r.cats[c.name]||0)+c.spent})});
  if(avgIt&&ms.length){const k=ms.filter(hasData).length||1;r.spent/=k;r.income/=k;r.saved/=k;for(const c in r.cats)r.cats[c]/=k}
  return r}
const cmpYr=()=>{const own=+S.month.slice(0,4);return S.cmpYear&&S.cmpYear!==own?S.cmpYear:own-1};
function cmpYears(){const own=+S.month.slice(0,4),f=+firstYm().slice(0,4),out=[];for(let y=Math.max(own,+curYm().slice(0,4));y>=Math.min(f,own-1);y--)if(y!==own)out.push(y);return out}
function cmpSpec(){const m=S.month,Y=cmpYr(),inY=ym=>Y+ym.slice(4);
  switch(S.cmp){
    case "lastmonth":return {a:[m],b:[shiftMonth(m,-1)],al:mShort(m),bl:mShort(shiftMonth(m,-1))};
    case "avg3":return {a:[m],b:fullMonthsBefore(m,3),avgB:true,al:mShort(m),bl:"3-month average"};
    case "avg12":return {a:[m],b:fullMonthsBefore(m,12),avgB:true,al:mShort(m),bl:"12-month average"};
    case "ytd":{const y=+m.slice(0,4),mo=+m.slice(5,7);const a=Array.from({length:mo},(_,i)=>y+"-"+String(i+1).padStart(2,"0"));const b=a.map(inY);return {a,b,al:`Jan–${mName(m,true)} ${y}`,bl:`Jan–${mName(m,true)} ${Y}`,ah:String(y),bh:String(Y)}}
    case "pick":{const A=S.cmpA||m,B=S.cmpB||shiftMonth(A,-1);return {a:[A],b:[B],al:mShort(A),bl:mShort(B)}}
    default:return {a:[m],b:[inY(m)],al:mShort(m),bl:mShort(inY(m))};
  }}
function insCompare(){
  const modes=[["year","Same month, another year"],["lastmonth","Last month"],["avg3","3-month average"],["avg12","12-month average"],["ytd","Year to date"],["pick","Pick two months"]];
  const sp=cmpSpec();const lastA=sp.a[sp.a.length-1];const live=lastA===curYm()&&!sp.avgB&&sp.b[sp.b.length-1]<lastA;const day=+TODAY.slice(8);
  let cutB=null;if(live){cutB={};cutB[sp.b[sp.b.length-1]]=day}
  const A=sumMonths(sp.a),B=sumMonths(sp.b,sp.avgB,cutB);
  let h=`<div class="scope" role="group" aria-label="Compare with">${modes.map(([k,l])=>`<button class="chip" aria-pressed="${S.cmp===k||(k==="year"&&S.cmp==="lastyear")}" data-a="cmp" data-v="${k}">${l}</button>`).join("")}</div>`;
  if(S.cmp==="year"||S.cmp==="lastyear"||S.cmp==="ytd")h+=`<label class="ovsel" style="margin:0"><span>Compare with</span><select id="cmpyear" aria-label="Year to compare with">${cmpYears().map(y=>`<option ${y===cmpYr()?"selected":""}>${y}</option>`).join("")}</select></label>`;
  if(S.cmp==="pick")h+=`<div class="row2"><label class="ovsel" style="margin:0"><span>Month</span><input type="month" id="cmpa" value="${sp.a[0]}"></label><label class="ovsel" style="margin:0"><span>vs</span><input type="month" id="cmpb" value="${sp.b[0]}"></label></div>`;
  h+=`<p class="sub" style="margin:-6px 0 0">${esc(sp.al)} compared with ${esc(sp.bl)}${live?`, both up to day ${day} so it's a fair match`:lastA===curYm()?` (this month is still in progress)`:""}.${S.cmp==="pick"?"":" Change the month from ☰."}</p>`;
  if(!B.has)return h+`<div class="card empty">No transactions for ${esc(sp.bl)} yet. Once you import past statements, this fills in.</div>`;
  const kpi=(l,a,b,goodUp)=>{const d=a-b;const p=b?d/Math.abs(b)*100:null;const cls=Math.abs(d)<1?"":(d>0)===goodUp?"down":"up";
    return `<div class="card stat"><span class="l">${l}</span><span class="v">${money(a,false)}</span><span class="s">vs ${money(b,false)} · <span class="${cls}">${d>=0?"+":"−"}${money(Math.abs(d),false)}${p!=null&&isFinite(p)?` (${d>=0?"+":""}${Math.round(p)}%)`:""}</span></span></div>`};
  h+=`<div class="kpis">${kpi("Spent",A.spent,B.spent,false)}${kpi("Income",A.income,B.income,true)}${kpi("Saved to goals",A.saved,B.saved,true)}</div>`;
  const rows=expCats().map(c=>({c,a:A.cats[c.name]||0,b:B.cats[c.name]||0})).filter(r=>r.a||r.b).map(r=>({...r,d:r.a-r.b})).sort((x,y)=>Math.abs(y.d)-Math.abs(x.d));
  const mx=Math.max(1,...rows.map(r=>Math.abs(r.d)));
  h+=`<div class="h4"><h3>By category</h3><span class="note">biggest changes first</span></div><div class="card tablewrap"><table class="mt"><tr><th>Category</th><th>${esc(sp.ah||mName(sp.a[0],true)+" ’"+sp.a[0].slice(2,4))}</th><th>${esc(sp.avgB?"Avg":sp.bh||mName(sp.b[0],true)+" ’"+sp.b[0].slice(2,4))}</th><th>Change</th><th></th></tr>`+
    rows.map(r=>{const w=Math.abs(r.d)/mx*50;return `<tr class="click" data-a="catdetail" data-c="${esc(r.c.name)}"><td><i class="dot" style="background:${r.c.color};margin-right:6px"></i>${esc(r.c.name)}</td><td class="num">${money(r.a,false)}</td><td class="num">${money(r.b,false)}</td><td class="num ${r.d>0.5?"up":r.d<-0.5?"down":""}">${r.d>=0?"+":"−"}${money(Math.abs(r.d),false)}</td><td><span class="dbar"><i style="${r.d>=0?`left:50%;width:${w}%;background:var(--danger)`:`right:50%;width:${w}%;background:var(--accent)`}"></i></span></td></tr>`}).join("")+`</table></div>`;
  return h;
}
function placesIn(ms){const set=new Set(ms);const m={};txns.forEach(t=>{if(!set.has(t.date.slice(0,7))||kindOfTx(t)!=="expense"||t.amount<=0)return;const k=placeKey(t);if(!k||genericBank(k))return;const key=k.toLowerCase();const o=m[key]||(m[key]={name:k,total:0,n:0,cats:{}});o.total+=t.amount;o.n++;o.cats[t.cat]=(o.cats[t.cat]||0)+1});return Object.values(m).sort((a,b)=>b.total-a.total)}
function recurring(){const ms=monthsBack(curYm(),5);const set=new Set(ms);const m={};
  txns.forEach(t=>{if(!set.has(t.date.slice(0,7))||kindOfTx(t)!=="expense"||t.amount<=0)return;const k=placeKey(t);if(!k||genericBank(k))return;const key=k.toLowerCase();const o=m[key]||(m[key]={name:k,cat:t.cat,by:{}});o.by[t.date.slice(0,7)]=(o.by[t.date.slice(0,7)]||0)+t.amount});
  return Object.values(m).map(o=>{const vals=Object.values(o.by);const full=fullMonthsBefore(curYm(),4).filter(ym=>o.by[ym]).length;const mn=Math.min(...vals),mx=Math.max(...vals);return {...o,months:full,monthly:median(vals),steady:mx<=mn*1.6}}).filter(o=>o.months>=3&&o.steady).sort((a,b)=>b.monthly-a.monthly)}
function smallStats(){const cur=curYm();let n=0,tot=0;const per={};
  txns.forEach(t=>{if(kindOfTx(t)!=="expense"||t.amount<=0||t.amount>=SMALL)return;const ym=t.date.slice(0,7);per[ym]=(per[ym]||0)+t.amount;if(ym===cur){n++;tot+=t.amount}});
  const past=fullMonthsBefore(cur,6).map(ym=>per[ym]||0);return {n,tot,avg:avg(past)}}
function insPatterns(){
  let h=chartCard("pace")+rangeChips()+`<div class="gridcards">${chartCard("dow")}${chartCard("srate")}</div><div class="gridcards"><div class="col">`;
  const pl=placesIn(rangeMonths()).slice(0,10);
  h+=`<div class="h4"><h3>Where your money goes</h3><span class="note">top places, ${rangeMonths().length} months</span></div>`;
  h+=pl.length?`<div class="card tablewrap"><table class="mt"><tr><th>Place</th><th>Visits</th><th>Avg</th><th>Total</th></tr>${pl.map(p=>`<tr class="click" data-a="searchfor" data-q="${esc(p.name)}"><td>${esc(p.name)}</td><td class="num">${p.n}</td><td class="num">${money(p.total/p.n,false)}</td><td class="num">${money(p.total,false)}</td></tr>`).join("")}</table></div>`:`<div class="card empty">Not enough named purchases yet.</div>`;
  h+=`</div><div class="col">`;
  const rc=recurring();const rtot=rc.reduce((s,r)=>s+r.monthly,0);
  h+=`<div class="h4"><h3>Recurring charges</h3><span class="note num">${money(rtot,false)}/mo · ${money(rtot*12,false)}/yr</span></div>`;
  h+=rc.length?`<div class="card tablewrap"><table class="mt"><tr><th>Charge</th><th>Monthly</th><th>Yearly</th></tr>${rc.map(r=>`<tr class="click" data-a="searchfor" data-q="${esc(r.name)}"><td>${esc(r.name)} <span class="sub">${esc(r.cat||"")}</span></td><td class="num">${money(r.monthly)}</td><td class="num">${money(r.monthly*12,false)}</td></tr>`).join("")}</table></div>`:`<div class="card empty">No repeating charges found in the last few months.</div>`;
  h+=`</div></div>`;
  const sm=smallStats();
  h+=`<div class="h4"><h3>Small purchases</h3><span class="note">under ${money(SMALL,false)} each</span></div><div class="kpis"><div class="card stat"><span class="l">This month</span><span class="v">${money(sm.tot,false)}</span><span class="s">${sm.n} purchases</span></div><div class="card stat"><span class="l">Usual month</span><span class="v">${money(sm.avg,false)}</span><span class="s">last 6 months</span></div><div class="card stat"><span class="l">Per year</span><span class="v">${money(sm.avg*12,false)}</span><span class="s">at that rate</span></div></div>`;
  return h;
}
function saveOpps(){
  const ms=fullMonthsBefore(curYm(),6).filter(hasData);if(!ms.length)return {ms,list:[]};
  const day=+TODAY.slice(8),cs=stats(curYm());
  const list=expCats().map(c=>{const sp=ms.map(ym=>catSpent(ym,c.name)),bs=ms.map(ym=>budgetFor(ym,c.name));
    const overs=sp.map((s,i)=>bs[i]>0?Math.max(0,s-bs[i]):0);const overN=sp.filter((s,i)=>bs[i]>0&&s>bs[i]).length;
    const cur=cs.cats[c.name];const proj=cur?cur.spent/Math.max(1,day)*cs.dim:0;
    return {c,sp,overN,typical:median(sp),avgSp:avg(sp),b:budgetFor(curYm(),c.name),yearly:avg(overs)*12,proj,cur:cur?cur.spent:0,cnt:cur?cur.count:0}}).filter(x=>x.avgSp>0||x.cur>0);
  return {ms,list};
}
function insSave(){
  const {ms,list}=saveOpps();
  if(!ms.length)return `<div class="card empty">Once you have a full month of history, this shows where your budget keeps slipping.</div>`;
  let h=`<p class="sub" style="margin:0">Based on your last ${ms.length} full month${ms.length>1?"s":""} (${mShort(ms[0])} – ${mShort(ms[ms.length-1])}).</p>`;
  const opps=list.filter(x=>x.yearly>=12&&!isFixedCat(x.c.name)).sort((a,b)=>b.yearly-a.yearly);
  const tot=opps.reduce((s,x)=>s+x.yearly,0);
  h+=`<div class="h4"><h3>Where your budget keeps slipping</h3>${tot?`<span class="note num">~${money(tot,false)}/yr</span>`:""}</div>`;
  h+=opps.length?`<div class="card">${opps.slice(0,6).map(x=>`<button class="ins" style="border-left:0;border-right:0;border-bottom:0;background:none;text-align:left;width:100%;cursor:pointer" data-a="catdetail" data-c="${esc(x.c.name)}"><span class="t"><span><i class="dot" style="background:${x.c.color};margin-right:6px"></i>${esc(x.c.name)}</span><span class="num over">${money(x.yearly,false)}/yr</span></span><p>Over budget in ${x.overN} of ${ms.length} months. You usually spend ${money(x.typical,false)} against a ${money(x.b,false)} budget — holding to it frees about ${money(x.yearly/12,false)} a month.</p></button>`).join("")}</div>`:`<div class="card empty">You stayed within budget in every flexible category. Nice.</div>`;
  const day=+TODAY.slice(8);const now=list.filter(x=>x.b>0&&x.cur>0&&x.cnt>=3&&!isFixedCat(x.c.name)&&x.proj>x.b*1.08).sort((a,b)=>(b.proj-b.b)-(a.proj-a.b));
  if(now.length&&day<28)h+=`<div class="h4"><h3>This month, watch</h3><span class="note">projected from day ${day}</span></div><div class="card">${now.slice(0,5).map(x=>`<div class="ins"><span class="t"><span>${esc(x.c.name)}</span><span class="num">${money(x.cur,false)} <span class="sub">/ ${money(x.b,false)}</span></span></span><p>At this pace it lands near ${money(x.proj,false)}. To stay on budget: ${money(Math.max(0,(x.b-x.cur)/Math.max(1,stats(curYm()).daysLeft)),false)} a day from here.</p></div>`).join("")}</div>`;
  const flex=list.filter(x=>!isFixedCat(x.c.name)&&!/essential/i.test(x.c.group)).sort((a,b)=>b.avgSp-a.avgSp)[0];
  if(flex)h+=`<div class="card ins"><span class="t">Smallest step, real money</span><p>Trimming ${esc(flex.c.name)} by 10% (about ${money(flex.avgSp*.1,false)} a month) adds up to ${money(flex.avgSp*.1*12,false)} a year.</p></div>`;
  const m3=fullMonthsBefore(curYm(),3).filter(hasData);
  if(m3.length){const inc=avg(m3.map(ym=>stats(ym).income));
    if(inc>0){let needs=0,wants=0;m3.forEach(ym=>Object.values(stats(ym).cats).forEach(c=>{if(isNeedGroup(c.group))needs+=c.spent;else wants+=c.spent}));needs/=m3.length;wants/=m3.length;const save=Math.max(0,inc-needs-wants);
      const row=(l,v,t,col)=>`<div class="rulerow"><span>${l}</span><span class="track"><i style="width:${Math.min(100,v/inc*100)}%;background:${col}"></i><b style="left:${t}%"></b></span><span class="num" style="text-align:right">${pct(v/inc*100)}</span></div>`;
      h+=`<div class="h4"><h3>The 50/30/20 check</h3><span class="note">last ${m3.length} months · line = target</span></div><div class="card" style="padding:12px 16px">${row("Needs",needs,50,"var(--c1)")}${row("Wants",wants,30,"var(--c2)")}${row("Left over",save,20,"var(--c4)")}<p class="sub" style="margin:8px 0 0">A common rule of thumb: about half of income to needs (rent, groceries, bills, debt), 30% to wants, 20% saved. Your average income was ${money(inc,false)} a month.</p></div>`}}
  const rc=recurring(),sm=smallStats();
  h+=`<div class="kpis" style="grid-template-columns:1fr 1fr"><div class="card stat"><span class="l">Recurring charges</span><span class="v">${money(rc.reduce((s,r)=>s+r.monthly,0)*12,false)}</span><span class="s">a year · review in Patterns</span></div><div class="card stat"><span class="l">Purchases under $10</span><span class="v">${money(sm.avg*12,false)}</span><span class="s">a year at your usual rate</span></div></div>`;
  const tb=expCats().reduce((s,c)=>s+budgetFor(curYm(),c.name),0),typ=median(ms.map(ym=>stats(ym).spent));
  if(tb>0&&typ>tb*1.05)h+=`<div class="notebox">Your budgets add up to ${money(tb,false)}, but a typical month costs you ${money(typ,false)}. Either the budget is too tight or spending needs trimming. The list above shows where the gap comes from.</div>`;
  return h;
}

/* ================= goals ================= */
function renderGoals(){
  const tot=goals.reduce((s,g)=>s+goalBal(g),0),added=goals.reduce((s,g)=>s+goalAdded(g,curYm()),0),planned=goals.reduce((s,g)=>s+g.monthly,0);
  let h=`<section class="hero"><span class="lbl">Saved toward your goals</span><span class="big">${money(tot)}</span><span class="sub">${added>=0?"+":""}${money(added)} in ${mName(curYm(),true)}${planned?` · ${money(planned,false)}/mo planned`:""}</span></section>`;
  if(!goals.length)h+=`<div class="card empty">No goals yet. Start one for anything — a trip to Montreal, new gear, a cushion — and put a little in each month.</div>`;
  h+=`<div class="gridcards">${goals.map(goalCard).join("")}</div>`;
  h+=`<button class="btn wide" data-a="newgoal">+ New goal</button>`;
  return h;
}
function goalStatus(g,p){
  if(p.done)return `<span class="good">Goal reached</span>`;
  const bits=[];
  if(p.need)bits.push(`${money(p.need,false)}/mo gets you there by ${mShort(g.due)}`);
  if(p.when)bits.push(`At ${money(p.rate,false)}/mo${p.fromPlan?"":" (your recent pace)"} you'll reach it in ${mShort(p.when)}`);
  else if(g.target>0)bits.push("Set a monthly amount to see when you'll get there");
  return bits.join(" · ");
}
function goalCard(g){
  const p=goalPlan(g);const pc=g.target>0?Math.min(100,p.bal/g.target*100):0;const thisM=goalAdded(g,curYm());
  const quick=[...new Set([5,10,g.monthly].filter(v=>v>0))].sort((a,b)=>a-b);
  return `<div class="card goal"><button class="gt" data-a="goal" data-g="${esc(g.name)}"><b>${esc(g.name)}</b><span class="sub">${g.target>0?pct(pc):""} ›</span></button>
    <div class="gbal">${money(p.bal)}${g.target>0?`<small>of ${money(g.target,false)}</small>`:""}</div>
    ${g.target>0?`<div class="meter"><i style="width:${pc}%"></i></div>`:""}
    <span class="sub">${goalStatus(g,p)}</span>
    ${g.monthly>0&&!p.done?`<span class="sub">${thisM>=g.monthly?`<span class="good">This month's ${money(g.monthly,false)} is in.</span>`:`${money(Math.max(0,g.monthly-thisM))} to go this month.`}</span>`:""}
    <div class="gbtns">${quick.map(v=>`<button class="${v===g.monthly?"main":""}" data-a="gquick" data-g="${esc(g.name)}" data-v="${v}">+ ${money(v,v%1!==0)}</button>`).join("")}<button data-a="gmove" data-g="${esc(g.name)}" data-dir="in">Other amount</button></div></div>`;
}
function goalDetailHTML(name){
  const g=goalBy(name);if(!g)return `<div class="empty">That goal no longer exists.</div>`;
  const p=goalPlan(g);const pc=g.target>0?Math.min(100,p.bal/g.target*100):0;
  const tx=goalTx(g).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  let h=`<div class="card goal"><div class="gbal">${money(p.bal)}${g.target>0?`<small>of ${money(g.target,false)} · ${pct(pc)}</small>`:""}</div>${g.target>0?`<div class="meter"><i style="width:${pc}%"></i></div>`:""}<span class="sub">${goalStatus(g,p)}</span>
    <div class="gbtns"><button class="main" data-a="gmove" data-g="${esc(g.name)}" data-dir="in">Put money in</button><button data-a="gmove" data-g="${esc(g.name)}" data-dir="out">Take money out</button></div></div>`;
  if(tx.length){const first=tx[tx.length-1].date.slice(0,7);let n=monthDiff(first,curYm())+1;n=Math.max(2,Math.min(n,120));const ms=monthsBack(curYm(),n);
    let run=g.start;const byM={};tx.forEach(t=>{byM[t.date.slice(0,7)]=(byM[t.date.slice(0,7)]||0)+t.amount});const before=tx.filter(t=>t.date.slice(0,7)<ms[0]).reduce((s,t)=>s+t.amount,0);run+=before;
    const vals=ms.map(ym=>run+=byM[ym]||0);
    h+=`<div class="card chart"><div class="ch-head"><div><h4>Balance over time</h4></div></div>${lineChart({labels:tickLabel(ms),tips:ms.map(x=>mName(x)),area:true,h:200,aria:"Goal balance over time",series:[{k:"b",name:"Balance",color:"var(--accent)",vals,w:2.2}]})}</div>`}
  h+=`<div class="h4"><h3>Goal settings</h3></div><form class="card" data-a="goalform" data-g="${esc(g.name)}" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">${goalFields(g)}<div class="actions"><button type="button" class="btn danger" data-a="gdel" data-g="${esc(g.name)}">Delete goal</button><div class="grow"><button class="btn primary" type="submit">Save changes</button></div></div></form>`;
  h+=`<div class="h4"><h3>History</h3><span class="note">${tx.length} · tap one to edit</span></div>`;
  h+=tx.length?`<div class="list">${tx.slice(0,300).map(t=>txRowHTML(t,false)).join("")}</div>`:`<div class="empty">Nothing put in yet.</div>`;
  return h;
}
function goalFields(g){g=g||{name:"",target:"",monthly:"",due:"",start:""};
  return `<div class="field"><label for="g-name">Name</label><input class="in" id="g-name" value="${esc(g.name)}" placeholder="e.g. Trip to Montreal" required></div>
  <div class="two"><div class="field"><label for="g-target">Target ($)</label><input class="in num" id="g-target" inputmode="decimal" value="${g.target||""}" placeholder="600"></div><div class="field"><label for="g-monthly">Each month ($)</label><input class="in num" id="g-monthly" inputmode="decimal" value="${g.monthly||""}" placeholder="10"></div></div>
  <div class="two"><div class="field"><label for="g-due">Reach it by (optional)</label><input class="in" id="g-due" type="month" value="${esc(g.due||"")}"></div><div class="field"><label for="g-start">Already saved ($)</label><input class="in num" id="g-start" inputmode="decimal" value="${g.start||""}" placeholder="0"></div></div>`}
function readGoalFields(){const n=v=>Math.max(0,parseFloat(String(v).replace(/[$,\s]/g,""))||0);
  return {name:$("#g-name").value.trim(),target:n($("#g-target").value),monthly:n($("#g-monthly").value),due:$("#g-due").value||"",start:n($("#g-start").value)}}
function saveGoalFrom(orig){
  const g=readGoalFields();if(!g.name){toast("Give the goal a name");$("#g-name").focus();return false}
  if(g.name!==orig&&catBy(g.name)){toast(`${g.name} is already a category or goal`);return false}
  if(orig){const old=goalBy(orig);Object.assign(old,g);if(orig!==g.name){const c=catBy(orig);if(c)c.name=g.name;txns=txns.map(t=>t.cat===orig?{...t,cat:g.name}:t);if(S.ov&&S.ov.type==="goal")S.ov.arg=g.name}}
  else{goals.push(g);cats.push({name:g.name,group:"Savings goals",color:"var(--c"+(cats.length%10+1)+")"})}
  clearUndo();enqueue("saveGoal",[orig||null,g],()=>scheduleSync(300));refresh();toast(orig?"Goal saved":`Goal "${g.name}" created`);return true;
}
function goalMove(name,amount,dir,date,account){
  const g=goalBy(name);if(!g||!(amount>0))return;
  if(dir==="out"){const bal=goalBal(g);if(amount>bal+0.005){toast(bal>0?`Only ${money(bal)} is in ${g.name}`:`${g.name} is empty`);return}}
  const t={id:idN++,row:0,date:date||TODAY,cat:g.name,desc:dir==="out"?`Took from ${g.name}`:`Saved to ${g.name}`,amount:dir==="out"?-amount:amount,account:account||savingsAcct(),notes:"",source:"Manual",bank:""};
  commit([{before:null,after:t}],dir==="out"?`Took ${money(amount)} from ${g.name}`:`Put ${money(amount)} into ${g.name}`);
}
function openGoalMove(name,dir){
  const g=goalBy(name);if(!g)return;draft=null;
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><form class="sheet" data-a="gmoveform" data-g="${esc(name)}" data-dir="${dir}" role="dialog" aria-modal="true" aria-label="${dir==="out"?"Take money out":"Put money in"}">
   <div class="sheethead"><h2>${dir==="out"?"Take from":"Put into"} ${esc(name)}</h2><button type="button" class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
      <div class="amountbox"><span class="sign">${dir==="out"?"−":"+"}</span><input id="m-amt" inputmode="decimal" placeholder="0.00" value="${dir==="in"&&g.monthly?g.monthly.toFixed(2):""}" aria-label="Amount"></div>
   <div class="sugg">${[5,10,25,50,100].map(v=>`<button type="button" class="qchip" data-a="mset" data-v="${v}">${money(v,false)}</button>`).join("")}</div>
   <div class="two"><input class="in" id="m-date" type="date" value="${TODAY}" aria-label="Date"><select class="in" id="m-acct" aria-label="Account">${ACCOUNTS.map(a=>`<option ${a===savingsAcct()?"selected":""}>${esc(a)}</option>`).join("")}</select></div>
   <p class="sub" style="margin:0">${dir==="out"?"Taking money out lowers the goal's balance. Log what you spend it on as a normal purchase.":"This isn't counted as spending — it shows up as saved."}</p>
   <div class="actions"><div class="grow"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn primary" type="submit">${dir==="out"?"Take out":"Put in"}</button></div></div></form></div>`;
  setTimeout(()=>{const i=$("#m-amt");i&&i.focus()},60);
}
function openNewGoal(){
  draft=null;$("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><form class="sheet" data-a="newgoalform" role="dialog" aria-modal="true" aria-label="New goal">
  <div class="sheethead"><h2>New goal</h2><button type="button" class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>${goalFields(null)}
  <p class="sub" style="margin:0">Even $5–10 a month adds up. The app shows when you'll get there and nudges you each month.</p>
  <div class="actions"><div class="grow"><button type="button" class="btn" data-a="close">Cancel</button><button class="btn primary" type="submit">Create goal</button></div></div></form></div>`;
  setTimeout(()=>$("#g-name")?.focus(),60);
}

/* ================= full-screen overlays ================= */
/* full-screen pages stack: category → month's transactions → category … and ‹ goes back one step */
const OVS=[];
function openOv(type,arg){const box=$("#ov .ov");if(S.ov)OVS.push({...S.ov,y:box?box.scrollTop:0});S.ov={type,arg};$("#ov").innerHTML="";drawOv()}
function backOv(){if(!OVS.length){closeOv();return}const p=OVS.pop();S.ov={type:p.type,arg:p.arg};$("#ov").innerHTML="";drawOv();const box=$("#ov .ov");if(box)box.scrollTop=p.y||0}
function closeOv(){S.ov=null;OVS.length=0;$("#ov").innerHTML=""}
function drawOv(){
  const o=S.ov;if(!o)return;let title="",body="";
  if(o.type==="cat"){title=o.arg;body=catDetailHTML(o.arg)}
  if(o.type==="manage"){title="Categories & rules";body=manageHTML()}
  if(o.type==="import"){title="Import statement";body=importHTML()}
  if(o.type==="goal"){title=o.arg;body=goalDetailHTML(o.arg)}
  if(o.type==="unread"){title="Emails we couldn't read";body=unreadHTML()}
  if(o.type==="report"){const ym=o.arg;title=mName(ym)+" report";body=`<div class="crumbs"><button class="btn sm" data-a="rpmonth" data-m="${shiftMonth(ym,-1)}" aria-label="Previous month">‹ ${mShort(shiftMonth(ym,-1))}</button><span class="sp"></span>${ym<curYm()?`<button class="btn sm" data-a="rpmonth" data-m="${shiftMonth(ym,1)}" aria-label="Next month">${mShort(shiftMonth(ym,1))} ›</button>`:""}</div>${ym===curYm()?`<p class="hint">This month isn't over yet, so the numbers are so far.</p>`:""}${reportHTML(ym)}<div class="rdl"><button class="btn primary" data-a="rpdl" data-m="${ym}">Download report</button><button class="btn" data-a="rpcsv" data-m="${ym}">Download as spreadsheet (CSV)</button></div><p class="sub">Downloads are not encrypted: keep them somewhere private. Open the report and use Print to save it as a PDF.</p>`}
  if(o.type==="drill"){title=drillTitle(o.arg);body=drillHTML(o.arg)}
  if(o.type==="chart"){const c=CHARTS[o.arg];title=c.title;body=(["cashflow","cattrend","dow","srate"].includes(o.arg)?rangeChips():"")+`<div class="card chart">${c.sub?`<p class="sub" style="margin:0 0 10px">${c.sub()}</p>`:""}<div class="chbody" data-ch="${o.arg}" data-big="1">${c.render(true)}</div></div>`}
  const keep=$("#ov .ov")?.scrollTop||0;
  $("#ov").innerHTML=`<div class="ov" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="gut"><div class="wrap"><button class="iconbtn" data-a="closeov" aria-label="Back">${BACK}</button><h2>${esc(title)}</h2>${OVS.length?`<button class="iconbtn" data-a="closeall" aria-label="Close all" title="Close">${CLOSE}</button>`:`<span style="width:42px"></span>`}</div></header><div class="body gut"><div class="wrap">${body}</div></div></div>`;
  $("#ov .ov").scrollTop=keep;
  if(o.type==="import")bindImport();
}
function catDetailHTML(name){
  const c=catBy(name);if(!c)return `<div class="empty">That category no longer exists.</div>`;
  const ms=monthsBack(S.month,12);const vals=ms.map(ym=>catSpent(ym,name));const ly=ms.map(ym=>catSpent(shiftMonth(ym,-12),name));const act=vals.filter(v=>v);const av=avg(act);
  const all=txns.filter(t=>t.cat===name).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  const b=budgetFor(S.month,name);const isExp=G(c.group).k==="expense";
  let h=`<div class="crumbs"><span class="pill"><i class="dot" style="background:${c.color}"></i><span>${esc(c.group)}</span></span><span class="sp"></span><button class="btn sm" data-a="go" data-c="${esc(name)}" data-t="activity">See all ${all.length} in Activity</button><button class="btn sm" data-a="manage">Rename or merge</button></div>`;
  h+=`<div class="kpis"><div class="card stat"><span class="l">${mName(S.month,true)}</span><span class="v">${money(vals[11],false)}</span>${isExp?`<span class="s">budget ${money(b,false)}</span>`:""}</div><div class="card stat"><span class="l">12-month avg</span><span class="v">${money(av,false)}</span><span class="s">months with spending</span></div><div class="card stat"><span class="l">Last 12 months</span><span class="v">${money(vals.reduce((x,y)=>x+y,0),false)}</span>${ly.some(v=>v)?`<span class="s">year before: ${money(ly.reduce((x,y)=>x+y,0),false)}</span>`:""}</div></div>`;
  const series=[{k:"t",name:"This year",color:c.color,vals}];if(ly.some(v=>v))series.push({k:"l",name:"Year before",color:"var(--chart-muted)",vals:ly});
  h+=`<div class="card chart"><div class="ch-head"><div><h4>By month</h4><span class="sub">click a month to see its transactions</span></div></div>${series.length>1?`<div class="legend"><span><b style="background:${c.color}"></b>12 months to ${mShort(S.month)}</span><span><b style="background:var(--chart-muted)"></b>Year before</span></div>`:""}${barChart({drill:i=>openDrill({ym:ms[i],cats:[name],cmp:ly[i]?shiftMonth(ms[i],-12):""}),labels:tickLabel(ms),tips:ms.map(x=>mName(x)),h:200,sel:11,aria:name+" by month",series,extra:isExp?(i=>{const bb=budgetFor(ms[i],name);return bb>0?`<div class="r"><span>Budget</span><span class="num">${money(bb,false)}</span></div>`:""}):null})}</div>`;
  const mine=all.filter(t=>t.date.slice(0,7)===S.month);
  h+=`<div class="h4"><h3>${esc(mName(S.month))}</h3><span class="note">${mine.length} · tap one to edit</span></div>`;
  h+=mine.length?`<div class="list">${mine.map(t=>txRowHTML(t,false)).join("")}</div>`:`<div class="empty">Nothing in ${esc(name)} in ${esc(mName(S.month))}.</div>`;
  if(all.length>mine.length)h+=`<button class="btn wide" data-a="go" data-c="${esc(name)}" data-t="activity">See all ${all.length} ${esc(name)} transactions</button>`;
  return h;
}
function manageHTML(){
  const groupOpts=sel=>expGroups().map(g=>`<option ${g.g===sel?"selected":""}>${esc(g.g)}</option>`).join("");
  let h=`<div class="h4"><h3>Categories</h3><span class="note">Renaming updates every transaction and rule</span></div><div class="card" style="overflow:hidden">`;
  cats.forEach((c,i)=>{const k=G(c.group).k;if(k==="savings")return;const n=txns.filter(t=>t.cat===c.name).length;const fixed=c.name==="Transfer";
    h+=`<div class="mrow"><i class="dot" style="background:${c.color}"></i><input id="cn-${i}" value="${esc(c.name)}" data-a="rename" data-i="${i}" aria-label="Category name" ${fixed?"disabled":""}>
      ${k==="expense"?`<select id="cg-${i}" data-a="regroup" data-i="${i}" aria-label="Group">${groupOpts(c.group)}</select>`:`<span class="sub" style="padding:0 8px">${esc(c.group)}</span>`}
      <span class="count">${n} txn${n===1?"":"s"}</span>${fixed?"<span></span>":`<button class="minibtn" data-a="delcat" data-i="${i}">Remove</button>`}</div>`});
  h+=`<form class="addcat" data-a="addcat"><input id="newcat" placeholder="New category, e.g. Studio gear" aria-label="New category name"><select id="newgroup" aria-label="Group">${expGroups().map(g=>`<option value="expense|${esc(g.g)}">${esc(g.g)}</option>`).join("")}<option value="income|">Income</option></select><button class="btn primary" type="submit">Add</button></form></div>`;
  h+=`<p class="sub" style="margin:-8px 0 0">Savings goals are managed in the Goals tab.</p>`;
  h+=`<div class="h4"><h3>Auto-file rules</h3><span class="note">Bank alerts and statement rows containing the text get that category</span></div><div class="card" style="overflow:hidden">`;
  if(!rules.length)h+=`<div class="empty">No rules yet. Tick “always file” when you categorize a transaction.</div>`;
  rules.forEach((r,i)=>{h+=`<div class="mrow" style="grid-template-columns:1fr auto auto"><span><code class="num">${esc(r.kw)}</code>${r.rename?` <span class="sub">→ ${esc(r.rename)}</span>`:""}</span><span class="pill"><i class="dot" style="background:${catBy(r.cat)?.color||"var(--c9)"}"></i><span>${esc(r.cat)}</span></span><button class="minibtn" data-a="delrule" data-i="${i}">Remove</button></div>`});
  h+=`</div><button class="btn wide" data-a="reapply">Re-apply rules to uncategorized rows</button>`;
  return h;
}


/* ================= categories page ================= */
const slotFull=k=>SLOTS[k]&&SLOTS[k].used>=SLOTS[k].total;
const FULL_NOTE="You have a lot of categories here. Merge or remove ones you don't use.";
function catUsage(){const m={};const y0=shiftMonth(curYm(),-11);txns.forEach(t=>{if(!t.cat)return;const o=m[t.cat]||(m[t.cat]={n:0,yr:0,last:""});o.n++;if(t.date.slice(0,7)>=y0)o.yr+=Math.abs(t.amount);if(t.date>o.last)o.last=t.date});return m}
function renderCategories(){
  const use=catUsage();const groupOpts=sel=>expGroups().map(g=>`<option ${g.g===sel?"selected":""}>${esc(g.g)}</option>`).join("")+`<option value="__new">+ New group…</option>`;
  const others=c=>cats.filter(x=>x.name!==c.name&&G(x.group).k!=="savings");
  const row=c=>{const i=cats.indexOf(c);const k=G(c.group).k;const u=use[c.name]||{n:0,yr:0};const fixed=c.name==="Transfer";const def=defaults[c.name]||0;
    return `<div class="crow2"><i class="dot" style="background:${c.color}"></i>
      <input class="cname" value="${esc(c.name)}" data-a="rename" data-i="${i}" aria-label="Name of ${esc(c.name)}" ${fixed?"disabled":""}>
      ${k==="expense"?`<label class="cdef"><span>$</span><input inputmode="decimal" value="${def?Math.round(def*100)/100:""}" placeholder="0" data-a="cdef" data-c="${esc(c.name)}" aria-label="Default monthly budget for ${esc(c.name)}"><small>/mo</small></label>`:`<span></span>`}
      <button class="cuse" data-a="catdetail" data-c="${esc(c.name)}" title="Open ${esc(c.name)}">${u.n} txn${u.n===1?"":"s"}${u.yr?` · ${money(u.yr,false)}/yr`:""}</button>
      <span class="cmore">${k==="expense"?`<select data-a="regroup" data-i="${i}" aria-label="Group for ${esc(c.name)}">${groupOpts(c.group)}</select><button class="minibtn ${c.fixed?"on":""}" data-a="cfixed" data-c="${esc(c.name)}" aria-pressed="${!!c.fixed}" title="Fixed bills cost about the same every month (rent, insurance, loan payments)">${c.fixed?"✓ Fixed bill":"Fixed bill?"}</button><button class="minibtn" data-a="cside" data-c="${esc(c.name)}" data-v="1" title="Track it, but leave it out of spending totals (like tuition)">Keep on the side</button>`:k==="side"?`<button class="minibtn" data-a="cside" data-c="${esc(c.name)}" data-v="0">Count in spending</button>`:""}
      ${fixed?"":`<select data-a="merge" data-c="${esc(c.name)}" aria-label="Merge ${esc(c.name)} into another category"><option value="">Merge into…</option>${others(c).map(o=>`<option>${esc(o.name)}</option>`).join("")}</select><button class="minibtn" data-a="delcat" data-i="${i}">${u.n&&(k==="expense"||k==="side")?"Stop using":"Remove"}</button>`}</span></div>`};
  let h=`<div class="pagehead"><div><p class="sub">Rename, regroup, merge or add. Every change applies everywhere: past transactions, budgets, rules and charts. The $ amount is each category's default monthly budget.</p></div><button class="btn primary" data-a="newcatin" data-g="${esc(expGroups()[0]?.g||"")}" data-k="expense">+ New category</button></div>`;
  if(slotFull("expense"))h+=`<div class="notice">${FULL_NOTE}</div>`;
  {const bc=billsCandidates();let off=false;try{off=localStorage.getItem("budget.billsTip")==="no"}catch{}
   if(bc.length&&!off)h+=`<div class="notebox billstip"><b>Keep bills apart from housing?</b> Move ${bc.map(c=>esc(c.name)).join(", ")} into a new <b>Bills</b> group, so Housing is just rent. Nothing else changes.<div class="row2"><button class="btn primary sm" data-a="billsyes">Make a Bills group</button><button class="btn sm" data-a="billsno">No thanks</button></div></div>`}
  expGroups().forEach(g=>{const cs=cats.filter(c=>c.group===g.g&&live(c));if(!cs.length)return;const b=cs.reduce((s,c)=>s+(defaults[c.name]||0),0);
    h+=`<section class="cgroup"><div class="cgh"><h3>${esc(g.g)}</h3><span class="sub">${cs.length} · ${money(b,false)}/mo default budget</span><span class="sp"></span><button class="minibtn" data-a="grename" data-g="${esc(g.g)}">Rename</button>${expGroups().length>1?`<button class="minibtn" data-a="gremove" data-g="${esc(g.g)}">Remove</button>`:""}<button class="minibtn acc" data-a="newcatin" data-g="${esc(g.g)}" data-k="expense">+ Add</button></div><div class="card flushcard">${cs.map(row).join("")}</div></section>`});
  [[SIDE,"side","Tracked, but not counted in spending (like tuition)"],["Income","income","Money coming in"],["Transfers","transfer","Moves between your own accounts · never counted"]].forEach(([g,k,note])=>{const cs=cats.filter(c=>c.group===g&&live(c));if(!cs.length&&k!=="income")return;
    h+=`<section class="cgroup"><div class="cgh"><h3>${g}</h3><span class="sub">${note}</span><span class="sp"></span>${k==="income"?`<button class="minibtn acc" data-a="newcatin" data-k="income">+ Add</button>`:""}</div><div class="card flushcard">${cs.map(row).join("")}</div></section>`});
  h+=`<section class="cgroup"><div class="cgh"><h3>Savings goals</h3><span class="sub">${goals.length} goals</span><span class="sp"></span><button class="minibtn acc" data-a="tab" data-t="goals">Manage in Goals →</button></div></section>`;
  {const ar=cats.filter(c=>c.archived);if(ar.length)h+=`<section class="cgroup"><div class="cgh"><h3>No longer used</h3><span class="sub">Kept for your history. Old transactions and past months still show them.</span></div><div class="card flushcard">${ar.map(c=>{const u=use[c.name]||{n:0};return `<div class="mrow" style="grid-template-columns:1fr auto auto"><span><i class="dot" style="background:${c.color}"></i> ${esc(c.name)} <span class="sub">· since ${mShort(c.archived)}</span></span><button class="cuse" data-a="catdetail" data-c="${esc(c.name)}">${u.n} txn${u.n===1?"":"s"}</button><button class="minibtn" data-a="catback" data-c="${esc(c.name)}">Use again</button></div>`}).join("")}</div></section>`}
  // rules
  h+=`<section class="cgroup"><div class="cgh"><h3>Auto-file rules</h3><span class="sub">Statement rows containing the text get that category</span><span class="sp"></span><button class="minibtn acc" data-a="reapply">Re-apply to uncategorized</button></div><div class="card flushcard">`;
  if(!rules.length)h+=`<div class="empty">No rules yet. Tick “always file” when you categorize a transaction.</div>`;
  rules.forEach((r,i)=>{h+=`<div class="mrow" style="grid-template-columns:1fr auto auto"><span><code class="num">${esc(r.kw)}</code>${r.rename?` <span class="sub">→ ${esc(r.rename)}</span>`:""}</span><button class="pill" data-a="catdetail" data-c="${esc(r.cat)}"><i class="dot" style="background:${catBy(r.cat)?.color||"var(--c9)"}"></i><span>${esc(r.cat)}</span></button><button class="minibtn" data-a="delrule" data-i="${i}">Remove</button></div>`});
  return h+`</div></section>`;
}
function sheetHTML(title,body,label){return `<div class="scrim" data-a="close"></div><div class="sheetwrap"><form class="sheet small" data-a="${label}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheethead"><h2>${esc(title)}</h2><button class="x" type="button" data-a="close" aria-label="Close">${CLOSE}</button></div>${body}</form></div>`}
function openCatSheet(group,kind){draft=null;const full=slotFull(kind==="income"?"income":"expense");
  $("#layer").innerHTML=sheetHTML("New category",`<div class="field"><label for="nc-name">Name</label><input class="in" id="nc-name" placeholder="e.g. Studio gear" autocomplete="off"></div>
   <div class="field"><label for="nc-kind">Type</label><select class="in" id="nc-kind"><option value="expense" ${kind!=="income"?"selected":""}>Spending</option><option value="income" ${kind==="income"?"selected":""}>Income</option></select></div>
   <div class="field" id="nc-gwrap" ${kind==="income"?"hidden":""}><label for="nc-group">Group</label><select class="in" id="nc-group">${expGroups().map(g=>`<option ${g.g===group?"selected":""}>${esc(g.g)}</option>`).join("")}<option value="__new">+ New group…</option></select><input class="in" id="nc-newgroup" placeholder="New group name" hidden style="margin-top:6px"></div>
   <div class="field" id="nc-bwrap" ${kind==="income"?"hidden":""}><label for="nc-budget">Default monthly budget</label><input class="in" id="nc-budget" inputmode="decimal" placeholder="0"></div>
   ${full?`<div class="notice">${FULL_NOTE}</div>`:""}
   <div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Add category</button></div>`,"newcatform");
  setTimeout(()=>$("#nc-name")?.focus(),30)}
function openGroupRemove(g){const others=expGroups().filter(x=>x.g!==g.g&&x.g!==g);const n=cats.filter(c=>c.group===g).length;draft=null;
  $("#layer").innerHTML=sheetHTML("Remove group",`<input type="hidden" id="gx-old" value="${esc(g)}"><p style="margin:0">Move the ${n} categor${n===1?"y":"ies"} in <b>${esc(g)}</b> to another group. Nothing else changes: transactions and budgets stay as they are. To drop a category too, use its Remove button.</p><div class="field"><label for="gx-to">Move them to</label><select class="in" id="gx-to">${others.map(x=>`<option>${esc(x.g)}</option>`).join("")}</select></div><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Remove group</button></div>`,"gremoveform")}
function openGroupSheet(g){draft=null;$("#layer").innerHTML=sheetHTML("Rename group",`<div class="field"><label for="gr-name">Group name</label><input class="in" id="gr-name" value="${esc(g)}" data-old="${esc(g)}" autocomplete="off"></div><p class="sub" style="margin:0">All ${cats.filter(c=>c.group===g).length} categories in it move with it.</p><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Save</button></div>`,"groupform");setTimeout(()=>$("#gr-name")?.select(),30)}
function askMerge(from,to){const n=txns.filter(t=>t.cat===from).length;draft=null;
  $("#layer").innerHTML=sheetHTML("Merge categories",`<p style="margin:0">Move ${n} transaction${n===1?"":"s"} from <b>${esc(from)}</b> into <b>${esc(to)}</b>, then remove ${esc(from)}?</p><p class="sub" style="margin:0">Rules that used ${esc(from)} will use ${esc(to)}. Budgets set for ${esc(from)} are dropped.</p><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="button" data-a="domerge" data-f="${esc(from)}" data-to="${esc(to)}">Merge</button></div>`,"mergeform")}
function doMerge(from,to){const n=txns.filter(t=>t.cat===from).length;
  catOp("mergeCategory",[from,to],()=>{txns=txns.map(t=>t.cat===from?{...t,cat:to}:t);rules.forEach(r=>{if(r.cat===from)r.cat=to});cats=cats.filter(c=>c.name!==from);delete defaults[from];Object.values(budgets).forEach(b=>{if(from in b){b[to]=(b[to]||0)+b[from];delete b[from]}})},`Merged ${from} into ${to} (${n})`)}
function addCatLocal(name,kind,group,budget){
  catOp("addCategory",[name,kind,group],()=>{cats.push({name,group:kind==="expense"?group:"Income",color:"var(--c"+(cats.length%10+1)+")"});if(kind==="expense"&&!GROUPS.find(g=>g.g===group)){const i=GROUPS.findIndex(g=>g.k!=="expense");GROUPS.splice(i<0?GROUPS.length:i,0,{g:group,k:"expense",color:GPAL[GROUPS.length%GPAL.length]})}if(SLOTS[kind])SLOTS[kind].used++;if(budget>0)defaults[name]=budget},`Added ${name}`);
  if(kind==="expense"&&budget>0)enqueue("setDefaultBudgets",[{[name]:budget}]);
}

/* ================= trash page ================= */
function saveFile(name,text,type){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}

/* ================= bring over the Google Sheet ================= */
let SHEET=null;
function openSheetImport(){SHEET=null;draft=null;drawSheetImport()}
function drawSheetImport(err){
  const p=SHEET&&SHEET.summary;const fmt=n=>n.toLocaleString();
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="Import from Google Sheet">
   <div class="sheethead"><h2>Import from Google Sheet</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   ${!SHEET?`<p class="sub" style="margin:0">In your Budget_System sheet choose <b>File → Download → Microsoft Excel (.xlsx)</b>, then pick that file here. It's read on this device only, then encrypted before it's saved.</p>
   <label class="filebtn" for="sheetfile">Choose the .xlsx file<input type="file" id="sheetfile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>`:
   `<div class="notebox"><b>Found in your sheet</b><br>${fmt(p.tx)} transactions${p.from?` (${esc(p.from)} to ${esc(p.to)})`:""}<br>${p.cats} categories · ${p.months} months of budgets · ${p.rules} rules · ${p.goals} goals${p.trash?` · ${p.trash} in trash`:""}<br>Accounts: ${SHEET.accounts.map(esc).join(", ")||"none"}</div>
   ${SHEET.warnings.length?`<p class="sub" style="margin:0">${SHEET.warnings.map(esc).join("<br>")}</p>`:""}
   <p style="margin:0">This <b>replaces</b> what's in the app now${txns.length?` (${fmt(txns.length)} transaction${txns.length===1?"":"s"})`:""} with your sheet. Your theme and sign-in stay as they are.</p>
   <div class="actions"><button class="btn" data-a="sheetimp">Pick another file</button><div class="grow"><button class="btn primary" data-a="sheetgo">Replace with my sheet</button></div></div>`}
   ${err?`<p class="over" role="alert" style="margin:0">${esc(err)}</p>`:""}
  </div></div>`;
  const f=$("#sheetfile");
  if(f)f.addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;
    try{SHEET=readBudgetSheet(await file.arrayBuffer());drawSheetImport()}catch(x){SHEET=null;drawSheetImport(x.message||String(x))}});
}

/* ================= settings ================= */
function renderSettings(){
  const p=ctx.prefs();
  let h=`<div class="pagehead"><div><h2>Settings</h2><p class="sub">Saved encrypted, and they follow you to your other devices.</p></div></div>`;
  h+=`<section class="setsec"><h3>Appearance</h3><div class="card setcard">
    <div class="setrow"><span>Light or dark</span><div class="seg mini" role="radiogroup" aria-label="Light or dark">${ctx.MODES.map(([m,l])=>`<button role="radio" aria-selected="${p.mode===m}" aria-checked="${p.mode===m}" data-a="pmode" data-v="${m}">${l}</button>`).join("")}</div></div>
    <div class="themes" role="radiogroup" aria-label="Colour theme">${ctx.THEMES.map(t=>`<button class="themeb" role="radio" aria-checked="${p.theme===t.id}" data-a="ptheme" data-v="${t.id}"><span class="sw"><i style="background:${t.sw[1]}"></i><i style="background:${t.sw[0]}"></i></span>${esc(t.name)}</button>`).join("")}</div></div></section>`;
  h+=`<section class="setsec"><h3>Accounts</h3><p class="sub">The bank accounts and cards you pick from when adding a transaction or importing a statement. Renaming one updates its transactions.</p><div class="card setcard">
    ${ACCOUNTS.map((a,i)=>`<div class="setrow"><input class="in" id="acct-${i}" data-a="acctren" data-old="${esc(a)}" value="${esc(a)}" aria-label="Account name"><button class="minibtn" data-a="acctdel" data-v="${esc(a)}">Remove</button></div>`).join("")||`<p class="sub">No accounts yet.</p>`}
    <form class="setrow" data-a="acctadd"><input class="in" id="acct-new" placeholder="New account, e.g. Visa" autocomplete="off" aria-label="New account name"><button class="btn sm" type="submit">Add</button></form></div></section>`;
  const opt=(list,cur)=>list.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(cur)?"selected":""}>${esc(l)}</option>`).join("");
  h+=`<section class="setsec"><h3>Money &amp; dates</h3><div class="card setcard">
    <div class="setrow"><label for="set-cur">Currency</label><select class="in" id="set-cur" data-a="pset" data-k="currency">${opt(ctx.CURRENCIES.map(([c,n])=>[c,c+" · "+n]),p.currency)}</select></div>
    <div class="setrow"><label for="set-loc">Date &amp; number format</label><select class="in" id="set-loc" data-a="pset" data-k="locale">${opt(ctx.LOCALES,p.locale)}</select></div>
    <div class="setrow"><label for="set-acct">New transactions use<small>The account picked when you add something.</small></label><select class="in" id="set-acct" data-a="pset" data-k="defAcct"><option value="">${esc(ACCOUNTS[0]||"First account")}</option>${opt(ACCOUNTS.slice(1).map(a=>[a,a]),p.defAcct)}</select></div></div></section>`;
  h+=`<section class="setsec"><h3>Budget</h3><div class="card setcard">
    <div class="setrow"><label for="set-start">Budgets start in<small>Months before this only count budgets you set for them.</small></label><input class="in" id="set-start" type="month" value="${esc(BUDGET_START)}"></div>
    <button class="setlink" data-a="manage">Categories, groups &amp; rules<span>›</span></button>
    <button class="setlink" data-a="tab" data-t="debt">Debts<span>›</span></button></div></section>`;
  h+=`<section class="setsec"><h3>Bank alerts from Gmail</h3><p class="sub">Purchases show up by themselves a few minutes after your bank emails you. A small script in your own Gmail locks each alert so only you can read it.</p><div class="card setcard">
    <div class="setrow"><span>Status</span><span class="sub" id="alertstat">${ALERTS.off?"Not available yet":ALERTS.connected==null?"Checking…":ALERTS.connected?"On"+(ALERTS.last?" · last delivery "+esc(ALERTS.last):""):"Not set up"}</span></div>
    ${ALERTS.connected&&ALERTS.st?.checkins?alertHealth(ALERTS.st):""}
    <button class="setlink" data-a="alertsetup">${ALERTS.connected?"Set up again or change banks":"Set up bank alerts"}<span>›</span></button>
    ${UNREAD.length?`<button class="setlink" data-a="unreadlist">Emails we couldn't read <span class="cnt">${UNREAD.length}</span><span>›</span></button>`:""}
    ${ALERTS.connected?`<button class="setlink" data-a="alertpull">Check for new alerts now<span>›</span></button><button class="setlink danger" data-a="alertoff">Turn off<span>›</span></button>`:""}</div></section>`;
  h+=`<section class="setsec"><h3>Your data</h3><div class="card setcard">
    <button class="setlink" data-a="sheetimp">Import from Google Sheet<span>›</span></button>
    <button class="setlink" data-a="import">Import a bank statement (CSV)<span>›</span></button>
    <button class="setlink" data-a="report">Monthly report<span>›</span></button>
    <button class="setlink" data-a="expcsv">Download all transactions (CSV)<span>›</span></button>
    <button class="setlink" data-a="expcsvm">Download ${esc(mName(S.month))} transactions (CSV)<span>›</span></button>
    <button class="setlink" data-a="expjson">Download a full backup<span>›</span></button></div>
    <p class="sub">Downloads are not encrypted: keep them somewhere private.</p></section>`;
  h+=`<section class="setsec"><h3>Security</h3><div class="card setcard">
    <div class="setrow"><label for="set-lock">Lock automatically after<small>Of not using the app. It also locks a few minutes after you switch away.</small></label><select class="in" id="set-lock" data-a="pset" data-k="lockMin">${opt(ctx.LOCK_TIMES,p.lockMin)}</select></div>
    <button class="setlink" data-a="acct">Face ID, password, recovery key, sign out<span>›</span></button></div></section>`;
  h+=`<section class="setsec"><h3>About</h3><div class="card setcard"><div class="setrow"><span>Signed in as</span><span class="sub">${esc(ctx.email())}</span></div><div class="setrow"><span>Version</span><span class="sub">${esc(ctx.version)}</span></div><a class="setlink" href="/privacy.html">Privacy<span>›</span></a><a class="setlink" href="https://github.com/SamisnotRealanymore/budget-app" target="_blank" rel="noopener noreferrer">The app's open code<span>›</span></a></div></section>`;
  return h;
}

function renderTrash(){
  let h=`<div class="pagehead"><div><h2>Trash</h2><p class="sub">Deleted transactions wait here. Restore puts them back exactly as they were.</p></div>${trash.length?`<div class="btnrow" style="margin:0"><button class="btn" data-a="restoreall">Restore all</button><button class="btn danger" data-a="emptytrash">Empty trash</button></div>`:""}</div>`;
  if(!trash.length)return h+`<div class="empty card">${ICONS.trash}<b>Trash is empty</b><span class="sub">When you delete a transaction it shows up here, so nothing is ever lost by accident.</span></div>`;
  const by={};trash.forEach(t=>{const d=(t.at||"").slice(0,10)||"Earlier";(by[d]=by[d]||[]).push(t)});
  Object.keys(by).sort().reverse().forEach(d=>{h+=`<div class="dayh"><span>Deleted ${d==="Earlier"?"earlier":d===TODAY?"today":dName(d)}</span><span>${by[d].length}</span></div><div class="card flushcard">`+by[d].map(t=>{const c=catBy(t.cat);
    return `<div class="trow"><i class="dot" style="background:${c?c.color:"var(--c9)"}"></i><span class="rd"><b>${esc(t.desc||t.bank||"(no description)")}</b><span>${dName(t.date)} ${t.date.slice(0,4)} · ${esc(t.account||"")} · ${esc(t.cat||"no category")}</span></span>${amtHTML(t)}<span class="tbtns"><button class="btn sm" data-a="restore" data-tid="${t.tid}">Restore</button><button class="minibtn" data-a="purge" data-tid="${t.tid}">Delete forever</button></span></div>`}).join("")+`</div>`});
  return h;
}

/* ================= import ================= */
let IMP={raw:[],cols:0,acct:"__pick__",header:true,d:0,s:1,a:2,sign:"neg"};
function importHTML(){
  let h=`<div class="field"><label for="iacct">Account this statement is from</label><select class="in" id="iacct"><option value="__pick__">Choose the account…</option>${ACCOUNTS.map(a=>`<option ${IMP.acct===a?"selected":""}>${esc(a)}</option>`).join("")}<option value="" ${IMP.acct===""?"selected":""}>(none)</option></select></div>
   <label class="filebtn" for="ifile">${IMP.raw.length?"Choose a different CSV file":"Tap to choose a CSV file"}<input type="file" id="ifile" accept=".csv,.txt,text/csv"></label>`;
  if(!IMP.raw.length)return h+`<p class="sub">Export the statement as a CSV file from your bank's website. Purchases already logged from bank alerts are recognised and skipped (they pick up the real store name). Your auto-file rules run first; anything that looks like a card payment and matches no rule comes in as a Transfer.</p>`;
  const opts=sel=>Array.from({length:IMP.cols},(_,i)=>{const nm=IMP.header?String(IMP.raw[0][i]||"").trim():"";return `<option value="${i}" ${i===sel?"selected":""}>${esc(nm||"Column "+(i+1))}</option>`}).join("");
  h+=`<label class="checkline"><input type="checkbox" id="ihead" ${IMP.header?"checked":""}><span>First row is column names</span></label>
   <div class="two"><div class="field"><label for="id">Date column</label><select class="in" id="id">${opts(IMP.d)}</select></div><div class="field"><label for="is">Description</label><select class="in" id="is">${opts(IMP.s)}</select></div></div>
   <div class="two"><div class="field"><label for="ia">Amount column</label><select class="in" id="ia">${opts(IMP.a)}</select></div><div class="field"><label for="isign">Purchases are</label><select class="in" id="isign"><option value="neg" ${IMP.sign==="neg"?"selected":""}>Negative</option><option value="pos" ${IMP.sign==="pos"?"selected":""}>Positive</option></select></div></div>`;
  const plan=importPlan();
  h+=`<div class="notebox"><b>${plan.rows.length}</b> rows${plan.range?" · "+plan.range:""} · out ${money(plan.out)} · in ${money(plan.inn)}<br>about ${plan.add} new · ${plan.dupe} look already logged${plan.bad?` · <span class="over">${plan.bad} unreadable rows skipped</span>`:""}</div>`;
  h+=`<div class="card tablewrap preview"><table class="mt"><tr><th>Date</th><th>Description</th><th>Amount</th><th>Will become</th></tr>${plan.rows.slice(0,60).map(r=>`<tr><td class="num">${r.date.slice(5)}</td><td>${esc(r.desc)}</td><td class="num">${r.amount>0?"−":"+"}${money(Math.abs(r.amount))}</td><td>${r.match?'<span class="tag">already logged</span>':r.cat&&catBy(r.cat)?`<span class="pill"><i class="dot" style="background:${catBy(r.cat).color}"></i><span>${esc(r.cat)}</span></span>`:'<span class="pill need"><span>Needs category</span></span>'}</td></tr>`).join("")}</table></div>`;
  h+=`<button class="btn primary wide" data-a="doimport" ${plan.rows.length?"":"disabled"}>Import</button>`;
  return h;
}
function parseCSV(text){
  text=text.replace(/^﻿/,"");const first=text.split(/\r?\n/)[0]||"";const delim=[",",";","\t"].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows=[];let row=[],f="",q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===delim){row.push(f);f=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(f);rows.push(row);row=[];f=""}else f+=c}
  if(f!==""||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>String(x).trim()));
}
const IMONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
const imk=(y,m,d)=>{y=+y;if(y<100)y+=2000;m=+m;d=+d;if(!(m>=1&&m<=12&&d>=1&&d<=31&&y>1990))return null;return y+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0")};
function parseDate(s){s=String(s||"").trim();if(!s)return null;let m;
  if((m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/)))return imk(m[1],m[2],m[3]);
  if((m=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/)))return imk(m[3],m[1],m[2]);
  if((m=s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,})\.?[\s\-,]+(\d{2,4})/))){const mo=IMONTHS[m[2].toLowerCase().slice(0,4)]||IMONTHS[m[2].toLowerCase().slice(0,3)];return mo?imk(m[3],mo,m[1]):null}
  if((m=s.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/))){const mo=IMONTHS[m[1].toLowerCase().slice(0,4)]||IMONTHS[m[1].toLowerCase().slice(0,3)];return mo?imk(m[3],mo,m[2]):null}
  if((m=s.match(/^(\d{4})(\d{2})(\d{2})$/)))return imk(m[1],m[2],m[3]);return null}
function parseAmount(s){s=String(s??"").trim();if(!s)return NaN;const neg=/^\(.*\)$/.test(s)||/^-/.test(s)||/-$/.test(s)||/^\$?\s*-/.test(s)||/CR$/i.test(s);const n=parseFloat(s.replace(/[^0-9.]/g,""));return isNaN(n)?NaN:neg?-n:n}
function loadCSV(text){
  IMP.raw=parseCSV(text);IMP.cols=IMP.raw.reduce((m,r)=>Math.max(m,r.length),0);
  if(!IMP.raw.length){toast("That file looks empty.");return}
  IMP.header=!IMP.raw[0].some(v=>parseDate(v));const hdr=(IMP.raw[0]||[]).map(x=>String(x).toLowerCase());const body=IMP.header?IMP.raw.slice(1):IMP.raw;
  const find=re=>IMP.header?hdr.findIndex(h=>re.test(h)):-1;
  const best=fn=>{let b=0,bs=-1;for(let i=0;i<IMP.cols;i++){const s=body.slice(0,30).reduce((a,r)=>a+fn(r[i]),0);if(s>bs){bs=s;b=i}}return b};
  IMP.d=find(/date|posted/);if(IMP.d<0)IMP.d=best(v=>parseDate(v)?1:0);
  IMP.s=find(/desc|merchant|detail|payee|name|memo/);if(IMP.s<0)IMP.s=best(v=>{v=String(v||"");return isNaN(parseFloat(v))&&!parseDate(v)?v.length:0});
  IMP.a=find(/amount|amt/);if(IMP.a<0)IMP.a=best(v=>!isNaN(parseAmount(v))&&!parseDate(v)?1:0);
  let neg=0,pos=0;body.forEach(r=>{const n=parseAmount(r[IMP.a]);if(n<0)neg++;else if(n>0)pos++});IMP.sign=neg>=pos?"neg":"pos";
  drawOv();
}
const CARD_PAY=/credit card\s*\/?\s*loc pay|mb-?\s*credit card|payment\s*-?\s*thank you|payment from\s*-?\s*[*\d]{4,}/i;
function importPlan(){
  const body=IMP.header?IMP.raw.slice(1):IMP.raw;const rows=[];let bad=0,out=0,inn=0;const used=new Set();
  const acct=IMP.acct==="__pick__"?"":IMP.acct;
  body.forEach(r=>{const d=parseDate(r[IMP.d]);const n=parseAmount(r[IMP.a]);if(!d||isNaN(n)||!n){bad++;return}
    const amount=Math.round((IMP.sign==="neg"?-n:n)*100)/100;const desc=String(r[IMP.s]||"").trim();
    if(amount>0)out+=amount;else inn-=amount;
    const dn=dayNum(d);
    const match=txns.find(t=>!used.has(t.id)&&Math.abs(t.amount).toFixed(2)===Math.abs(amount).toFixed(2)&&(!t.account||!acct||t.account===acct)&&Math.abs(dayNum(t.date)-dn)<=3);
    if(match)used.add(match.id);
    const rl=matchRule(desc);const cat=rl?rl.cat:CARD_PAY.test(desc)?"Transfer":"";
    rows.push({date:d,desc,amount,match,cat});
  });
  const dates=rows.map(r=>r.date).sort();
  return {rows,bad,out,inn,dupe:rows.filter(r=>r.match).length,add:rows.filter(r=>!r.match).length,range:dates.length?`${dates[0]} to ${dates[dates.length-1]}`:""};
}
function doImport(){
  if(IMP.acct==="__pick__"){toast("Pick which account this statement is from first");$("#iacct")?.focus();return}
  const plan=importPlan();const rows=plan.rows.map(r=>({date:r.date,desc:r.desc,amount:r.amount}));const acct=IMP.acct;
  IMP={raw:[],cols:0,acct:"__pick__",header:true,d:0,s:1,a:2,sign:"neg"};closeOv();
  toast(`Importing ${rows.length} rows…`);
  enqueue("importTransactions",[{account:acct,rows}],r=>{toast(`Added ${r.added}, skipped ${r.dupes} already logged${r.uncat?`, ${r.uncat} need a category`:""}`);scheduleSync(200)});
}
function bindImport(){const f=$("#ifile");f&&f.addEventListener("change",e=>{const file=e.target.files[0];if(!file)return;const rd=new FileReader();rd.onload=()=>loadCSV(rd.result);rd.readAsText(file)})}

/* ================= edit sheet (one compact window) ================= */
let draft=null;
function openEdit(id,focusCat){
  const t=id?txns.find(x=>x.id===id):null;if(id&&!t)return;
  draft=t?{...t,orig:t,dir:dirOf(t),abs:Math.abs(t.amount)}:{id:null,dir:"out",date:(freshDay(),TODAY),cat:"",desc:"",abs:"",account:(ACCOUNTS.includes(ctx.prefs().defAcct)?ctx.prefs().defAcct:ACCOUNTS[0])||"",bank:"",notes:"",source:"Manual"};
  draft._rule=false;drawEdit(focusCat);
  if(!t)setTimeout(()=>$("#e-amt")?.focus(),60);
}
/* money in or out, whatever the category: the person can always flip it */
function dirOf(t){const k=kindOfTx(t);if(k==="income")return t.amount<0?"out":"in";if(k==="savings")return t.amount<0?"in":"out";if(k==="transfer"||!t.cat)return t.notes==="Money in"?"in":"out";return t.amount<0||t.notes==="Refund"?"in":"out"}
function setDraftCat(c){const was=draft.cat?kindOfCat(draft.cat):"";draft.cat=c;const k=c?kindOfCat(c):"";if(k==="income")draft.dir="in";else if(k==="expense"&&was==="income")draft.dir="out"}
function catOptions(sel){return `<option value="">Pick a category…</option>`+GROUPS.map(g=>{const cs=cats.filter(c=>c.group===g.g&&(live(c)||c.name===sel));return cs.length?`<optgroup label="${esc(g.g)}">${cs.map(c=>`<option ${c.name===sel?"selected":""}>${esc(c.name)}</option>`).join("")}</optgroup>`:""}).join("")}
function drawEdit(focusCat){
  const t=draft;const k=t.cat?kindOfCat(t.cat):"";
  const inn=t.dir==="in";
  const sign=inn?"+":"−";
  const dirHelp=k==="expense"&&inn?`Money back: takes it off ${esc(t.cat)}.`:k==="income"&&!inn?"Money out on an income category lowers that income. For spending, pick a spending category.":k==="savings"?(inn?"Taken out of this goal.":"Put into this goal."):"";
  const hint=t.orig&&!t.cat?transferHint(t.orig):"";
  const sugg=(t.orig&&!t.cat?quickFor(t.orig):topCats()).filter(n=>catBy(n)).slice(0,6);
  const descs=[...new Set(txns.slice(-800).map(x=>x.desc).filter(d=>d&&!genericBank(d)))];
  const showRule=t.bank&&!genericBank(t.bank)&&t.cat&&!matchRule(t.bank);
  $("#layer").innerHTML=`<div class="scrim lite" data-a="close"></div><div class="sheetwrap peekwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="${t.id?"Edit":"Add"} transaction">
   <div class="sheethead"><h2>${t.id?"Edit transaction":"Add transaction"}</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   <div class="seg dirseg" role="group" aria-label="Money in or out"><button type="button" class="${inn?"":"on"}" data-a="edir" data-v="out" aria-pressed="${!inn}">Money out</button><button type="button" class="${inn?"on":""}" data-a="edir" data-v="in" aria-pressed="${inn}">Money in</button></div>
   <div class="amountbox"><span class="sign">${sign}</span><input id="e-amt" inputmode="decimal" placeholder="0.00" value="${t.abs===""?"":Number(t.abs).toFixed(2)}" aria-label="Amount"></div>
   <input class="in" id="e-desc" list="descs" value="${esc(genericBank(t.desc)?"":t.desc)}" placeholder="${t.bank?esc(t.bank)+" — what was it?":"Description, e.g. Coffee at Tims"}" autocomplete="off" aria-label="Description"><datalist id="descs">${descs.map(d=>`<option value="${esc(d)}">`).join("")}</datalist>
   <select class="in ${t.cat?"":"need"}" id="e-cat" aria-label="Category">${catOptions(t.cat)}</select>
   ${sugg.length?`<div class="sugg">${sugg.map(n=>`<button class="qchip ${n===t.cat?"on":""}" data-a="ecat" data-c="${esc(n)}"><i class="dot" style="background:${catBy(n).color}"></i>${esc(n)}</button>`).join("")}</div>`:""}
   ${hint?`<p class="hint">${esc(hint)}</p>`:""}
   <div class="two"><input class="in" id="e-date" type="date" value="${t.date}" aria-label="Date"><select class="in" id="e-acct" aria-label="Account"><option value="">No account</option>${ACCOUNTS.map(a=>`<option ${a===t.account?"selected":""}>${esc(a)}</option>`).join("")}${t.account&&!ACCOUNTS.includes(t.account)?`<option selected>${esc(t.account)}</option>`:""}</select></div>
   <input class="in" id="e-notes" value="${esc(["Money in","Refund","Card payment"].includes(t.notes)?"":t.notes)}" placeholder="Note (optional)" aria-label="Note">
   ${dirHelp?`<p class="hint">${dirHelp}</p>`:""}
   ${showRule?`<label class="checkline rule"><input type="checkbox" id="e-rule" ${t._rule?"checked":""}><span>Always file <b>${esc(storeKey(t.bank))}</b> as <b>${esc(t.cat)}</b></span></label>`:""}
   ${t.bank?`<div class="bankline">From ${/Import/.test(t.source)?"statement":"bank alert"}: <code>${esc(t.bank)}</code></div>`:""}
   <p id="e-err" class="over" style="margin:0" hidden></p>
   <div class="actions">${t.id?`<button class="btn danger" data-a="edel">Delete</button>`:""}
     <div class="grow"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="esave">${t.id?"Save":"Add"}</button></div></div>
  </div></div>`;
  if(focusCat){const s=$("#e-cat");s.classList.add("pulse");s.focus()}
}
function readDraft(){
  if(!$("#e-amt"))return;const typed=$("#e-desc").value.trim();
  draft.abs=$("#e-amt").value;draft.desc=typed||(genericBank(draft.desc)?draft.desc:"");
  draft.date=$("#e-date").value;draft.account=$("#e-acct").value;
  const n=$("#e-notes").value.trim();draft.notes=n||(["Money in","Refund","Card payment"].includes(draft.notes)?draft.notes:"");
  const r=$("#e-rule");draft._rule=r?r.checked:false;
}
function saveDraft(){
  readDraft();const unreadId=draft._unread;const amt=parseFloat(String(draft.abs).replace(/[$,\s]/g,""));const err=$("#e-err");
  if(!(amt>0)){err.textContent="Enter an amount above zero, like 12.50.";err.hidden=false;$("#e-amt").focus();return}
  if(!draft.date){err.textContent="Pick a date.";err.hidden=false;return}
  const k=draft.cat?kindOfCat(draft.cat):"";
  const inn=draft.dir==="in";
  let notes=["Money in","Refund"].includes(draft.notes)?"":draft.notes,amount=amt;
  if(k==="expense"){if(inn){amount=-amt;if(!notes)notes="Refund"}}
  else if(k==="income"){if(!inn)amount=-amt}
  else if(k==="savings"){if(inn)amount=-amt}
  else if(inn&&notes!=="Card payment")notes=notes||"Money in";
  else if(inn)notes="Money in";
  const after={id:draft.id||idN++,row:draft.orig?draft.orig.row:0,date:draft.date,cat:draft.cat,desc:draft.desc,amount:Math.round(amount*100)/100,account:draft.account,notes,source:draft.source||"Manual",bank:draft.bank};
  const changes=[{before:draft.orig||null,after}];let learn=null,extra=0;
  if(draft._rule){const kw=storeKey(after.bank);learn={kw,cat:after.cat,rename:""};
    txns.forEach(t=>{if(t.id!==after.id&&!t.cat&&t.bank&&norm(t.bank).includes(norm(kw))){changes.push({before:t,after:withCat(t,after.cat)});extra++}})}
  const msg=draft.orig?"Saved":`Added ${after.cat||"transaction"} ${money(Math.abs(after.amount))}`;
  if(!draft.orig)S.month=after.date.slice(0,7);
  if(unreadId){UNREAD=UNREAD.filter(m=>m.id!==unreadId);ctx.backend.call("dismissUnread",[[unreadId]])}
  closeLayer();commit(changes,msg+(learn?(extra?` · rule filed ${extra} more`:" · rule added"):""),learn);
}
function withCat(t,cat){const k=kindOfCat(cat);const a={...t,cat};
  if(t.notes==="Money in"||t.notes==="Refund"){const inc=k==="income"||k==="transfer";a.amount=inc?Math.abs(t.amount):-Math.abs(t.amount);a.notes=inc?"Money in":"Refund"}
  return a}
function setCats(ids,cat,msg){const changes=ids.map(id=>txns.find(t=>t.id===id)).filter(Boolean).map(t=>({before:t,after:withCat(t,cat)}));if(changes.length)commit(changes,msg)}

/* ================= picker (bulk) + month drawer ================= */
let pickCb=null;
function openPicker(title,cb){
  pickCb=cb;draft=null;
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
   <div class="sheethead"><h2>${esc(title)}</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   <label class="search"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="pq" type="search" placeholder="Find a category" aria-label="Find a category"></label>
   <div class="pickerlist" id="plist"></div></div></div>`;
  const draw=q=>{$("#plist").innerHTML=GROUPS.map(g=>{const cs=cats.filter(c=>c.group===g.g&&live(c)&&c.name.toLowerCase().includes(q));return cs.length?`<span class="gname">${esc(g.g)}</span>`+cs.map(c=>`<button data-a="pickcat" data-c="${esc(c.name)}"><i class="dot" style="background:${c.color}"></i>${esc(c.name)}</button>`).join(""):""}).join("")||`<div class="empty">No category called that.</div>`};
  draw("");$("#pq").addEventListener("input",e=>draw(e.target.value.toLowerCase()));
}
function openDrawer(){
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><nav class="drawer" aria-label="Menu"><div class="sheethead"><h2>Menu</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div><div class="dlinks">
   <button data-a="add">${ICONS.add}<span>Add a transaction</span></button>
   ${UNDO.length?`<button data-a="undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg><span>Undo: ${esc(UNDO[UNDO.length-1].msg||"last change")}</span></button>`:""}
   <button data-a="find">${ICONS.search}<span>Search</span></button>
   <button data-a="tab" data-t="debt">${ICONS.debt}<span>Debt</span></button>
   <button data-a="report">${ICONS.report}<span>Monthly report</span></button>
   <button data-a="tab" data-t="trash">${ICONS.trash}<span>Trash</span>${trash.length?`<span class="cnt">${trash.length}</span>`:""}</button>
   <button data-a="tab" data-t="settings">${ICONS.settings}<span>Settings</span></button>
   <button data-a="tab" data-t="help">${ICONS.help}<span>Help</span></button></div></nav>`;
}
/* month picker: tap the month name, then a month (same two taps as before); ‹ › step one month */
let MPY=null;
function openMonthPicker(y){
  MPY=y||S.month.slice(0,4);const keys=Object.keys(agg());const minY=String(Math.min(...keys.map(k=>+k.slice(0,4)),+TODAY.slice(0,4)));
  const maxY=String(Math.max(+TODAY.slice(0,4),+S.month.slice(0,4),...WINDOW.map(k=>+k.slice(0,4))));
  const yt=MON.reduce((s,_,i)=>s+stats(MPY+"-"+String(i+1).padStart(2,"0")).spent,0);
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet mpsheet" role="dialog" aria-modal="true" aria-label="Choose a month">
   <div class="mphead"><button class="mstep" data-a="mpyear" data-y="${+MPY-1}" ${MPY<=minY?"disabled":""} aria-label="Previous year">‹</button><div><b>${MPY}</b><small>${yt?money(yt,false)+" spent":"&nbsp;"}</small></div><button class="mstep" data-a="mpyear" data-y="${+MPY+1}" ${MPY>=maxY?"disabled":""} aria-label="Next year">›</button></div>
   <div class="mpgrid">${MON.map((m,i)=>{const ym=MPY+"-"+String(i+1).padStart(2,"0");const sp=stats(ym).spent;const need=needIn(ym)>0;
     return `<button class="${ym===S.month?"on":""} ${ym===curYm()?"now":""} ${hasData(ym)?"":"empty"}" data-a="gomonth" data-m="${ym}" aria-label="${mName(ym)}${need?", needs categories":""}"><b>${m}</b><small>${sp?kfmt(sp):"–"}</small>${need?'<i class="flag"></i>':""}</button>`}).join("")}</div>
   ${S.month!==curYm()?`<button class="btn wide" data-a="gomonth" data-m="${curYm()}">Back to ${esc(mName(curYm()))}</button>`:""}
   <p class="drawernote">Amber dot = some transactions still need a category.</p></div></div>`;
}
function closeLayer(){$("#layer").innerHTML="";draft=null;pickCb=null;tryPending()}
function catOp(fn,args,localApply,msg){localApply();clearUndo();refresh();if(msg)toast(msg);enqueue(fn,args,()=>scheduleSync(300))}
/* Anything that deletes for good: a clear warning, then an extra step. The big ones also need a tick. */
let GONE=null;
function askGone(o){GONE=o;draft=null;
  $("#layer").innerHTML=sheetHTML(o.title,`<div class="gone"><p class="gonewarn">⚠️ <b>This can't be undone.</b></p>${o.lines.map(l=>`<p>${l}</p>`).join("")}
   ${o.sure?`<label class="gonesure"><input type="checkbox" id="gone-sure"> ${esc(o.sure)}</label>`:""}</div>
   <div class="btnrow"><button class="btn" type="button" data-a="close">Keep it</button><button class="btn danger" type="button" data-a="gonego" ${o.sure?"disabled":""}>${esc(o.button)}</button></div>`,"goneform")}
function reclick(el){el.dataset.ok="1";const away=!el.isConnected;if(away){el.hidden=true;document.body.appendChild(el)}el.click();if(away)el.remove();else delete el.dataset.ok}
function armOnce(el,label){if(el.classList.contains("armed"))return true;el.classList.add("armed");const old=el.textContent;el.textContent=label;setTimeout(()=>{if(el.isConnected){el.classList.remove("armed");el.textContent=old}},4000);return false}



/* ================= bank alerts ================= */
const ALERTS={connected:null,last:"",keys:new Set(),made:null};let UNREAD=[];
function loadUnread(){return ctx.backend.call("unreadAlerts").then(l=>{UNREAD=l||[];if(S.tab==="settings"||S.ov?.type==="unread")refresh()}).catch(()=>{})}
function unreadHTML(){
  if(!UNREAD.length)return `<div class="empty">Nothing here. Every bank email has been read.</div>`;
  return `<p class="sub">These emails from your bank had an amount in them, but the app couldn't tell what they were. Add them yourself, or send one to the person who runs the app so the reader can learn it. They stay encrypted like the rest of your budget.</p><div class="unreadl">${UNREAD.map(m=>`<div class="card unread"><div class="ur-h"><b>${esc(m.subject||"(no subject)")}</b><span class="sub">${esc(dName(localDayOf(m.at)))} · ${esc(String(m.from).replace(/<.*>/,"").trim()||m.from)}</span></div><p class="ur-b">${esc(String(m.body).slice(0,320))}${String(m.body).length>320?"…":""}</p><div class="ur-a"><button class="btn sm primary" data-a="unreadadd" data-id="${esc(m.id)}">Add as transaction</button><button class="btn sm" data-a="unreadcopy" data-id="${esc(m.id)}">Copy to report it</button><button class="btn sm" data-a="unreaddel" data-id="${esc(m.id)}">Dismiss</button></div></div>`).join("")}</div>`;
}
const localDayOf=ms=>localDay(new Date(Number(ms)||Date.now()));
function alertStatus(){ctx.alerts?.status().then(st=>{ALERTS.connected=st.connected;ALERTS.off=false;ALERTS.st=st;if(S.tab==="settings")refresh()}).catch(()=>{ALERTS.connected=false;ALERTS.off=true;if(S.tab==="settings")refresh()})}
function pullAlerts(manual){
  if(!ctx.alerts)return;ctx.alerts.pull().then(r=>{
    if(!r){if(manual)toast("No new alerts");return}
    const n=r.added+r.known+r.matched+r.skipped+(r.ignored||0)+(r.unreadable||0);
    ALERTS.last=new Date().toLocaleTimeString(LOC,{hour:"numeric",minute:"2-digit"})+` (${n} email${n===1?"":"s"}: ${[r.added&&r.added+" added",r.matched&&r.matched+" already in",r.skipped&&r.skipped+" not read",r.ignored&&r.ignored+" not a purchase",r.unreadable&&r.unreadable+" couldn't be opened"].filter(Boolean).join(", ")||"nothing new"})`;
    if(S.tab==="settings")refresh();
    if(r.skipped)loadUnread();
    if(r.added)toast(`Added ${r.added} transaction${r.added===1?"":"s"} from bank alerts`+(r.skipped?` · ${r.skipped} email${r.skipped===1?"":"s"} not read (see Settings)`:""));else if(manual)toast(r.matched?"Those alerts were already in your budget":"No new transactions in those emails");
  }).catch(e=>{if(manual)toast("Couldn't check alerts: "+(e.message||e))});
}
function ago(ts){const m=Math.round((Date.now()-new Date(ts).getTime())/6e4);return m<1?"just now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":Math.round(m/1440)+" days ago"}
function alertHealth(st){
  if(!st.lastSeen)return `<p class="hint alerthealth warn">Your Gmail script hasn't checked in yet. In script.google.com, open your project, pick <b>setup</b> and press Run. Make sure Code.gs says “script version 3” at the top.</p>`;
  const late=Date.now()-new Date(st.lastSeen).getTime()>30*6e4;
  if(st.lastError)return `<p class="hint alerthealth warn">Your Gmail script ran ${esc(ago(st.lastSeen))} but hit an error: <code>${esc(st.lastError)}</code>. See Help → Bank alerts: when something's off.</p>`;
  if(late)return `<p class="hint alerthealth warn">Your Gmail script last checked Gmail ${esc(ago(st.lastSeen))}. It should run every 5 minutes. In script.google.com open your project → Triggers (clock icon): if there's no checkAlerts trigger, pick <b>setup</b> and press Run.</p>`;
  return `<p class="hint alerthealth ok">Your Gmail script checked Gmail ${esc(ago(st.lastSeen))}.</p>`;
}
let BANKLIST=null;
async function openAlertSetup(){
  draft=null;const mod=await ctx.alerts.script();BANKLIST=mod;ALERTS.made=null;drawAlertSetup();
}
function drawAlertSetup(err){
  const mod=BANKLIST;if(!mod)return;const made=ALERTS.made;
  $("#layer").innerHTML=`<div class="scrim" data-a="close"></div><div class="sheetwrap"><div class="sheet alertsheet" role="dialog" aria-modal="true" aria-label="Set up bank alerts">
   <div class="sheethead"><h2>Bank alerts from Gmail</h2><button class="x" data-a="close" aria-label="Close">${CLOSE}</button></div>
   ${made?`<ol class="steps">
     <li>On a computer, open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">script.google.com</a> while signed in to the Gmail your bank emails. A new project opens.</li>
     <li>Click the gear (Project Settings) on the left and tick <b>Show "appsscript.json" manifest file in editor</b>.</li>
     <li>Back in the editor (the <b>&lt;&gt;</b> icon), open <b>appsscript.json</b>, select everything in it, and replace it with this:<button class="btn wide" data-a="copyman">Copy settings file</button></li>
     <li>Open <b>Code.gs</b>, select everything, and replace it with your script:<button class="btn wide primary" data-a="copyscript">Copy my script</button></li>
     <li>Press Save (the disk icon). In the menu next to Run pick <b>setup</b>, then press <b>Run</b>.</li>
     <li>Google asks for permission. Because this is your own script, it says Google hasn't checked it: choose <b>Advanced</b>, then <b>Go to … (unsafe)</b>, then <b>Allow</b>. It can only <b>read</b> your email and only looks at your bank's emails.</li>
     <li>That's it. New alerts show up here within about 5 minutes. (If Google ever says “Gmail is not defined”, click <b>+</b> next to <b>Services</b> on the left, pick <b>Gmail API</b>, press Add, and run setup again.)</li></ol>
     <p class="sub">Your script has a private drop-off key in it. It can only add locked alerts to your budget, nothing else. Don't share it. Making the script again gives the same key, so a script you already pasted keeps working.</p>
     <button class="btn wide" data-a="close">Done</button>`
   :`<p class="sub">Which banks or cards email you about purchases? The script will only look at emails from these.</p>
     <div class="bankpick">${mod.BANKS.map(([k,n])=>`<button type="button" class="qchip ${ALERTS.keys.has(k)?"on":""}" data-a="bankpick" data-k="${k}" aria-pressed="${ALERTS.keys.has(k)}">${esc(n)}</button>`).join("")}</div>
     <div class="field"><label for="bankother">Bank not listed? Type the email address its alerts come from</label><input class="in" id="bankother" placeholder="e.g. alerts@mybank.ca" value="${esc(ALERTS.other||"")}" autocomplete="off"></div>
     <p class="hint">Turn on purchase alerts in your bank's app first (for example "every purchase over $0"), sent by email.</p>
     ${err?`<p class="over">${esc(err)}</p>`:""}
     <button class="btn wide primary" data-a="alertmake">Make my script</button>`}
  </div></div>`;
}
async function copyText(text,what){try{await navigator.clipboard.writeText(text);toast(what+" copied")}catch(e){saveFile(what.toLowerCase().includes("settings")?"appsscript.json":"Code.gs",text,"text/plain");toast(what+" downloaded (copying isn't allowed here)")}}

/* ================= help ================= */
const HELP=[
 ["Getting started (the short version)",`<ol><li><b>Create your account</b> and save your recovery key (see the next section).</li><li><b>Install the app on your phone</b> so it opens like a normal app.</li><li><b>Turn on Face ID</b> so day to day you don't type your password.</li><li><b>Add your accounts</b> in Settings → Accounts (for example Chequing, Visa).</li><li><b>Set up bank alerts</b> so purchases show up by themselves (Settings → Bank alerts from Gmail, on a computer, about 5 minutes).</li><li><b>Set a budget</b> on the Budget tab.</li><li><b>Give everything a category.</b> Anything without one shows under “Needs your attention” on Overview.</li></ol>`],
 ["Creating your account",`<ol><li>Open the app and tap <b>Create an account</b>, or <b>Continue with Google</b>.</li><li><b>With email:</b> pick a password you'll remember, then open the confirmation email and sign in.<br><b>With Google:</b> after Google, the app asks you to choose an <b>unlock password</b>. That's the key to your data; Google never sees it.</li><li>The app shows your <b>recovery key</b> once. Save it somewhere safe (a password manager, or printed at home), then type its last 4 letters to confirm.</li></ol><p>Your password (or unlock password) and recovery key are the only ways into your data. Nobody, including the person who runs the app, can reset them for you.</p>`],
 ["Your privacy: who can see your budget",`<p>Your budget is encrypted on your own phone or computer before it's saved anywhere. The server only stores scrambled data. Nobody else can read it: not the person who runs the app, not the hosting companies.</p><p><b>Signing in with Google</b> only tells the app your name and email address. It does <b>not</b> give the app access to your Gmail or anything else in your Google account.</p><p><b>Bank alerts</b> are read by a script in <i>your own</i> Google account, which locks each one before it leaves Google. Only your app can open them.</p>`],
 ["Install on your phone or computer",`<p>${INSTALL_STEPS.ios}</p><p>${INSTALL_STEPS.android}</p><p>${INSTALL_STEPS["desktop-chrome"]}</p><p>${INSTALL_STEPS["mac-safari"]}</p><p>${INSTALL_STEPS.firefox}</p><p>If the icon looks old after an update, remove it from the home screen and add it again.</p>`],
 ["Face ID, locking, and other devices",`<p>After you unlock, the app offers Face ID or fingerprint. You can also turn it on in Settings → Security → Face ID, password, recovery key. It's set up per device.</p><p>The app locks itself after the time you pick in Settings → Security, and a few minutes after you switch away. Unlock with Face ID or your password.</p><p><b>New phone or computer:</b> open the app, sign in the same way, and enter your password. Everything syncs.</p>`],
 ["Bank alerts from Gmail: setup",`<p>Do this once, <b>on a computer</b> (it's much easier than on a phone).</p><ol><li><b>Turn on email alerts</b> in your bank's app or website for every purchase (for example “transactions over $0”), deposits and e-Transfers, sent to your Gmail.</li><li>In the budget app: Settings → <b>Bank alerts from Gmail</b> → Set up. Pick your banks. Bank not listed? Type the email address its alerts come from. Tap <b>Make my script</b>.</li><li>Open <b>script.google.com</b>, signed in to that same Gmail. A new project opens.</li><li>Click the gear (Project Settings) on the left and tick <b>Show "appsscript.json" manifest file in editor</b>.</li><li>Back in the editor (&lt;&gt; icon), open <b>appsscript.json</b>, select everything, and paste the <b>settings file</b> from the app (Copy settings file).</li><li>Open <b>Code.gs</b>, select everything, and paste <b>your script</b> (Copy my script).</li><li>Press Save. In the menu next to Run pick <b>setup</b>, then press <b>Run</b>.</li><li>Google asks for permission. Because it's your own script, Google says it hasn't checked it: choose <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. It can only <i>read</i> mail, and only looks at your bank's emails.</li><li>Done. New alerts show up within about 5 minutes. Settings shows the status.</li></ol><p>Card payments are filed as Transfers, so they're not counted twice. When you later import a statement, purchases that came from alerts are skipped.</p>`],
 ["Bank alerts: when something's off",`<ul><li><b>Check Settings → Bank alerts first.</b> It says when your Gmail script last checked Gmail, and the last error if it hit one.</li><li><b>“Hasn't checked in” or “last checked” hours ago:</b> the script stopped running. In script.google.com open your project → Triggers (the clock icon). If there's no checkAlerts trigger, pick <b>setup</b> at the top and press Run, then allow access if Google asks.</li><li><b>Nothing shows up:</b> make a small purchase and wait 5 to 10 minutes, then Settings → Check for new alerts now. In script.google.com, open Executions (the list icon) to see if the script ran or failed.</li><li><b>“Gmail is not defined” or “Gmail API has not been used”:</b> make sure appsscript.json has the settings file from the app (step 5) and Code.gs says “script version 3” at the top. Or click <b>+</b> next to Services, pick Gmail API, press Add. You never need the Google Cloud Console.</li><li><b>“Not available yet” in Settings:</b> the app's server hasn't been updated for alerts. Tell the person who runs the app.</li><li><b>Wrong amount, wrong way round, or wrong account:</b> tap the transaction and fix it. Flip Money in / Money out at the top.</li><li><b>“Emails we couldn't read” in Settings:</b> bank emails with an amount the app couldn't understand. Add each as a transaction, or tap “Copy to report it” and send it to the person who runs the app (remove card or account numbers first) so it learns your bank's wording.</li><li><b>Changed banks:</b> Settings → Set up again, then paste both new files into the same Google script and run setup again. Your key stays the same, so nothing else changes.</li><li><b>Stop it:</b> Settings → Turn off. Then delete the project in script.google.com.</li></ul>`],
 ["Other ways to get transactions in",`<ul><li><b>Type one in:</b> Menu → Add a transaction, or the Add button on the Activity tab.</li><li><b>Import a bank statement:</b> download a CSV file from your bank's website, then Settings → Your data → Import a bank statement. Pick the account, check the preview, and import. Rows you already have are skipped.</li><li><b>Import a Google Sheet</b> (if you used the old Budget sheet): in Google Sheets choose File → Download → Microsoft Excel (.xlsx), then Settings → Your data → Import from Google Sheet. This <b>replaces</b> what's in the app.</li></ul>`],
 ["Money in or money out",`<p>When you add or edit a transaction, pick <b>Money out</b> or <b>Money in</b> at the top.</p><ul><li>Money in on a spending category (like Groceries) is a refund. It takes the amount off that category.</li><li>Money in with an income category (like Paycheque) counts as income.</li><li>For a goal, Money in means you took money out of that goal.</li></ul>`],
 ["Categories and auto-filing",`<p>Tap a transaction to give it a category. If it came from a bank, tick “Always file … as …” and future ones from that store are filed for you.</p><p>Rename, merge, regroup or remove categories in Settings → Budget → Categories &amp; rules. Renaming updates every transaction that used the old name. Auto-file rules are listed there too.</p><p>Paying off a credit card is a <b>Transfer</b>, not spending, so it isn't counted twice.</p>`],
 ["Your own categories and groups",`<p>Every budget is different, so nothing is fixed. Go to Budget → Categories &amp; rules (or Settings → Categories, groups &amp; rules).</p><ul><li><b>Add, rename or remove</b> any category, and set its usual monthly budget. A category you've already used says <b>Stop using</b>: it leaves your budget from this month on, but your old transactions and past months keep it. It's listed under “No longer used”, where <b>Use again</b> brings it back.</li><li><b>Undo:</b> most changes show an Undo button for a few seconds. Tap it again to go further back, or use Menu → Undo.</li><li><b>Groups</b> (like Essentials or Debt) hold categories. Rename a group, start a new one from any category's group menu, or Remove a group to move its categories somewhere else.</li><li><b>Keep on the side:</b> for money you want to track but not count as spending, like tuition paid from loans. It gets its own summary on the Budget tab and stays out of your totals. Tap <b>Count in spending</b> to undo it.</li><li><b>Fixed bill:</b> tap it on things that cost about the same every month (rent, insurance, phone, loan payments). The app counts fixed bills in full when it guesses where your month will land, and only suggests cuts in the flexible ones.</li></ul><p>New accounts start with a short setup that walks through all of this. Help → Replay the tour shows the tour again.</p>`],
 ["Debt",`<p>Menu → <b>Debt</b> shows everything you owe, what's due this month and when you'll be debt-free.</p><ul><li><b>Add a debt</b> with its balance, interest rate, minimum payment and due day.</li><li><b>Payments are filed under</b> a budget category. If you already budget for it (for example Amex inside Debt Management), pick that category so it's only counted once. Otherwise let the app make one in a Debt group.</li><li>The payment plan is the larger of the minimum and that category's budget. Raise the budget to see the payoff date move closer.</li><li>Balances are estimates: the balance you entered, plus interest, minus payments since. Edit the debt and type the balance from your statement now and then to keep it exact.</li></ul>`],
 ["Budgets and goals",`<p>The Budget tab shows each category's budget for the month. Change a number and it's saved for that month and the ones after.</p><p><b>Need to earn</b> is your budget for the month (debt payments are already inside it). <b>Stretch goal</b> adds your savings targets on top. Savings only get money when there's extra.</p><p>Goals have a target and a monthly plan. Put money in or take it out from the Goals tab.</p>`],
 ["Moving around",`<ul><li><b>Change month:</b> tap ‹ or › next to the month at the top, or tap the month name and pick one.</li><li><b>Go back:</b> swipe right from the left edge of the screen.</li><li><b>One category:</b> tap it on Overview to see that month's transactions in it.</li><li><b>Search:</b> Menu → Search finds any transaction by store, note, or amount.</li><li><b>Deleted something?</b> Menu → Trash brings it back.</li></ul>`],
 ["Reports and downloads",`<p>The <b>Monthly report</b> (Menu, or the bottom of Overview) reviews a month: budget vs actual, trends, fixed vs flexible, subscriptions, biggest purchases, habits, goals, wins, and a plan for next month. Download it, or open it and use Print to save a PDF.</p><p>Settings → Your data: download all transactions or one month's as a spreadsheet (CSV), or a full backup.</p><p>Downloads are <b>not encrypted</b>. Keep them somewhere private.</p>`],
 ["Settings and themes",`<ul><li><b>Appearance:</b> light, dark or automatic, and six colour themes.</li><li><b>Accounts:</b> add, rename (updates past transactions) or remove.</li><li><b>Money &amp; dates:</b> currency, date and number format, and which account new transactions use.</li><li><b>Budget:</b> the month budgets start, plus categories and rules.</li><li><b>Security:</b> auto-lock time, Face ID, change password, new recovery key, sign out.</li></ul><p>Settings are encrypted and follow you to your other devices.</p>`],
 ["Something else looks wrong",`<ul><li><b>A transaction is on the wrong day or the wrong way round:</b> tap it to change the date or flip Money in / Money out.</li><li><b>Numbers look off after an import:</b> check “Needs your attention” on Overview, and the Data notes at the end of the Monthly report.</li><li><b>Forgot your password:</b> on the sign-in screen tap Forgot password. You'll need your recovery key.</li><li><b>Lost both password and recovery key:</b> the data can't be recovered by anyone. That's the price of nobody else being able to read it.</li><li><b>The app looks out of date:</b> close it fully and open it again.</li></ul>`],
];

function renderHelp(){
  return `<div class="pagehead"><div><h2>Help</h2><p class="sub">How the app works, step by step.</p></div><div class="row2"><button class="btn" data-a="news">What's new</button><button class="btn" data-a="tour">Replay the tour</button></div></div><div class="help">${HELP.map(([t,b],i)=>`<details class="card helpq" ${i===0?"open":""}><summary>${esc(t)}</summary><div class="helpa">${b}</div></details>`).join("")}</div>`;
}

/* ================= monthly report (same sections as the Notion "Monthly report") ================= */
function reportData(ym){
  const st=stats(ym),prev=stats(shiftMonth(ym,-1)),back3=fullMonthsBefore(ym,3).map(stats);
  const mt=txns.filter(t=>t.date.slice(0,7)===ym);
  const exp=mt.filter(t=>kindOfTx(t)==="expense");
  const net=st.income-st.spent;const rate=st.income>0?net/st.income*100:null;
  const rows=Object.values(st.cats).filter(c=>c.spent||c.budget).map(c=>{const left=c.budget-c.spent;const status=c.budget<=0?(c.spent?"No budget":"OK"):c.spent>c.budget?"Over":c.spent>=c.budget*.9?"Close":"OK";
    const pv=prev.cats[c.name]?.spent||0;const a3=avg(back3.map(s=>s.cats[c.name]?.spent||0));return {...c,left,status,pv,a3,dPrev:c.spent-pv,dAvg:c.spent-a3}}).sort((a,b)=>b.spent-a.spent);
  const movers=rows.filter(r=>Math.abs(r.dAvg)>=10).sort((a,b)=>Math.abs(b.dAvg)-Math.abs(a.dAvg)).slice(0,6);
  const groups={};rows.forEach(r=>{const k=isFixedCat(r.name)?"Debt and fixed bills":isNeedGroup(r.group)?"Essentials":"Lifestyle";groups[k]=(groups[k]||0)+r.spent});
  // recurring: the same store in this month and in at least 2 of the 3 months before, at a similar amount
  const keyOf=t=>storeKey(t.bank||t.desc||"")||shown(t).toUpperCase();
  const before=fullMonthsBefore(ym,3);const seenIn={};
  txns.forEach(t=>{const m=t.date.slice(0,7);if(!before.includes(m)||kindOfTx(t)!=="expense")return;const k=keyOf(t);(seenIn[k]=seenIn[k]||{});(seenIn[k][m]=seenIn[k][m]||[]).push(t.amount)});
  const recurring=[];const rk=new Set();
  exp.forEach(t=>{const k=keyOf(t);if(rk.has(k)||!seenIn[k])return;const ms=Object.values(seenIn[k]);if(ms.length<2)return;
    const close=ms.filter(a=>a.some(x=>Math.abs(x-t.amount)<=Math.max(2,t.amount*.15))).length;if(close<2)return;rk.add(k);recurring.push({name:shown(t),cat:t.cat,amount:t.amount})});
  recurring.sort((a,b)=>b.amount-a.amount);
  const stores={};exp.forEach(t=>{if(t.amount<=0)return;const n=shown(t);const o=stores[n]||(stores[n]={name:n,n:0,amt:0});o.n++;o.amt+=t.amount});
  const topStores=Object.values(stores).sort((a,b)=>b.amt-a.amt).slice(0,6);
  const biggest=exp.filter(t=>t.amount>0).sort((a,b)=>b.amount-a.amount).slice(0,5);
  const small=exp.filter(t=>t.amount>0&&t.amount<SMALL);
  const dow=[0,0,0,0,0,0,0];exp.forEach(t=>{if(t.amount>0)dow[new Date(t.date+"T12:00:00").getDay()]+=t.amount});
  const weekend=dow[0]+dow[5]+dow[6];
  const gl=goals.map(g=>({name:g.name,added:goalAdded(g,ym),bal:goalPlan(g).bal,target:g.target,monthly:g.monthly}));
  const next=shiftMonth(ym,1);const nextBudget=expCats().reduce((s,c)=>s+budgetFor(next,c.name),0);const stretch=nextBudget+goals.reduce((s,g)=>s+(g.monthly||0),0);
  const wins=[];if(st.budget>0&&st.spent<=st.budget)wins.push(`Stayed ${money(st.budget-st.spent,false)} under budget.`);
  rows.filter(r=>r.budget>0&&r.spent<=r.budget*.8&&r.spent>0).slice(0,3).forEach(r=>wins.push(`${r.name}: ${money(r.left,false)} left of ${money(r.budget,false)}.`));
  rows.filter(r=>r.pv>0&&r.spent<r.pv*.75&&r.pv-r.spent>=20).slice(0,2).forEach(r=>wins.push(`${r.name} down ${money(r.pv-r.spent,false)} from last month.`));
  if(rate!=null&&rate>0)wins.push(`Kept ${pct(rate)} of what came in.`);
  const cuts=rows.filter(r=>!isFixedCat(r.name)&&!isNeedGroup(r.group)&&r.spent>0).slice(0,3).map(r=>({name:r.name,amt:Math.max(5,Math.round(r.spent*.15/5)*5),spent:r.spent}));
  const uncat=mt.filter(t=>!t.cat);const unbudgeted=rows.filter(r=>r.budget<=0&&r.spent>0);
  let verdict;if(!st.spent)verdict="Nothing spent this month yet.";else if(st.budget<=0)verdict=`You spent ${money(st.spent,false)}. There was no budget set for this month.`;
  else if(st.spent<=st.budget)verdict=`You spent ${money(st.spent,false)}, ${money(st.budget-st.spent,false)} under your ${money(st.budget,false)} budget.`;
  else verdict=`You spent ${money(st.spent,false)}, ${money(st.spent-st.budget,false)} over your ${money(st.budget,false)} budget${unbudgeted.length?`, partly from things with no budget (${unbudgeted.slice(0,2).map(r=>r.name).join(", ")})`:""}.`;
  return {ym,st,prev,net,prevNet:prev.income-prev.spent,rate,prevRate:prev.income>0?(prev.income-prev.spent)/prev.income*100:null,rows,movers,groups,recurring,topStores,biggest,small,dow,weekend,gl,next,nextBudget,stretch,wins,cuts,uncat,unbudgeted,verdict};
}
function reportHTML(ym){
  const R=reportData(ym),st=R.st,pv=R.prev;const sgn=v=>(v>0?"+":v<0?"−":"")+money(Math.abs(v),false);
  const row=(l,a,b,fmt=v=>money(v,false))=>`<tr><th>${l}</th><td>${a==null?"–":fmt(a)}</td><td>${b==null?"–":fmt(b)}</td><td>${a==null||b==null?"–":fmt===pct?(a-b>=0?"+":"−")+Math.abs(Math.round(a-b))+" pts":sgn(a-b)}</td></tr>`;
  const sec=(n,t,body)=>`<section class="rsec"><h3><span>${n}</span>${t}</h3>${body}</section>`;
  const list=a=>a.length?`<ul>${a.map(x=>`<li>${x}</li>`).join("")}</ul>`:`<p class="sub">Nothing to show.</p>`;
  const D=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  let h=`<div class="report"><p class="rverdict">${esc(R.verdict)}</p>`;
  h+=sec(1,"Snapshot",`<table class="rtab"><thead><tr><th></th><th>${MON[+ym.slice(5)-1]}</th><th>${MON[+shiftMonth(ym,-1).slice(5)-1]}</th><th>Change</th></tr></thead><tbody>${row("Spent",st.spent,pv.spent)}${row("Budget",st.budget,pv.budget)}${row("Income",st.income,pv.income)}${row("Net (income − spent)",R.net,R.prevNet)}${row("Kept",R.rate,R.prevRate,pct)}</tbody></table>`);
  h+=sec(2,"Budget vs actual",R.rows.length?`<table class="rtab"><thead><tr><th>Category</th><th>Budget</th><th>Spent</th><th>Left</th><th></th></tr></thead><tbody>${R.rows.map(r=>`<tr><th>${esc(r.name)}</th><td>${money(r.budget,false)}</td><td>${money(r.spent,false)}</td><td class="${r.left<0?"over":""}">${sgn(r.left)}</td><td><span class="rst ${r.status.replace(/ /g,"").toLowerCase()}">${r.status}</span></td></tr>`).join("")}</tbody></table>`:`<p class="sub">No spending yet.</p>`);
  h+=sec(3,"Trends",list(R.movers.map(r=>`<b>${esc(r.name)}</b> ${money(r.spent,false)}: ${sgn(r.dPrev)} vs last month, ${sgn(r.dAvg)} vs the 3-month average${r.dAvg>0&&r.dPrev>0?" (creeping up)":""}.`)));
  h+=sec(4,"Fixed vs flexible",list(Object.entries(R.groups).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<b>${k}</b>: ${money(v,false)} (${pct(st.spent?v/st.spent*100:0)})`))+`<p class="sub">The room to squeeze is in Lifestyle.</p>`);
  h+=sec(5,"Recurring costs and subscriptions",list(R.recurring.map(r=>`<b>${esc(r.name)}</b> ${money(r.amount)}${r.cat?` · ${esc(r.cat)}`:""}`))+`<p class="sub">Things that also came up in at least 2 of the last 3 months. Keep, cut, or downgrade?</p>`);
  h+=sec(6,"Where the money went",`<h4>Top stores</h4>${list(R.topStores.map(s=>`<b>${esc(s.name)}</b> ${money(s.amt,false)} · ${s.n} time${s.n===1?"":"s"}`))}<h4>5 biggest purchases</h4>${list(R.biggest.map(t=>`<b>${esc(shown(t))}</b> ${money(t.amount)} · ${dName(t.date)}${t.cat?` · ${esc(t.cat)}`:""}`))}`);
  const mx=Math.max(...R.dow,1);
  h+=sec(7,"Habit watch",`${list([`Small purchases under ${money(SMALL,false)}: <b>${R.small.length}</b>, adding up to <b>${money(R.small.reduce((s,t)=>s+t.amount,0),false)}</b>.`,`Fri to Sun: <b>${money(R.weekend,false)}</b> (${pct(st.spent?R.weekend/st.spent*100:0)} of spending).`])}<div class="rdow">${R.dow.map((v,i)=>`<div><i style="height:${Math.round(v/mx*100)}%"></i><span>${D[i]}</span><small>${v?kfmt(v):""}</small></div>`).join("")}</div>`);
  h+=sec(8,"Goals",list(R.gl.map(g=>`<b>${esc(g.name)}</b>: ${g.added?sgn(g.added)+" this month, ":"nothing added this month, "}${money(g.bal,false)} saved${g.target?` of ${money(g.target,false)}`:""}.`)));
  h+=sec(9,"Wins",list(R.wins.map(esc)));
  h+=sec(10,`Plan for ${mName(R.next)}`,`${list(R.cuts.map(c=>`Spend ${money(c.amt,false)} less on <b>${esc(c.name)}</b> (was ${money(c.spent,false)}).`))}<p><b>Need to earn:</b> ${money(R.nextBudget,false)} (next month's budget; debt payments are already in it).<br><b>Stretch goal:</b> ${money(R.stretch,false)} (budget plus savings targets; savings only get money when there's extra).</p>`);
  h+=sec(11,"Data notes",list([...(R.uncat.length?[`${R.uncat.length} transaction${R.uncat.length===1?"":"s"} without a category (${money(R.uncat.reduce((s,t)=>s+Math.abs(t.amount),0),false)}). Sort them so the numbers are complete.`]:[]),...R.unbudgeted.map(r=>`${esc(r.name)} had spending (${money(r.spent,false)}) but no budget.`)]));
  return h+`</div>`;
}
const REPORT_CSS=`body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#2A2522;background:#F4F1ED;max-width:760px;margin:0 auto;padding:28px 18px}h1{font-size:1.6rem;margin:0 0 4px}.sub{color:#857B72;font-size:.85rem}.rverdict{font-size:1.1rem;font-weight:600}.rsec{background:#fff;border-radius:18px;padding:16px 18px;margin:12px 0}.rsec h3{margin:0 0 8px;font-size:1.05rem}.rsec h3 span{color:#857B72;margin-right:8px}h4{margin:10px 0 4px;font-size:.9rem}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:6px 4px;border-bottom:1px solid #EEE8E1;font-size:.88rem}th:first-child{text-align:left;font-weight:600}thead th{color:#857B72;font-weight:600}.over{color:#B4452F}.rst{font-size:.75rem;padding:2px 8px;border-radius:99px;background:#EEE8E1}.rst.over{background:#F6DCD5}.rst.close{background:#F4E6C8}ul{margin:4px 0;padding-left:20px}.rdow{display:flex;gap:6px;height:110px;align-items:flex-end;margin-top:10px}.rdow div{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;font-size:.72rem;color:#857B72}.rdow i{display:block;width:100%;background:#7A6A5B;border-radius:6px 6px 2px 2px;min-height:2px}@media print{body{background:#fff}.rsec{break-inside:avoid;border:1px solid #EEE8E1}}`;
function reportFile(ym){return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(mName(ym))} budget report</title><style>${REPORT_CSS}</style></head><body><h1>${esc(mName(ym))} report</h1><p class="sub">Made by your Budget app on ${esc(dName(TODAY))}. Not encrypted: keep it somewhere private.</p>${reportHTML(ym)}</body></html>`}
function reportCSV(ym){const R=reportData(ym);const q=v=>{v=String(v??"");return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const rows=[["Month","Category","Group","Budget","Spent","Left","Status","Last month","3-month average","Purchases"],...R.rows.map(r=>[ym,r.name,r.group,r.budget.toFixed(2),r.spent.toFixed(2),r.left.toFixed(2),r.status,r.pv.toFixed(2),r.a3.toFixed(2),r.count])];
  rows.push([],["Month","Total spent","Budget","Income","Net"],[ym,R.st.spent.toFixed(2),R.st.budget.toFixed(2),R.st.income.toFixed(2),R.net.toFixed(2)]);
  return rows.map(r=>r.map(q).join(",")).join("\n")}

/* ================= events ================= */
document.addEventListener("click",e=>{
  const el=e.target.closest("[data-a]");if(!el)return;const a=el.dataset.a;const id=Number(el.dataset.id);
  if(!S.loaded&&a!=="retry")return;
  switch(a){
    case "acct":closeLayer();closeSideOverlay();ctx.openAccount();break;
    case "sheetimp":closeSideOverlay();openSheetImport();break;
    case "expcsv":case "expcsvm":{const q=v=>{v=String(v??"");return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};const one=a==="expcsvm";const list=one?txns.filter(t=>t.date.slice(0,7)===S.month):txns;
      const rows=[["Date","Category","Description","Amount","Account","Notes","Source","Bank description"]].concat(list.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(t=>[t.date,t.cat,t.desc,t.amount,t.account,t.notes,t.source,t.bank]));
      saveFile(one?`budget-transactions-${S.month}.csv`:`budget-transactions-${TODAY}.csv`,rows.map(r=>r.map(q).join(",")).join("\n"),"text/csv");toast(`Downloaded ${list.length.toLocaleString()} transactions`);break}
    case "expjson":{const all=ctx.exportAll();saveFile(`budget-backup-${TODAY}.json`,JSON.stringify({app:"budget",version:1,exported:new Date().toISOString(),records:all},null,1),"application/json");toast("Backup downloaded");break}
    case "sheetgo":{if(!SHEET)return;const plan=SHEET;askGone({title:"Replace everything?",lines:[`All ${txns.length.toLocaleString()} transactions, your categories, budgets, rules and goals in the app are <b>deleted</b> and replaced with the ${plan.tx.length.toLocaleString()} from your sheet.`,"If you might want them back, download each month as a CSV first (Menu → Monthly report)."],sure:"I understand everything in the app now will be deleted",button:"Delete and replace",
      run:()=>{SHEET=null;toast(`Importing ${plan.tx.length.toLocaleString()} transactions…`);enqueue("replaceWithSheet",[plan],()=>{S.tab="overview";S.month=curYm();toast(`Done. Your sheet is in, encrypted.`);scheduleSync(50)})}});break}
    case "pmode":case "ptheme":{const p=Object.assign({},ctx.prefs(),a==="pmode"?{mode:el.dataset.v}:{theme:el.dataset.v});PREFS=ctx.applyPrefs(p);enqueue("saveSettings",[{prefs:PREFS}]);refresh();break}
    case "acctdel":{if(!armOnce(el,"Tap again to remove"))return;const v=el.dataset.v;ACCOUNTS=ACCOUNTS.filter(x=>x!==v);enqueue("saveSettings",[{accounts:ACCOUNTS}]);refresh();toast(`Removed ${v}. Its transactions keep their account name.`);break}
    case "retry":$("#main").innerHTML=`<div class="empty">Loading…</div>`;resync(true);break;
    case "drawer":if(isDesk()){const b=document.body;if(b.classList.contains("peek"))b.classList.remove("peek");else b.classList.toggle("sideopen")}else openDrawer();break;
    case "sideclose":closeSideOverlay();break;
    case "back":if(PUSHED>0)history.back();else goHist(-1);break;
    case "mpick":openMonthPicker();break;
    case "alertsetup":closeSideOverlay();openAlertSetup();break;
    case "bankpick":{ALERTS.other=$("#bankother")?.value||ALERTS.other||"";const k=el.dataset.k;ALERTS.keys.has(k)?ALERTS.keys.delete(k):ALERTS.keys.add(k);drawAlertSetup();break}
    case "alertmake":{ALERTS.other=$("#bankother")?.value||"";const extra=BANKLIST.cleanDomains(ALERTS.other);if(!ALERTS.keys.size&&!extra.length){drawAlertSetup("Pick at least one bank, or type the email address your bank's alerts come from.");break}el.disabled=true;ctx.alerts.newToken().then(({token,publicKey})=>{const mod=BANKLIST;ALERTS.made={script:mod.buildScript({...ctx.alerts.config,token,publicKey,search:mod.searchFor([...ALERTS.keys],extra)}),manifest:mod.buildManifest(ctx.alerts.timeZone())};ALERTS.connected=true;drawAlertSetup()}).catch(e=>drawAlertSetup(e.message||String(e)));break}
    case "copyscript":if(ALERTS.made)copyText(ALERTS.made.script,"Script");break;
    case "copyman":if(ALERTS.made)copyText(ALERTS.made.manifest,"Settings file");break;
    case "alertpull":pullAlerts(true);alertStatus();break;
    case "unreadlist":openOv("unread");break;
    case "unreaddel":{const id=el.dataset.id;UNREAD=UNREAD.filter(m=>m.id!==id);ctx.backend.call("dismissUnread",[[id]]);drawOv();break}
    case "unreadcopy":{const m=UNREAD.find(x=>x.id===el.dataset.id);if(!m)break;const t=`Bank alert the budget app couldn't read\nFrom: ${m.from}\nSubject: ${m.subject}\n\n${m.body}`;
      navigator.clipboard.writeText(t).then(()=>toast("Copied. Remove anything private, like card or account numbers, before sending it.")).catch(()=>{saveFile("unread-alert.txt",t,"text/plain");toast("Saved as a file. Remove anything private before sending it.")});break}
    case "unreadadd":{const m=UNREAD.find(x=>x.id===el.dataset.id);if(!m)break;const am=/\$\s?([\d,]+\.\d{2})/.exec(m.subject+" "+m.body);closeOv();openEdit(null);draft.date=localDayOf(m.at);draft.abs=am?am[1].replace(/,/g,""):"";draft.notes="";draft._unread=m.id;drawEdit();break}
    case "alertoff":{if(!el.dataset.ok){askGone({title:"Turn off bank alerts?",lines:["Your Gmail script stops working right away, and its key is deleted. Setting up again later means pasting a new script into Google."],button:"Turn off",run:()=>reclick(el)});return}ctx.alerts.disconnect().then(()=>{ALERTS.connected=false;toast("Bank alerts turned off. You can delete the script in Google too.");refresh()}).catch(e=>toast(e.message||String(e)));break}
    case "report":closeLayer();closeSideOverlay();openOv("report",el.dataset.m||(S.month===curYm()&&hasData(shiftMonth(S.month,-1))?shiftMonth(S.month,-1):S.month));break;
    case "rpmonth":S.ov.arg=el.dataset.m;$("#ov .ov")&&($("#ov .ov").scrollTop=0);drawOv();break;
    case "rpdl":saveFile(`budget-report-${el.dataset.m}.html`,reportFile(el.dataset.m),"text/html");toast("Report downloaded");break;
    case "rpcsv":saveFile(`budget-report-${el.dataset.m}.csv`,reportCSV(el.dataset.m),"text/csv");toast("Spreadsheet downloaded");break;
    case "mpyear":openMonthPicker(el.dataset.y);break;
    case "mstep":S.month=shiftMonth(S.month,+el.dataset.d);if(S.tab==="activity")S.act.when="month";S.sel.clear();actShown=LIMIT;refresh();break;
    case "fwd":goHist(1);break;
    case "find":closeSideOverlay();openFind();break;
    case "fgo":{const r=FIND.res[+el.dataset.i];if(r){closeLayer();r.run()}}break;
    case "pin":S.pinned=!S.pinned;try{localStorage.setItem("budget-side",S.pinned?"pinned":"hidden")}catch(e){}closeSideOverlay();applySide();renderSide();setTimeout(()=>{for(const k in CH)delete CH[k];refresh()},30);break;
    case "sideyear":{const y=el.dataset.y;S.sideYears.has(y)?S.sideYears.delete(y):S.sideYears.add(y);renderSide()}break;
    case "gomonth":S.month=el.dataset.m;if(el.dataset.ovr)S.ovr=el.dataset.ovr;if(S.tab==="activity")S.act.when="month";S.sel.clear();actShown=LIMIT;closeLayer();if(!S.pinned)closeSideOverlay();refresh();window.scrollTo(0,0);break;
    case "tab":if(el.dataset.t==="settings")alertStatus();if(el.dataset.t==="budget"&&S.tab!=="budget")S.bview="budget";closeLayer();if(!S.pinned)closeSideOverlay();if(S.tab==="budget"&&el.dataset.t!=="budget"&&bdirty(S.month))toast("Budget changes aren't saved yet. They'll wait for you on the Budget tab.");S.tab=el.dataset.t;S.selecting=false;S.sel.clear();actShown=LIMIT;closeOv();refresh();window.scrollTo(0,0);break;
    case "add":if(!S.pinned)closeSideOverlay();openEdit(null);break;
    case "import":openOv("import");break;
    case "needs":S.tab="activity";Object.assign(S.act,{when:"month",kind:"all",uncat:true,cat:"",q:""});actShown=LIMIT;refresh();window.scrollTo(0,0);break;
    case "actwhen":S.act.when=el.dataset.w;S.sel.clear();actShown=LIMIT;refresh();break;
    case "actkind":S.act.kind=el.dataset.k;S.sel.clear();actShown=LIMIT;refresh();break;
    case "actclear":Object.assign(S.act,{kind:"all",uncat:false,cat:"",q:""});S.sel.clear();actShown=LIMIT;refresh();break;
    case "actuncat":S.act.uncat=!S.act.uncat;S.sel.clear();actShown=LIMIT;refresh();break;
    case "actmonth":S.month=shiftMonth(S.month,+el.dataset.d);S.act.when="month";S.sel.clear();actShown=LIMIT;refresh();break;
    case "actopen":{const d=el.dataset;closeOv();closeLayer();S.tab="activity";if(d.m)S.month=d.m;Object.assign(S.act,{when:"month",kind:d.k||"all",uncat:false,cat:d.c||"",q:""});S.selecting=false;S.sel.clear();actShown=LIMIT;refresh();window.scrollTo(0,0)}break;
    case "ins":S.ins=el.dataset.v;refresh();break;
    case "ovr":S.ovr=el.dataset.v;refresh();break;
    case "ins-save":S.tab="insights";S.ins="save";refresh();window.scrollTo(0,0);break;
    case "cmp":S.cmp=el.dataset.v;refresh();break;
    case "catdetail":openOv("cat",el.dataset.c);break;
    case "manage":closeOv();S.tab="budget";S.bview="cats";refresh();window.scrollTo(0,0);break;
    case "bview":if(S.bedit&&bdirty(S.month)){toast("Save or discard your budget changes first");return}S.bview=el.dataset.v;S.bedit=false;refresh();break;
    case "chartpick":{const c=CH[el.dataset.id];if(!c||!(c.o.pick||c.o.drill)||c.lastI==null)break;if(lastPtr==="touch"&&c.prevI!==c.lastI){c.prevI=c.lastI;break}
      if(c.o.drill){c.o.drill(c.lastI,c.lastHl,c.vis);break}
      S.month=c.o.pick[c.lastI];S.tab="overview";S.ovr="m";closeOv();refresh();window.scrollTo(0,0)}break;
    case "go":{const d=el.dataset;closeOv();closeLayer();if(d.t)S.tab=d.t;if(d.t==="budget")S.bview="budget";if(d.s)Object.assign(S.act,{when:"month",kind:d.s,uncat:false,cat:"",q:""});if(d.c)Object.assign(S.act,{when:"all",kind:"all",uncat:false,cat:d.c,q:""});if(d.i)S.ins=d.i;if(d.m)S.month=d.m;if(d.o)S.ovr=d.o;actShown=LIMIT;refresh();window.scrollTo(0,0)}break;
    case "restore":restoreTrash([el.dataset.tid]);break;
    case "restoreall":restoreTrash(trash.map(t=>t.tid));break;
    case "purge":{const tid=el.dataset.tid;const t=trash.find(x=>x.tid===tid);askGone({title:"Delete forever?",lines:[`<b>${esc(t?.desc||t?.bank||"This transaction")}</b>${t?` · ${money(t.amount)}`:""} will be gone for good. It won't be in Trash any more.`],button:"Delete forever",run:()=>purgeTrashNow([tid])});break}
    case "emptytrash":{const n=trash.length;askGone({title:"Empty the trash?",lines:[`All ${n} transaction${n===1?"":"s"} in Trash will be gone for good.`],sure:`Yes, delete all ${n} for good`,button:"Empty trash",run:()=>purgeTrashNow(null)});break}
    case "newcatin":openCatSheet(el.dataset.g||"",el.dataset.k||"expense");break;
    case "grename":openGroupSheet(el.dataset.g);break;
    case "gremove":openGroupRemove(el.dataset.g);break;
    case "billsyes":{const bc=billsCandidates();bc.forEach(c=>{catOp("setCategoryGroup",[c.name,"Bills"],()=>{c.group="Bills";c.realGroup="Bills";if(!GROUPS.find(x=>x.g==="Bills")){const k=GROUPS.findIndex(x=>x.k!=="expense");GROUPS.splice(k<0?GROUPS.length:k,0,{g:"Bills",k:"expense",color:GPAL[GROUPS.length%GPAL.length]})}})});toast(`Moved ${bc.length} into Bills`);break}
    case "billsno":try{localStorage.setItem("budget.billsTip","no")}catch{}refresh();break;
    case "cfixed":{const c=catBy(el.dataset.c);if(!c)break;const on=!c.fixed;catOp("setCategoryFixed",[c.name,on],()=>{c.fixed=on},on?`${c.name} is a fixed bill now`:`${c.name} is flexible now`);break}
    case "tour":openTour(false);break;
    case "installnow":if(INSTALL_EVT){const ev=INSTALL_EVT;INSTALL_EVT=null;ev.prompt();ev.userChoice?.then(r=>{if(r.outcome==="accepted")toast("Installed. Look for it on your home screen or dock.");if(SU)drawTour()}).catch(()=>{})}break;
    case "news":showWhatsNew(true);break;
    case "tournext":if(SU.tour<TOUR.length-1){SU.tour++;drawTour()}else if(SU.thenSetup){SU.step=0;drawSetup()}else{closeLayer();SU=null}break;
    case "tourback":SU.tour=Math.max(0,SU.tour-1);drawTour();break;
    case "tourskip":if(SU.thenSetup){SU.step=0;drawSetup()}else{closeLayer();SU=null}break;
    case "sunext":if(SETUP_STEPS[SU.step]==="cats"&&!suList().length){toast("Pick at least one category");break}SU.step++;drawSetup();$(".onb")?.scrollTo(0,0);break;
    case "suback":SU.step=Math.max(0,SU.step-1);drawSetup();break;
    case "suskip":if(!armOnce(el,"Tap again to skip"))break;closeLayer();SETUP_DONE=true;enqueue("applySetup",[null]);SU=null;break;
    case "sudone":finishSetup(el.dataset.then||"");break;
    case "setup":openSetup();break;
    case "cside":{const c=catBy(el.dataset.c);if(!c)break;const on=el.dataset.v==="1";catOp("setCategorySide",[c.name,on],()=>{c.group=on?SIDE:(c.realGroup||expGroups()[0]?.g||"Other");if(!on&&!GROUPS.find(x=>x.g===c.group)){const k=GROUPS.findIndex(x=>x.k!=="expense");GROUPS.splice(k<0?GROUPS.length:k,0,{g:c.group,k:"expense",color:GPAL[GROUPS.length%GPAL.length]})}},on?`${c.name} is kept on the side now`:`${c.name} counts in spending again`);break}
    case "debtnew":openDebtSheet(null);break;
    case "debtedit":openDebtSheet(el.dataset.r);break;
    case "debtdel":{const r=el.dataset.r;const dd=DEBTS.find(x=>x.row===r);if(!el.dataset.ok){askGone({title:"Delete this debt?",lines:[`<b>${esc(dd?.name||"This debt")}</b> and its balance, rate and due date will be deleted. Its budget category and payments stay.`],button:"Delete debt",run:()=>reclick(el)});break}DEBTS=DEBTS.filter(x=>x.row!==r);clearUndo();refresh();toast("Debt deleted. Its category and payments stay.");enqueue("deleteDebt",[r],()=>scheduleSync(300));break}
    case "domerge":{const from=el.dataset.f,to=el.dataset.to;closeLayer();doMerge(from,to)}break;
    case "expand":openOv("chart",el.dataset.chart);break;
    case "closeov":backOv();break;
    case "closeall":closeOv();break;
    case "drillspec":try{openDrill(JSON.parse(el.dataset.spec))}catch(err){}break;
    case "searchfor":closeOv();S.tab="activity";S.act={when:"all",kind:"all",uncat:false,q:el.dataset.q,cat:"",sort:"date_desc"};refresh();window.scrollTo(0,0);break;
    case "more":actShown+=LIMIT;drawActList();break;
    case "select-toggle":S.selecting=!S.selecting;S.sel.clear();refresh();break;
    case "row":if(S.selecting&&!S.ov){S.sel.has(id)?S.sel.delete(id):S.sel.add(id);drawActList();renderBulk()}else openEdit(id);break;
    case "pick":e.stopPropagation();if(S.selecting&&!S.ov){S.sel.has(id)?S.sel.delete(id):S.sel.add(id);drawActList();renderBulk()}else openEdit(id,true);break;
    case "quick":e.stopPropagation();setCats([id],el.dataset.c,`Filed as ${el.dataset.c}`);break;
    case "pickcat":{const cb=pickCb;closeLayer();cb&&cb(el.dataset.c)}break;
    case "selall":{const vis=actRows().slice(0,actShown).map(t=>t.id);const all=vis.every(v=>S.sel.has(v));vis.forEach(v=>all?S.sel.delete(v):S.sel.add(v));drawActList();renderBulk()}break;
    case "bulkcat":openPicker(`Set category for ${S.sel.size}`,c=>{const ids=[...S.sel];S.sel.clear();S.selecting=false;setCats(ids,c,`${ids.length} filed as ${c}`)});break;
    case "bulkdel":if(!armOnce(el,`Delete ${S.sel.size}?`))return;{const ids=new Set(S.sel);S.sel.clear();S.selecting=false;commit(txns.filter(t=>ids.has(t.id)).map(t=>({before:t,after:null})),`Deleted ${ids.size}`)}break;
    case "close":closeLayer();break;
    case "ecat":readDraft();setDraftCat(draft.cat===el.dataset.c?"":el.dataset.c);drawEdit();break;
    case "edir":readDraft();draft.dir=el.dataset.v;drawEdit();break;
    case "esave":saveDraft();break;
    case "edel":if(!armOnce(el,"Tap again to delete"))return;{const o=draft.orig;closeLayer();commit([{before:o,after:null}],"Deleted")}break;
    case "undo":undo();break;
    case "gonego":{const o=GONE;GONE=null;closeLayer();if(o)o.run();break}
    case "bedit":if(S.bedit&&bdirty(S.month)){toast("Save or discard your changes first");return}S.bedit=!S.bedit;S.bnote=null;refresh();break;
    case "estimate":estimate();break;
    case "copy-budget":{const prev=shiftMonth(S.month,-1);const d=S.bdraft[S.month]={};expCats().forEach(c=>d[c.name]=budgetFor(prev,c.name));S.bnote={m:S.month,t:`Copied from ${mName(prev)}. Nothing is saved until you tap Save.`};refresh()}break;
    case "bsave":saveBudgetNow();break;
    case "bdiscard":delete S.bdraft[S.month];S.bnote=null;refresh();toast("Changes discarded");break;
    case "default-budget":{const vals={};expCats().forEach(c=>vals[c.name]=budgetFor(S.month,c.name));catOp("setDefaultBudgets",[vals],()=>{Object.assign(defaults,vals)},"Saved as your default budgets")}break;
    case "delcat":{const i=Number(el.dataset.i);const c=cats[i];const n=txns.filter(t=>t.cat===c.name).length;const k=G(c.group).k;
      if(k!=="expense"&&k!=="side"){if(n&&!el.dataset.ok){askGone({title:`Remove ${c.name}?`,lines:[`Its ${n} transaction${n===1?"":"s"} stay, but lose this category and will need one again.`,`To keep them labelled, use “Merge into…” instead.`],button:"Remove",run:()=>reclick(el)});return}catOp("deleteCategory",[c.name],()=>{txns=txns.map(t=>t.cat===c.name?{...t,cat:""}:t);rules=rules.filter(r=>r.cat!==c.name);cats.splice(i,1)},`Removed ${c.name}`);break}
      if(n){c.archived=curYm();refresh();pushUndo({arch:c.name,msg:`stop using ${c.name}`});toast(`${c.name} is no longer used. Its ${n} old transaction${n===1?"":"s"} keep it.`,true);enqueue("archiveCategory",[c.name,true],()=>scheduleSync(300));break}
      const snap={name:c.name,group:c.realGroup||c.group,fixed:c.fixed,color:c.color,def:defaults[c.name]||0};
      cats.splice(i,1);delete defaults[c.name];refresh();pushUndo({readd:snap,msg:`remove ${c.name}`});toast(`Removed ${c.name}`,true);enqueue("deleteCategory",[c.name],()=>scheduleSync(300));break}
    case "catback":{const c=catBy(el.dataset.c);if(!c)break;catOp("archiveCategory",[c.name,false],()=>{c.archived=""},`${c.name} is back in your budget`);break}
    case "delrule":{const r=rules[Number(el.dataset.i)];if(!r.row){toast("Still saving that rule — try again in a moment.");return}catOp("deleteRule",[r.row,r.kw],()=>{rules=rules.filter(x=>x!==r)},"Rule removed")}break;
    case "reapply":enqueue("reapplyRulesApp",[],n=>{toast(n?`Rules filed ${n} transaction${n>1?"s":""}`:"No uncategorized rows matched a rule");scheduleSync(200)});toast("Applying rules…");break;
    case "doimport":doImport();break;
    case "range":S.range=el.dataset.r==="all"?"all":+el.dataset.r;refresh();break;
    case "lg":{const s=hiddenSet(el.dataset.key);s.has(el.dataset.s)?s.delete(el.dataset.s):s.add(el.dataset.s);redrawCharts()}break;
    case "lgall":hiddenSet(el.dataset.key).clear();redrawCharts();break;
    case "lgnone":{const s=hiddenSet(el.dataset.key);expCats().forEach(c=>s.add(c.name));redrawCharts()}break;
    case "goal":openOv("goal",el.dataset.g);break;
    case "newgoal":openNewGoal();break;
    case "gquick":goalMove(el.dataset.g,+el.dataset.v,"in");break;
    case "gmove":openGoalMove(el.dataset.g,el.dataset.dir);break;
    case "mset":{const i=$("#m-amt");if(i){i.value=(+el.dataset.v).toFixed(2);i.focus()}}break;
    case "gdel":{const g=goalBy(el.dataset.g);const n=g?goalTx(g).length:0;if(!el.dataset.ok){askGone({title:"Delete this goal?",lines:[`<b>${esc(el.dataset.g)}</b> and its target will be deleted.`,n?`Its ${n} entr${n===1?"y":"ies"} stay, but lose their category and will need one again.`:"Nothing has been put in it yet."],button:"Delete goal",run:()=>reclick(el)});return}
      closeOv();catOp("deleteGoal",[el.dataset.g],()=>{const nm=el.dataset.g;goals=goals.filter(x=>x.name!==nm);cats=cats.filter(c=>c.name!==nm);txns=txns.map(t=>t.cat===nm?{...t,cat:""}:t)},"Goal deleted")}break;
  }
});
document.addEventListener("submit",e=>{
  const f=e.target;const a=f.dataset.a;e.preventDefault();
  if(a==="acctadd"){const v=$("#acct-new").value.trim();if(!v)return;if(ACCOUNTS.includes(v)){toast(`${v} is already there`);return}ACCOUNTS=ACCOUNTS.concat(v);enqueue("saveSettings",[{accounts:ACCOUNTS}]);refresh();toast(`Added ${v}`);setTimeout(()=>$("#acct-new")?.focus(),30);return}
  if(a==="addcat"){const name=$("#newcat").value.trim();if(!name)return;if(catBy(name)){toast(`${name} already exists`);return}
    const [kind,group]=$("#newgroup").value.split("|");
    catOp("addCategory",[name,kind,group],()=>{cats.push({name,group:kind==="expense"?group:"Income",color:"var(--c"+(cats.length%10+1)+")"})},`Added ${name}`);
    setTimeout(()=>$("#newcat")?.focus(),30);}
  if(a==="newgoalform"){if(saveGoalFrom(null))closeLayer()}
  if(a==="debtform"){saveDebtForm();return}
  if(a==="suadd"&&SU){const n=$("#su-new").value.trim();if(!n)return;if(suFind(n)||catBy(n)&&!SU.picks[n]){toast(`${n} is already there`);return}SU.picks[n]={name:n,group:$("#su-newg").value,on:true,fixed:false,side:false,def:0};drawSetup();setTimeout(()=>$("#su-new")?.focus(),30);return}
  if(a==="gremoveform"){const from=$("#gx-old").value,to=$("#gx-to").value;if(!to)return;closeLayer();catOp("renameGroup",[from,to],()=>{cats.forEach(c=>{if(c.group===from){c.group=to;c.realGroup=to}});GROUPS=GROUPS.filter(x=>x.g!==from)},`Moved everything in ${from} to ${to}`);return}
  if(a==="newcatform"){const name=$("#nc-name").value.trim();const kind=$("#nc-kind").value;let group=$("#nc-group").value;if(group==="__new")group=$("#nc-newgroup").value.trim();
    const budget=parseFloat(($("#nc-budget").value||"").replace(/[$,\s]/g,""))||0;
    if(!name){toast("Give the category a name");$("#nc-name").focus();return}if(catBy(name)){toast(`${name} already exists`);return}if(kind==="expense"&&!group){toast("Give the new group a name");return}
    closeLayer();addCatLocal(name,kind,group,budget)}
  if(a==="newgroupform"){const i=+$("#ng-i").value;const g=$("#ng-name").value.trim();if(!g){toast("Give the group a name");return}closeLayer();const c=cats[i];
    catOp("setCategoryGroup",[c.name,g],()=>{c.group=g;if(!GROUPS.find(x=>x.g===g)){const k=GROUPS.findIndex(x=>x.k!=="expense");GROUPS.splice(k<0?GROUPS.length:k,0,{g,k:"expense",color:GPAL[GROUPS.length%GPAL.length]})}},`Moved ${c.name} to ${g}`)}
  if(a==="groupform"){const inp=$("#gr-name");const old=inp.dataset.old,nn=inp.value.trim();closeLayer();if(!nn||nn===old)return;
    if(expGroups().some(g=>g.g===nn)){toast(`${nn} already exists`);return}
    catOp("renameGroup",[old,nn],()=>{cats.forEach(c=>{if(c.group===old)c.group=nn});GROUPS.forEach(g=>{if(g.g===old)g.g=nn})},`Group renamed to ${nn}`)}
  if(a==="goalform"){saveGoalFrom(f.dataset.g)}
  if(a==="gmoveform"){const v=parseFloat(($("#m-amt").value||"").replace(/[$,\s]/g,""));if(!(v>0)){toast("Enter an amount above zero");return}
    const nm=f.dataset.g,dir=f.dataset.dir,date=$("#m-date").value||TODAY,acct=$("#m-acct").value;closeLayer();goalMove(nm,v,dir,date,acct)}
});
document.addEventListener("input",e=>{
  if(SU&&(e.target.dataset.a==="sudef"||e.target.dataset.a==="suinc")){const v=parseFloat(String(e.target.value).replace(/[$,\s]/g,""))||0;if(e.target.dataset.a==="suinc")SU.inc=v;else{const p=suFind(e.target.dataset.n);if(p)p.def=v}const t=$("#su-tot");if(t)t.innerHTML=sutot(suList().filter(p=>!p.side).reduce((s,p)=>s+(+p.def||0),0));return}
  if(e.target.id==="q"){S.act.q=e.target.value;actShown=LIMIT;drawActList()}
  if(e.target.dataset.a==="budget"){let t=0;document.querySelectorAll("input[data-a=budget]").forEach(i=>{const v=parseFloat(i.value);t+=isNaN(v)?0:v});const el=$("#btotal");if(el)el.textContent=money(t,false)}
});
document.addEventListener("change",e=>{
  const el=e.target;const a=el.dataset.a;
  if(el.id==="gone-sure"){const b=$("[data-a=gonego]");if(b)b.disabled=!el.checked;return}
  if(a==="supick"&&SU){const p=(el.dataset.w==="school"?SU.school:SU.picks)[el.dataset.n];if(p){p.on=el.checked;el.closest(".pick")?.classList.toggle("on",el.checked)}return}
  if(a==="suschool"&&SU){SU.schoolOn=el.checked;drawSetup();return}
  if(a==="suflag"&&SU){const p=suFind(el.dataset.n);if(p)p[el.dataset.f]=el.checked;return}
  if(a==="pset"){const k=el.dataset.k;const v=k==="lockMin"?Number(el.value):el.value;PREFS=ctx.applyPrefs(Object.assign({},ctx.prefs(),{[k]:v}));setFormat(PREFS);for(const x in NF)delete NF[x];if(k==="lockMin")ctx.rearmLock();enqueue("saveSettings",[{prefs:PREFS}]);refresh();toast("Saved");return}
  if(a==="acctren"){const old=el.dataset.old,v=el.value.trim();if(!v||v===old){el.value=old;return}if(ACCOUNTS.includes(v)){toast(`${v} is already there`);el.value=old;return}ACCOUNTS=ACCOUNTS.map(x=>x===old?v:x);enqueue("renameAccount",[old,v],()=>scheduleSync(200));refresh();toast(`Renamed to ${v}`);return}
  if(el.id==="set-start"){if(!/^\d{4}-\d{2}$/.test(el.value)){el.value=BUDGET_START;return}BUDGET_START=el.value;enqueue("saveSettings",[{budgetStart:el.value}],()=>scheduleSync(200));toast("Saved");return}
  if(el.id==="e-cat"&&draft){readDraft();setDraftCat(el.value);drawEdit();return}
  if(el.id==="fcat"){S.act.cat=el.value;actShown=LIMIT;drawActList()}
  if(el.id==="fsort"){S.act.sort=el.value;drawActList()}
  if(a==="budget"){const v=parseFloat(el.value.replace(/[$,\s]/g,""));if(isNaN(v)||v<0){el.value=Math.round(bval(S.month,el.dataset.c));toast("Budgets need a number, like 250");return}
    (S.bdraft[S.month]=S.bdraft[S.month]||{})[el.dataset.c]=v;const keep=el.id;refresh();document.getElementById(keep)?.focus()}
  if(a==="rename"){const i=Number(el.dataset.i);const old=cats[i].name;const nn=el.value.trim();
    if(!nn||nn===old){el.value=old;return}if(catBy(nn)){el.value=old;toast(`${nn} already exists`);return}
    catOp("renameCategory",[old,nn],()=>{cats[i].name=nn;txns=txns.map(t=>t.cat===old?{...t,cat:nn}:t);rules.forEach(r=>{if(r.cat===old)r.cat=nn});
      [...Object.values(budgets),defaults].forEach(b=>{if(old in b){b[nn]=b[old];delete b[old]}})},`Renamed to ${nn}`)}
  if(el.id==="nc-kind"){const inc=el.value==="income";$("#nc-gwrap").hidden=inc;$("#nc-bwrap").hidden=inc}
  if(el.id==="nc-group"){const nw=$("#nc-newgroup");nw.hidden=el.value!=="__new";if(!nw.hidden)nw.focus()}
  if(a==="cdef"){const v=parseFloat(el.value.replace(/[$,\s]/g,""));const n=el.dataset.c;if(el.value.trim()===""){defaults[n]=0}else if(isNaN(v)||v<0){el.value=defaults[n]||"";toast("Budgets need a number, like 250");return}
    const val=isNaN(v)?0:v;if((defaults[n]||0)===val)return;catOp("setDefaultBudgets",[{[n]:val}],()=>{defaults[n]=val},`${n}: ${money(val,false)}/mo default`)}
  if(a==="overlay"){S.overlay[el.dataset.ch]=+el.value||0;redrawCharts();return}
  if(el.id==="cmpyear"){S.cmpYear=+el.value;refresh();return}
  if(el.id==="cmpa"&&el.value){S.cmpA=el.value;refresh();return}
  if(el.id==="cmpb"&&el.value){S.cmpB=el.value;refresh();return}
  if(a==="merge"){const to=el.value;el.value="";if(to)askMerge(el.dataset.c,to)}
  if(a==="regroup"&&el.value==="__new"){const i=Number(el.dataset.i);el.value=cats[i].group;draft=null;
    $("#layer").innerHTML=sheetHTML("New group",`<div class="field"><label for="ng-name">Group name</label><input class="in" id="ng-name" autocomplete="off" placeholder="e.g. Creative"></div><input type="hidden" id="ng-i" value="${i}"><div class="btnrow"><button class="btn" type="button" data-a="close">Cancel</button><button class="btn primary" type="submit">Move ${esc(cats[i].name)} there</button></div>`,"newgroupform");setTimeout(()=>$("#ng-name")?.focus(),30);return}
  if(a==="regroup"){const i=Number(el.dataset.i);catOp("setCategoryGroup",[cats[i].name,el.value],()=>{cats[i].group=el.value},`Moved to ${el.value}`)}
  if(S.ov&&S.ov.type==="import"){
    if(el.id==="iacct"){IMP.acct=el.value;drawOv()}
    if(el.id==="ihead"){IMP.header=el.checked;drawOv()}
    if(el.id==="id"){IMP.d=+el.value;drawOv()} if(el.id==="is"){IMP.s=+el.value;drawOv()} if(el.id==="ia"){IMP.a=+el.value;drawOv()} if(el.id==="isign"){IMP.sign=el.value;drawOv()}
  }
});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){if($("#layer").innerHTML)closeLayer();else if(document.body.classList.contains("sideopen"))closeSideOverlay();else if(S.ov)backOv()}
  if(e.key==="Enter"&&draft&&$("#e-amt")&&e.target.tagName!=="TEXTAREA"&&e.target.tagName!=="BUTTON"&&e.target.tagName!=="SELECT"&&e.target.type!=="checkbox"){e.preventDefault();saveDraft()}
  if((e.key==="Enter"||e.key===" ")&&e.target.classList&&e.target.classList.contains("tx")){e.preventDefault();e.target.click()}
});

/* ================= Notion-style navigation: history, quick search, shortcuts, hover peek ================= */
const KEYMOD=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?"⌘":"Ctrl ";
const HIST={back:[],fwd:[]};let navPre=null;
const snapNav=()=>JSON.stringify({tab:S.tab,month:S.month,ovr:S.ovr,ins:S.ins,range:S.range,bview:S.bview,act:S.tab==="activity"?S.act:null});
function setNav(js){const o=JSON.parse(js);S.tab=o.tab;S.month=o.month;S.ovr=o.ovr;S.ins=o.ins;S.range=o.range;S.bview=o.bview||"budget";if(o.act)S.act=Object.assign({},S.act,o.act);S.sel.clear();S.selecting=false;actShown=LIMIT;closeOv();closeLayer();refresh();window.scrollTo(0,0)}
function goHist(d){const from=d<0?HIST.back:HIST.fwd,to=d<0?HIST.fwd:HIST.back;if(!from.length)return;to.push(snapNav());setNav(from.pop());updHist()}
function updHist(){const b=$("#hback"),f=$("#hfwd");if(b)b.disabled=!HIST.back.length;if(f)f.disabled=!HIST.fwd.length}
function noteNav(pre){if(!S.loaded||pre==null)return;const now=snapNav();if(now!==pre){HIST.back.push(pre);if(HIST.back.length>60)HIST.back.shift();HIST.fwd.length=0;if(!STANDALONE){try{history.pushState({budget:1},"");PUSHED++}catch(e){}}}updHist()}
/* going back: the browser's own back (Safari edge swipe, Android back button) and, when the app is
   opened from the home screen (no browser back there), a swipe from the left edge */
const STANDALONE=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;let PUSHED=0;
function doBack(){if($("#layer").innerHTML){closeLayer();return}if($("#side")&&document.body.classList.contains("sideopen")){closeSideOverlay();return}if(S.ov){backOv();return}goHist(-1)}
addEventListener("popstate",()=>{if(PUSHED>0)PUSHED--;if(S.loaded)doBack()});
{let sx=0,sy=0,on=false,dx=0;const sh=()=>$("#shell");
 document.addEventListener("touchstart",e=>{const t=e.touches[0];on=STANDALONE&&S.loaded&&e.touches.length===1&&t.clientX<=24;sx=t.clientX;sy=t.clientY;dx=0},{passive:true});
 document.addEventListener("touchmove",e=>{if(!on)return;const t=e.touches[0];dx=t.clientX-sx;if(Math.abs(t.clientY-sy)>Math.max(40,dx)){on=false;const el=sh();if(el)el.style.transform="";return}const el=sh();if(el&&dx>0){el.style.transition="none";el.style.transform=`translateX(${Math.min(dx*.4,60)}px)`}},{passive:true});
 document.addEventListener("touchend",()=>{const el=sh();if(el){el.style.transition="transform .18s ease";el.style.transform=""}if(on&&dx>70)doBack();on=false},{passive:true});}
document.addEventListener("click",e=>{const el=e.target.closest&&e.target.closest("[data-a]");navPre=el&&!["back","fwd"].includes(el.dataset.a)&&S.loaded?snapNav():null},true);
document.addEventListener("click",()=>{if(navPre!=null){noteNav(navPre);navPre=null}});

const FIND={q:"",i:0,res:[]};
function findResults(q){
  const out=[];const ql=q.trim().toLowerCase();const add=(group,label,hint,run,icon)=>out.push({group,label,hint,run,icon});
  const go=(fn)=>()=>{const pre=snapNav();fn();refresh();window.scrollTo(0,0);noteNav(pre)};
  const pages=[["overview","Overview"],["activity","Activity"],["budget","Budget"],["insights","Insights"],["goals","Goals"],["trash","Trash"+(trash.length?` (${trash.length})`:"")]];
  const acts=[["New transaction","N",()=>openEdit(null)],["New category","",()=>openCatSheet(expGroups()[0]?.g||"","expense")],["Categories & rules","",go(()=>{S.tab="budget";S.bview="cats"})],["Back to "+mName(curYm()),"",go(()=>{S.month=curYm()})],["Import a statement","",()=>{const b=document.querySelector('[data-a=import]');b&&b.click()}],[S.pinned?"Hide sidebar":"Keep sidebar open",KEYMOD+"\\",()=>{const b=document.querySelector('[data-a=pin]');b&&b.click()}],["What's changed in my spending?","",go(()=>{S.tab="insights";S.ins="save"})],["Compare with last year","",go(()=>{S.tab="insights";S.ins="compare"})],["Transactions that need a category","",go(()=>{S.tab="activity";Object.assign(S.act,{when:"all",kind:"all",uncat:true,cat:"",q:""})})]];
  if(!ql){pages.forEach(([k,l])=>add("Go to",l,S.tab===k?"current":"",go(()=>{S.tab=k})));acts.forEach(([l,h,r])=>add("Actions",l,h,r));return out}
  pages.forEach(([k,l])=>{if(l.toLowerCase().includes(ql))add("Go to",l,"",go(()=>{S.tab=k}))});
  acts.forEach(([l,h,r])=>{if(l.toLowerCase().includes(ql))add("Actions",l,h,r)});
  // months: "march 2025", "mar 25", "2025-03", "2024"
  const months=new Set(Object.keys(agg()).concat(WINDOW||[]));const toks=ql.split(/[\s,/-]+/).filter(Boolean);
  [...months].sort().reverse().forEach(ym=>{const full=mName(ym).toLowerCase(),sh=mName(ym,true).toLowerCase(),y=ym.slice(0,4),yy=ym.slice(2,4);
    const ok=ql===ym||toks.every(t=>full.split(" ")[0].startsWith(t)||sh.startsWith(t)||y===t||yy===t||t===String(+ym.slice(5)));if(ok&&out.filter(r=>r.group==="Months").length<6)add("Months",mName(ym),hasData(ym)?money(stats(ym).spent,false)+" spent":"",go(()=>{S.month=ym;S.ovr="m";if(S.tab==="goals")S.tab="overview"}))});
  cats.filter(c=>c.name.toLowerCase().includes(ql)).slice(0,6).forEach(c=>add("Categories",c.name,c.group,()=>openOv("cat",c.name)));
  goals.filter(g=>g.name.toLowerCase().includes(ql)).slice(0,4).forEach(g=>add("Goals",g.name,"",()=>openOv("goal",g.name)));
  const num=parseFloat(ql.replace(/[$,]/g,""));
  const tx=txns.filter(t=>(shown(t)+" "+(t.bank||"")+" "+(t.cat||"")+" "+(t.notes||"")).toLowerCase().includes(ql)||(!isNaN(num)&&Math.abs(Math.abs(t.amount)-num)<.005)).sort((a,b)=>b.date.localeCompare(a.date));
  tx.slice(0,8).forEach(t=>add("Transactions",shown(t),`${dName(t.date)} · ${money(t.amount)}`,()=>openEdit(t.id)));
  if(tx.length>8)add("Transactions",`See all ${tx.length} matches in Activity`,"",go(()=>{S.tab="activity";Object.assign(S.act,{when:"all",kind:"all",uncat:false,cat:"",q:q.trim()})}));
  return out}
function openFind(){FIND.q="";FIND.i=0;draft=null;
  $("#layer").innerHTML=`<div class="scrim lite" data-a="close"></div><div class="palwrap"><div class="pal" role="dialog" aria-modal="true" aria-label="Search"><div class="palin"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg><input id="findq" placeholder="Search transactions, months, categories, or jump anywhere…" autocomplete="off" spellcheck="false"><kbd>esc</kbd><button class="x" type="button" data-a="close" aria-label="Close">${CLOSE}</button></div><div class="palres" id="palres"></div><div class="palfoot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>N</kbd> new</span><span><kbd>${KEYMOD}[</kbd> back</span><span><kbd>${KEYMOD}\\</kbd> sidebar</span></div></div></div>`;
  drawFind();const q=$("#findq");if(q)q.focus()}
function drawFind(){const box=$("#palres");if(!box)return;FIND.res=findResults(FIND.q);if(FIND.i>=FIND.res.length)FIND.i=Math.max(0,FIND.res.length-1);
  let g="",h="";FIND.res.forEach((r,i)=>{if(r.group!==g){g=r.group;h+=`<div class="palg">${esc(g)}</div>`}h+=`<button class="palr" data-a="fgo" data-i="${i}" aria-selected="${i===FIND.i}"><span>${esc(r.label)}</span>${r.hint?`<span class="sub">${esc(r.hint)}</span>`:""}</button>`});
  box.innerHTML=h||`<div class="sub" style="padding:18px">Nothing matches “${esc(FIND.q)}”.</div>`;const s=box.querySelector('[aria-selected="true"]');if(s)s.scrollIntoView({block:"nearest"})}
document.addEventListener("input",e=>{if(e.target.id==="findq"){FIND.q=e.target.value;FIND.i=0;drawFind()}});
document.addEventListener("mousemove",e=>{const r=e.target.closest&&e.target.closest(".palr");if(r&&+r.dataset.i!==FIND.i){FIND.i=+r.dataset.i;document.querySelectorAll(".palr").forEach(x=>x.setAttribute("aria-selected",+x.dataset.i===FIND.i))}},{passive:true});
document.addEventListener("keydown",e=>{
  const typing=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable;const mod=e.metaKey||e.ctrlKey;
  if(e.target.id==="findq"){
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();const n=FIND.res.length;if(n){FIND.i=(FIND.i+(e.key==="ArrowDown"?1:-1)+n)%n;drawFind()}return}
    if(e.key==="Enter"){e.preventDefault();const r=FIND.res[FIND.i];if(r){closeLayer();r.run()}return}
  }
  if(!S.loaded)return;
  if(mod&&(e.key==="k"||e.key==="K")){e.preventDefault();if($("#findq"))closeLayer();else{closeSideOverlay();openFind()}return}
  if(mod&&e.key==="\\"){e.preventDefault();const b=document.querySelector('[data-a=pin]');if(isDesk()&&b)b.click();return}
  if((mod&&e.key==="[")||(e.altKey&&e.key==="ArrowLeft")){e.preventDefault();goHist(-1);return}
  if((mod&&e.key==="]")||(e.altKey&&e.key==="ArrowRight")){e.preventDefault();goHist(1);return}
  if(typing||mod||e.altKey||$("#layer").innerHTML)return;
  if(e.key==="n"||e.key==="N"){e.preventDefault();openEdit(null)}
  else if(e.key==="/"){e.preventDefault();openFind()}
});
/* hover the left edge to peek at the sidebar when it's hidden (like Notion) */
(function(){let t=null;const hot=document.querySelector(".sidehot"),side=document.querySelector("#side");if(!hot||!side)return;
  const open=()=>{if(S.pinned||!isDesk())return;clearTimeout(t);document.body.classList.add("sideopen","peek")};
  const close=()=>{clearTimeout(t);t=setTimeout(()=>{if(document.body.classList.contains("peek"))document.body.classList.remove("sideopen","peek")},260)};
  hot.addEventListener("mouseenter",open);hot.addEventListener("mouseleave",close);side.addEventListener("mouseenter",()=>{if(document.body.classList.contains("peek"))clearTimeout(t)});side.addEventListener("mouseleave",close);
})();
let rsz=null,lastW=document.documentElement.clientWidth;window.addEventListener("resize",()=>{clearTimeout(rsz);rsz=setTimeout(()=>{const w=document.documentElement.clientWidth;if(!isDesk())closeSideOverlay();if(Math.abs(w-lastW)>40&&S.loaded&&!busyUI()){lastW=w;refresh()}},250)});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.loaded){if(freshDay())refresh();scheduleSync(100);pullAlerts()}});
setTimeout(()=>{alertStatus();loadUnread();pullAlerts()},1500);setInterval(()=>{if(S.loaded&&!document.hidden)pullAlerts()},120000);
setInterval(()=>{if(S.loaded&&!document.hidden&&freshDay())refresh()},60000);
window.addEventListener("beforeunload",e=>{if(Q.length||busy){e.preventDefault();e.returnValue=""}});

/* ================= start: show the last copy instantly, then load fresh ================= */
resync(true);

ctx.onStoreChange(()=>scheduleSync(600));
return {refresh:()=>scheduleSync(50)};
}
