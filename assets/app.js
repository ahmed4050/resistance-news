'use strict';
const SOURCES={aljazeera:'الجزيرة',bbc:'BBC عربي',skynews:'سكاي نيوز',rt:'RT عربي',france24:'فرانس 24',aawsat:'الشرق الأوسط',arabi21:'عربي21',alquds:'القدس العربي',almasirah:'المسيرة',
  ajanews:'الجزيرة',almayadeen:'الميادين',QudsN:'شبكة قدس',alalamarabic:'العالم',alakhbar_news:'الأخبار',newnewsontelegram:'أخبار عاجلة',
  PressTV:'Press TV',MiddleEastMonitor:'Middle East Monitor',suppressednews:'Suppressed News','YouTube-AlAouni':'عبد الحميد العوني'};
const FOCUS='موقع يركّز على أخبار المقاومة والمنطقة';
const TABS={resistance:{title:'أخبار المقاومة والمنطقة'},telegram:{title:'من تيليجرام'},news:{title:'كل الأخبار'}};
const SITE='https://ahmed4050.github.io/resistance-news/', MAX_PICKS=10;
const PAGE=24, LOC='ar-u-nu-latn-ca-gregory', EVERY=300000;
const $=id=>document.getElementById(id);
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
for(const t of Object.values(TABS))Object.assign(t,{items:null,pending:null,updated:null,error:false});
let tab='resistance',source='',shown=PAGE;

function el(tag,cls,...kids){const e=document.createElement(tag);if(cls)e.className=cls;e.append(...kids.filter(k=>k!=null));return e}
function link(href,...kids){const a=el('a','',...kids);a.href=href;a.target='_blank';a.rel='noopener';return a}
const safe=u=>/^https?:\/\//i.test(u||'')?u:'';
const nameOf=i=>SOURCES[i.channel]||i.channel;
// توحيد أشكال الحروف حتى يجد البحث «إيران» عند كتابة «ايران»
const norm=s=>(s||'').toLowerCase().replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
const isVideo=i=>(i.channel||'').startsWith('YouTube');
const keyOf=i=>i.link||i.channel+(i.original||i.text);
const time=i=>i.ts?Date.parse(i.ts):0;
const dayOf=i=>i.ts?new Date(i.ts).toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'long'}):(i.date||'');
function when(i,withDay){
  if(!i.ts)return i.time||'';
  const d=new Date(i.ts),m=Math.round((Date.now()-d)/6e4),rel=new Intl.RelativeTimeFormat(LOC);
  if(m<1)return 'الآن';
  if(m<60)return rel.format(-m,'minute');
  if(m<1440&&withDay)return rel.format(-Math.round(m/60),'hour');
  return d.toLocaleString(LOC,withDay?{weekday:'long',hour:'2-digit',minute:'2-digit'}:{hour:'2-digit',minute:'2-digit'});
}

/* ---------- الأخبار ---------- */
function picture(src,href){
  if(!safe(src))return null;
  const im=el('img');im.alt='';im.loading='lazy';
  const box=href?link(href,im):el('span','',im);box.className='pic';
  if(href){box.tabIndex=-1;box.setAttribute('aria-hidden','true')}
  im.onerror=()=>box.remove();im.src=src;return box;
}
/* واتساب والنشرة */
const picks=new Map();
const short=(t,n)=>{t=t.replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n).replace(/\s\S*$/,'')+'…':t};
const bold=t=>'*'+short(t.replace(/\*/g,''),180)+'*';
const waUrl=t=>'https://wa.me/?text='+encodeURIComponent(t);
const oneText=i=>[bold(i.text),'المصدر: '+nameOf(i),safe(i.link)].filter(Boolean).join('\n');
const digest=()=>['*موجز الأخبار* | '+new Date().toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'long'}),
  ...[...picks.values()].map(i=>'• '+[bold(i.text)+' ('+nameOf(i)+')',safe(i.link)].filter(Boolean).join('\n')),'المزيد: '+SITE].join('\n\n');
