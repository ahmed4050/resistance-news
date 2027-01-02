'use strict';
const SOURCES={aljazeera:'الجزيرة',bbc:'BBC عربي',skynews:'سكاي نيوز',rt:'RT عربي',france24:'فرانس 24',aawsat:'الشرق الأوسط',arabi21:'عربي21',alquds:'القدس العربي',almasirah:'المسيرة',
  PressTV:'Press TV',MiddleEastMonitor:'Middle East Monitor',suppressednews:'Suppressed News','YouTube-AlAouni':'عبد الحميد العوني'};
const TABS={news:{title:'آخر الأخبار',file:'general.json'},resistance:{title:'أخبار المقاومة',file:'news.json'}};
const PAGE=24, LOC='ar-u-nu-latn-ca-gregory', EVERY=300000;
const $=id=>document.getElementById(id);
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
for(const t of Object.values(TABS))Object.assign(t,{items:null,pending:null,updated:null,error:false});
let tab='news',source='',shown=PAGE;

function el(tag,cls,...kids){const e=document.createElement(tag);if(cls)e.className=cls;e.append(...kids.filter(k=>k!=null));return e}
function link(href,...kids){const a=el('a','',...kids);a.href=href;a.target='_blank';a.rel='noopener';return a}
const safe=u=>/^https?:\/\//i.test(u||'')?u:'';
const nameOf=i=>SOURCES[i.channel]||i.channel;
// توحيد أشكال الحروف حتى يجد البحث «إيران» عند كتابة «ايران»
const norm=s=>(s||'').toLowerCase().replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
const isVideo=i=>(i.channel||'').startsWith('YouTube');
const keyOf=i=>i.link||i.channel+(i.original||i.text);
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
function shareBtn(i){const b=el('button','','مشاركة');b.onclick=()=>share(i,b);return b}
async function share(i,b){
  const text=i.text.slice(0,200),url=safe(i.link)||location.href;
  try{
    if(navigator.share)return await navigator.share({text,url});
    await navigator.clipboard.writeText(text+'\n'+url);
    b.textContent='تم النسخ';setTimeout(()=>b.textContent='مشاركة',2000);
  }catch(e){if(e.name!=='AbortError')b.textContent='تعذرت المشاركة'}
}
function story(i){
  const url=safe(i.link),also=(i.also||[]).filter(a=>safe(a.link));
  const body=el('div','body',el('div','meta',el('span','src',nameOf(i)),el('span','',when(i,true))),
    el('h3','',url?link(url,i.text):i.text),i.desc?el('p','desc',i.desc):null);
  if(also.length)body.append(el('p','also','أيضًا في:',...also.map(a=>link(a.link,nameOf(a)))));
  body.append(el('div','acts',shareBtn(i)));
  return el('article','card',picture(i.image,url),body);
}
function post(i){
  const url=safe(i.link),t=el('p','text clip',i.text);t.dir='auto';
  const meta=el('div','meta',el('span','src',nameOf(i)),el('span','',when(i)));
  if(i.translated)meta.append(el('span','','ترجمة آلية'));
  if(i.views>0)meta.append(el('span','',i.views.toLocaleString(LOC)+' مشاهدة'));
  const open=el('button','','اقرأ النص كاملًا'),acts=el('div','acts',open);open.hidden=true;
  open.onclick=()=>{open.textContent=t.classList.toggle('clip')?'اقرأ النص كاملًا':'إخفاء'};
  if(url)acts.append(link(url,isVideo(i)?'شاهد الفيديو':'افتح المصدر'));
  if(i.original){const o=el('button','','النص الأصلي');let on=false;
    o.onclick=()=>{on=!on;t.textContent=on?i.original:i.text;o.textContent=on?'الترجمة':'النص الأصلي'};acts.append(o)}
  acts.append(shareBtn(i));
  const c=el('article','card',meta,t,acts);
  c.fit=()=>{open.hidden=t.scrollHeight<=t.clientHeight+2};return c;
}
function video(i){
  const id=(i.link||'').match(/(?:v=|shorts\/)([\w-]{11})/);
  return link(safe(i.link)||'#',picture(id&&`https://i.ytimg.com/vi/${id[1]}/mqdefault.jpg`),el('span','cap',i.text));
}
function chips(items){
  const n={};items.forEach(i=>[i,...(i.also||[])].forEach(x=>n[x.channel]=(n[x.channel]||0)+1));
  if(source&&!n[source])source='';
  $('chips').replaceChildren(...[['','الكل',items.length],...Object.keys(n).sort((a,b)=>n[b]-n[a]).map(k=>[k,SOURCES[k]||k,n[k]])].map(([k,name,c])=>{
    const b=el('button','',name,el('small','',String(c)));b.setAttribute('aria-pressed',k===source);
    b.onclick=()=>{source=k;shown=PAGE;render()};return b}));
}
function message(text,retry){const m=el('div','empty',text);if(retry){const b=el('button','','إعادة المحاولة');b.onclick=retry;m.append(b)}return m}
function render(){
  const T=TABS[tab];if(!T)return;
  $('title').textContent=T.title;
  $('status').textContent=T.updated?'آخر تحديث: '+T.updated.toLocaleString(LOC,{weekday:'long',hour:'2-digit',minute:'2-digit'}):'';
  $('lead').hidden=$('videos').hidden=$('more').hidden=true;$('fresh').hidden=!T.pending;
  if(!T.items){
    $('chips').replaceChildren();
    $('list').replaceChildren(T.error?message('تعذر تحميل الأخبار. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.',()=>load(tab)):el('div','grid',...Array.from({length:6},()=>el('div','skel'))));return}
  chips(T.items);
  const q=norm($('q').value.trim()),plain=!q&&!source;
  let hit=T.items.filter(i=>(!source||i.channel===source||(i.also||[]).some(a=>a.channel===source))&&(!q||norm([i.text,i.desc,i.original].join(' ')).includes(q)));
  if(!hit.length){$('list').replaceChildren(message(T.items.length?'لا توجد نتائج. جرّب كلمة أخرى أو مصدرًا آخر.':'لا توجد أخبار حاليًا.'));return}
  if(tab==='news'){
    if(plain&&hit.length>8){
      // الخبر الرئيسي: الأكثر تغطية بين أحدث الأخبار المصورة
      const top=hit.slice(0,30).filter(i=>i.image).sort((a,b)=>b.also.length-a.also.length||(b.ts>a.ts?1:-1))[0]||hit[0];
      const side=hit.filter(i=>i!==top).slice(0,5),t=story(top);t.classList.add('top');
      const im=t.querySelector('img');if(im)im.loading='eager';
      $('lead').replaceChildren(t,el('div','side',...side.map(story)));$('lead').hidden=false;
      hit=hit.filter(i=>i!==top&&!side.includes(i));
    }
    $('list').replaceChildren(el('div','grid',...hit.slice(0,shown).map(story)));
  }else{
    if(plain){const v=hit.filter(isVideo);hit=hit.filter(i=>!isVideo(i));
      $('videos').hidden=!v.length;$('videos').querySelector('.strip').replaceChildren(...v.map(video))}
    const out=[];let last=null,box;
    hit.slice(0,shown).forEach(i=>{const d=dayOf(i);if(d!==last){out.push(el('h2','day',d),box=el('div','posts'));last=d}box.append(post(i))});
    $('list').replaceChildren(...out);$('list').querySelectorAll('.card').forEach(c=>c.fit());
  }
  $('more').hidden=hit.length<=shown;
}
function ticker(items){
  const run=$('ticker').querySelector('.run'),top=items.slice(0,12);
  const copy=hide=>top.map(i=>{const a=link(safe(i.link)||'#',i.text);if(hide){a.tabIndex=-1;a.setAttribute('aria-hidden','true')}return a});
  run.replaceChildren(...copy(false),...copy(true));$('ticker').hidden=!top.length;
}
function accept(name,d){const T=TABS[name];T.items=d;T.pending=null;if(name==='news')ticker(d);if(name===tab)render()}
function freshLabel(T){$('fresh').textContent=`عرض الأخبار الجديدة (${T.count})`;$('fresh').hidden=!T.pending}
async function load(name){
  const T=TABS[name];
  try{
    const r=await fetch(T.file,{cache:'no-cache'});if(!r.ok)throw new Error(r.status);
    const d=await r.json(),lm=r.headers.get('last-modified');T.error=false;if(lm)T.updated=new Date(lm);
    if(!T.items)return accept(name,d);
    // لا نغيّر الصفحة أثناء القراءة، بل نعرض زرًا بعدد الأخبار الجديدة
    const old=new Set(T.items.map(keyOf)),n=d.filter(i=>!old.has(keyOf(i))).length;
    if(n){T.pending=d;T.count=n}
    if(name===tab)freshLabel(T);
  }catch(e){T.error=true;if(!T.items&&name===tab)render()}
}
$('fresh').onclick=()=>{accept(tab,TABS[tab].pending);scrollTo({top:0})};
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
  const name=location.hash.slice(1);tab=['news','resistance','weather'].includes(name)?name:'news';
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
const refresh=()=>{load('news');load('resistance');weather()};
refresh();setInterval(refresh,EVERY);
fetch('https://api.counterapi.dev/v1/news-aggregator-oman/visits/up').then(r=>r.ok?r.json():null).then(d=>{if(d&&d.count){$('visits').textContent='عدد الزيارات: '+d.count.toLocaleString(LOC);$('visits').hidden=false}}).catch(()=>{});
