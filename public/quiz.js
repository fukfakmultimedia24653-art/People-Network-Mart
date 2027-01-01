export function createQuizUI({supabase,getUser,getProfile,getPage,go,openLogin,escapeHtml,toast}){
 const esc=escapeHtml,$=id=>document.getElementById(id);
 const time=v=>new Date(v).toLocaleString('bn-BD',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'});
 const dhakaInput=v=>new Date(Date.parse(v)+21600000).toISOString().slice(0,16);
 const isoDhaka=v=>new Date(v+'+06:00').toISOString();
 const phase=(e,t=Date.now())=>e.published_at?'published':t<Date.parse(e.starts_at)?'upcoming':t<Date.parse(e.ends_at)?'live':'ended';
 const phaseLabel={upcoming:'আসছে',live:'চলছে',ended:'ফলাফল অপেক্ষমাণ',published:'ফলাফল প্রকাশিত'};
 async function query(p){const {data,error}=await p;if(error)throw error;return data;}
 const qrpc=(name,args)=>query(supabase.rpc(name,args));
 const safePhoto=url=>{try{const u=new URL(url);return u.protocol==='https:'?u.href:'';}catch{return '';}};
 async function events(){return query(supabase.from('pnm_quiz_events').select('id,title,starts_at,ends_at,scheduled,published_at').eq('scheduled',true).order('starts_at',{ascending:false}).limit(30));}
 const timerText=ms=>{const n=Math.max(0,Math.ceil(ms/1000));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');};
 function attachTimer(el,deadline,offset=0,done=()=>{}){
   if(!el)return;let handle;
   const update=()=>{if(!el.isConnected){clearInterval(handle);return;}const left=Date.parse(deadline)-(Date.now()+offset);el.textContent=timerText(left);if(left<=0){clearInterval(handle);done();}};
   handle=setInterval(update,250);update();
 }
 function winnerMarkup(event,rows){
  const ordered=[2,1,3].map(rank=>rows.find(r=>r.rank===rank)).filter(Boolean);
  return `<div class="pnm-quiz-winners"><div class="pnm-quiz-kicker">🏆 PNM QUIZ WINNERS</div><h3>${esc(event.title)}</h3><div class="pnm-podium">${ordered.map(r=>{const photo=safePhoto(r.photo_url);return `<div class="pnm-podium-item rank-${r.rank}"><span class="pnm-quiz-medal">${['','🥇','🥈','🥉'][r.rank]}</span>${photo?`<img referrerpolicy="no-referrer" src="${esc(photo)}" alt="বিজয়ীর ছবি" loading="lazy">`:'<div class="pnm-quiz-avatar">👤</div>'}<b>${esc(r.display_name)}</b><small>${esc(r.score)} সঠিক · ${esc(r.elapsed_seconds)} সেকেন্ড</small><div class="pnm-quiz-pillar">#${r.rank}</div></div>`;}).join('')||'<p class="muted">কোনো যোগ্য বিজয়ী নেই।</p>'}</div></div>`;
 }
 async function publicBoard(root,includeCTA=true){
  if(!root)return;
  try{
   const list=await events();if(!root.isConnected)return;
   const active=list.filter(e=>['upcoming','live'].includes(phase(e))).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))[0];
   const latest=list.filter(e=>e.published_at).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))[0];
   let winners='';
   if(latest){const rows=await query(supabase.from('pnm_quiz_winners').select('rank,display_name,photo_url,score,elapsed_seconds').eq('event_id',latest.id).order('rank'));winners=winnerMarkup(latest,rows);}
   if(!root.isConnected)return;
   root.innerHTML=(active?`<div class="pnm-quiz-spot"><div><span class="pnm-quiz-kicker">LIVE QUIZ · ${phaseLabel[phase(active)]}</span><h3>${esc(active.title)}</h3><p>${esc(time(active.starts_at))} · ঢাকা সময়</p></div><div><strong class="pnm-quiz-clock" data-board-clock></strong>${includeCTA?'<button class="btn btn-primary" data-quiz-go>Quiz খুলুন →</button>':''}</div></div>`:'')+winners;
   if(active){const clock=root.querySelector('[data-board-clock]');attachTimer(clock,phase(active)==='live'?active.ends_at:active.starts_at,0,()=>publicBoard(root,includeCTA));}
   root.querySelectorAll('[data-quiz-go]').forEach(b=>b.onclick=()=>getUser()?go('quiz'):openLogin());
  }catch(e){if(root.isConnected)root.textContent='';}
 }
 async function renderQuiz(){
  const host=$('pageContent'),u=getUser();if(!u)return;
  host.innerHTML='<div class="content-card">Live Quiz লোড হচ্ছে…</div>';
  try{
   const list=await events();if(getPage()!=='quiz'||getUser()?.id!==u.id)return;
   const ordered=[...list].sort((a,b)=>{const ap=phase(a),bp=phase(b);const priority={live:0,upcoming:1,ended:2,published:3};return priority[ap]-priority[bp]||(ap==='upcoming'?Date.parse(a.starts_at)-Date.parse(b.starts_at):Date.parse(b.starts_at)-Date.parse(a.starts_at));});
   host.innerHTML=`<div class="pnm-quiz-spot"><div><span class="pnm-quiz-kicker">LEARNING • LIVE QUIZ</span><h2>PNM Quiz Championship</h2><p>সর্বোচ্চ সঠিক উত্তর, তারপর দ্রুততম জমা। অংশগ্রহণ বিনামূল্যে। এখন কোনো নগদ/কয়েন পুরস্কার চালু নেই।</p></div><span class="pnm-quiz-medal">🏆</span></div><div class="content-card"><h3>প্রতিযোগিতা</h3>${ordered.map(e=>`<div class="pnm-quiz-list-row"><div><b>${esc(e.title)}</b><small>${esc(time(e.starts_at))} – ${esc(time(e.ends_at))}</small></div><div><span class="pnm-quiz-state">${phaseLabel[phase(e)]}</span><button class="small-btn" data-quiz-id="${esc(e.id)}">খুলুন</button></div></div>`).join('')||'<p class="muted">এখনো Quiz নির্ধারিত হয়নি।</p>'}</div><div id="pnmQuizDetails"></div><div id="pnmQuizMembersBoard"></div>`;
   host.querySelectorAll('[data-quiz-id]').forEach(b=>b.onclick=()=>showEvent(ordered.find(e=>e.id===b.dataset.quizId)));
   publicBoard($('pnmQuizMembersBoard'),false);
  }catch(e){if(getPage()==='quiz')host.textContent='Quiz লোড হয়নি: '+e.message;}
 }
 async function showEvent(e){
  const root=$('pnmQuizDetails');if(!root||!e)return;
  root.dataset.eventId=e.id;
  root.innerHTML='<div class="content-card">তথ্য লোড হচ্ছে…</div>';
  try{
   const s=await qrpc('pnm_quiz_my_status',{p_id:e.id});
   if(!root.isConnected||root.dataset.eventId!==e.id)return;
   const offset=Date.parse(s.server_now)-Date.now(),p=phase(e,Date.now()+offset);
   root.innerHTML=`<section class="content-card pnm-quiz-detail"><h3>${esc(e.title)}</h3><p>শুরু: ${esc(time(e.starts_at))} · শেষ: ${esc(time(e.ends_at))}</p><p class="pnm-quiz-state">${phaseLabel[p]}</p>${p==='upcoming'||p==='live'?'<strong id="pnmEventClock" class="pnm-quiz-clock"></strong>':''}<p class="muted">সমান স্কোরে আগে জমা দেওয়া উত্তর অগ্রাধিকার পাবে। হুবহু একই সময় হলে সার্ভারের স্থায়ী সদস্য ID অনুযায়ী ফল নির্ধারিত হবে।</p>
    ${s.submitted?'<p>✅ উত্তর জমা হয়েছে। '+(s.score===null?'ফলাফলের জন্য অপেক্ষা করুন।':'আপনার সঠিক উত্তর: '+esc(s.score))+'</p>':p==='live'?`<form id="pnmQuizJoin" class="pnm-wallet-form">${s.entered?'':`<label class="pnm-quiz-check"><input name="consent" type="checkbox"> বিজয়ী হলে নাম ও ঐচ্ছিক ছবি প্রকাশের সম্মতি দিচ্ছি</label><label>নিজের ছবির HTTPS URL (ঐচ্ছিক, প্রকাশ্য)<input type="url" name="photo" maxlength="500" placeholder="https://..."></label>`}<button class="btn btn-primary" type="submit">${s.entered?'Quiz পুনরায় খুলুন':'Quiz শুরু করুন'}</button><p role="status"></p></form>`:p==='upcoming'?'<p>নির্ধারিত সময়ের আগে প্রশ্ন দেখা যাবে না।</p>':'<p>উত্তর জমা দেওয়ার সময় শেষ।</p>'}
    ${s.entered?'<button class="small-btn" id="pnmHideIdentity">প্রকাশের সম্মতি প্রত্যাহার করুন</button>':''}<div id="pnmQuizAttempt"></div></section>`;
   if(p==='upcoming'||p==='live')attachTimer($('pnmEventClock'),p==='live'?e.ends_at:e.starts_at,offset,()=>showEvent(e));
   const hide=$('pnmHideIdentity');if(hide)hide.onclick=async()=>{hide.disabled=true;try{await qrpc('pnm_quiz_hide_identity',{p_id:e.id});toast('নাম ও ছবি প্রকাশের সম্মতি প্রত্যাহার হয়েছে।');publicBoard($('pnmQuizMembersBoard'),false);hide.textContent='সম্মতি প্রত্যাহার হয়েছে';}catch(err){toast(err.message);hide.disabled=false;}};
   const form=$('pnmQuizJoin');if(form)form.onsubmit=async ev=>{
     ev.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;const f=new FormData(form);const status=form.querySelector('[role=status]');
     try{const photo=String(f.get('photo')||'').trim();if(photo&&!f.has('consent'))throw Error('ছবি প্রকাশ করতে সম্মতি প্রয়োজন।');if(photo&&!safePhoto(photo))throw Error('সঠিক HTTPS URL দিন।');const result=await qrpc('pnm_quiz_enter',{p_id:e.id,p_consent:f.has('consent'),p_photo:photo||null});if(!root.isConnected||root.dataset.eventId!==e.id)return;if(result.submitted){await showEvent(e);return;}form.remove();renderAttempt(e,result);}
     catch(err){status.textContent=err.message;btn.disabled=false;}
   };
  }catch(err){if(root.isConnected)root.textContent=err.message;}
 }
 function renderAttempt(e,data){
  const root=$('pnmQuizAttempt');if(!root)return;
  const offset=Date.parse(data.server_now)-Date.now();
  root.innerHTML=`<form id="pnmAnswerForm"><div class="pnm-quiz-attempt-title"><b>অবশিষ্ট সময়</b><strong id="pnmAttemptClock" class="pnm-quiz-clock"></strong></div><p class="muted">শেষ হওয়ার আগেই Submit করুন। জমা দেওয়ার পর পরিবর্তন করা যাবে না।</p>${data.questions.map(q=>`<fieldset class="pnm-quiz-question"><legend>${q.position}. ${esc(q.prompt)}</legend>${q.options.map((o,i)=>`<label><input type="radio" name="${esc(q.id)}" value="${i}"> ${esc(o)}</label>`).join('')}</fieldset>`).join('')}<button class="btn btn-primary" type="submit">উত্তর জমা দিন</button><p role="status"></p></form>`;
  const form=$('pnmAnswerForm'),btn=form.querySelector('button'),status=form.querySelector('[role=status]');
  attachTimer($('pnmAttemptClock'),data.ends_at,offset,()=>{btn.disabled=true;status.textContent='সময় শেষ।';});
  form.onsubmit=async ev=>{ev.preventDefault();if(btn.disabled)return;if(!confirm('চূড়ান্ত উত্তর জমা দেবেন?'))return;btn.disabled=true;
   try{const answers=Object.fromEntries(new FormData(form));await qrpc('pnm_quiz_submit',{p_id:e.id,p_answers:answers});toast('উত্তর জমা হয়েছে।');if(root.isConnected)showEvent(e);}
   catch(err){status.textContent=err.message;btn.disabled=Date.now()+offset>=Date.parse(data.ends_at);}
  };
 }

 async function renderAdmin(){
  const host=$('pageContent');if(getProfile()?.role!=='admin'){go('overview');return;}
  host.innerHTML='<div class="content-card">Quiz Control লোড হচ্ছে…</div>';
  try{
   const list=await query(supabase.from('pnm_quiz_events').select('*').order('starts_at',{ascending:false}).limit(60));
   if(getPage()!=='quiz-admin')return;
   host.innerHTML=`<div class="content-card"><h3>Quiz তৈরি / Draft Edit</h3><p class="muted">ঢাকা সময় অনুযায়ী শুরুর ও শেষের সময় লিখুন। Schedule করলে প্রশ্ন ও সময় আর বদলানো যাবে না। Admin প্রতিযোগী হিসেবে অংশ নিতে পারবে না।</p><form id="pnmQuizAdminForm" class="pnm-wallet-form"><label>Quiz Title<input name="title" required maxlength="120"></label><label>শুরুর সময় (ঢাকা)<input name="start" type="datetime-local" required></label><label>শেষের সময় (ঢাকা)<input name="end" type="datetime-local" required></label><div id="pnmQuizQuestions"></div><button type="button" class="small-btn" id="pnmAddQuestion">＋ প্রশ্ন যোগ করুন</button><button class="btn btn-primary" type="submit">Draft সংরক্ষণ করুন</button><button class="small-btn" type="button" id="pnmNewQuiz">নতুন Draft</button><p role="status"></p></form></div><div class="content-card"><h3>Quiz Schedule & Results</h3>${list.map(e=>`<div class="pnm-quiz-list-row"><div><b>${esc(e.title)}</b><small>${esc(time(e.starts_at))} – ${esc(time(e.ends_at))}</small><small>${e.scheduled?phaseLabel[phase(e)]:'Draft'}</small></div><div class="pnm-wallet-actions">${!e.scheduled?`<button class="small-btn" data-edit-quiz="${esc(e.id)}">Edit</button><button class="small-btn" data-schedule-quiz="${esc(e.id)}">Schedule</button>`:phase(e)==='ended'?`<button class="small-btn" data-preview-quiz="${esc(e.id)}">ফল যাচাই</button><button class="small-btn" data-publish-quiz="${esc(e.id)}">Publish Winners</button>`:''}</div></div>`).join('')||'<p class="muted">কোনো Quiz নেই।</p>'}<div id="pnmQuizAdminResult"></div><p id="pnmQuizAdminStatus" role="status"></p></div>`;
   const form=$('pnmQuizAdminForm'),questions=$('pnmQuizQuestions'),status=form.querySelector('[role=status]');let editing=null;
   function add(q={prompt:'',options:['','','',''],correct:0}){
    if(questions.children.length>=50){toast('সর্বোচ্চ ৫০টি প্রশ্ন।');return;}
    const field=document.createElement('fieldset');field.className='pnm-quiz-question';
    field.innerHTML=`<legend>প্রশ্ন</legend><label>প্রশ্ন<input data-prompt required maxlength="500" value="${esc(q.prompt)}"></label>${q.options.map((o,i)=>`<label>Option ${i+1}<input data-option required maxlength="200" value="${esc(o)}"></label>`).join('')}<label>সঠিক উত্তর<select data-correct>${[0,1,2,3].map(i=>`<option value="${i}" ${i===q.correct?'selected':''}>${i+1} নম্বর Option</option>`).join('')}</select></label><button type="button" class="small-btn danger-btn" data-remove>প্রশ্ন বাদ দিন</button>`;
    field.querySelector('[data-remove]').onclick=()=>{if(questions.children.length>1)field.remove();};questions.append(field);
   }
   function reset(){editing=null;form.reset();questions.replaceChildren();add();form.querySelector('button[type=submit]').textContent='Draft সংরক্ষণ করুন';}
   reset();$('pnmAddQuestion').onclick=()=>add();$('pnmNewQuiz').onclick=reset;
   form.onsubmit=async ev=>{ev.preventDefault();const btn=form.querySelector('button[type=submit]');btn.disabled=true;const f=new FormData(form);try{
    const rows=[...questions.children].map(q=>({prompt:q.querySelector('[data-prompt]').value,options:[...q.querySelectorAll('[data-option]')].map(x=>x.value),correct:Number(q.querySelector('[data-correct]').value)}));
    await qrpc('pnm_quiz_save',{p_id:editing,p_title:f.get('title'),p_start:isoDhaka(f.get('start')),p_end:isoDhaka(f.get('end')),p_questions:rows});toast('Quiz Draft সংরক্ষণ হয়েছে।');if(getPage()==='quiz-admin')await renderAdmin();
   }catch(e){status.textContent=e.message;btn.disabled=false;}};
   host.querySelectorAll('[data-edit-quiz]').forEach(b=>b.onclick=async()=>{try{const e=list.find(x=>x.id===b.dataset.editQuiz);const rows=await query(supabase.from('pnm_quiz_questions').select('prompt,options,correct').eq('event_id',e.id).order('position'));if(!form.isConnected)return;editing=e.id;form.elements.title.value=e.title;form.elements.start.value=dhakaInput(e.starts_at);form.elements.end.value=dhakaInput(e.ends_at);questions.replaceChildren();rows.forEach(add);form.querySelector('button[type=submit]').textContent='Draft আপডেট করুন';form.scrollIntoView({behavior:'smooth'});}catch(err){toast(err.message);}});
   const actionStatus=$('pnmQuizAdminStatus');
   host.querySelectorAll('[data-schedule-quiz],[data-publish-quiz],[data-preview-quiz]').forEach(b=>b.onclick=async()=>{
    b.disabled=true;try{
      if(b.dataset.previewQuiz){const rows=await qrpc('pnm_quiz_preview_results',{p_id:b.dataset.previewQuiz});$('pnmQuizAdminResult').innerHTML='<h3>সম্ভাব্য বিজয়ী</h3>'+rows.map((r,i)=>`<p>${i+1}. ${esc(r.name)} — ${esc(r.score)} সঠিক (${r.consent?'প্রকাশে সম্মতি আছে':'নাম গোপন'})</p>`).join('');b.disabled=false;return;}
      if(!confirm(b.dataset.scheduleQuiz?'Schedule করার পর সময় ও প্রশ্ন পরিবর্তন করা যাবে না। নিশ্চিত?':'যাচাইকৃত Top 3 প্রকাশ করবেন?')){b.disabled=false;return;}
      await qrpc(b.dataset.scheduleQuiz?'pnm_quiz_schedule':'pnm_quiz_publish',{p_id:b.dataset.scheduleQuiz||b.dataset.publishQuiz});toast('আপডেট সম্পন্ন।');if(getPage()==='quiz-admin')await renderAdmin();publicBoard($('pnmPublicQuiz'));
    }catch(e){actionStatus.textContent=e.message;b.disabled=false;}
   });
  }catch(e){if(getPage()==='quiz-admin')host.textContent='Quiz Control লোড হয়নি: '+e.message;}
 }
 return {renderQuiz,renderAdmin,publicBoard,phase,timerText,isoDhaka};
}
