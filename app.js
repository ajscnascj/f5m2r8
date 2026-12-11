/* V4: complete catalog; V1/V2 and original records remain protected. */
(async () => {
  await window.FAHREN_ACCOUNT_READY;
  'use strict';
  if(!window.FAHREN_AUTHENTICATED)return;
  const DATA=window.STUDY_DATA,META=window.SITE_META,Q=DATA.questions.map(q=>({...q,...META.questions[q.id]?.study_overrides})),byId=new Map(Q.map(q=>[q.id,q])),byQid=new Map();
  try{delete window.STUDY_DATA;delete window.SITE_META;delete window.STUDY_VISUAL_OPTIONS;}catch{}
  for(const q of Q)if(!byQid.has(q.question_id)||q.curated)byQid.set(q.question_id,q);
  const STORAGE=window.FAHREN_STORAGE_KEY||'fahren-study-site-v4',LEGACY='fahren-study-site-v3',LEGACY2='fahren-study-prototype-v2',V1='fahren-study-prototype-v1',PAGE_SIZE=20;
  const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names={sure:'متأكد',hesitant:'متردد',guessed:'خمنت',partial:'خمنت جزئيًا'};
  const fresh=()=>({version:3,theme:'light',mode:'training',defaultAnswers:window.FAHREN_PREVIEW?'all':'solve',highlights:true,focus:false,shuffleQuestions:false,shuffleOptions:false,onboarded:false,lastPosition:null,revealSelected:[],chosen:[...DATA.default_ids],treeChosen:[...DATA.default_ids],browse:{section:'',topic:'',availability:''},records:{},exam:{answers:{},scope:[],finished:false}});
  const blankRecord=()=>({attempts:[],confidences:{},note:'',manual:false,streak:0,due:0,everWrong:false});
  const lesson=q=>META.questions[q.id];
  const nativeSourceGaps=q=>lesson(q).source_resolution?.original_capture_gaps||[];
  function nativeSourceMarker(q){
    const gaps=nativeSourceGaps(q);if(!gaps.length)return '';
    const category=lesson(q).source_resolution?.category;
    const labels={wording_discrepancy:'الصياغة العربية الرسمية المصحّحة لسه مش متاحة؛ الظاهر للمذاكرة توضيح مستقل.',numeric_mapping_and_capture_evidence:'الإجابة متاحة للمذاكرة؛ الناقص لقطة التصحيح الأصلية.',missing_or_misbound_media:'الناقص لقطة أصلية مطابقة للموقف أو للتصحيح الرمادي.',incomplete_image_choices:'الناقص صورة أو ترتيب الاختيار الأصلي والتصحيح الرمادي.',no_official_gray_correction:'الناقص لقطة التصحيح الرمادي الرسمية.'};
    return `<details class="native-source-gap"><summary aria-label="اعرف إيه الدليل الأصلي الناقص في السؤال ${esc(q.question_id)}">«دليل المصدر ناقص»</summary><div><strong>${esc(labels[category]||'في جزء من الدليل الأصلي لسه ناقص.')}</strong></div></details>`;
  }
  const hasTeaching=q=>lesson(q).teaching!=='source_key_only';
  const hasImageChoices=q=>!!q.image_options||q.options.some(o=>!!window.STUDY_VISUAL_OPTIONS?.[o]);
  const sceneSource=q=>Object.hasOwn(lesson(q),'display_scene')?lesson(q).display_scene:q.scene;
  const screenshotSource=q=>Object.hasOwn(lesson(q),'display_screenshot')?lesson(q).display_screenshot:q.screenshot;
  function cleanRecord(raw,q){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return blankRecord();
    const r={...blankRecord(),...raw};
    r.attempts=(Array.isArray(raw.attempts)?raw.attempts:[]).filter(a=>a&&typeof a.correct==='boolean').map(a=>({...a,selected:(Array.isArray(a.selected)?a.selected:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<(q.image_options||q.options).length),numeric:String(a.numeric??''),at:Number.isFinite(a.at)?a.at:0,assisted:!!a.assisted})).slice(-100);
    r.confidences=Object.fromEntries(Object.entries(raw.confidences||{}).filter(([i,v])=>/^\d+$/.test(i)&&Number(i)<(q.numeric_answer!=null?1:(q.image_options||q.options).length)&&Object.hasOwn(names,v)));
    const nativeOrder=lesson(q).source_resolution?.native_order_evidence?.canonical_to_display_order;
    if(nativeOrder&&!r.studyOrderRevision){r.attempts=r.attempts.map(a=>({...a,selected:a.selected.map(i=>nativeOrder.indexOf(i)).filter(i=>i>=0)}));r.confidences=Object.fromEntries(Object.entries(r.confidences).map(([i,v])=>[nativeOrder.indexOf(Number(i)),v]).filter(([i])=>i>=0));r.studyOrderRevision='native-order-67';}
    r.everWrong=!!raw.everWrong||r.attempts.some(a=>!a.correct);r.manual=!!raw.manual;r.note=String(raw.note||'');r.due=Number.isFinite(raw.due)?raw.due:0;r.streak=Number.isFinite(raw.streak)?raw.streak:0;
    return r;
  }
  function migrate(s){
    const n={...fresh(),theme:s.theme==='dark'?'dark':'light',highlights:s.highlights??true,focus:!!s.focus};
    n.defaultAnswers=['solve','all','selected'].includes(s.defaultAnswers)?s.defaultAnswers:'solve';
    if(s.version===3){Object.assign(n,s);n.records={};n.chosen=(s.chosen||[]).filter(id=>byId.has(id));n.treeChosen=(s.treeChosen||n.chosen).filter(id=>byId.has(id));n.revealSelected=(s.revealSelected||[]).filter(id=>byId.has(id));}
    else{n.migratedFrom='v'+s.version;n.legacyRecords=structuredClone(s.records||{});n.revealSelected=Q.filter(q=>(s.selected||[]).includes(q.question_id)||(s.revealSelected||[]).includes(q.id)).map(q=>q.id);}
    for(const q of Q){const raw=s.records?.[q.id]||(s.version!==3?s.records?.[q.question_id]:null);if(!raw)continue;const r=cleanRecord(raw,q);
      if(s.version!==3&&Q.filter(x=>x.question_id===q.question_id).length>1){r.attempts=[];r.confidences={};r.streak=0;}
      n.records[q.id]=r;
    }
    n.browse={...fresh().browse,...n.browse};
    n.exam ||= {answers:{},scope:[],finished:false};n.exam.scope=(n.exam.scope||[]).filter(id=>byId.has(id)&&byId.get(id).gradeable);
    if(s.version!==3)n.mode='training';
    return n;
  }
  let state;
  if(window.FAHREN_GUEST_MODE){state=fresh();}
  else{try{const current=window.FAHREN_INITIAL_STATE||JSON.parse(localStorage.getItem(STORAGE)||'null');state=current?.version===3?migrate(current):fresh();}catch{state=fresh();}}
  let query='',kind='all',treeQuery='',reviewing=!!state.lastPosition?.reviewing,reviewTopics=false,focusId=state.lastPosition?.focusId||null,page=Number.isInteger(state.lastPosition?.page)?state.lastPosition.page:0,comparison=null,comparisonAnswers=false;
  let toastTimer,storageWarning=false,lastSavedJson='',examTimerId=null;
  const shuffleSeed=Math.floor(Math.random()*1e9);
  const hashStr=s=>{let h=2166136261>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
  const runtime=new Map(),retrying=new Set(),openTree=new Set();
  const isEmptyRecord=r=>!r||((!r.attempts||!r.attempts.length)&&!r.manual&&!r.note&&!r.everWrong&&!Object.keys(r.confidences||{}).length&&!r.hideAnswers&&!r.lastDisplayHidden);
  const compactState=s=>{
    const recs={};
    for(const [k,v] of Object.entries(s.records||{}))if(!isEmptyRecord(v))recs[k]=v;
    return {...s,records:recs};
  };
  const peekRec=q=>state.records[typeof q==='string'?q:q.id]||null;
  const rec=q=>{const id=typeof q==='string'?q:q.id;const r=state.records[id] ||= blankRecord();r.everWrong=!!r.everWrong||r.attempts.some(a=>a.correct===false);return r;};
  const latest=q=>peekRec(q)?.attempts?.at(-1);
  const rt=q=>{if(!runtime.has(q.id))runtime.set(q.id,{hide:!!peekRec(q)?.hideAnswers,reveal:false,hint:0,evidence:false,related:false,assisted:false,draft:null});return runtime.get(q.id);};
  const exam=()=>state.mode==='exam';
  const showingAttempt=q=>retrying.has(q.id)?null:latest(q);
  const countOptions=q=>(q.image_options||q.options).length;
  for(const q of Q)if(peekRec(q)?.lastDisplayHidden)retrying.add(q.id);
  lastSavedJson=JSON.stringify(compactState(state));
  function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3300);}
  function save(){
    if(window.FAHREN_GUEST_MODE)return;
    try{
      const compacted=compactState(state);
      const serialized=JSON.stringify(compacted);
      if(serialized===lastSavedJson)return;
      lastSavedJson=serialized;
      localStorage.setItem(STORAGE,serialized);
      window.FAHREN_ACCOUNT?.save(compacted);
    }catch{if(!storageWarning){storageWarning=true;toast('الحفظ التلقائي مش متاح. احفظ نسخة من تقدمك بالزر.');}}
  }
  const hasUnsure=q=>Object.values(peekRec(q)?.confidences||{}).some(v=>v&&v!=='sure');
  const wrongCount=q=>(peekRec(q)?.attempts||[]).filter(a=>a.correct===false).length;
  const isMastered=q=>!!latest(q)?.correct&&!hasUnsure(q)&&(peekRec(q)?.streak||0)>=2;
  function isUnsure(q,i){
    const graded=(!exam()&&!!showingAttempt(q))||(exam()&&state.exam.finished);
    if(graded)return Boolean(peekRec(q)?.confidences?.[i]&&peekRec(q).confidences[i]!=='sure');
    return Boolean(draft(q).unsure?.includes(i));
  }
  function weak(q){const r=peekRec(q),a=latest(q);return !!r?.manual||!!(a&&(!a.correct||a.assisted||hasUnsure(q)));}
  function due(q){return weak(q)||!!(latest(q)&&(peekRec(q)?.due||0)<=Date.now());}
  function draft(q){if(exam())return state.exam.answers[q.id] ||= {selected:[],numeric:'',unsure:[],confidences:{},note:'',saved:false};const u=rt(q);if(!u.draft){const a=showingAttempt(q);const prevUnsure=a?Object.entries(peekRec(q)?.confidences||{}).filter(([,v])=>v&&v!=='sure').map(([k])=>Number(k)):[];u.draft={selected:[...(a?.selected||[])],numeric:a?.numeric??'',unsure:prevUnsure};}return u.draft;}
  function revealed(q){return exam()?state.exam.finished:!rt(q).hide&&(rt(q).reveal||state.defaultAnswers==='all'||state.defaultAnswers==='selected'&&state.revealSelected.includes(q.id));}
  function feedback(q){return exam()?state.exam.finished:revealed(q)||!!showingAttempt(q);}
  function mark(q,text,force=false){
    if(!state.highlights||!force&&!feedback(q))return esc(text);
    const pairs=(q.learning.keywords||[]).flatMap((ws,n)=>ws.map(w=>({w,n}))).filter(x=>x.w).sort((a,b)=>b.w.length-a.w.length);
    if(!pairs.length)return esc(text);const re=new RegExp(pairs.map(p=>p.w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g');
    let out='',pos=0;for(const m of String(text).matchAll(re)){out+=esc(String(text).slice(pos,m.index));const p=pairs.find(x=>x.w===m[0]);out+=`<mark class="keyword kw${p.n%3}">${esc(m[0])}</mark>`;pos=m.index+m[0].length;}return out+esc(String(text).slice(pos));
  }
  function normalizeNumber(v){const s=String(v??'').trim().replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,،]/g,'.');return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)&&Number.isFinite(Number(s))?String(Number(s)):'';}
  function answered(q,d){return q.numeric_answer!=null?normalizeNumber(d.numeric)!=='':d.selected.length>0;}
  function score(q,d){if(!q.gradeable)return null;if(q.numeric_answer!=null)return normalizeNumber(d.numeric)===normalizeNumber(q.numeric_answer);const a=[...d.selected].sort((a,b)=>a-b),b=[...q.correct_option_indices].sort((a,b)=>a-b);return a.length===b.length&&a.every((v,i)=>v===b[i]);}
  function updateSchedule(q){const r=rec(q),a=latest(q);if(!a)return;const certain=!hasUnsure(q);if(!a.correct){r.streak=0;r.due=Date.now();}else if(a.assisted||!certain){r.streak=0;r.due=Date.now()+600000;}else{r.due=a.at+[1,3,7,14,30][Math.min(r.streak||0,4)]*86400000;}}
  function recordAttempt(q,d,assisted){
    const r=rec(q),old=latest(q),dueForStreak=!r.due||Date.now()>=r.due||(Date.now()-(old?.at||0)>=12*3600000);
    if(old?.correct&&!old.assisted&&!Object.values(r.confidences||{}).some(x=>x&&x!=='sure')&&dueForStreak)r.streak++;
    const a={at:Date.now(),selected:[...d.selected],numeric:d.numeric,correct:score(q,d),assisted:!!assisted};if(a.correct===null)return;
    if(lesson(q).source_resolution?.native_order_evidence)r.studyOrderRevision='native-order-67';
    const totalOpts=q.numeric_answer!=null?1:countOptions(q),unsureSet=new Set(d.unsure||[]);
    r.everWrong=r.everWrong||a.correct===false;r.confidences=Object.fromEntries(Array.from({length:totalOpts},(_,i)=>[i,unsureSet.has(i)?'hesitant':'sure']));r.note='';r.confidenceSaved=false;r.lastDisplayHidden=false;r.hideAnswers=false;r.attempts.push(a);if(r.attempts.length>100)r.attempts.shift();
    retrying.delete(q.id);rt(q).hide=false;updateSchedule(q);
  }
  function filtered(){
    let ids=new Set(exam()?state.exam.scope:state.chosen);
    if(reviewing&&!exam()){const seeds=Q.filter(due);ids=new Set(seeds.map(q=>q.id));if(reviewTopics)for(const q of seeds)for(const r of q.related){const other=byQid.get(r.id);if(other)ids.add(other.id);}}
    const b=state.browse;
    const list=Q.filter(q=>ids.has(q.id)&&(!b.section||String(q.section_order)===b.section)&&(!b.topic||q.topic_id===b.topic)&&(!b.availability||b.availability==='unanswered'&&!latest(q)||b.availability==='unsure'&&hasUnsure(q)||b.availability==='hard'&&wrongCount(q)>=2||b.availability==='ready'&&q.gradeable||b.availability==='review'&&!q.gradeable||b.availability==='teaching'&&hasTeaching(q)||b.availability==='wrong'&&!!peekRec(q)?.everWrong)&&matches(`${q.text} ${q.question_id} ${q.section} ${q.subsection} ${exam()?'':q.summary}`,query)&&(kind==='all'||kind==='video'&&q.video||kind==='plain'&&!q.video||kind==='images'&&hasImageChoices(q)||kind==='numeric'&&q.numeric_answer!=null));
    if(reviewing&&!exam()){
      const tier=q=>{if(latest(q)?.correct===false)return 0;if(hasUnsure(q)||peekRec(q)?.manual)return 1;return 2;};
      list.sort((a,b)=>{
        const ta=tier(a),tb=tier(b);if(ta!==tb)return ta-tb;
        if(ta===0){const wa=wrongCount(a),wb=wrongCount(b);if(wa!==wb)return wb-wa;}
        return (peekRec(a)?.due||0)-(peekRec(b)?.due||0);
      });
    }else if(state.shuffleQuestions&&!exam()){
      list.sort((a,b)=>hashStr(shuffleSeed+':'+a.id)-hashStr(shuffleSeed+':'+b.id));
    }
    return list;
  }
  function fold(text){return String(text).normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).toLowerCase();}
  function matches(text,needle){const hay=fold(text);return fold(needle).trim().split(/\s+/).every(word=>hay.includes(word));}
  function prose(text){return esc(text).replace(/(?:\d+(?:[.,]\d+)?\s*[+×÷=−]\s*)+\d+(?:[.,]\d+)?/g,formula=>`<bdi dir="ltr">${formula}</bdi>`);}
  function zoomAttrs(src,alt,index){return `role="button" tabindex="0" data-zoom="${esc(src)}" data-alt="${esc(alt)}" ${index!=null?`data-region="${index}"`:''}`;}
  function imageOption(q,i){const o=q.image_options[i];if(lesson(q).image_options_layout==='individual')return `<span class="visual-choice zoomable" ${zoomAttrs(o.src,o.alt)} aria-label="تكبير ${esc(o.alt)}"><img src="${esc(o.src)}" alt="${esc(o.alt)}" loading="lazy"><span class="choice-zoom-pip" aria-hidden="true">${ICON_ZOOM}</span></span>`;return `<span class="image-strip zoomable" ${zoomAttrs(o.src,o.alt,i)} aria-label="تكبير ${esc(o.alt)}"><img src="${esc(o.src)}" style="left:-${(2-i)*100}%" alt="${esc(o.alt)}" loading="lazy"><span class="choice-zoom-pip" aria-hidden="true">${ICON_ZOOM}</span></span>`;}
  function choice(q,i,force=false){
    if(q.image_options)return `${imageOption(q,i)}<span class="image-option-desc">الصورة ${i+1}</span>`;
    const src=window.STUDY_VISUAL_OPTIONS?.[q.options[i]];
    if(src){const alt=`الاختيار المصوّر ${i+1}`;return `<span class="visual-choice zoomable" data-shortcut="Z" ${zoomAttrs(src,alt)}><img src="${esc(src)}" alt="${alt}" loading="lazy"><span class="choice-zoom-pip" aria-hidden="true">${ICON_ZOOM}</span></span>`;}
    return mark(q,q.options[i],force);
  }
  const VIDEO_PRESETS=[{w:48,label:'صغير'},{w:62,label:'متوسط'},{w:84,label:'كبير'},{w:100,label:'كامل'}];
  const normVideoWidth=w=>{const n=Number(w);if(!Number.isFinite(n)||n<=0)return 62;if(n<=55)return 48;if(n<=74)return 62;if(n<=92)return 84;return 100;};
  const curVideoWidth=()=>normVideoWidth(state.videoWidth);
  const curVideoSpeed=()=>{const s=Number(state.videoSpeed);return [1,0.75,0.5].includes(s)?s:1;};
  const ICON_PLAY='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';
  const ICON_PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>';
  const ICON_BACK='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg>';
  const ICON_FWD='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M13 17l5-5-5-5M6 17l5-5-5-5"/></svg>';
  const ICON_RESTART='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5"/></svg>';
  const ICON_FRAME='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="10.5" r="1.5" fill="currentColor"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M21 15l-4.5-4.5L7 19"/></svg>';
  const ICON_ZOOM='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M20 20l-3.5-3.5M11 8v6M8 11h6"/></svg>';
  function syncPlayBtn(v){
    const btn=v?.closest('.video-media')?.querySelector('[data-action="vid-play"]');
    if(!btn)return;
    const playing=!v.paused&&!v.ended;
    btn.innerHTML=(playing?ICON_PAUSE+'<span>إيقاف</span>':ICON_PLAY+'<span>تشغيل</span>');
    btn.classList.toggle('is-playing',playing);
    btn.setAttribute('aria-pressed',String(playing));
  }
  function media(q){
    if(q.video&&q.local_video){
      const vw=curVideoWidth(),spd=curVideoSpeed();
      return `<div class="media video-media"><div class="video-stage"><video controls playsinline preload="none" ${sceneSource(q)?`poster="${esc(sceneSource(q))}"`:''} data-video="${esc(q.id)}" aria-label="فيديو السؤال ${esc(q.question_id)}"><source src="${esc(q.local_video)}" type="video/mp4"></video></div><div class="video-dock" role="toolbar" aria-label="أدوات التحكم في الفيديو"><div class="vid-transport"><button type="button" class="vid-btn vid-play" data-action="vid-play" data-shortcut="Space" aria-pressed="false" aria-label="تشغيل أو إيقاف الفيديو">${ICON_PLAY}<span>تشغيل</span></button><div class="vid-group" role="group" aria-label="التنقل داخل الفيديو"><button type="button" class="vid-btn" data-action="vid-back" data-shortcut="," title="رجوع ثانيتين">${ICON_BACK}<span>2ث</span></button><button type="button" class="vid-btn" data-action="vid-restart" data-shortcut="V" title="إعادة من الأول">${ICON_RESTART}<span>إعادة</span></button><button type="button" class="vid-btn" data-action="vid-fwd" data-shortcut="." title="تقديم ثانيتين"><span>2ث</span>${ICON_FWD}</button></div><button type="button" class="vid-btn vid-speed ${spd<1?'is-slow':''}" data-action="vid-speed" data-shortcut="B" title="تغيير سرعة الفيديو">${spd}x</button></div><div class="vid-size-group" role="group" aria-label="حجم الفيديو">${VIDEO_PRESETS.map(p=>`<button type="button" class="vid-size-btn ${vw===p.w?'active':''}" data-action="vid-size" data-width="${p.w}" aria-pressed="${vw===p.w}">${p.label}</button>`).join('')}</div></div>${sceneSource(q)?`<details class="video-scene"><summary data-shortcut="Z">${ICON_FRAME}<span>صورة نهاية المشهد — اضغط للتكبير</span></summary><div class="photo-zoom-wrap zoomable" ${zoomAttrs(sceneSource(q),'نهاية مشهد السؤال '+q.question_id)}><img src="${esc(sceneSource(q))}" alt="نهاية مشهد السؤال" loading="lazy"><span class="photo-zoom-badge" aria-hidden="true">${ICON_ZOOM}<span>تكبير</span></span></div></details>`:''}</div>`;
    }
    const src=sceneSource(q);
    return src?`<figure class="media photo-media" data-shortcut="Z"><div class="photo-stage zoomable" ${zoomAttrs(src,'صورة السؤال '+q.question_id)}><img src="${esc(src)}" alt="صورة السؤال ${esc(q.question_id)}" loading="lazy"><span class="photo-zoom-badge" aria-hidden="true">${ICON_ZOOM}<span>تكبير</span></span></div><figcaption class="photo-caption"><span>${lesson(q).scene_origin==='published_reference'?'صورة مرجعية لنفس السؤال':'صورة السؤال الأصلية'}</span><span class="photo-caption-hint">اضغط للتكبير</span></figcaption></figure>`:'';
  }
  function options(q,compare=false){
    const d=compare?{selected:[],numeric:'',unsure:[]}:draft(q),show=compare?comparisonAnswers:feedback(q),a=compare?null:exam()?state.exam.finished?{...d,correct:score(q,d)}:null:showingAttempt(q),locked=compare||(exam()?state.exam.finished:!!a);
    if(q.numeric_answer!=null){const unsure=!compare&&isUnsure(q,0);return `${compare?`<p>إجابة رقمية · ${esc(q.numeric_unit)}</p>`:`<div class="numeric-row ${unsure?'is-unsure':''}"><label class="numeric-wrap">الإجابة <input class="numeric" inputmode="numeric" value="${esc(d.numeric)}" ${locked?'disabled':''} aria-label="الإجابة الرقمية" data-shortcut="I"><span>${esc(q.numeric_unit)}</span></label><button type="button" class="unsure-btn ${unsure?'active':''}" data-unsure-index="0" data-shortcut="U" aria-pressed="${unsure}" title="اضغط لو مش متأكد من إجابتك">مش متأكد؟</button></div>`}${show?`<p>الإجابة الصح: <strong>${mark(q,q.numeric_answer,true)}</strong> ${esc(q.numeric_unit)}</p>`:''}`;}
    if(!countOptions(q))return '<p class="unavailable">اختيارات السؤال مش مكتملة في السجل الحالي. تقدر تعرض لقطة المصدر لو محفوظة، من غير تصحيح آلي.</p>';
    const nOpts=countOptions(q);
    let order=Array.from({length:nOpts},(_,i)=>i);
    if(state.shuffleOptions&&!compare&&!q.image_options&&!hasImageChoices(q))order.sort((a,b)=>hashStr(shuffleSeed+':'+q.id+':'+a)-hashStr(shuffleSeed+':'+q.id+':'+b));
    return `<div class="option-list ${q.image_options?'image-options':''}">${order.map((i,pos)=>{const checked=d.selected.includes(i),right=q.correct_option_indices.includes(i),unsure=!compare&&isUnsure(q,i),cls=show&&q.gradeable?right?'correct'+(a&&!checked?' missed':''):a&&checked?'incorrect':'':checked?'selected':'',badge=show&&q.gradeable&&right?'✓ صح'+(a&&!checked?' — فاتتك':''):show&&a&&checked&&!right?'✕ مش صح':'';if(compare)return `<div class="option ${cls}"><span class="option-label">${choice(q,i,compare&&show)}</span>${badge?`<span class="answer-badge">${badge}</span>`:''}</div>`;return `<div class="option ${cls} ${unsure?'is-unsure':''}"><label class="option-main" data-shortcut="${pos+1}"><input type="checkbox" class="answer-check" data-index="${i}" ${checked?'checked':''} ${locked?'disabled':''}><span class="option-label">${choice(q,i,false)}</span></label><div class="option-side">${badge?`<span class="answer-badge">${badge}</span>`:''}<button type="button" class="unsure-btn ${unsure?'active':''}" data-unsure-index="${i}" data-shortcut="Shift+${pos+1}" aria-pressed="${unsure}" title="اضغط لو مش متأكد من الاختيار ده (سواء اخترته أو لا)">مش متأكد؟</button></div></div>`;}).join('')}</div>${compare?'':'<p class="choice-note">ممكن يكون فيه أكتر من اختيار صح. اختار كل اللي ينطبق — ولو مش متأكد من أي اختيار اضغط «مش متأكد؟» جنبه.</p>'}`;
  }
  function confidence(q){
    const a=exam()?state.exam.answers[q.id]:showingAttempt(q);if(!a||exam()&&!state.exam.finished&&!a.saved)return '';
    const r=exam()?a:(peekRec(q)||blankRecord()),unsureCount=Object.values(r.confidences||{}).filter(v=>v&&v!=='sure').length;
    return `${unsureCount?`<p class="confidence-summary">معلّم «مش متأكد؟» على ${unsureCount} اختيار — السؤال ده هيفضل في «راجع يا موكوس» لحد ما تثبّته. تقدر تعدّل العلامة جنب أي اختيار فوق.</p>`:''}<details class="confidence"><summary data-shortcut="O">ملاحظة شخصية على السؤال (اختياري)</summary><textarea class="confidence-note" aria-label="ملاحظة شخصية على السؤال" placeholder="اكتب أي ملاحظة تفكّرك بالقاعدة أو سبب ترددك…">${esc(r.note||'')}</textarea></details>`;
  }
  function correction(q){
    if(!feedback(q)||!q.gradeable)return '';
    const d=draft(q),a=exam()?state.exam.finished?{...d,correct:score(q,d)}:null:showingAttempt(q),reasons=[];
    if(a){if(q.numeric_answer!=null&&!a.correct)reasons.push(`إجابتك ${a.numeric||'فاضية'}؛ الإجابة المعتمدة ${q.numeric_answer} ${q.numeric_unit}.`);else for(let i=0;i<countOptions(q);i++){const c=a.selected.includes(i),r=q.correct_option_indices.includes(i);if(c&&!r||!c&&r){const label=hasImageChoices(q)?'الصورة '+(i+1):'«'+q.options[i]+'»';const reason=q.learning.reasons[i];reasons.push(`${c?'اخترت زيادة':'فاتك'} ${label}${reason?': '+reason:'.'}`);}}}
    return `<div class="feedback ${a&&!a.correct?'wrong':''}" role="status"><strong>${a?a.correct?'✓ إجابتك صح':'خلّينا نفهم اللي فاتك':'الإجابات ظاهرة للمراجعة'}</strong>${a?.assisted?'<p class="sub-count">دي محاولة بمساعدة؛ جرّبها تاني من غير كشف الحل عشان تثبّت الفكرة.</p>':''}${reasons.length?`<ul>${reasons.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}${!a?'<p class="sub-count">كشف الحل مش بيتحسب إجابة صح منك.</p>':''}</div>${q.learning.explanation?`<section class="explanation"><h4>الفكرة ببساطة</h4><p>${prose(q.learning.explanation)}</p>${q.learning.logic?`<p class="logic">${prose(q.learning.logic)}</p>`:''}${q.learning.law?`<a class="law-link" href="https://www.gesetze-im-internet.de/stvo_2013/${esc(q.learning.law)}" target="_blank" rel="noopener">مرجع القاعدة — StVO</a>`:''}</section>`:'<p class="lesson-pending">التصحيح موجود؛ الشرح السببي للسؤال ده لسه قيد التجهيز.</p>'}`;
  }
  function related(q){if(!rt(q).related)return '';return `<section class="related-box"><h4>اختار سؤال للمقارنة</h4>${q.related.map(r=>{const other=byQid.get(r.id);return `<div class="related-item"><small>قاعدة مشتركة: ${esc(r.rule)} · ترابط تقديري ${Math.round(r.score*100)}%</small><p>${esc(other?.text||r.id)}</p><p>${esc(r.common)}</p><button data-action="compare" data-target="${esc(other?.id)}">قارن السؤالين جنب بعض</button></div>`;}).join('')}</section>`;}
  function sourceRepairNote(q){
    const r=lesson(q).source_resolution;if(!r)return '';
    const original=DATA.questions.find(x=>x.id===q.id),changed=r.study_overrides||{},wording=Object.hasOwn(changed,'text')||Object.hasOwn(changed,'options');
    return `<details class="source-repair-note"><summary>${r.status==='ready_with_labeled_reference_choices'?'صور اختيارات مرجعية مكتملة':wording?'صياغة موضّحة للمذاكرة':r.status==='ready_with_labeled_reference_media'?'صورة مرجعية لنفس السؤال':'ملاحظة مراجعة المصدر'}</summary><p>${esc(r.notice)}</p>${wording?`<p><strong>النص الأصلي المحفوظ:</strong> ${esc(original.text)}</p><ul>${original.options.map(o=>`<li>${esc(o)}</li>`).join('')}</ul>`:''}<p>${r.sources.map((url,i)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">مرجع ${i+1}</a>`).join(' · ')}</p></details>`;
  }
  function card(q){
    const u=rt(q),d=draft(q),a=showingAttempt(q),allow=!exam()||state.exam.finished;
    const wc=wrongCount(q),badgeErr=wc>=2?`<span class="history-badge hard-badge">غلطت فيه ${wc} مرات</span>`:peekRec(q)?.everWrong?'<span class="history-badge">غلطت فيه قبل كده</span>':'',badgeMaster=isMastered(q)?'<span class="mastered-badge">متقن ✓</span>':'';
    const vw=curVideoWidth();
    return `<article class="question ${nativeSourceGaps(q).length?'has-open-source-gap ':''}${u.evidence&&allow?'has-evidence':''}" data-id="${esc(q.id)}" data-qid="${esc(q.question_id)}" id="q-${esc(q.id)}"><div class="question-head"><div class="breadcrumb">القسم ${q.section_order} · ${esc(q.section)} / ${esc(q.subsection)}</div><div class="question-meta"><span class="meta-start"><span class="pill">${q.numeric_answer!=null?'إجابة رقمية':hasImageChoices(q)?'اختيارات صور':q.video?'فيديو':'سؤال عادي'}</span><span>السؤال ${q.order}</span><bdi>${esc(q.question_id)}</bdi>${badgeErr}${badgeMaster}</span>${!exam()?`<label class="check"><input type="checkbox" class="select-reveal" ${state.revealSelected.includes(q.id)?'checked':''}>حدده لكشف الإجابة</label>`:''}</div><h3>${mark(q,q.text||q.neutral_title)}</h3>${nativeSourceMarker(q)}</div><div class="question-body"><div class="work-grid"><div class="solve-area">
    ${sourceRepairNote(q)}
    ${allow&&!q.gradeable?`<p class="source-warning">${esc(lesson(q).issues[0]||q.availability)}</p>`:''}
    ${!exam()&&(q.learning.key||q.learning.hint)?`<div class="support-buttons">${q.learning.key?'<button data-action="nudge" class="nudge" data-shortcut="G">محتاج زقة</button>':''}${q.learning.hint?'<button data-action="hint" data-shortcut="H">تاخد فكرة الأول</button>':''}</div>`:''}
    ${allow&&q.learning.key&&(u.hint===3||feedback(q))?`<div class="key-box"><strong>${hasTeaching(q)?'مغزى السؤال':'تذكير من المصدر'}</strong>${mark(q,q.learning.key)}</div>`:''}
    ${!exam()&&u.hint>0&&u.hint<3?`<div class="hint-box"><strong>${u.hint===1?'خد بالك من دي':'طرف الخيط'}</strong>${esc(u.hint===1?q.learning.hint:q.learning.recall||q.learning.hint)}<button data-action="hint" class="quiet" data-shortcut="H">${u.hint===1?'زقّة كمان':'وريني المغزى'}</button></div>`:''}
    <div class="study-layout ${q.video?'with-video':''} ${vw>=75?'video-large':''}" style="--video-width:${vw}%;--video-max-width:${vw}%">${media(q)}<div class="study-content">${(lesson(q).display_sub_prompt||q.sub_prompt)?`<p class="sub-prompt">${esc(lesson(q).display_sub_prompt||q.sub_prompt)}</p>`:''}${options(q)}
    ${!q.gradeable?'<div class="unavailable">السؤال ده ظاهر في الشجرة، لكن بيانات الحل ناقصة. مش هنحسبه صح أو غلط من غير إجابة معتمدة.</div>':`<div class="grade-actions">${exam()?state.exam.finished?'':`<button data-action="exam-save" class="primary" data-shortcut="Enter">ثبّت إجابتي</button>${state.focus&&d.saved?'<button data-action="next-q" class="primary" data-shortcut="Enter / ←">السؤال التالي ←</button>':''}<span class="sub-count">${d.saved?'إجابتك اتثبتت؛ تقدر تعدّلها قبل الإنهاء.':''}</span>`:a?`${state.focus?'<button data-action="next-q" class="primary" data-shortcut="Enter / ←">السؤال التالي ←</button>':''}<button data-action="retry" data-shortcut="R">أجرّب تاني</button>`:'<button data-action="grade" class="primary" data-shortcut="Enter">شوف إجابتي</button>'}${!exam()?`<button data-action="reveal" data-shortcut="A">${revealed(q)?'اخفي الإجابات':'وريني الإجابات'}</button>`:''}</div>`}
    ${confidence(q)}${correction(q)}</div></div>
    ${allow?`<div class="question-tools">${screenshotSource(q)?`<button data-action="evidence" data-shortcut="S">${u.evidence?'اقفل لقطة المصدر':'لقطة السؤال الأصلية'}</button>`:''}${q.related.length?'<button data-action="related" data-shortcut="C">سؤال شبيه… إيه الفرق؟</button>':''}<button data-action="manual" data-shortcut="M" aria-pressed="${!!peekRec(q)?.manual}">${peekRec(q)?.manual?'✓ مضاف للمراجعة':'ضيفه لـ«راجع يا موكوس»'}</button></div>${related(q)}`:''}
    </div>${u.evidence&&allow&&screenshotSource(q)?`<aside class="evidence"><div class="evidence-head"><strong>لقطة المصدر</strong><button data-action="evidence">إغلاق</button></div><div class="photo-zoom-wrap zoomable" ${zoomAttrs(screenshotSource(q),'لقطة السؤال '+q.question_id)}><img src="${esc(screenshotSource(q))}" alt="لقطة السؤال الأصلية" loading="lazy"><span class="photo-zoom-badge" aria-hidden="true">${ICON_ZOOM}<span>تكبير اللقطة</span></span></div><p>اضغط على الصورة للتكبير. ${q.gradeable?(lesson(q).screenshot_correction_status==='not_shown'?'اللقطة بتعرّف السؤال والموقف، لكن التصحيح الرمادي مش ظاهر فيها؛ مطابقة التصحيح لسه مطلوبة.':'اللقطة ممكن تعرض اختيار المستخدم؛ التصحيح المعتمد موجود في الصفحة.'):'السؤال لسه قيد مطابقة المصدر؛ اللقطة دي للتعريف بالموقف ومش دليل على الحل.'}</p></aside>`:''}</div></div></article>`;
  }
  function renderComparison(){
    const host=$('#comparison');host.hidden=!comparison||exam()&&!state.exam.finished;if(host.hidden){host.innerHTML='';return;}
    const a=byId.get(comparison.a),b=byId.get(comparison.b),r=comparison.rule;
    const mini=q=>`<article class="compare-card" data-compare-id="${esc(q.id)}"><small>${esc(q.subsection)} · <bdi>${esc(q.question_id)}</bdi></small><h3>${mark(q,q.text,comparisonAnswers)}</h3>${media(q)}${(lesson(q).display_sub_prompt||q.sub_prompt)?`<p>${esc(lesson(q).display_sub_prompt||q.sub_prompt)}</p>`:''}${options(q,true)}${comparisonAnswers?`<div class="key-box">${mark(q,q.learning.key,true)}</div><p>${esc(q.learning.explanation)}</p>`:''}</article>`;
    host.innerHTML=`<div class="compare-heading"><h2>السؤالين جنب بعض</h2><button id="close-compare">اقفل المقارنة</button></div><p class="compare-rule">${esc(r.rule)} · ترابط القاعدة ${Math.round(r.score*100)}% «تقديري»</p><div class="compare-note"><p><strong>وجه الشبه:</strong> ${esc(r.common)}</p><p><strong>إيه اللي بيغيّر الإجابة؟</strong> ${esc(r.difference)}</p></div><div class="compare-actions"><button id="toggle-compare-answers">${comparisonAnswers?'اخفي تصحيح السؤالين':'وريني تصحيح السؤالين'}</button></div><div class="compare-grid">${mini(a)}${mini(b)}</div><p class="compare-method">الترشيح مبني على القاعدة المرورية وعامل الاختلاف في الموقف، مش طريقة صياغة السؤال.</p>`;
  }
  const sections=Array.from(new Set(Q.map(q=>q.section_order))).map(n=>({n,name:Q.find(q=>q.section_order===n).section,subs:Array.from(new Set(Q.filter(q=>q.section_order===n).map(q=>q.topic_id))).map(t=>({id:t,name:Q.find(q=>q.topic_id===t).subsection,qs:Q.filter(q=>q.topic_id===t)}))}));
  function rememberTree(){for(const el of document.querySelectorAll('#tree details')){if(el.open)openTree.add(el.id);else openTree.delete(el.id);}}
  function renderTree(){
    rememberTree();const needle=treeQuery.trim();
    $('#tree').innerHTML=sections.map(s=>{const subs=s.subs.map(sub=>{const rows=sub.qs.filter(q=>!needle||matches(`${q.question_id} ${q.neutral_title} ${exam()?'':q.summary} ${sub.name} ${s.name}`,needle));if(!rows.length)return '';return `<details class="catalog-sub" id="sub-${sub.id}" ${openTree.has('sub-'+sub.id)||needle?'open':''}><summary><input type="checkbox" data-tree-sub="${sub.id}" aria-label="تحديد ${esc(sub.name)}"><span>${esc(sub.name)}</span><small>${sub.qs.length} سؤال</small></summary>${rows.map(q=>`<label class="tree-question ${peekRec(q)?.everWrong?'ever-wrong':''} ${nativeSourceGaps(q).length?'source-gap-tree':''}" data-tree-id="${esc(q.id)}"><input type="checkbox" data-tree-question="${esc(q.id)}"><span class="tree-question-text"><span>${esc(exam()?q.neutral_title:q.summary)}${nativeSourceGaps(q).length?'<span class="tree-source-mark" title="الدليل الأصلي للسؤال غير مكتمل">«؟»</span>':''}</span><small><bdi>${esc(q.question_id)}</bdi><span>السؤال ${q.order}</span><span class="history-badge" ${peekRec(q)?.everWrong?'':'hidden'}>غلطت فيه قبل كده</span>${!q.gradeable?'<span class="availability">بيانات الحل ناقصة</span>':''}</small></span></label>`).join('')}</details>`;}).join('');return subs?`<details class="catalog-section" id="sec-${s.n}" ${openTree.has('sec-'+s.n)||needle?'open':''}><summary><input type="checkbox" data-tree-section="${s.n}" aria-label="تحديد القسم ${s.n}"><span>${s.n} · ${esc(s.name)}</span><small>${s.subs.reduce((n,x)=>n+x.qs.length,0)} سؤال</small></summary>${subs}</details>`:'';}).join('');syncTree();
  }
  function syncTree(){
    const chosen=new Set(state.treeChosen);const set=(el,qs)=>{const n=qs.filter(q=>chosen.has(q.id)).length;el.checked=n===qs.length&&n>0;el.indeterminate=n>0&&n<qs.length;};
    for(const el of document.querySelectorAll('[data-tree-question]'))el.checked=chosen.has(el.dataset.treeQuestion);
    for(const el of document.querySelectorAll('[data-tree-sub]'))set(el,Q.filter(q=>q.topic_id===el.dataset.treeSub));
    for(const el of document.querySelectorAll('[data-tree-section]'))set(el,Q.filter(q=>q.section_order===Number(el.dataset.treeSection)));
    set($('#tree-all'),Q);$('#catalog-selection-count').textContent=`(${chosen.size})`;
    const selected=Q.filter(q=>chosen.has(q.id)),ready=selected.filter(q=>q.gradeable).length;
    $('#tree-status').textContent=`مختار ${selected.length} سؤال؛ ${ready} جاهز للحل${selected.length-ready?'، والباقي للعرض ومراجعة المصدر':''}.`;
    $('#review-selection').textContent=`ضيف ${selected.length} لـ«راجع يا موكوس»`;$('#review-selection').disabled=!selected.length;$('#apply-selection').disabled=!selected.length;
    $('#coverage-note').textContent=`${DATA.coverage.sections} قسم · ${DATA.coverage.subsections} قسم فرعي · ${Q.length} موضع سؤال. البرتقالي = غلطت فيه قبل كده. افتح القسم بعلامة + وحدد بالمربع.`;
  }
  function syncHistory(){for(const el of document.querySelectorAll('[data-tree-id]')){const q=byId.get(el.dataset.treeId),wrong=!!peekRec(q)?.everWrong;el.classList.toggle('ever-wrong',wrong);el.querySelector('.history-badge').hidden=!wrong;}}
  function computeDailyStats(){
    const dayKey=ts=>{const d=new Date(ts);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
    const today=dayKey(Date.now()),days=new Set();
    let todayCount=0;
    for(const r of Object.values(state.records||{})){
      let seenToday=false;
      for(const a of r?.attempts||[]){
        if(!a?.at)continue;
        const k=dayKey(a.at);days.add(k);
        if(k===today)seenToday=true;
      }
      if(seenToday)todayCount++;
    }
    let streakDays=0,cur=new Date();
    if(!days.has(dayKey(cur.getTime())))cur.setDate(cur.getDate()-1);
    while(days.has(dayKey(cur.getTime()))){streakDays++;cur.setDate(cur.getDate()-1);}
    return {todayCount,streakDays};
  }
  function renderStats(){
    const attempted=Q.filter(q=>latest(q)).length,correct=Q.filter(q=>latest(q)?.correct).length,n=Q.filter(due).length,pct=Q.length?Math.round((attempted/Q.length)*100):0,accPct=attempted?Math.round((correct/attempted)*100):0;
    const {todayCount,streakDays}=computeDailyStats();
    $('#stats').innerHTML=`<div class="stat"><strong>${attempted}</strong><span>سؤال جرّبته</span></div><div class="stat"><strong>${correct}</strong><span>صح في آخر محاولة</span></div><div class="stat"><strong>${n}</strong><span>في المراجعة</span></div><div class="stat daily-stat"><strong>${todayCount}</strong><span>النهارده${streakDays>1?` · ${streakDays} أيام متواصلة`:''}</span></div>`;
    $('#review-count').textContent=n;
    const prog=$('#overall-progress');
    if(prog){
      prog.innerHTML=`<div class="progress-meta"><span>إنجاز المنهج: <strong>${pct}%</strong> (${attempted} من ${Q.length})</span><span>الباقي: <strong>${Q.length-attempted}</strong> · دقة الحل: <strong>${accPct}%</strong></span></div><div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:${pct}%"></div></div>`;
    }
  }
  function renderBrowse(){
    const b=state.browse,locked=exam()&&!state.exam.finished;
    $('#department').innerHTML='<option value="">كل الأقسام</option>'+sections.map(s=>`<option value="${s.n}">${s.n} · ${esc(s.name)}</option>`).join('');
    $('#department').value=b.section;
    const subs=sections.filter(s=>!b.section||String(s.n)===b.section).flatMap(s=>s.subs);
    if(b.topic&&!subs.some(s=>s.id===b.topic))b.topic='';
    $('#subdepartment').innerHTML='<option value="">كل الأقسام الفرعية</option>'+subs.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');$('#subdepartment').value=b.topic;
    $('#availability-filter').value=b.availability;
    for(const id of ['#department','#subdepartment','#availability-filter','#clear-filters','#kind','#browse-all'])$(id).disabled=locked;
    $('#catalog-picker').hidden=locked;if(locked)$('#catalog-picker').open=false;
    $('#catalog-summary').textContent=`${DATA.coverage.sections} قسم · ${DATA.coverage.subsections} قسم فرعي · ${Q.length} سؤال · ${DATA.coverage.videos} فيديو`;
    $('#data-coverage').textContent=`${DATA.coverage.gradeable} سؤال متاح للتصحيح في نسخة المذاكرة، و${Q.length-DATA.coverage.gradeable} غير متاح للتصحيح. ${DATA.coverage.study_repairs_applied||0} سؤال اتصلّح أو اتوضح بمراجع معلّمة. ${DATA.coverage.original_capture_gaps_after_study_repair||0} موضع لسه ناقصه توثيق أصلي من Fahren Lernen؛ جاهزية المذاكرة مش معناها إن اللقطات المفقودة اتسترجعت.`;
    $('#teaching-coverage').textContent=`${DATA.coverage.curated} سؤال فيهم شرح خاص بالمصري؛ ${DATA.coverage.teaching_counts.source_key_only||0} لسه محتاج شرح.`;
    if(window.FAHREN_PREVIEW){$('#catalog-summary').textContent='عينة: 10 أسئلة من 10 أقسام مختلفة · فيديو وصور وحساب';$('#data-coverage').textContent='نصوص الأسئلة والاختيارات والتصحيح والوسائط الأصلية محفوظة.';$('#teaching-coverage').textContent='شرح سببي مختصر بالمصري للعشرة المختارة. تقدّم العينة محفوظ لوحده.';}
  }
  function render(){
    const positions=new Map([...document.querySelectorAll('video[data-video]')].map(v=>[v.dataset.video,v.currentTime]));
    document.body.classList.toggle('dark',state.theme==='dark');$('#theme').textContent=state.theme==='dark'?'الفاتح':'الداكن';
    try{localStorage.setItem('gd-theme',state.theme);}catch{}
    for(const b of document.querySelectorAll('[data-mode]')){b.classList.toggle('active',b.dataset.mode===state.mode);b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));}
    for(const b of document.querySelectorAll('[data-view]')){const on=(b.dataset.view==='focus')===!!state.focus;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));}
    $('#highlights').checked=state.highlights;$('#highlights').disabled=exam()&&!state.exam.finished;
    if($('#shuffle-q')){$('#shuffle-q').checked=!!state.shuffleQuestions;$('#shuffle-q').disabled=exam();}
    if($('#shuffle-o')){$('#shuffle-o').checked=!!state.shuffleOptions;}
    $('#answer-default').value=state.defaultAnswers;$('#training-settings').hidden=exam();$('#review').disabled=exam();$('#review').classList.toggle('active',reviewing);
    $('#selected-count').textContent=`${state.revealSelected.length} محددة لكشف الإجابة`;
    $('#mode-note').textContent=exam()?`الاختبار الحالي فيه ${state.exam.scope.length} سؤال جاهز من الفلاتر واختيارك. الحل والتلميحات مقفولين لحد الإنهاء.`:'اختار القسم والقسم الفرعي، أو افتح «كل الأقسام» عشان تحدد أسئلة بعينها. مش لازم تذاكرهم كلهم مرة واحدة.';
    $('#sidebar-topics').innerHTML=sections.map(s=>{const allSec=s.subs.flatMap(x=>x.qs),doneSec=allSec.filter(q=>latest(q)).length,secPct=allSec.length?Math.round((doneSec/allSec.length)*100):0;return `<button class="tree-item ${state.browse.section===String(s.n)?'active':''}" data-open-section="${s.n}" ${exam()&&!state.exam.finished?'disabled':''}><span class="tree-item-row"><span>${s.n} · ${esc(s.name)}</span><small>${doneSec}/${allSec.length}</small></span><span class="tree-item-bar" aria-hidden="true"><span style="width:${secPct}%"></span></span></button>`;}).join('');
    renderStats();renderBrowse();renderTree();renderComparison();
    const list=filtered();if(!list.some(q=>q.id===focusId))focusId=list[0]?.id;page=Math.min(page,Math.max(0,Math.ceil(list.length/PAGE_SIZE)-1));
    state.lastPosition={focusId:focusId||null,page,reviewing};
    const visible=state.focus?list.filter(q=>q.id===focusId):list.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
    $('#shown-count').textContent=`${list.length} سؤال مختار من ${Q.length}`;$('#list-title').textContent=reviewing?'راجع يا موكوس — نثبّت اللي فاتك':'الأسئلة بترتيب أقسام الموقع';
    let previous='';$('#questions').innerHTML=visible.length?visible.map(q=>{const k=q.section+q.subsection;const h=k!==previous?`<div class="section-divider">${esc(q.section)} / ${esc(q.subsection)}</div>`:'';previous=k;return h+card(q);}).join(''):'<div class="empty">مفيش أسئلة مطابقة دلوقتي. افتح «كل الأقسام» وحدد اللي عايزه.</div>';
    for(const v of document.querySelectorAll('#questions video[data-video]')){v.playbackRate=curVideoSpeed();const t=positions.get(v.dataset.video);if(t)v.addEventListener('loadedmetadata',()=>{v.currentTime=t;},{once:true});}
    $('#focus-nav').hidden=!state.focus||!list.length;const i=list.findIndex(q=>q.id===focusId);$('#focus-count').textContent=`${i+1} / ${list.length}`;$('#previous').disabled=i<=0;$('#next').disabled=i>=list.length-1;
    $('#page-nav').hidden=state.focus||list.length<=PAGE_SIZE;$('#page-count').textContent=`صفحة ${page+1} من ${Math.ceil(list.length/PAGE_SIZE)}`;$('#previous-page').disabled=page===0;$('#next-page').disabled=(page+1)*PAGE_SIZE>=list.length;
    $('#review-panel').hidden=!reviewing;if(reviewing){const n=Q.filter(due).length;$('#review-panel').innerHTML=`<h3>تعالى نراجع بهدوء</h3><p>${n} سؤال محتاج مراجعة أو مستحق للتكرار. الغلطة القديمة تفضل بلون برتقالي في الشجرة حتى بعد ما تتقن السؤال.</p><button id="review-topics">${reviewTopics?'المراجعة بس':'ضيف المقارنات المعتمدة لنفس القاعدة'}</button><p class="sub-count">التكرار التدريجي بعد إجابة صح من غير مساعدة وثقة كاملة: 1، 3، 7، 14، ثم 30 يومًا. الأسئلة اللي ضفتها بإيدك تفضل لحد ما تشيلها.</p>`;}
    $('#exam-footer').hidden=!exam();
    if(exam()){
      const scope=state.exam.scope.map(id=>byId.get(id)),n=scope.filter(q=>state.exam.answers[q.id]?.saved).length;
      $('#exam-progress').textContent=`${state.exam.simulated?'محاكاة امتحان 30 سؤال · ':''}ثبتّ ${n} من ${scope.length} إجابة.`;
      $('#finish-exam').hidden=state.exam.finished;$('#new-exam').hidden=!state.exam.finished;
      if(state.exam.finished){
        const rightCount=scope.filter(q=>score(q,state.exam.answers[q.id]||{selected:[],numeric:''})).length;
        const pct=scope.length?Math.round((rightCount/scope.length)*100):0;
        const bySec=new Map();
        for(const q of scope){
          const ans=state.exam.answers[q.id]||{selected:[],numeric:''};
          if(!score(q,ans))bySec.set(q.section,(bySec.get(q.section)||0)+1);
        }
        const breakdown=bySec.size?`<ul class="exam-breakdown">${[...bySec.entries()].sort((a,b)=>b[1]-a[1]).map(([sec,cnt])=>`<li>${esc(sec)}: <strong>${cnt}</strong> ${cnt===1?'غلط/فاضي':'أغلاط'}</li>`).join('')}</ul>`:'<p class="sub-count">مفيش ولا غلطة — ممتاز!</p>';
        $('#exam-result').innerHTML=`<div class="exam-result-box"><strong>نتيجتك <bdi>${rightCount} / ${scope.length}</bdi> (${pct}%)</strong>${breakdown}<p>لو في اختيار لسه شاكك فيه اضغط «مش متأكد؟» جنبه عشان يدخل المراجعة، وبعدها ارجع للتدريب.</p></div>`;
      }else $('#exam-result').innerHTML='';
    }
    syncExamTimer();
  }
  function replaceCard(q){
    const el=document.getElementById('q-'+q.id);
    if(el){
      const oldVid=el.querySelector('video[data-video]');
      const t=oldVid?oldVid.currentTime:0,wasPlaying=oldVid?!oldVid.paused:false;
      el.outerHTML=card(q);
      const newVid=document.getElementById('q-'+q.id)?.querySelector('video[data-video]');
      if(newVid){newVid.playbackRate=curVideoSpeed();if(t)newVid.addEventListener('loadedmetadata',()=>{newVid.currentTime=t;if(wasPlaying)newVid.play().catch(()=>{});},{once:true});}
    }
    renderStats();syncHistory();save();
  }
  function applySelection(){state.chosen=[...state.treeChosen];state.browse=fresh().browse;reviewing=false;query='';kind='all';page=0;$('#search').value='';$('#kind').value='all';$('#catalog-picker').open=false;render();save();}
  function syncExamTimer(){
    const el=$('#exam-timer');if(!el)return;
    clearInterval(examTimerId);examTimerId=null;
    if(!exam()||!state.exam.simulated||state.exam.finished||!state.exam.startedAt){el.hidden=true;return;}
    const update=()=>{
      const left=Math.max(0,Math.floor((state.exam.startedAt+(state.exam.durationSec||2700)*1000-Date.now())/1000));
      const m=String(Math.floor(left/60)).padStart(2,'0'),s=String(left%60).padStart(2,'0');
      el.textContent=`⏱ ${m}:${s}`;el.hidden=false;el.classList.toggle('low',left<=300);
      if(left<=0){clearInterval(examTimerId);examTimerId=null;}
    };
    update();examTimerId=setInterval(update,1000);
  }
  function pickRandom(arr,n){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a.slice(0,n);}
  function startExam(){const scope=(exam()?state.exam.scope.map(id=>byId.get(id)):filtered()).filter(q=>q.gradeable).map(q=>q.id);if(!scope.length){toast('اختار سؤال جاهز للحل الأول.');return false;}state.exam={scope,answers:{},finished:false,simulated:false};state.mode='exam';reviewing=false;comparison=null;page=0;runtime.clear();render();save();return true;}
  function startSimExam(){
    const g1=Q.filter(q=>q.gradeable&&String(q.question_id).startsWith('1.'));
    const g2=Q.filter(q=>q.gradeable&&String(q.question_id).startsWith('2.'));
    const picked=pickRandom([...pickRandom(g1,20),...pickRandom(g2,10)],30).map(q=>q.id);
    if(!picked.length)return;
    state.exam={scope:picked,answers:{},finished:false,simulated:true,startedAt:Date.now(),durationSec:45*60};
    state.mode='exam';reviewing=false;comparison=null;page=0;runtime.clear();render();save();
    toast('بدأ امتحان محاكاة 30 سؤال (20 أساسي + 10 إضافي)');
  }
  document.addEventListener('click',e=>{
    const z=e.target.closest('[data-zoom]');if(z){e.preventDefault();openZoom(z.dataset.zoom,z.dataset.alt,z.dataset.region);return;}
    const ub=e.target.closest('[data-unsure-index]');
    if(ub){
      e.preventDefault();e.stopPropagation();
      const el=ub.closest('.question');if(!el)return;
      const q=byId.get(el.dataset.id),idx=Number(ub.dataset.unsureIndex),d=draft(q);
      const graded=(!exam()&&!!showingAttempt(q))||(exam()&&state.exam.finished);
      if(graded){
        const r=rec(q),totalOpts=q.numeric_answer!=null?1:countOptions(q);
        r.confidences ||= {};
        for(let j=0;j<totalOpts;j++)if(!r.confidences[j])r.confidences[j]='sure';
        r.confidences[idx]=(r.confidences[idx]&&r.confidences[idx]!=='sure')?'sure':'hesitant';
        if(exam()&&state.exam.finished)d.confidences={...r.confidences};
        updateSchedule(q);save();replaceCard(q);renderStats();
      }else{
        d.unsure=Array.isArray(d.unsure)?d.unsure:[];
        const on=d.unsure.includes(idx);
        d.unsure=on?d.unsure.filter(x=>x!==idx):[...d.unsure,idx];
        if(exam())d.saved=false;
        ub.classList.toggle('active',!on);
        ub.setAttribute('aria-pressed',String(!on));
        ub.closest('.option, .numeric-row')?.classList.toggle('is-unsure',!on);
        save();
      }
      return;
    }
    const b=e.target.closest('[data-action]');if(!b)return;const el=b.closest('.question');if(!el)return;const q=byId.get(el.dataset.id),u=rt(q),d=draft(q),action=b.dataset.action;
    if(action==='vid-play'){const v=el.querySelector('video[data-video]');if(v){if(v.paused){v.playbackRate=curVideoSpeed();v.play().catch(()=>{});}else v.pause();}return;}
    if(action==='vid-restart'){const v=el.querySelector('video[data-video]');if(v){v.currentTime=0;v.playbackRate=curVideoSpeed();v.play().catch(()=>{});}return;}
    if(action==='vid-speed'){const speeds=[1,0.75,0.5],cur=speeds.indexOf(curVideoSpeed()),next=speeds[(cur+1)%speeds.length];state.videoSpeed=next;for(const v of document.querySelectorAll('video[data-video]'))v.playbackRate=next;for(const sb of document.querySelectorAll('[data-action="vid-speed"]')){sb.textContent=next+'x';sb.classList.toggle('is-slow',next<1);}save();toast('سرعة الفيديو: '+next+'x');return;}
    if(action==='vid-back'){const v=el.querySelector('video[data-video]');if(v)v.currentTime=Math.max(0,(v.currentTime||0)-2);return;}
    if(action==='vid-fwd'){const v=el.querySelector('video[data-video]');if(v)v.currentTime=Math.min(v.duration||999,(v.currentTime||0)+2);return;}
    if(action==='vid-size'){const width=normVideoWidth(b.dataset.width);state.videoWidth=width;for(const layout of document.querySelectorAll('.study-layout.with-video')){layout.style.setProperty('--video-width',width+'%');layout.style.setProperty('--video-max-width',width+'%');layout.classList.toggle('video-large',width>=75);}for(const sb of document.querySelectorAll('.vid-size-btn')){const act=Number(sb.dataset.width)===width;sb.classList.toggle('active',act);sb.setAttribute('aria-pressed',String(act));}save();return;}
    if(action==='grade'){if(!answered(q,d)){toast('اختار إجابتك الأول أو اكتب الرقم.');return;}recordAttempt(q,d,u.assisted||revealed(q));u.hint=0;replaceCard(q);return;}
    if(action==='next-q'){navigate(1);return;}
    if(action==='retry'){u.draft={selected:[],numeric:'',unsure:[]};u.hide=true;u.reveal=false;u.hint=0;u.evidence=false;u.related=false;u.assisted=false;rec(q).hideAnswers=true;rec(q).lastDisplayHidden=true;retrying.add(q.id);replaceCard(q);return;}
    if(action==='exam-save'){if(!answered(q,d)){toast('جاوب الأول وبعدين ثبّت إجابتك.');return;}d.saved=true;replaceCard(q);$('#exam-progress').textContent=`ثبتّ ${state.exam.scope.filter(id=>state.exam.answers[id]?.saved).length} من ${state.exam.scope.length} إجابة.`;return;}
    if(action==='nudge'){u.hint=u.hint===3?0:3;if(u.hint===3)u.assisted=true;}
    if(action==='hint'){u.hint=u.hint>=3?0:u.hint+1;u.assisted=true;}
    if(action==='reveal'){if(revealed(q)){u.hide=true;u.reveal=false;u.hint=0;rec(q).hideAnswers=true;if(latest(q)){retrying.add(q.id);rec(q).lastDisplayHidden=true;u.draft={selected:[],numeric:'',unsure:[]};}}else{u.hide=false;u.reveal=true;u.assisted=true;rec(q).hideAnswers=false;}}
    if(action==='evidence'){u.evidence=!u.evidence;if(u.evidence)u.assisted=true;}
    if(action==='related'){u.related=!u.related;if(u.related)u.assisted=true;}
    if(action==='manual')rec(q).manual=!rec(q).manual;
    if(action==='compare'){const other=byId.get(b.dataset.target),rule=q.related.find(r=>r.id===other?.question_id);if(!rule||rule.score<.6)return;comparison={a:q.id,b:other.id,rule};comparisonAnswers=false;u.assisted=true;rt(other).assisted=true;renderComparison();$('#comparison').scrollIntoView({behavior:'smooth',block:'start'});save();return;}
    replaceCard(q);
  });
  for(const ev of ['play','pause','ended']){
    document.addEventListener(ev,e=>{
      const v=e.target;
      if(!v?.matches?.('video[data-video]'))return;
      if(ev==='play')v.playbackRate=curVideoSpeed();
      syncPlayBtn(v);
    },true);
  }
  document.addEventListener('change',e=>{
    const el=e.target;if(el.matches('[data-tree-question],[data-tree-sub],[data-tree-section],#tree-all')){
      let affected=el.id==='tree-all'?Q:el.dataset.treeQuestion?[byId.get(el.dataset.treeQuestion)]:el.dataset.treeSub?Q.filter(q=>q.topic_id===el.dataset.treeSub):Q.filter(q=>q.section_order===Number(el.dataset.treeSection));const ids=new Set(state.treeChosen);for(const q of affected)if(el.checked)ids.add(q.id);else ids.delete(q.id);state.treeChosen=[...ids];syncTree();save();return;
    }
    const article=el.closest('.question');if(!article)return;const q=byId.get(article.dataset.id),d=draft(q);
    if(el.matches('.answer-check')){const i=Number(el.dataset.index);d.selected=el.checked?[...new Set([...d.selected,i])]:d.selected.filter(x=>x!==i);if(exam())d.saved=false;el.closest('.option').classList.toggle('selected',el.checked);}
    if(el.matches('.select-reveal')){state.revealSelected=el.checked?[...new Set([...state.revealSelected,q.id])]:state.revealSelected.filter(x=>x!==q.id);if(el.checked&&state.defaultAnswers==='selected')rt(q).assisted=true;replaceCard(q);$('#selected-count').textContent=`${state.revealSelected.length} محددة لكشف الإجابة`;}
    save();
  });
  document.addEventListener('input',e=>{const el=e.target,article=el.closest('.question');if(!article)return;const q=byId.get(article.dataset.id),d=draft(q);if(el.matches('.numeric')){d.numeric=el.value;if(exam())d.saved=false;}if(el.matches('.confidence-note')){(exam()?d:rec(q)).note=el.value;if(exam()&&state.exam.finished)rec(q).note=el.value;}save();});
  $('#tree').addEventListener('click',e=>{if(e.target.matches('input'))e.stopPropagation();});
  $('#clear-selection').onclick=()=>{state.treeChosen=[];syncTree();save();};$('#sample-selection').onclick=()=>{state.treeChosen=[...META.default_sample_ids];syncTree();save();};$('#apply-selection').onclick=applySelection;
  $('#review-selection').onclick=()=>{const chosen=Q.filter(q=>state.treeChosen.includes(q.id));for(const q of chosen)rec(q).manual=true;save();syncTree();renderStats();toast(`ضفنا ${chosen.length} سؤال للمراجعة. اختياراتك في الشجرة محفوظة.`);};
  $('#close-picker').onclick=()=>$('#catalog-picker').open=false;$('#catalog-picker').addEventListener('toggle',()=>{if($('#catalog-picker').open){syncHistory();syncTree();}});
  $('#tree-search').oninput=e=>{treeQuery=e.target.value;renderTree();};
  function clearBrowse(all=false){state.browse=fresh().browse;query='';kind='all';page=0;$('#search').value='';$('#kind').value='all';if(all){state.chosen=[...DATA.default_ids];state.treeChosen=[...DATA.default_ids];reviewing=false;}render();save();}
  $('#browse-all').onclick=()=>clearBrowse(true);$('#clear-filters').onclick=()=>clearBrowse();
  $('#department').onchange=e=>{state.browse.section=e.target.value;state.browse.topic='';page=0;render();save();};
  $('#subdepartment').onchange=e=>{state.browse.topic=e.target.value;page=0;render();save();};
  $('#availability-filter').onchange=e=>{state.browse.availability=e.target.value;page=0;render();save();};
  $('#sidebar-topics').onclick=e=>{const b=e.target.closest('[data-open-section]');if(!b)return;state.browse={section:b.dataset.openSection,topic:'',availability:''};query='';kind='all';reviewing=false;page=0;$('#search').value='';$('#kind').value='all';render();save();$('.controls').scrollIntoView({block:'start',behavior:'smooth'});};
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{if(b.dataset.mode==='exam'){if(!exam())startExam();}else{state.mode='training';comparison=null;render();save();}};
  for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{state.focus=b.dataset.view==='focus';render();save();};
  $('#sim-exam')?.addEventListener('click',startSimExam);
  $('#mobile-filters-toggle')?.addEventListener('click',e=>{const box=$('#extra-controls');if(!box)return;const open=box.classList.toggle('open');e.currentTarget.setAttribute('aria-expanded',String(open));});
  $('#shuffle-q')?.addEventListener('change',e=>{state.shuffleQuestions=e.target.checked;page=0;render();save();});
  $('#shuffle-o')?.addEventListener('change',e=>{state.shuffleOptions=e.target.checked;render();save();});
  $('#theme').onclick=()=>{state.theme=state.theme==='dark'?'light':'dark';render();save();};$('#highlights').onchange=e=>{state.highlights=e.target.checked;render();save();};
  $('#answer-default').onchange=e=>{state.defaultAnswers=e.target.value;for(const q of Q){rt(q).hide=false;if(peekRec(q))rec(q).hideAnswers=false;if(state.defaultAnswers==='solve'){rt(q).reveal=false;rt(q).hint=0;if(latest(q)){retrying.add(q.id);rec(q).lastDisplayHidden=true;rt(q).draft={selected:[],numeric:'',unsure:[]};}}}render();save();};
  $('#search').oninput=e=>{query=e.target.value.trim();page=0;render();};$('#kind').onchange=e=>{kind=e.target.value;page=0;render();};
  $('#review').onclick=()=>{reviewing=!reviewing;state.browse=fresh().browse;query='';kind='all';page=0;$('#search').value='';$('#kind').value='all';render();save();};$('#review-panel').onclick=e=>{if(e.target.closest('#review-topics')){reviewTopics=!reviewTopics;page=0;render();}};
  function navigate(delta){const list=filtered(),i=list.findIndex(q=>q.id===focusId);if(list[i+delta]){focusId=list[i+delta].id;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});}}
  $('#next').onclick=()=>navigate(1);$('#previous').onclick=()=>navigate(-1);$('#next-page').onclick=()=>{page++;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});};$('#previous-page').onclick=()=>{page--;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});};
  $('#comparison').onclick=e=>{if(e.target.closest('#close-compare')){comparison=null;renderComparison();}if(e.target.closest('#toggle-compare-answers')){comparisonAnswers=!comparisonAnswers;renderComparison();}};
  $('#finish-exam').onclick=()=>{for(const id of state.exam.scope){const q=byId.get(id),d=state.exam.answers[id]||{selected:[],numeric:'',unsure:[],confidences:{},note:''};if(!answered(q,d))continue;const note=d.note;recordAttempt(q,d,false);d.confidences={...rec(q).confidences};rec(q).note=note;updateSchedule(q);}state.exam.finished=true;render();save();$('#exam-footer').scrollIntoView({behavior:'smooth',block:'center'});};$('#new-exam').onclick=startExam;
  $('#export').onclick=()=>{const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),...state},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='fahren-study-v4-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  $('#import').onclick=()=>$('#progress-file').click();$('#progress-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const incoming=JSON.parse(await file.text());if(![1,2,3].includes(incoming.version)||!incoming.records||Array.isArray(incoming.records))throw Error();const next=migrate(incoming);for(const [qid,r] of Object.entries(state.records)){const old=next.records[qid];if(!old)next.records[qid]=r;else{const seen=new Set(),attempts=[...old.attempts,...r.attempts].sort((a,b)=>a.at-b.at).filter(a=>{const key=JSON.stringify([a.at,a.selected,a.numeric,a.correct,a.assisted]);if(seen.has(key))return false;seen.add(key);return true;}).slice(-100);const wasWrong=old.everWrong||r.everWrong,manual=old.manual||r.manual;if((r.attempts.at(-1)?.at||0)>(old.attempts.at(-1)?.at||0))Object.assign(old,r);old.attempts=attempts;old.everWrong=!!wasWrong||attempts.some(a=>!a.correct);old.manual=!!manual;}}state=next;state.mode='training';runtime.clear();retrying.clear();for(const q of Q)if(peekRec(q)?.lastDisplayHidden)retrying.add(q.id);comparison=null;reviewing=false;render();save();toast('تقدمك اتجمع في V4؛ النسخ القديمة محفوظة.');}catch{toast('الملف مش نسخة تقدم صالحة. اختار ملف التقدم اللي صدّرته من V1 أو V2 أو V3 أو V4.');}e.target.value='';};
  $('#reset').onclick=()=>{if($('#reset').dataset.ready!=='yes'){$('#reset').dataset.ready='yes';$('#reset').textContent='اضغط تاني لتأكيد مسح التقدم';return;}state=fresh();runtime.clear();retrying.clear();reviewing=false;comparison=null;render();save();$('#reset').textContent='مسح التقدم';delete $('#reset').dataset.ready;toast('اتمسح التقدم الحالي.');};
  let zoom={scale:1,base:0,region:null,src:'',alt:'',natW:0,natH:0};
  function computeZoomBase(){
    const stage=$('#zoom-stage');
    if(!stage)return;
    const stageW=Math.max(280,stage.clientWidth-36);
    const stageH=Math.max(240,stage.clientHeight-36);
    const aspect=zoom.region!=null?1.72:(zoom.natW/Math.max(1,zoom.natH));
    const maxNatural=zoom.region!=null?1400:Math.max(zoom.natW*2.6,1100);
    zoom.base=Math.round(Math.min(stageW,stageH*aspect,maxNatural));
  }
  function setZoom(percent,anchor){
    const stage=$('#zoom-stage'),old=zoom.scale;zoom.scale=Math.max(1,Math.min(4,percent/100));
    const rect=stage.getBoundingClientRect();
    const relX=anchor?anchor.x-rect.left:stage.clientWidth/2;
    const relY=anchor?anchor.y-rect.top:stage.clientHeight/2;
    const centerX=(stage.scrollLeft+relX)/old,centerY=(stage.scrollTop+relY)/old;
    const el=$('#zoom-content').firstElementChild;if(el){el.style.width=Math.round(zoom.base*zoom.scale)+'px';if(zoom.region!=null)el.style.height=Math.round(zoom.base*zoom.scale/1.72)+'px';}
    const pct=Math.round(zoom.scale*100);
    $('#zoom-range').value=String(pct);$('#zoom-value').textContent=pct+'%';$('#zoom-out').disabled=zoom.scale<=1;$('#zoom-in').disabled=zoom.scale>=4;
    stage.classList.toggle('is-zoomed',zoom.scale>1.02);
    for(const pb of document.querySelectorAll('[data-zoom-preset]'))pb.classList.toggle('active',Math.abs(Number(pb.dataset.zoomPreset)-pct)<8);
    stage.scrollLeft=Math.max(0,centerX*zoom.scale-relX);stage.scrollTop=Math.max(0,centerY*zoom.scale-relY);
  }
  function openZoom(src,alt,region){
    zoom={scale:1,base:0,region:region==null?null:Number(region),src,alt,natW:0,natH:0};
    const content=$('#zoom-content');
    content.innerHTML=zoom.region==null?`<img src="${esc(src)}" alt="${esc(alt)}" draggable="false">`:`<div class="image-strip"><img src="${esc(src)}" style="left:-${(2-zoom.region)*100}%" alt="${esc(alt)}" draggable="false"></div>`;
    if($('#zoom-title'))$('#zoom-title').textContent=alt;
    $('#image-dialog').showModal();
    const image=content.querySelector('img');
    const fit=()=>{zoom.natW=image.naturalWidth||800;zoom.natH=image.naturalHeight||500;computeZoomBase();const startPct=(zoom.region==null&&zoom.base<720)?150:100;setZoom(startPct);$('#zoom-stage').scrollTo(0,0);};
    if(image.complete&&image.naturalWidth)fit();else image.addEventListener('load',fit,{once:true});
    $('#zoom-caption').textContent='اضغط على الصورة للتكبير السريع (2x) أو استخدم عجلة الماوس واسحب للتحريك.';
  }
  $('#zoom-in').onclick=()=>setZoom(zoom.scale*100+25);$('#zoom-out').onclick=()=>setZoom(zoom.scale*100-25);$('#zoom-range').oninput=e=>setZoom(Number(e.target.value));$('#zoom-fit').onclick=()=>{setZoom(100);$('#zoom-stage').scrollTo(0,0);};$('#close-image').onclick=()=>$('#image-dialog').close();
  for(const pb of document.querySelectorAll('[data-zoom-preset]'))pb.addEventListener('click',()=>setZoom(Number(pb.dataset.zoomPreset)));
  $('#image-dialog')?.addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.close();});
  window.addEventListener('resize',()=>{if($('#image-dialog')?.open&&zoom.natW){computeZoomBase();setZoom(zoom.scale*100);}});
  let drag=null;
  $('#zoom-stage').addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,left:$('#zoom-stage').scrollLeft,top:$('#zoom-stage').scrollTop,moved:false,inContent:!!e.target.closest('#zoom-content')};$('#zoom-stage').setPointerCapture(e.pointerId);$('#zoom-stage').classList.add('dragging');e.preventDefault();});
  $('#zoom-stage').addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)>5||Math.abs(dy)>5)drag.moved=true;$('#zoom-stage').scrollLeft=drag.left-dx;$('#zoom-stage').scrollTop=drag.top-dy;});
  $('#zoom-stage').addEventListener('pointerup',e=>{if(!drag)return;const wasClick=!drag.moved&&drag.inContent;drag=null;$('#zoom-stage').classList.remove('dragging');if(wasClick)setZoom(zoom.scale>1.2?100:200,{x:e.clientX,y:e.clientY});});
  $('#zoom-stage').addEventListener('pointercancel',()=>{drag=null;$('#zoom-stage').classList.remove('dragging');});
  $('#zoom-stage').addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom.scale*100+(e.deltaY<0?25:-25),{x:e.clientX,y:e.clientY});},{passive:false});
  let activeQid=null,lastOptionPos=null;
  function setActiveCard(el,scroll=false){
    if(!el)return;
    activeQid=el.dataset.id;lastOptionPos=null;
    for(const c of document.querySelectorAll('#questions .question.kb-active'))c.classList.remove('kb-active');
    if(!state.focus)el.classList.add('kb-active');
    if(scroll)el.scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  $('#questions')?.addEventListener('pointerdown',e=>{const c=e.target.closest('.question');if(c&&c.dataset.id!==activeQid)setActiveCard(c,false);});
  $('#questions')?.addEventListener('focusin',e=>{const c=e.target.closest('.question');if(c&&c.dataset.id!==activeQid)setActiveCard(c,false);});
  function activeCard(){
    if(state.focus)return document.querySelector('#questions .question');
    if(activeQid){const byActive=document.querySelector(`#questions .question[data-id="${CSS.escape(activeQid)}"]`);if(byActive)return byActive;}
    const cards=Array.from(document.querySelectorAll('#questions .question'));
    return cards.find(el=>el.getBoundingClientRect().bottom>90)||cards[0]||null;
  }
  function jumpBy(predicate,emptyMsg){
    const list=filtered();if(!list.length)return;
    const curId=state.focus?focusId:activeCard()?.dataset.id;
    const start=Math.max(0,list.findIndex(q=>q.id===curId));
    let targetIdx=-1;
    for(let step=1;step<=list.length;step++){const idx=(start+step)%list.length;if(predicate(list[idx])){targetIdx=idx;break;}}
    if(targetIdx<0){toast(emptyMsg);return;}
    const target=list[targetIdx];
    if(state.focus){focusId=target.id;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});}
    else{page=Math.floor(targetIdx/PAGE_SIZE);render();save();setActiveCard(document.getElementById('q-'+target.id),true);}
  }
  const scDlg=$('#shortcuts-dialog');
  $('#shortcuts-open')?.addEventListener('click',()=>{if(scDlg&&!scDlg.open)scDlg.showModal();});
  $('#shortcuts-close')?.addEventListener('click',()=>scDlg?.close());
  scDlg?.addEventListener('click',e=>{if(e.target===scDlg)scDlg.close();});
  document.addEventListener('keydown',e=>{
    if(e.target.matches('[data-zoom]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();return;}
    if(e.target.matches('.confidence-note')){
      if(e.key==='Escape'){e.target.blur();return;}
      if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();e.target.blur();toast('اتحفظت ملاحظتك ✓');return;}
    }
    if(e.key==='Escape'){
      if(e.target.matches('#search,#tree-search')){e.target.blur();return;}
      $('#catalog-picker').open=false;
      return;
    }
    const imgDlg=$('#image-dialog');
    if(imgDlg?.open){
      if(e.code==='Equal'||e.code==='NumpadAdd'){e.preventDefault();$('#zoom-in')?.click();return;}
      if(e.code==='Minus'||e.code==='NumpadSubtract'){e.preventDefault();$('#zoom-out')?.click();return;}
      if(e.code==='Digit0'||e.code==='Numpad0'){e.preventDefault();$('#zoom-fit')?.click();return;}
      if(e.code==='KeyZ'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();imgDlg.close();return;}
      return;
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.target.matches('.numeric')&&e.key==='Enter'){
      e.preventDefault();
      const cardEl=e.target.closest('.question');
      e.target.blur();
      const btn=cardEl?.querySelector('[data-action="next-q"], [data-action="grade"], [data-action="exam-save"]');
      btn?.click();
      return;
    }
    if(e.target.matches('input,textarea,select'))return;
    if(e.code==='Slash'&&e.shiftKey){
      e.preventDefault();
      if(scDlg){if(scDlg.open)scDlg.close();else scDlg.showModal();}
      return;
    }
    if(document.querySelector('dialog[open]'))return;
    if(e.code==='Slash'&&!e.shiftKey){e.preventDefault();const s=$('#search');if(s){s.focus();s.select();}return;}
    if(e.code==='KeyF'){e.preventDefault();document.querySelector(`.view-switch [data-view="${state.focus?'list':'focus'}"]`)?.click();return;}
    if(e.code==='KeyD'){e.preventDefault();$('#theme')?.click();return;}
    if(e.code==='KeyW'){e.preventDefault();$('#review')?.click();return;}
    if(e.code==='KeyT'){e.preventDefault();document.querySelector(`[data-mode="${exam()?'training':'exam'}"]`)?.click();return;}
    if(e.code==='KeyL'){e.preventDefault();$('#highlights')?.click();return;}
    if(e.code==='KeyX'){e.preventDefault();$('#clear-filters')?.click();return;}
    if(e.code==='KeyQ'){e.preventDefault();const pk=$('#catalog-picker');if(pk){pk.open=!pk.open;if(pk.open)setTimeout(()=>$('#tree-search')?.focus(),20);}return;}
    if(e.key==='Home'){
      e.preventDefault();const list=filtered();if(!list.length)return;
      if(state.focus){focusId=list[0].id;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});}
      else{page=0;render();save();setActiveCard(document.querySelector('#questions .question'),true);}
      return;
    }
    if(e.key==='End'){
      e.preventDefault();const list=filtered();if(!list.length)return;
      if(state.focus){focusId=list[list.length-1].id;render();save();$('#questions').scrollIntoView({behavior:'smooth',block:'start'});}
      else{page=Math.max(0,Math.ceil(list.length/PAGE_SIZE)-1);render();save();const cards=document.querySelectorAll('#questions .question');setActiveCard(cards[cards.length-1],true);}
      return;
    }
    if(e.code==='BracketRight'){e.preventDefault();jumpBy(q=>exam()?!state.exam.answers[q.id]?.saved:!showingAttempt(q),'كل الأسئلة في العرض الحالي مجاوبة ✓');return;}
    if(e.code==='BracketLeft'){e.preventDefault();jumpBy(q=>due(q)||!!peekRec(q)?.everWrong,'مفيش أسئلة للمراجعة في العرض الحالي ✓');return;}
    if(e.key==='ArrowLeft'||e.code==='KeyN'){
      e.preventDefault();
      if(state.focus){lastOptionPos=null;navigate(1);}else $('#next-page')?.click();
      return;
    }
    if(e.key==='ArrowRight'||e.code==='KeyP'){
      e.preventDefault();
      if(state.focus){lastOptionPos=null;navigate(-1);}else $('#previous-page')?.click();
      return;
    }
    const cardEl=activeCard();
    if(e.code==='KeyJ'){
      e.preventDefault();
      if(state.focus){lastOptionPos=null;navigate(1);}
      else{
        const nextEl=cardEl?.nextElementSibling?.closest('.question');
        if(nextEl)setActiveCard(nextEl,true);
        else if(!$('#next-page')?.disabled)$('#next-page')?.click();
      }
      return;
    }
    if(e.code==='KeyK'){
      e.preventDefault();
      if(state.focus){lastOptionPos=null;navigate(-1);}
      else{
        const prevEl=cardEl?.previousElementSibling?.closest('.question');
        if(prevEl)setActiveCard(prevEl,true);
        else if(!$('#previous-page')?.disabled)$('#previous-page')?.click();
      }
      return;
    }
    if(!cardEl)return;
    if(e.key==='Enter'&&e.shiftKey){
      e.preventDefault();
      if(state.focus){lastOptionPos=null;navigate(1);}
      else{
        const nextEl=cardEl.nextElementSibling?.closest('.question');
        if(nextEl)setActiveCard(nextEl,true);
        else $('#next-page')?.click();
      }
      return;
    }
    if(e.key==='Enter'){
      const btn=cardEl.querySelector('[data-action="next-q"], [data-action="grade"], [data-action="exam-save"]');
      if(btn){e.preventDefault();btn.click();}
      return;
    }
    if(e.key==='Backspace'){
      const q=byId.get(cardEl.dataset.id);if(!q)return;
      const locked=!!cardEl.querySelector('.answer-check:disabled, .numeric:disabled');
      if(locked)return;
      e.preventDefault();
      const d=draft(q);d.selected=[];d.numeric='';if(exam())d.saved=false;
      replaceCard(q);toast('اتمسحت اختياراتك');
      return;
    }
    if(e.code==='KeyO'){
      const det=cardEl.querySelector('details.confidence');
      if(det){e.preventDefault();det.open=true;det.querySelector('.confidence-note')?.focus();}
      return;
    }
    if(e.code==='Space'){
      const vid=cardEl.querySelector('video[data-video]');
      if(vid){e.preventDefault();if(vid.paused)vid.play().catch(()=>{});else vid.pause();}
      return;
    }
    if(e.code==='KeyV'){const b=cardEl.querySelector('[data-action="vid-restart"]');if(b){e.preventDefault();b.click();}return;}
    if(e.code==='KeyB'){const b=cardEl.querySelector('[data-action="vid-speed"]');if(b){e.preventDefault();b.click();}return;}
    if(e.code==='Comma'){const b=cardEl.querySelector('[data-action="vid-back"]');if(b){e.preventDefault();b.click();}return;}
    if(e.code==='Period'){const b=cardEl.querySelector('[data-action="vid-fwd"]');if(b){e.preventDefault();b.click();}return;}
    if(e.code==='KeyZ'){
      const z=cardEl.querySelector('[data-zoom]');
      if(z){e.preventDefault();z.click();}
      else{
        const det=cardEl.querySelector('details.video-scene');
        if(det){det.open=true;det.querySelector('[data-zoom]')?.click();}
      }
      return;
    }
    if(e.code==='KeyI'){
      const inp=cardEl.querySelector('.numeric');
      if(inp&&!inp.disabled){e.preventDefault();inp.focus();inp.select();}
      return;
    }
    if(e.code==='KeyU'){
      e.preventDefault();
      const numUb=cardEl.querySelector('.numeric-row .unsure-btn');
      if(numUb){numUb.click();return;}
      const ubs=cardEl.querySelectorAll('.option .unsure-btn');
      if(lastOptionPos!=null&&ubs[lastOptionPos]){ubs[lastOptionPos].click();return;}
      const chks=Array.from(cardEl.querySelectorAll('.answer-check'));
      const checkedPos=chks.map((c,idx)=>c.checked?idx:-1).filter(idx=>idx>=0);
      if(checkedPos.length){for(const idx of checkedPos)ubs[idx]?.click();return;}
      ubs[0]?.click();
      return;
    }
    const actMap={KeyH:'hint',KeyG:'nudge',KeyA:'reveal',KeyM:'manual',KeyS:'evidence',KeyC:'related',KeyR:'retry'};
    if(actMap[e.code]){
      const btn=cardEl.querySelector(`[data-action="${actMap[e.code]}"]`);
      if(btn){e.preventDefault();btn.click();}
      return;
    }
    const digitMatch=/^Digit([1-9])$/.exec(e.code)||/^Numpad([1-9])$/.exec(e.code);
    if(digitMatch){
      const idx=Number(digitMatch[1])-1;
      if(e.shiftKey){
        const ub=cardEl.querySelectorAll('.option .unsure-btn')[idx];
        if(ub){e.preventDefault();ub.click();}
      }else{
        const chk=cardEl.querySelectorAll('.answer-check')[idx];
        if(chk&&!chk.disabled){e.preventDefault();lastOptionPos=idx;chk.click();}
      }
    }
  });
  window.addEventListener('fahren-remote-sync',e=>{
    const inc=e.detail?.progress;
    if(!inc||inc.version!==3)return;
    state=migrate(inc);
    runtime.clear();retrying.clear();
    for(const q of Q)if(peekRec(q)?.lastDisplayHidden)retrying.add(q.id);
    if(state.lastPosition){
      focusId=state.lastPosition.focusId||null;
      page=Number.isInteger(state.lastPosition.page)?state.lastPosition.page:0;
      reviewing=!!state.lastPosition.reviewing;
    }
    lastSavedJson=JSON.stringify(compactState(state));
    render();
    toast('اتحدّث تقدمك من جهازك التاني ✓');
  });
  const obDlg=$('#onboarding-dialog');
  let obStep=0;
  function renderOnboarding(){
    if(!obDlg)return;
    $('#ob-step-badge').textContent=`${obStep+1} / 3`;
    for(const s of obDlg.querySelectorAll('[data-ob-step]'))s.hidden=Number(s.dataset.obStep)!==obStep;
    for(const d of obDlg.querySelectorAll('[data-ob-dot]'))d.classList.toggle('active',Number(d.dataset.obDot)===obStep);
    $('#ob-prev').hidden=obStep===0;
    $('#ob-next').hidden=obStep===2;
    $('#ob-done').hidden=obStep!==2;
    const accBox=$('#ob-account-box');
    if(accBox){
      if(window.FAHREN_AUTHENTICATED&&window.FAHREN_ACCOUNT?.user){
        accBox.innerHTML=`<strong>✓ داخل بحسابك (${esc(window.FAHREN_ACCOUNT.user.name)})</strong><p>تقدمك بيتحفظ ويتزامن تلقائيًا بين كل أجهزتك.</p>`;
      }else{
        accBox.innerHTML=`<strong>أنت حاليًا في وضع الضيف</strong><p>سجّل دخولك عشان تقدمك يتحفظ ويتزامن بين اللاب والموبايل.</p><button type="button" id="ob-signin" class="primary">تسجيل الدخول / إنشاء حساب</button>`;
        const btn=$('#ob-signin');
        if(btn)btn.onclick=()=>{obDlg.close();window.FAHREN_ACCOUNT?.openDialog?.();};
      }
    }
    for(const b of obDlg.querySelectorAll('[data-ob-focus]'))b.classList.toggle('active',String(!!state.focus)===b.dataset.obFocus);
    for(const b of obDlg.querySelectorAll('[data-ob-theme]'))b.classList.toggle('active',state.theme===b.dataset.obTheme);
  }
  function openOnboarding(step=0){obStep=step;renderOnboarding();if(obDlg&&!obDlg.open)obDlg.showModal();}
  function finishOnboarding(scroll=false){
    state.onboarded=true;
    try{localStorage.setItem('gd-onboarded-v4','1');}catch{}
    save();
    if(obDlg?.open)obDlg.close();
    if(scroll){$('#questions')?.scrollIntoView({behavior:'smooth',block:'start'});toast('جاهز — بالتوفيق في المذاكرة!');}
  }
  if(obDlg){
    $('#guide-open')?.addEventListener('click',()=>openOnboarding(0));
    $('#ob-skip').onclick=()=>finishOnboarding(false);
    $('#ob-prev').onclick=()=>{if(obStep>0){obStep--;renderOnboarding();}};
    $('#ob-next').onclick=()=>{if(obStep<2){obStep++;renderOnboarding();}};
    $('#ob-done').onclick=()=>finishOnboarding(true);
    for(const b of obDlg.querySelectorAll('[data-ob-focus]'))b.onclick=()=>{state.focus=b.dataset.obFocus==='true';render();save();renderOnboarding();};
    for(const b of obDlg.querySelectorAll('[data-ob-theme]'))b.onclick=()=>{state.theme=b.dataset.obTheme;render();save();renderOnboarding();};
  }
  render();
  if(!state.onboarded&&!localStorage.getItem('gd-onboarded-v4'))openOnboarding(0);
})();