function actions(i){
  const wa=link(waUrl(oneText(i)),'واتساب'),k=keyOf(i),pick=el('button','pick'),more=el('button','','مشاركة');
  pick.dataset.key=k;mark(pick);
  pick.onclick=()=>{if(picks.has(k))picks.delete(k);else if(picks.size<MAX_PICKS)picks.set(k,i);else{$('tray-note').textContent=`الحد الأقصى ${MAX_PICKS} أخبار`;return}tray()};
  more.onclick=()=>share(i,more);return[wa,pick,more];
}
function mark(b){const on=picks.has(b.dataset.key);b.textContent=on?'✓ في النشرة':'أضف للنشرة';b.setAttribute('aria-pressed',on)}
function tray(){
  document.querySelectorAll('.pick').forEach(mark);
  $('tray').hidden=!picks.size;document.body.classList.toggle('has-tray',!!picks.size);
  $('tray-note').textContent=`في النشرة: ${picks.size}`;$('tray-send').href=waUrl(digest());
}
async function share(i,b){
  const text=i.text.slice(0,200),url=safe(i.link)||location.href;
  try{
    if(navigator.share)return await navigator.share({text,url});
    await navigator.clipboard.writeText(text+'\n'+url);
    b.textContent='تم النسخ';setTimeout(()=>b.textContent='مشاركة',2000);
  }catch(e){if(e.name!=='AbortError')b.textContent='تعذرت المشاركة'}
}
function alsoIn(i){const a=(i.also||[]).filter(x=>safe(x.link));return a.length?el('p','also','أيضًا في:',...a.map(x=>link(x.link,nameOf(x)))):null}
function story(i){
  const url=safe(i.link);
  const body=el('div','body',el('div','meta',el('span','src',nameOf(i)),el('span','',when(i,true))),
    el('h3','',url?link(url,i.text):i.text),i.desc?el('p','desc',i.desc):null);
  const more=alsoIn(i);if(more)body.append(more);
  body.append(el('div','acts',...actions(i)));
  return el('article','card',picture(i.image,url),body);
}
/* مشغّل تيليجرام الرسمي داخل الصفحة */
function play(i){
  const f=el('iframe');f.src=i.link+'?embed=1';f.title='منشور من '+nameOf(i);f.allow='fullscreen; autoplay';
  $('player-box').replaceChildren(f);$('player-open').href=i.link;$('player').showModal();
}
// صور الضحايا تظهر مموّهة مع تنبيه
const HARSH=/شهيد|شهداء|استشهاد|جثمان|جثامين|جثه|جثث|اشلاء|مجزره|ضحايا|قتيل|قتلي|مقتل/;
function media(i){
  const box=mediaBox(i);
  if(box&&HARSH.test(norm(i.text))){box.classList.add('harsh');box.append(el('span','warn','قد يحتوي على مشاهد مؤلمة'))}
  return box;
}
function mediaBox(i){
  if(!i.video)return picture(i.image,safe(i.link));
  const inside=i.playable!==false,kids=[el('span','tri'),i.duration?el('span','len',i.duration):null,inside?null:el('span','ext','يفتح في تيليجرام')];
  const b=inside?el('button','',...kids):link(i.link,...kids.filter(Boolean));b.className='pic play';
  b.setAttribute('aria-label',(inside?'شغّل الفيديو: ':'شاهد الفيديو في تيليجرام: ')+short(i.text||nameOf(i),80));if(inside)b.onclick=()=>play(i);
  if(safe(i.image)){const im=el('img');im.alt='';im.loading='lazy';im.onerror=()=>im.remove();im.src=i.image;b.prepend(im)}
  return b;
}
function post(i){
  if(!i.text)i.text='فيديو من '+nameOf(i);
  const url=safe(i.link),t=el('p','text clip',i.text);t.dir='auto';
  const meta=el('div','meta',el('span','src',nameOf(i)),el('span','',when(i,true)));
  if(i.translated)meta.append(el('span','','ترجمة آلية'));
  if(i.views>0)meta.append(el('span','',i.views.toLocaleString(LOC)+' مشاهدة'));
  const open=el('button','','اقرأ النص كاملًا'),acts=el('div','acts',open);open.hidden=true;
  open.onclick=()=>{open.textContent=t.classList.toggle('clip')?'اقرأ النص كاملًا':'إخفاء'};
  if(url)acts.append(link(url,isVideo(i)?'شاهد الفيديو':tab==='telegram'?'افتح في تيليجرام':'افتح المصدر'));
  if(i.original){const o=el('button','','النص الأصلي');let on=false;
    o.onclick=()=>{on=!on;t.textContent=on?i.original:i.text;o.textContent=on?'الترجمة':'النص الأصلي'};acts.append(o)}
  acts.append(...actions(i));
  const c=el('article','card post',i.video||i.image?media(i):null,el('div','body',meta,t,alsoIn(i),acts));
  c.fit=()=>{open.hidden=t.scrollHeight<=t.clientHeight+2};return c;
}
function video(i){
  const id=(i.link||'').match(/(?:v=|shorts\/)([\w-]{11})/);
  return link(safe(i.link)||'#',picture(id&&`https://i.ytimg.com/vi/${id[1]}/mqdefault.jpg`),el('span','cap',i.text));
}
const cardOf=i=>'desc' in i?story(i):post(i);
function chips(items){
  const n={};items.forEach(i=>[i,...(i.also||[])].forEach(x=>n[x.channel]=(n[x.channel]||0)+1));
  const clips=items.filter(i=>i.video).length;
  if(source&&!n[source]&&!(source==='video'&&clips))source='';
  $('chips').replaceChildren(...[['','الكل',items.length],...(clips?[['video','الفيديوهات',clips]]:[]),...Object.keys(n).sort((a,b)=>n[b]-n[a]).map(k=>[k,SOURCES[k]||k,n[k]])].map(([k,name,c])=>{
    const b=el('button','',name,el('small','',String(c)));b.setAttribute('aria-pressed',k===source);
    b.onclick=()=>{source=k;shown=PAGE;render()};return b}));
}
function message(text,retry){const m=el('div','empty',text);if(retry){const b=el('button','','إعادة المحاولة');b.onclick=retry;m.append(b)}return m}
function render(){
  const T=TABS[tab];if(!T)return;
  $('title').textContent=T.title;
  $('focus').textContent=tab==='resistance'?FOCUS:'';
  $('status').textContent=T.updated?'آخر تحديث: '+T.updated.toLocaleString(LOC,{weekday:'long',hour:'2-digit',minute:'2-digit'}):'';
  $('lead').hidden=$('videos').hidden=$('more').hidden=true;$('fresh').hidden=!T.pending;
  if(!T.items){
    $('chips').replaceChildren();
    $('list').replaceChildren(T.error?message('تعذر تحميل الأخبار. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.',load):el('div','grid',...Array.from({length:6},()=>el('div','skel'))));return}
  chips(T.items);
  const q=norm($('q').value.trim()),plain=!q&&!source;
  let hit=T.items.filter(i=>(!source||i.channel===source||(source==='video'&&i.video)||(i.also||[]).some(a=>a.channel===source))&&(!q||norm([i.text,i.desc,i.original].join(' ')).includes(q)));
  if(!hit.length){$('list').replaceChildren(message(T.items.length?'لا توجد نتائج. جرّب كلمة أخرى أو مصدرًا آخر.':'لا توجد أخبار حاليًا.'));return}
  if(plain){
    const v=hit.filter(isVideo);hit=hit.filter(i=>!isVideo(i));
    $('videos').hidden=!v.length;$('videos').querySelector('.strip').replaceChildren(...v.map(video));
    const pool=hit.filter(i=>'desc' in i);
    if(pool.length>8){
      // الخبر الرئيسي: الأكثر تغطية بين أحدث الأخبار المصورة
      const top=pool.slice(0,25).filter(i=>i.image&&!i.other).sort((a,b)=>b.also.length-a.also.length||time(b)-time(a))[0]||pool[0];
      const side=pool.filter(i=>i!==top).slice(0,4),t=story(top);t.classList.add('top');
      const im=t.querySelector('img');if(im)im.loading='eager';
      $('lead').replaceChildren(t,el('div','side',...side.map(story)));$('lead').hidden=false;
      hit=hit.filter(i=>i!==top&&!side.includes(i));
    }
  }
  $('list').replaceChildren(el('div','grid',...hit.slice(0,shown).map(cardOf)));
  $('list').querySelectorAll('.post').forEach(c=>c.fit());
  $('more').hidden=hit.length<=shown;
}
function ticker(items){
  const run=$('ticker').querySelector('.run'),top=items.filter(i=>!isVideo(i)).slice(0,12);
  const copy=hide=>top.map(i=>{const a=link(safe(i.link)||'#',short(i.text,110));if(hide){a.tabIndex=-1;a.setAttribute('aria-hidden','true')}return a});
  run.replaceChildren(...copy(false),...copy(true));$('ticker').hidden=!top.length;
}
// الاختيار بالموضوع فقط، أيًا كان الطرف الذي يخدمه الخبر
const TOPIC=/فلسطين|غزه(?![ا-ي])|القدس|الضفه|الاقصي|حماس(?![ا-ي])|الجهاد الاسلامي|لبنان|حزب الله|بيروت|اليمن|يمني|صنعاء|حوثي|انصار الله|ايران|طهران|خامنئي|المقاومه|اسرائيل|تل ابيب|هرمز|الحشد الشعبي/;
const onTopic=i=>isVideo(i)||TOPIC.test(norm([i.text,i.desc].join(' ')).replace(/القدس العربي/g,''));
/* حذف المتكرر: يبقى خبر واحد ومعه روابط المصادر الأخرى */
const STOP=new Set('من الي علي في عن مع هذا هذه ذلك التي الذي ان كان كانت قد لا ما لم لن بعد قبل حتي ثم او كل بين ضد حول خلال قال قالت اكد اعلن اعلنت عاجل خبر مصادر اعلاميه وسائل اعلام مراسل فيديو شاهد'.split(' ').concat(Object.keys(SOURCES).map(k=>k.toLowerCase())));
// أماكن مختلفة أو أرقام مختلفة تعني خبرين مختلفين، مثل «صافرات في الكويت» و«صافرات في البحرين»
const PLACES='الكويت البحرين قطر الدوحه الامارات دبي ابوظبي الشارقه السعوديه الرياض الخرج جده الظهران عمان مسقط صلاله الاردن العراق بغداد اربيل البصره كربلاء كركوك سوريا دمشق حلب لبنان بيروت صيدا صور اليمن صنعاء صعده الحديده عدن غزه رفح خانيونس جباليا جنين نابلس الخليل القدس طولكرم تل حيفا ايلات الجولان الجليل النقب طهران مشهد اصفهان شيراز تبريز قم كرج بوشهر قبرص مصر تركيا'.split(' ');
function sign(i){
  const words=norm(i.text).replace(/https?:\S+|@\S+/g,' ').replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).slice(0,45);
  const w=new Set(),places=new Set();
  words.forEach(x=>{const bare=x.replace(/^[وبفلك](?=ال)|^لل/,m=>m==='لل'?'ال':'');const p=PLACES.find(p=>bare===p||x==='ب'+p||x==='ل'+p||x==='و'+p);if(p)places.add(p);if((x.length>2||/\d/.test(x))&&!STOP.has(x))w.add(bare)});
  return{w,places:[...places].sort().join(),nums:[...w].filter(x=>/^\d+$/.test(x)).sort().join()};
}
function same(a,b){
  if(!a.w.size||!b.w.size)return false;
  let n=0;a.w.forEach(x=>{if(b.w.has(x))n++});
  const score=n/Math.sqrt(a.w.size*b.w.size);
  if(score>=.95)return a.places===b.places&&a.nums===b.nums;
  return score>=.64&&n>=3&&a.places===b.places&&(!a.nums||!b.nums||a.nums===b.nums);
}
function dedupe(items){
  const out=[];
  items.forEach(src=>{
    const i={...src,also:[]},s=sign(i),hit=isVideo(i)?null:out.find(o=>!isVideo(o.i)&&Math.abs(time(o.i)-time(i))<432e5&&same(o.s,s));
    if(!hit){out.push({i,s});return}
    let lead=hit.i,dup=i;
    if(i.video&&!lead.video){i.also=lead.also;i.ts=lead.ts;hit.i=i;[lead,dup]=[i,lead]} // الأفضلية لما معه فيديو
    if(!lead.video&&!lead.image&&dup.image&&!dup.video)lead.image=dup.image;
    if(dup.channel!==lead.channel&&!lead.also.some(a=>a.channel===dup.channel)&&safe(dup.link))lead.also.push({channel:dup.channel,link:dup.link});
  });
  return out.map(o=>o.i);
}
function build(general,news){
  const all=dedupe([...general,...news].sort((a,b)=>time(b)-time(a)));
  const main=all.filter(onTopic),rest=all.filter(i=>!onTopic(i)),front=[];
  // الواجهة: خبر واحد من بقية الأخبار بعد كل 9 أخبار من الموضوع
  main.forEach((i,n)=>{front.push(i);if(n%9===8&&rest[(n-8)/9])front.push({...rest[(n-8)/9],other:true})});
  return{telegram:dedupe(raw.telegram||[]),resistance:front,news:all.filter(i=>'desc' in i||!onTopic(i))};
}
function accept(name){const T=TABS[name];if(T.pending)T.items=T.pending;T.pending=null;if(name==='resistance')ticker(T.items);if(name===tab)render()}
function freshLabel(T){$('fresh').textContent=`عرض الأخبار الجديدة (${T.count})`;$('fresh').hidden=!T.pending}
const raw={};
async function load(){
  let updated=0;
  await Promise.all(['general','news','telegram'].map(async f=>{try{
    const r=await fetch(f+'.json',{cache:'no-cache'});if(!r.ok)throw new Error(r.status);
    raw[f]=await r.json();updated=Math.max(updated,Date.parse(r.headers.get('last-modified'))||0);
  }catch(e){}}));
  const ok=raw.general||raw.news||raw.telegram,views=ok&&build(raw.general||[],raw.news||[]);
  for(const [name,T] of Object.entries(TABS)){
    T.error=!ok;if(updated)T.updated=new Date(updated);
    if(!ok){if(!T.items&&name===tab)render();continue}
    if(!T.items){T.pending=views[name];accept(name);continue}
    // لا نغيّر الصفحة أثناء القراءة، بل نعرض زرًا بعدد الأخبار الجديدة
    const old=new Set(T.items.map(keyOf)),n=views[name].filter(i=>!old.has(keyOf(i))).length;
    if(n){T.pending=views[name];T.count=n}
    if(name===tab)freshLabel(T);
  }
}
$('player').onclose=()=>$('player-box').replaceChildren();
$('player').onclick=e=>{if(e.target===$('player'))$('player').close()};
$('tray-copy').onclick=async()=>{try{await navigator.clipboard.writeText(digest());$('tray-note').textContent='تم نسخ النشرة'}catch(e){$('tray-note').textContent='تعذر النسخ'}};
$('tray-clear').onclick=()=>{picks.clear();tray()};
$('fresh').onclick=()=>{accept(tab);scrollTo({top:0})};
$('more').onclick=()=>{shown+=PAGE;render()};
let typing;$('q').oninput=()=>{clearTimeout(typing);typing=setTimeout(()=>{shown=PAGE;render()},150)};

