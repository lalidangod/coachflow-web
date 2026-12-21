export const LIMIT=24*1024*1024;
export const fresh=()=>({clients:[],groups:{},payments:[],scheduleChanges:[],trials:[],unpaidIndividual:[],competitions:[],plans:[],templates:[],retentionDays:14,retentionMisses:2,noticeHour:9,noticeMinute:0,photos:{}});
export const clone=x=>JSON.parse(JSON.stringify(x));
export const today=()=>ymd(new Date());
export function ymd(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;let d=new Date(s+'T12:00:00');return !isNaN(d)&&ymd(d)===s}
export function plus(s,n){let d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)}
export const weekday=s=>{let n=new Date(s+'T12:00:00').getDay();return n||7};
export const active=x=>(x.state||'active')==='active';
export const uuid=()=>crypto.randomUUID();
export function id(db){return Math.max(Date.now(),...db.clients.flatMap(x=>[Number(x.id)||0,Number(x.package)||0]),...db.payments.map(x=>Number(x.package)||0))+1}
export function money(s){if(typeof s==='number')s=String(s);s=String(s).trim().replace(',','.');if(!s)return 0;if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))throw Error('Укажите корректную сумму');let [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'))}
export const rub=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:2}).format((Number(n)||0)/100);
export const groups=db=>Object.keys(db.groups).filter(g=>g&&g!=='Все'&&g!=='Индивидуальные').sort((a,b)=>a.localeCompare(b,'ru'));
export function days(db,g){let a=String(db.groups[g]||'1,3,5').split(',').map(Number).filter(x=>x>=1&&x<=7);return a.length?a:[1,3,5]}
export function rule(db,g,d){return db.scheduleChanges.find(r=>Array.isArray(r.groups)&&r.groups.includes(g)&&r.from<=d&&d<=r.to&&days(db,g).includes(weekday(d)))}
export function training(db,g,d){return db.scheduleChanges.some(r=>r.kind==='move'&&r.target===d&&r.groups.includes(g))||(days(db,g).includes(weekday(d))&&!rule(db,g,d))}
export const history=x=>x.history||(x.history={});
export const debt=x=>Object.values(history(x)).filter(r=>r.overdue&&r.status==='yes'&&!r.settledPackage).length;
export function record(x,overdue=false){return {status:overdue?'unmarked':'no',charged:!overdue,group:x.group,package:x.package,...(overdue?{overdue:true}:{})}}
export function setPresent(r,yes){if(!r||r.settledPackage)return false;r.status=yes?'yes':r.overdue?'unmarked':'no';return true}
export function sync(db,now=today()){
 let changed=false;
 for(const x of db.clients){
  if(!validDate(x.start))continue;
  if(!active(x)){if(!x.cursor||x.cursor<now){x.cursor=now;changed=true}continue}
  let d=validDate(x.cursor)?plus(x.cursor,1):x.start;if(d<x.start)d=x.start;
  let guard=0;
  while(d<=now&&guard++<36600){
   if(!x.individualOnly&&!x.frozen&&training(db,x.group,d)&&!history(x)[d]){
    let expired=Number(x.remaining)<=0;history(x)[d]=record(x,expired);
    if(!expired){x.remaining--;x.lastProcessed=d}
   }
   x.cursor=d;d=plus(d,1);changed=true
  }
  // Imported old databases may already have advanced the current day's cursor.
  if(!x.individualOnly&&!x.frozen&&x.start<=now&&x.remaining<=0&&!history(x)[now]&&training(db,x.group,now)&&x.webOverdueInit!==true){history(x)[now]=record(x,true);changed=true}
  if(x.webOverdueInit!==true){x.webOverdueInit=true;changed=true}
 }
 return changed
}
export function endDate(db,x,now=today()){
 if(!active(x)||x.individualOnly||x.frozen||x.remaining<=0)return null;
 let d=validDate(x.cursor)?plus(x.cursor,1):x.start;if(d<x.start)d=x.start;let n=x.remaining,guard=0;
 while(n>0&&guard++<36600){if(training(db,x.group,d))n--;if(n===0)return d;d=plus(d,1)}return null
}
export const member=p=>!p.manualKind&&!p.trial&&!p.individual;
export const rent=p=>p.individual?Math.max(0,Number(p.rent)||0):0;
export const net=p=>(Number(p.amount)||0)-rent(p);
export const entries=db=>[...db.payments,...db.unpaidIndividual.filter(p=>rent(p)>0)];
export const paid=(db,x)=>db.payments.filter(p=>member(p)&&p.package===x.package).reduce((a,p)=>a+p.amount,0);
export function pay(db,x,amount,d=today()){if(amount>0)db.payments.push({paymentId:uuid(),package:x.package,clientId:x.id,client:x.name,group:x.group,date:x.start,subscriptionStart:x.start,paymentDate:d,amount})}
export function renew(db,x,n,start,price,now=today()){
 if(!Number.isInteger(n)||n<1||n>1000||n<debt(x))throw Error('Число занятий должно покрывать задолженность');
 const pkg=id(db),owed=debt(x);
 for(const [d,r] of Object.entries(history(x))){
  if(r.overdue&&r.status==='yes'&&!r.settledPackage)r.settledPackage=pkg;
  else if(r.overdue&&r.status!=='yes'&&d>=start)delete x.history[d]
 }
 Object.assign(x,{package:pkg,total:n,remaining:n-owed,start,cursor:plus(start,-1),price,frozen:false,lastProcessed:'',webOverdueInit:true});pay(db,x,price,now);sync(db,now);
}
export function reconcile(db){let count=0;for(const p of db.payments.filter(member)){
 let match=db.clients.filter(x=>x.package===p.package&&(!p.clientId||p.clientId===x.id)&&!x.individualOnly),start=validDate(p.subscriptionStart)?p.subscriptionStart:match.length===1&&validDate(match[0].start)?match[0].start:null;
 if(start){if(p.date!==start){p.previousFinanceDate??=p.date;p.date=start;count++}p.subscriptionStart=start;delete p.dateUnverified}else p.dateUnverified=true
 }return count}
