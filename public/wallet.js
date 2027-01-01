// PNM V5: browser renders data; all monetary mutations are database RPCs.
export function createWalletUI({supabase, getUser, getProfile, getPage, go, escapeHtml, toast}){
  const esc=escapeHtml;
  const $=id=>document.getElementById(id);
  const providers=['bKash','Nagad','Rocket','Other'];
  const providerOptions=()=>providers.map(p=>`<option value="${p}">${p}</option>`).join('');
  const fmt=v=>'৳ '+(Number(v||0)/100).toLocaleString('en-BD',{minimumFractionDigits:2,maximumFractionDigits:2});
  const coinFmt=v=>Number(v||0).toLocaleString('en-BD')+' PNM';
  function paisa(v){const s=String(v).trim();if(!/^\d{1,6}(\.\d{1,2})?$/.test(s))throw Error('সঠিক টাকার পরিমাণ লিখুন।');const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(n<100||n>10000000)throw Error('পরিমাণ ১ থেকে ১,০০,০০০ টাকা হতে হবে।');return n;}
  async function query(p){const {data,error}=await p;if(error)throw error;return data;}
  async function snapshot(){
    const u=getUser();if(!u)throw Error('লগইন করুন।');
    const [wallet,control]=await Promise.all([
      query(supabase.from('pnm_wallets').select('coins,money_paisa,withdrawable_paisa').eq('user_id',u.id).maybeSingle()),
      query(supabase.from('pnm_wallet_control').select('enabled').eq('id',1).single())
    ]);
    return {wallet:wallet||{coins:0,money_paisa:0,withdrawable_paisa:0},enabled:control.enabled};
  }
  function balances(w){return `<div class="pnm-wallet-balances"><div class="pnm-wallet-balance coins"><span>🪙 PNM Coin</span><strong>${esc(coinFmt(w.coins))}</strong><small>১,০০০ PNM = ৳ ১.০০</small></div><div class="pnm-wallet-balance money"><span>◈ Money Balance</span><strong>${esc(fmt(w.money_paisa))}</strong><small>উত্তোলনযোগ্য: ${esc(fmt(w.withdrawable_paisa))}</small></div></div>`;}
  async function mountSummary(root){
    if(!root)return;root.innerHTML='<div class="content-card muted">Wallet লোড হচ্ছে…</div>';
    try{
      const {wallet,enabled}=await snapshot();if(!root.isConnected)return;
      root.innerHTML=balances(wallet)+`<button class="small-btn pnm-wallet-open" type="button">Wallet খুলুন →</button>${enabled?'':'<small class="muted">লেনদেন আপাতত বন্ধ</small>'}`;
      root.querySelector('button').onclick=()=>go('wallet');
    }catch(err){if(root.isConnected)root.textContent='Wallet প্রস্তুত নয় — '+err.message;}
  }
  const statusNames={pending:'অপেক্ষমাণ',processing:'যাচাই চলছে',approved:'অনুমোদিত',rejected:'বাতিল'};
  const ledgerNames={convert:'কয়েন রূপান্তর',deposit:'টাকা যুক্ত',withdraw_hold:'উত্তোলনের জন্য সংরক্ষিত',withdraw_release:'উত্তোলন ফেরত',withdraw_paid:'উত্তোলন সম্পন্ন'};
  function date(v){return new Date(v).toLocaleString('bn-BD');}
  function requestRows(rows,admin=false,u=''){
    return rows.length?rows.map(r=>`<article class="pnm-wallet-row"><div><b>${r.kind==='deposit'?'Add Money':'Withdraw'} · ${esc(fmt(r.amount_paisa))}</b><span class="pnm-state ${esc(r.status)}">${esc(statusNames[r.status]||r.status)}</span><small>${esc(r.provider)} · ${esc(date(r.created_at))}</small><small>${r.kind==='deposit'?'প্রেরক':'প্রাপক'}: ${esc(r.sender_or_recipient)}${r.platform_number?' · গ্রহণকারী: '+esc(r.platform_number):''}</small>${r.transaction_ref?'<small>TrxID: '+esc(r.transaction_ref)+'</small>':''}${r.payout_ref?'<small>Payout: '+esc(r.payout_ref)+'</small>':''}${r.note?'<small>'+esc(r.note)+'</small>':''}${admin?'<small>Member: '+esc(r.user_id)+'</small>':''}</div>${admin&&['pending','processing'].includes(r.status)?`<div class="pnm-wallet-actions">${r.kind==='deposit'&&r.status==='pending'?'<button class="small-btn" data-review="approve" data-id="'+esc(r.id)+'">Approve deposit</button>':''}${r.kind==='withdraw'&&r.status==='pending'?'<button class="small-btn" data-review="claim" data-id="'+esc(r.id)+'">Claim</button>':''}${r.kind==='withdraw'&&r.status==='processing'&&r.reviewer===u?'<button class="small-btn" data-review="approve" data-id="'+esc(r.id)+'">Confirm paid</button>':''}${r.status==='pending'||r.reviewer===u?'<button class="small-btn danger-btn" data-review="reject" data-id="'+esc(r.id)+'">Reject</button>':''}</div>`:''}</article>`).join(''):'<p class="muted">এখনো কোনো আবেদন নেই।</p>';
  }
  function ledgerRows(rows){return rows.length?rows.map(r=>`<article class="pnm-wallet-row"><div><b>${esc(ledgerNames[r.kind]||r.kind)}</b><small>${esc(date(r.created_at))}</small></div><div class="pnm-ledger-amount">${r.coin_delta?esc((r.coin_delta>0?'+':'')+coinFmt(r.coin_delta)):''} ${r.money_delta_paisa?esc((r.money_delta_paisa>0?'+':'')+fmt(r.money_delta_paisa)):''}</div></article>`).join(''):'<p class="muted">এখনো কোনো লেনদেন নেই।</p>';}
  function bindForm(form,fn,refresh){
    const requestId=crypto.randomUUID();
    form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button[type="submit"]');if(btn.disabled)return;btn.disabled=true;const status=form.querySelector('[role="status"]');status.textContent='জমা হচ্ছে…';
      try{await fn(new FormData(form),requestId);status.textContent='সফল হয়েছে';toast('সংরক্ষণ হয়েছে।');if(form.isConnected)await refresh();}
      catch(err){if(status.isConnected)status.textContent=err.message||'কাজটি সম্পন্ন হয়নি।';}
      finally{btn.disabled=false;}
    };
  }
  async function renderWallet(){
    const host=$('pageContent');host.innerHTML='<div class="content-card">Wallet লোড হচ্ছে…</div>';
    const u=getUser();if(!u)return;
    try{
      const [info,accounts,requests,ledger]=await Promise.all([snapshot(),
        query(supabase.from('pnm_payment_numbers').select('id,provider,label,number').eq('active',true).eq('archived',false).order('created_at')),
        query(supabase.from('pnm_wallet_requests').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(50)),
        query(supabase.from('pnm_wallet_ledger').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(50))]);
      if(getPage()!=='wallet'||getUser()?.id!==u.id)return;
      const {wallet,enabled}=info;
      host.innerHTML=balances(wallet)+`<p class="pnm-wallet-alert">${enabled?'পেমেন্ট যাচাই করে Admin অনুমোদন করার পর Wallet আপডেট হবে।':'নিরাপত্তা যাচাই শেষ না হওয়া পর্যন্ত বাস্তব টাকা পাঠাবেন না। লেনদেন ও Convert বন্ধ আছে।'}</p>
      <div class="pnm-wallet-forms">
        <div class="content-card"><h3>Coin Convert</h3><form id="pnmConvert" class="pnm-wallet-form"><label>PNM Coin<input name="coins" type="number" min="1000" max="100000000" step="1000" required placeholder="1000"></label><p id="pnmConvertPreview" class="muted">৳ 0.00</p><button class="btn btn-primary" type="submit" ${enabled?'':'disabled'}>Convert</button><p role="status"></p></form></div>
        <div class="content-card"><h3>Add Money</h3><form id="pnmDeposit" class="pnm-wallet-form"><label>Payment account<select name="account" required><option value="">নম্বর নির্বাচন করুন</option>${enabled?accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.provider+' · '+a.label+' · '+a.number)}</option>`).join(''):''}</select></label><label>টাকা<input name="amount" type="number" min="1" max="100000" step=".01" required></label><label>প্রেরকের নম্বর<input name="sender" inputmode="numeric" pattern="[0-9]{8,20}" required></label><label>Transaction ID<input name="ref" maxlength="50" required></label><button class="btn btn-primary" type="submit" ${enabled&&accounts.length?'':'disabled'}>Deposit Request</button><p role="status"></p></form></div>
        <div class="content-card"><h3>Withdraw</h3><form id="pnmWithdraw" class="pnm-wallet-form"><label>Provider<select name="provider">${providerOptions()}</select></label><label>টাকা<input name="amount" type="number" min="1" max="100000" step=".01" required></label><label>প্রাপকের নম্বর<input name="recipient" inputmode="numeric" pattern="[0-9]{8,20}" required></label><p class="muted">শুধু অর্জিত/Convert করা টাকা উত্তোলনযোগ্য। আবেদন করলে টাকা সংরক্ষিত হবে।</p><button class="btn btn-primary" type="submit" ${enabled?'':'disabled'}>Withdraw Request</button><p role="status"></p></form></div>
      </div><section class="content-card"><h3>Request History</h3>${requestRows(requests)}</section><section class="content-card"><h3>Transaction History</h3>${ledgerRows(ledger)}</section>`;
      $('pnmConvert').elements.coins.oninput=e=>{$('pnmConvertPreview').textContent=fmt(Math.floor(Math.max(0,Number(e.target.value)||0)/1000)*100);};
      bindForm($('pnmConvert'),async (f,requestId)=>{const n=Number(f.get('coins'));if(!Number.isSafeInteger(n)||n%1000!==0||n<1000)throw Error('১০০০ এর গুণিতক লিখুন।');await query(supabase.rpc('pnm_convert_coins',{p_coins:n,p_event:requestId}));},renderWallet);
      bindForm($('pnmDeposit'),async (f,requestId)=>query(supabase.rpc('pnm_request_deposit',{p_id:requestId,p_payment_id:f.get('account'),p_amount:paisa(f.get('amount')),p_sender:f.get('sender'),p_ref:f.get('ref')})),renderWallet);
      bindForm($('pnmWithdraw'),async (f,requestId)=>{if(!confirm('উত্তোলনের পরিমাণ ও নম্বর সঠিক?'))throw Error('আবেদন বাতিল হয়েছে।');await query(supabase.rpc('pnm_request_withdraw',{p_id:requestId,p_amount:paisa(f.get('amount')),p_provider:f.get('provider'),p_recipient:f.get('recipient')}));},renderWallet);
    }catch(err){if(getPage()==='wallet')host.textContent='Wallet লোড হয়নি: '+err.message;}
  }

  async function renderWalletAdmin(){
    if(getProfile()?.role!=='admin'){go('overview');return;}
    const host=$('pageContent');host.innerHTML='<div class="content-card">Payment Management লোড হচ্ছে…</div>';
    const u=getUser();try{
      const [control,accounts,requests,history]=await Promise.all([
        query(supabase.from('pnm_wallet_control').select('enabled').eq('id',1).single()),
        query(supabase.from('pnm_payment_numbers').select('*').eq('archived',false).order('created_at',{ascending:false})),
        query(supabase.from('pnm_wallet_requests').select('*').in('status',['pending','processing']).order('created_at').limit(100)),
        query(supabase.from('pnm_wallet_requests').select('*').in('status',['approved','rejected']).order('reviewed_at',{ascending:false}).limit(100))]);
      if(getPage()!=='wallet-admin'||getUser()?.id!==u.id)return;
      host.innerHTML=`<p class="pnm-wallet-alert">${control.enabled?'লেনদেন সক্রিয়। প্রকৃত পেমেন্ট যাচাই ছাড়া Approve করবেন না।':'লেনদেন বন্ধ। নম্বর প্রস্তুত করা যাবে, কিন্তু টাকা গ্রহণ বা পাঠানো যাবে না।'}</p><div class="content-card"><h3>Payment Number Management</h3><form id="pnmPaymentForm" class="pnm-wallet-form"><label>Provider<select name="provider">${providerOptions()}</select></label><label>Account label<input name="label" required maxlength="80" placeholder="Merchant account"></label><label>Payment number<input name="number" inputmode="numeric" required pattern="[0-9]{8,20}"></label><label class="check-label"><input type="checkbox" name="active"> সক্রিয়</label><button class="btn btn-primary" type="submit">নম্বর যোগ করুন</button><button class="small-btn" id="pnmCancelEdit" type="button">নতুন নম্বর</button><p role="status"></p></form><div>${accounts.map(a=>`<article class="pnm-wallet-row"><div><b>${esc(a.provider+' · '+a.label)}</b><small>${esc(a.number)} · ${a.active?'সক্রিয়':'বন্ধ'}</small></div><div class="pnm-wallet-actions"><button class="small-btn" data-edit-account="${esc(a.id)}">Edit</button><button class="small-btn danger-btn" data-archive-account="${esc(a.id)}">Remove</button></div></article>`).join('')||'<p class="muted">কোনো নম্বর নেই।</p>'}</div></div><section class="content-card"><h3>Deposit / Withdraw Requests</h3><p class="muted">Deposit: provider-এর আসল রেকর্ডে যাচাই করুন। Withdraw: প্রথমে Claim করুন, তারপর একবার মাত্র টাকা পাঠিয়ে প্রমাণসহ Confirm paid করুন।</p><div>${requestRows(requests,true,u.id)}</div><p id="pnmReviewStatus" role="status"></p></section><section class="content-card"><h3>অনুমোদিত ও বাতিল আবেদনের ইতিহাস</h3>${requestRows(history,true,u.id)}</section>`;
      const form=$('pnmPaymentForm');let editing=null;
      const submit=form.querySelector('button[type="submit"]');
      $('pnmCancelEdit').onclick=()=>{editing=null;form.reset();submit.textContent='নম্বর যোগ করুন';};
      host.querySelectorAll('[data-edit-account]').forEach(b=>b.onclick=()=>{const a=accounts.find(x=>x.id===b.dataset.editAccount);editing=a.id;form.elements.provider.value=a.provider;form.elements.label.value=a.label;form.elements.number.value=a.number;form.elements.active.checked=a.active;submit.textContent='পরিবর্তন সংরক্ষণ করুন';form.scrollIntoView({behavior:'smooth'});});
      bindForm(form,async f=>{const payload={provider:f.get('provider'),label:f.get('label').trim(),number:f.get('number').trim(),active:f.has('active')};if(editing)await query(supabase.from('pnm_payment_numbers').update(payload).eq('id',editing));else await query(supabase.from('pnm_payment_numbers').insert(payload));},renderWalletAdmin);
      host.querySelectorAll('[data-archive-account]').forEach(b=>b.onclick=async()=>{if(!confirm('এই নম্বর সরাবেন? পুরোনো রেকর্ড অক্ষত থাকবে।'))return;b.disabled=true;try{await query(supabase.from('pnm_payment_numbers').update({active:false,archived:true}).eq('id',b.dataset.archiveAccount));await renderWalletAdmin();}catch(e){toast(e.message);b.disabled=false;}});
      const reviewStatus=$('pnmReviewStatus');
      host.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{
        const r=requests.find(x=>x.id===b.dataset.id),action=b.dataset.review;let ref=null,note=null;
        if(action==='approve'&&r.kind==='withdraw'){ref=prompt('বাস্তবে টাকা পাঠানোর পর provider payout Transaction ID লিখুন।');if(!ref||!confirm('একবার টাকা পাঠানো হয়েছে ও রেফারেন্স সঠিক?'))return;}
        else if(action==='approve'&&!confirm('Provider-এর আসল রেকর্ডে Amount, sender ও Transaction ID যাচাই করেছেন?'))return;
        else if(action==='claim'&&!confirm('Claim করলে অন্য Admin এই আবেদন সম্পন্ন করতে পারবে না।'))return;
        else if(action==='reject'){if(!confirm('বাতিল করবেন? Withdraw হলে নিশ্চিত করুন কোনো টাকা বাইরে পাঠানো হয়নি।'))return;note=prompt('বাতিলের কারণ (ঐচ্ছিক)')||null;}
        b.disabled=true;
        try{await query(supabase.rpc('pnm_review_wallet',{p_id:r.id,p_action:action,p_reference:ref,p_note:note}));toast('আবেদন আপডেট হয়েছে।');if(getPage()==='wallet-admin')await renderWalletAdmin();}catch(e){reviewStatus.textContent=e.message;b.disabled=false;}
      });
    }catch(err){if(getPage()==='wallet-admin')host.textContent='Payment Management লোড হয়নি: '+err.message;}
  }
  return {renderWallet,renderWalletAdmin,mountSummary,paisa};
}