/* ---------- الطقس ---------- */
const CITIES={
'الداخلية':{'نزوى':[22.93,57.53],'بهلا':[22.98,57.30],'منح':[22.80,57.60],'إزكي':[22.93,57.77],'سمائل':[23.30,57.95],'الحمراء':[23.12,57.28],'بدبد':[23.41,58.13],'أدم':[22.38,57.53],'الجبل الأخضر':[23.07,57.67]},
'الظاهرة':{'عبري':[23.23,56.52],'ينقل':[23.59,56.54],'ضنك':[23.55,56.26]},
'البريمي':{'البريمي':[24.25,55.79]},
'شمال الباطنة':{'صحار':[24.35,56.71],'شناص':[24.74,56.47],'لوى':[24.53,56.56],'صحم':[24.17,56.89],'الخابورة':[23.97,57.09],'السويق':[23.85,57.44]},
'جنوب الباطنة':{'الرستاق':[23.39,57.42],'العوابي':[23.30,57.52],'نخل':[23.39,57.83],'وادي المعاول':[23.48,57.82],'المصنعة':[23.78,57.65],'بركاء':[23.68,57.89]},
'مسقط':{'مسقط':[23.61,58.59],'مطرح':[23.62,58.56],'بوشر':[23.58,58.40],'السيب':[23.67,58.19],'قريات':[23.26,58.92],'العامرات':[23.52,58.50]},
'شمال الشرقية':{'إبراء':[22.69,58.53],'المضيبي':[22.57,58.12],'سناو':[22.51,58.03],'بدية':[22.45,58.80],'القابل':[22.57,58.69],'وادي بني خالد':[22.60,59.09]},
'جنوب الشرقية':{'صور':[22.57,59.53],'الكامل والوافي':[22.21,59.20],'جعلان بني بو علي':[22.01,59.33],'جعلان بني بو حسن':[22.09,59.28],'مصيرة':[20.65,58.87]},
'الوسطى':{'هيماء':[19.96,56.28],'محوت':[20.77,58.28],'الدقم':[19.66,57.70],'الجازر':[18.20,56.55]},
'ظفار':{'صلالة':[17.02,54.09],'طاقة':[17.05,54.39],'مرباط':[16.99,54.69],'سدح':[17.05,55.07],'رخيوت':[16.75,53.42],'ضلكوت':[16.71,53.25],'مقشن':[19.58,54.87],'ثمريت':[17.67,54.03],'المزيونة':[17.84,52.66]},
'مسندم':{'خصب':[26.18,56.25],'بخا':[26.14,56.15],'دبا':[25.62,56.26],'مدحاء':[25.28,56.33]}};
const govOf=c=>Object.keys(CITIES).find(g=>CITIES[g][c]);
let city=store.get('city');if(!govOf(city))city='نزوى';
function sky(code){
  if(code===0)return['صافٍ','sun'];if(code<=2)return['غائم جزئيًا','part'];if(code===3)return['غائم','cloud'];
  if(code<=48)return['ضباب','fog'];if(code<=57)return['رذاذ','rain'];if(code<=67)return['مطر','rain'];if(code<=77)return['ثلوج','rain'];
  if(code<=82)return['زخات مطر','rain'];if(code<=86)return['زخات ثلج','rain'];return['عواصف رعدية','storm'];
}
function icon(kind,day=1){
  const C='<path d="M19 44h27a10 10 0 0 0 1.5-19.9A15 15 0 0 0 18.6 27 8.6 8.6 0 0 0 19 44z" fill="#a9bcc2"/>';
  const rays=[0,45,90,135,180,225,270,315].map(a=>`<path d="M32 9v6" transform="rotate(${a} 32 32)" stroke="#eba13a" stroke-width="3.5" stroke-linecap="round"/>`).join('');
  const sun=day?`<circle cx="32" cy="32" r="11.5" fill="#eba13a"/>${rays}`:'<path d="M40 42A16 16 0 0 1 27 17a16 16 0 1 0 19 22 16 16 0 0 1-6 3z" fill="#8fa9c9"/>';
  const drops='<path d="M24 50l-2 6M33 50l-2 6M42 50l-2 6" stroke="#3d8fa8" stroke-width="3.5" stroke-linecap="round"/>';
  const g={sun,part:`<g transform="translate(14 -4) scale(.72)">${sun}</g>${C}`,cloud:C,rain:C+drops,storm:C+'<path d="M34 42l-7 10h6l-3 9 9-12h-6l4-7z" fill="#eba13a"/>',
    fog:'<path d="M14 24h36M10 33h40M16 42h36" stroke="#a9bcc2" stroke-width="4.5" stroke-linecap="round"/>'}[kind];
  const s=document.createElement('span');s.innerHTML=`<svg viewBox="0 0 64 64" aria-hidden="true">${g}</svg>`;return s.firstChild;
}
const deg=n=>'\u200E'+Math.round(n)+'°\u200E';
let wx=null;
async function weather(){
  const want=city,[lat,lon]=CITIES[govOf(city)][city];
  if(wx&&wx.city!==city)wx=null;
  try{
    const r=await fetch('https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:lat,longitude:lon,timezone:'Asia/Muscat',forecast_days:7,forecast_hours:24,
      current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m',
      hourly:'temperature_2m,weather_code,precipitation_probability,is_day',
      daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset'}));
    if(!r.ok)throw new Error(r.status);
    const d=await r.json();if(want!==city)return;wx={city,d};drawWeather();
  }catch(e){if(want===city&&!wx){$('now').hidden=true;$('wx').replaceChildren(message('تعذر تحميل الطقس.',weather))}}
}
function drawWeather(){
  const {current:c,hourly:h,daily:y}=wx.d,[text,kind]=sky(c.weather_code);
  $('now').replaceChildren(icon(kind,c.is_day),`${city} ${deg(c.temperature_2m)}`);$('now').hidden=false;
  const fact=(k,v)=>el('div','',el('dt','',k),el('dd','',v));
  const hero=el('div','sky',el('div','big',icon(kind,c.is_day),el('div','',el('h2','',city),el('div','deg',deg(c.temperature_2m)),el('div','',`${text}، محافظة ${govOf(city)}`))),
    el('dl','facts',fact('المحسوسة',deg(c.apparent_temperature)),fact('الرطوبة',Math.round(c.relative_humidity_2m)+'%'),fact('الرياح',Math.round(c.wind_speed_10m)+' كم/س'),
      fact('الأشعة القصوى',String(Math.round(y.uv_index_max[0]))),fact('الشروق',y.sunrise[0].slice(11,16)),fact('الغروب',y.sunset[0].slice(11,16))));
  const rain=p=>el('span','rain',p>=10?p+'%':'');
  const hours=el('div','hours',...h.time.map((t,i)=>el('div','',i?t.slice(11,16):'الآن',icon(sky(h.weather_code[i])[1],h.is_day[i]),el('b','',deg(h.temperature_2m[i])),rain(h.precipitation_probability[i]))));
  const lo=Math.min(...y.temperature_2m_min),hi=Math.max(...y.temperature_2m_max),span=hi-lo||1;
  const week=el('div','week',...y.time.map((t,i)=>{
    const a=y.temperature_2m_min[i],b=y.temperature_2m_max[i],bar=el('i');
    bar.style.insetInlineStart=(hi-b)/span*100+'%';bar.style.insetInlineEnd=(a-lo)/span*100+'%';
    const name=i?new Date(t+'T12:00').toLocaleDateString(LOC,{weekday:'long'}):'اليوم';
    return el('div','',el('span','',name),icon(sky(y.weather_code[i])[1]),rain(y.precipitation_probability_max[i]),el('b','',deg(b)),el('div','range',bar),el('span','lo',deg(a)))}));
  $('wx').replaceChildren(hero,el('h2','day','الساعات القادمة'),hours,el('h2','day','الأيام السبعة القادمة'),week);
}
$('city').append(...Object.entries(CITIES).map(([g,cs])=>{const o=el('optgroup','',...Object.keys(cs).map(c=>{const p=el('option','',c);p.value=c;return p}));o.label=g;return o}));
$('city').value=city;
$('city').onchange=()=>{city=$('city').value;store.set('city',city);$('wx').replaceChildren(el('div','skel'));weather()};

/* ---------- التنقل والتشغيل ---------- */
function route(){
  const name=location.hash.slice(1);tab=['news','resistance','telegram','weather'].includes(name)?name:'resistance';
  document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+tab?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('feed').hidden=tab==='weather';$('view-weather').hidden=tab!=='weather';
  source='';shown=PAGE;$('q').value='';
  if(TABS[tab])freshLabel(TABS[tab]);
  render();scrollTo(0,0);
}
$('theme').onclick=()=>{
  const r=document.documentElement,dark=r.dataset.theme?r.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;
  r.dataset.theme=dark?'light':'dark';store.set('theme',r.dataset.theme);
};
addEventListener('hashchange',route);route();
const refresh=()=>{load();weather()};
refresh();setInterval(refresh,EVERY);

/* ---------- عدد الزوار ----------
   visits: زيارة واحدة لكل متصفح في اليوم.
   beat: كل صفحة ظاهرة ترسل نبضة كل 30 ثانية، فالزيادة بين نبضتين هي عدد الزوار الآن تقريبًا. */
const COUNT='https://countapi.mileshilliard.com/api/v1/',KEY='ahmed4050-resistance-news-',BEAT=30000;
const stats={now:null,total:null};
async function counter(op,name){const r=await fetch(COUNT+op+'/'+KEY+name);if(!r.ok)throw new Error(r.status);const n=Number((await r.json()).value);if(!Number.isFinite(n))throw new Error('value');return n}
function drawStats(){
  const t=[stats.now&&'الزوار الآن: '+stats.now.toLocaleString(LOC),stats.total&&'إجمالي الزيارات: '+stats.total.toLocaleString(LOC)].filter(Boolean);
  document.querySelectorAll('.visits').forEach(e=>{e.replaceChildren(...t.map(x=>el('span','',x)));e.hidden=!t.length});
}
async function visit(){
  const today=new Date().toLocaleDateString('en-CA'),first=store.get('visit')!==today;
  try{stats.total=await counter(first?'hit':'get','visits');if(first)store.set('visit',today);stats.now=stats.now||1;drawStats()}catch(e){}
}
let last=null;
async function beat(){
  if(document.hidden){last=null;return}
  try{
    const v=await counter('hit','beat'),t=Date.now();
    if(last&&v>last.v){stats.now=Math.max(1,Math.round((v-last.v)*BEAT/(t-last.t)));drawStats()}
    last={v,t};
  }catch(e){last=null}
}
visit();beat();setInterval(beat,BEAT);setInterval(visit,EVERY);