export function totals(ps){const sum=(list,fn=p=>Number(p.amount)||0)=>list.reduce((a,p)=>a+fn(p),0);let gross=sum(ps),cost=sum(ps,rent);return {gross,rent:cost,net:gross-cost,membership:sum(ps.filter(member)),salary:sum(ps.filter(p=>p.manualKind==='salary')),individual:sum(ps.filter(p=>p.individual)),other:sum(ps.filter(p=>p.manualKind==='other'||p.trial))}}
export function removePayment(db,p,keep=false){if(p.individual&&!p.unpaid&&keep&&!db.unpaidIndividual.some(v=>v.paymentId===p.paymentId))db.unpaidIndividual.push({...p,amount:0,unpaid:true});if(p.unpaid)db.unpaidIndividual=db.unpaidIndividual.filter(v=>v.paymentId!==p.paymentId);else db.payments=db.payments.filter(v=>v.paymentId!==p.paymentId)}
export function normalize(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Неверная копия');
 for(const k of ['clients','payments'])if(!Array.isArray(raw[k]))throw Error('В копии нет '+k);
 if(!raw.groups||typeof raw.groups!=='object'||Array.isArray(raw.groups))throw Error('Некорректные группы');
 const db={...fresh(),...clone(raw)};
 for(const k of ['clients','payments','scheduleChanges','trials','unpaidIndividual','competitions','plans','templates'])if(!Array.isArray(db[k])||db[k].some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('Неверный список '+k);
 if(!db.photos||typeof db.photos!=='object'||Array.isArray(db.photos))throw Error('Некорректные фотографии');
 for(const [k,v] of Object.entries(db.photos))if(!/^[a-f0-9-]{36}$/.test(k)||typeof v!=='string'||v.length>810000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))throw Error('Некорректное фото');
 const seen=new Set();for(const x of db.clients){
  if(!Number.isSafeInteger(x.id)||seen.has(x.id)||typeof x.name!=='string'||!validDate(x.start)||!Number.isInteger(x.remaining)||!Number.isInteger(x.total))throw Error('Некорректная анкета');
  seen.add(x.id);if(!x.history||typeof x.history!=='object'||Array.isArray(x.history))x.history={};
  if(Object.entries(x.history).some(([d,r])=>!validDate(d)||!r||typeof r!=='object'||Array.isArray(r)))throw Error('Некорректная история');
  if(x.photo&&!Object.hasOwn(db.photos,x.photo))throw Error('Нет фотографии из анкеты');
  if(!x.individualOnly&&x.group&&!Object.hasOwn(db.groups,x.group))Object.defineProperty(db.groups,x.group,{value:'1,3,5',writable:true,enumerable:true,configurable:true});
 }
 for(const p of [...db.payments,...db.unpaidIndividual]){if(!validDate(p.date)||!Number.isSafeInteger(p.amount)||p.amount<0||p.rent!==undefined&&(!Number.isSafeInteger(p.rent)||p.rent<0))throw Error('Некорректное поступление');p.paymentId ||= uuid()}
 for(const r of db.scheduleChanges)if(!Array.isArray(r.groups)||!validDate(r.from)||!validDate(r.to)||r.kind==='move'&&!validDate(r.target))throw Error('Некорректное расписание');
 reconcile(db);return db
}
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
async function keyFor(pass,header,usage){const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:header.slice(4,20),iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,[usage])}
export async function encryptBackup(db,pass){if(pass.length<10)throw Error('Пароль: минимум 10 символов');let data=enc.encode(JSON.stringify(db));if(data.length>LIMIT)throw Error('Копия превышает 24 МБ');const header=crypto.getRandomValues(new Uint8Array(32));header.set([67,70,66,50]);const key=await keyFor(pass,header,'encrypt');const payload=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:header.slice(20,32),additionalData:header,tagLength:128},key,data));const out=new Uint8Array(32+payload.length);out.set(header);out.set(payload,32);data.fill(0);return out}
export const isEncrypted=b=>b.length>=4&&b.slice(0,4).join(',')==='67,70,66,50';
export async function decodeBackup(b,pass=''){if(b.length>LIMIT+48)throw Error('Копия больше 24 МБ');let data=b;if(isEncrypted(b)){if(b.length<48)throw Error('Повреждённая копия');const h=b.slice(0,32);try{const key=await keyFor(pass,h,'decrypt');data=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:h.slice(20,32),additionalData:h,tagLength:128},key,b.slice(32)))}catch{throw Error('Неверный пароль или повреждённая копия')}}return normalize(JSON.parse(dec.decode(data)))}
export async function openDB(){return new Promise((ok,fail)=>{const r=indexedDB.open('CoachFlowWeb22',1);r.onupgradeneeded=()=>r.result.createObjectStore('local');r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}
export async function readDB(conn){return new Promise((ok,fail)=>{const r=conn.transaction('local').objectStore('local').get('data');r.onsuccess=()=>ok(r.result||{revision:0,data:fresh()});r.onerror=()=>fail(r.error)})}
export async function writeDB(conn,data,expected){return new Promise((ok,fail)=>{const tx=conn.transaction('local','readwrite'),st=tx.objectStore('local'),r=st.get('data');let rev=expected+1,conflict=false;r.onsuccess=()=>{if((r.result?.revision||0)!==expected){conflict=true;tx.abort();return}st.put({revision:rev,data},'data')};tx.oncomplete=()=>ok(rev);tx.onabort=()=>fail(Error(conflict?'Данные изменились в другом окне. Обновите страницу.':'Не удалось сохранить данные'));tx.onerror=()=>fail(tx.error)})}
