import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";
import { createWalletUI } from "./wallet.js";
import { createQuizUI } from "./quiz.js";

const $ = (id) => document.getElementById(id);
const initialHash = new URLSearchParams(location.hash.slice(1));
let recoveryMode = initialHash.get("type") === "recovery" || new URLSearchParams(location.search).get("reset") === "1";
let recoveryUserId = null;
let recoveryBusy = false;
let appGeneration = 0;
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
});
let currentProfile = null;
let currentUser = null;
const adminEntry = new URLSearchParams(location.search).get("admin")==="1";
let pendingPage = "overview";
let editingBannerId = null;
let activePage = "overview";
let newsNotice = null;
let newsExpiryTimer = null;
let newsRequest = 0;
const bannerTimers = new WeakMap();

const walletUI=createWalletUI({supabase,getUser:()=>currentUser,getProfile:()=>currentProfile,getPage:()=>activePage,go:renderPage,escapeHtml,toast});
const quizUI=createQuizUI({supabase,getUser:()=>currentUser,getProfile:()=>currentProfile,getPage:()=>activePage,go:renderPage,openLogin:()=>{pendingPage="quiz";openAuth("login");},escapeHtml,toast});
const authModal = $("authModal");
const show = (el) => el.classList.remove("hidden");
const hide = (el) => el.classList.add("hidden");
function toggleMobileMenu(open){
  $("accountSidebar").classList.toggle("menu-open",open);
  $("mobileMenu").setAttribute("aria-expanded",String(open));
  $("mobileMenu").textContent=open?"× মেনু বন্ধ করুন":"☰ মেনু খুলুন";
}
$("mobileMenu").onclick=()=>toggleMobileMenu($("mobileMenu").getAttribute("aria-expanded")!=="true");
function toast(message) {
  $("toast").textContent = message; show($("toast"));
  setTimeout(() => hide($("toast")), 3200);
}
function authMessage(message, type="error") {
  $("authMessage").textContent = message;
  $("authMessage").className = `message ${type}`;
}
function clearAuthMessage(){ hide($("authMessage")); $("authMessage").textContent=""; }
function openAuth(mode="login") { if(recoveryMode)return; show(authModal); setAuthMode(mode); clearAuthMessage(); }
function closeAuth(){ if(!recoveryMode)hide(authModal); }
function setAuthMode(mode) {
  if(recoveryMode)return;
  show($("authTabs"));show($("closeModal"));hide($("recoveryForm"));hide($("cancelRecovery"));
  const signup = mode === "signup";
  $("loginForm").classList.toggle("hidden", signup);
  $("signupForm").classList.toggle("hidden", !signup);
  $("loginTab").classList.toggle("active", !signup);
  $("signupTab").classList.toggle("active", signup);
  $("authTitle").textContent = signup ? "নতুন অ্যাকাউন্ট তৈরি করুন" : adminEntry ? "Admin Login" : "আপনার অ্যাকাউন্টে প্রবেশ করুন";
  $("authDesc").textContent = signup ? "People Network Mart-এ আপনার সদস্যপদ শুরু করুন।" : "আপনার People Network Mart যাত্রা চালিয়ে যান।";
  clearAuthMessage();
}
$("openLogin").onclick=()=>openAuth("login");
$("openSignup").onclick=()=>openAuth("signup");
$("heroSignup").onclick=()=>openAuth("signup");
$("closeModal").onclick=closeAuth;
$("loginTab").onclick=()=>setAuthMode("login");
$("signupTab").onclick=()=>setAuthMode("signup");
authModal.addEventListener("click",e=>{if(e.target.dataset.close)closeAuth();});
const urlReferral = new URLSearchParams(location.search).get("ref");
if(urlReferral) $("signupReferral").value = urlReferral.toUpperCase();

$("signupForm").addEventListener("submit", async (e)=>{
  e.preventDefault(); clearAuthMessage();
  const full_name=$("signupName").value.trim();
  const phone=$("signupPhone").value.trim();
  const email=$("signupEmail").value.trim().toLowerCase();
  const password=$("signupPassword").value;
  const referral_code=$("signupReferral").value.trim().toUpperCase();
  if(!full_name || !phone || !email || password.length<8){authMessage("সব তথ্য সঠিকভাবে দিন। পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।");return;}
  const button=$("signupForm").querySelector('button[type="submit"]');
  button.disabled=true;button.textContent="অ্যাকাউন্ট তৈরি হচ্ছে…";
  try{
    const {data,error}=await supabase.auth.signUp({
      email,password,
      options:{data:{full_name,phone,referral_code:referral_code||null},emailRedirectTo:location.origin}
    });
    if(error) throw error;
    if(data.session){closeAuth();await loadApp(data.user);}
    else authMessage("রেজিস্ট্রেশন হয়েছে। আপনার ইমেইলে পাঠানো verification link খুলে অ্যাকাউন্ট নিশ্চিত করুন।","success");
  }catch(err){authMessage(readableError(err));}
  finally{button.disabled=false;button.textContent="অ্যাকাউন্ট তৈরি করুন →";}
});

$("loginForm").addEventListener("submit",async(e)=>{
  e.preventDefault();clearAuthMessage();
  const button=$("loginForm").querySelector('button[type="submit"]');
  button.disabled=true;button.textContent="লগইন হচ্ছে…";
  try{
    const {data,error}=await supabase.auth.signInWithPassword({
      email:$("loginEmail").value.trim().toLowerCase(),
      password:$("loginPassword").value
    });
    if(error)throw error;
    closeAuth();await loadApp(data.user);
  }catch(err){authMessage(readableError(err));}
  finally{button.disabled=false;button.textContent="নিরাপদে লগইন করুন →";}
});
$("forgotBtn").onclick=async()=>{
  const email=$("loginEmail").value.trim().toLowerCase();
  if(!email){authMessage("আগে ইমেইল লিখুন, তারপর আবার চাপুন।");return;}
  try{
    const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin});
    if(error)throw error;
    authMessage("পাসওয়ার্ড পরিবর্তনের লিংক আপনার ইমেইলে পাঠানো হয়েছে।","success");
  }catch(err){authMessage(readableError(err));}
};
function showSignedOut(){
  appGeneration++;
  currentProfile=null;currentUser=null;pendingPage="overview";activePage="overview";
  $("pageContent").replaceChildren();
  document.querySelectorAll(".admin-only").forEach(hide);
  show($("publicView"));hide($("appView"));hide($("mobileMenu"));toggleMobileMenu(false);
  show($("openLogin"));show($("openSignup"));hide($("topLogout"));
}
async function logout(){
  try{
    const {error}=await supabase.auth.signOut({scope:"local"});
    if(error)throw error;
    showSignedOut();closeAuth();toast("আপনি লগআউট করেছেন।");
  }catch(err){toast(readableError(err));}
}
$("logoutBtn").onclick=logout;
$("topLogout").onclick=logout;

function showRecovery(){
  recoveryMode=true;
  showSignedOut();
  hide($("loginForm"));hide($("signupForm"));hide($("authTabs"));hide($("closeModal"));
  show($("cancelRecovery"));show(authModal);
  $("authTitle").textContent="নতুন পাসওয়ার্ড তৈরি করুন";
  $("authDesc").textContent="আপনার ইমেইলের নিরাপদ লিংক থেকে পাসওয়ার্ড পরিবর্তন করুন।";
  if(recoveryUserId){show($("recoveryForm"));clearAuthMessage();}
  else{hide($("recoveryForm"));authMessage("লিংক যাচাই করা হচ্ছে…","success");}
}
function cleanRecoveryUrl(){
  const url=new URL(location.href);url.hash="";url.searchParams.delete("reset");
  history.replaceState(null,"",url.pathname+url.search);
}
async function leaveRecovery(){
  if(recoveryBusy)return;
  recoveryBusy=true;
  try{
    const {error}=await supabase.auth.signOut({scope:"local"});
    if(error)throw error;
    recoveryMode=false;recoveryUserId=null;cleanRecoveryUrl();
    $("recoveryForm").reset();showSignedOut();openAuth("login");
  }catch(err){authMessage(readableError(err));}
  finally{recoveryBusy=false;}
}
$("cancelRecovery").onclick=leaveRecovery;
$("recoveryForm").addEventListener("submit",async e=>{
  e.preventDefault();if(recoveryBusy||!recoveryMode||!recoveryUserId)return;
  const password=$("newPassword").value;
  if(password.length<8||password!==$("confirmPassword").value){authMessage("কমপক্ষে ৮ অক্ষর দিন এবং দুটি পাসওয়ার্ড একই রাখুন।");return;}
  const button=e.currentTarget.querySelector('button[type="submit"]');
  recoveryBusy=true;button.disabled=true;
  try{
    const {data,error}=await supabase.auth.getUser();
    if(error||data.user?.id!==recoveryUserId)throw new Error("লিংকটির সেশন আর বৈধ নয়। আবার Reset Link নিন।");
    const result=await supabase.auth.updateUser({password});
    if(result.error)throw result.error;
    $("recoveryForm").reset();hide($("recoveryForm"));recoveryUserId=null;
    recoveryBusy=false;
    await leaveRecovery();
    if(!recoveryMode)authMessage("পাসওয়ার্ড পরিবর্তন হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।","success");
  }catch(err){authMessage(readableError(err));}
  finally{recoveryBusy=false;button.disabled=false;}
});

function readableError(err){
  const m=(err?.message||"").toLowerCase();
  if(m.includes("invalid login credentials"))return "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।";
  if(m.includes("user already registered"))return "এই ইমেইলে আগে থেকেই অ্যাকাউন্ট আছে।";
  if(m.includes("invalid referral"))return "রেফারেল নম্বরটি সঠিক নয়।";
  if(m.includes("duplicate key")||m.includes("unique"))return "এই মোবাইল নম্বরটি আগে ব্যবহার করা হয়েছে।";
  if(m.includes("email not confirmed"))return "আগে ইমেইল verification সম্পন্ন করুন।";
  return err?.message||"কাজটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।";
}

async function getProfile(user){
  const {data,error}=await supabase.from("profiles").select("id,full_name,phone,email,member_code,sponsor_id,role,status,created_at").eq("id",user.id).single();
  if(error)throw error;
  return data;
}
async function loadApp(user){
  if(recoveryMode)return;
  const generation=++appGeneration;
  try{
    const profile=await getProfile(user);
    if(recoveryMode||generation!==appGeneration)return;
    currentUser=user;currentProfile=profile;
    if(currentProfile.status === "suspended"){
      await supabase.auth.signOut();
      currentUser=null;currentProfile=null;
      show($("publicView"));hide($("appView"));
      toast("আপনার অ্যাকাউন্ট সাময়িকভাবে স্থগিত। সহায়তার জন্য Admin-এর সঙ্গে যোগাযোগ করুন।");
      return;
    }
    show($("appView"));hide($("publicView"));hide($("openLogin"));hide($("openSignup"));show($("topLogout"));
    $("sideName").textContent=currentProfile.full_name||user.email;
    $("headName").textContent=currentProfile.full_name||user.email;
    $("sideAvatar").textContent=(currentProfile.full_name||"P").slice(0,1).toUpperCase();
    $("sideRole").textContent=currentProfile.role.toUpperCase();
    document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",currentProfile.role!=="admin"));
    show($("mobileMenu"));toggleMobileMenu(false);
    if(adminEntry&&currentProfile.role!=="admin")toast("এই অ্যাকাউন্টে Admin অনুমতি নেই।");
    renderPage(currentProfile.role==="admin"&&pendingPage==="overview"?"admin":pendingPage||"overview");
  }catch(err){toast("প্রোফাইল লোড হয়নি: "+readableError(err));}
}
function renderPage(page){
  const valid=["overview","profile","referrals","admin","reels","upload","shop","learning","clothing","wallet","wallet-admin","quiz","quiz-admin"];
  if(!currentProfile||recoveryMode)return;
  if(!valid.includes(page)) page="overview";
  if(["admin","wallet-admin","quiz-admin"].includes(page)&&currentProfile.role!=="admin"){
    toast("এই অংশ ব্যবহারের অনুমতি নেই।");page="overview";
  }
  toggleMobileMenu(false);
  activePage=page;
  document.querySelectorAll(".side-link").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  const names={
    quiz:["Live Quiz","সময়সূচি, প্রতিযোগিতা ও ফলাফল"],
    "quiz-admin":["Quiz Control","Quiz Schedule ও Winners"],
    wallet:["আমার Wallet","PNM Coin ও Money Balance"],
    "wallet-admin":["Payment Management","Payment Number ও লেনদেনের আবেদন"],
    overview:["আপনার ড্যাশবোর্ড","আপনার People Network Mart-এর তিনটি জগৎ এক জায়গায়"],
    profile:["আমার প্রোফাইল","আপনার সদস্য তথ্য"],
    referrals:["রেফারেল ও টিম","আপনার আমন্ত্রণ ও সরাসরি সদস্য"],
    admin:["Admin Dashboard","সাইটের বিদ্যমান ব্যবস্থাপনা ও পরবর্তী মডিউল"],
    reels:["Entertainment","ভিডিও দেখুন, Reels উপভোগ করুন"],
    upload:["ভিডিও Upload","নিজের তৈরি ভিডিও শেয়ার করুন"],
    shop:["People Network Mart Shop","পোশাক ও প্রয়োজনীয় পণ্যের বিভাগ"],
    clothing:["পোশাকের ক্যাটাগরি","আপনার পছন্দের পোশাক খুঁজুন"],
    learning:["Learning Zone","শিখুন, অনুশীলন করুন, কুইজ দিন"]
  };
  $("pageHeading").textContent=names[page][0];$("pageSub").textContent=names[page][1];
  if(page==="overview")renderOverview();
  if(page==="quiz")quizUI.renderQuiz();
  if(page==="quiz-admin")quizUI.renderAdmin();
  if(page==="wallet")walletUI.renderWallet();
  if(page==="wallet-admin")walletUI.renderWalletAdmin();
  if(page==="profile")renderProfile();
  if(page==="referrals")renderReferrals();
  if(page==="admin")renderAdmin();
  if(page==="reels")renderReels();
  if(page==="upload")renderUpload();
  if(page==="shop")renderShop();
  if(page==="clothing")renderClothing();
  if(page==="learning")renderLearning();
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll(".side-link").forEach(b=>b.addEventListener("click",()=>renderPage(b.dataset.page)));
document.querySelectorAll("[data-open-page]").forEach(el=>{
  const go=()=>{pendingPage=el.dataset.openPage;if(currentUser)renderPage(pendingPage);else openAuth("login");};
  el.addEventListener("click",go);
  el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go();}});
});
function referralUrl(){return `${location.origin}${location.pathname}?ref=${encodeURIComponent(currentProfile.member_code)}`;}
const defaultBanners=[
  {title:"Life Changing Opportunity",subtitle:"Entertainment • Shop • Learning",target_page:"reels",button_text:"Entertainment",symbol:"▶"},
  {title:"People Network Mart Shop",subtitle:"পছন্দের পণ্য ও পোশাকের ক্যাটাগরি",target_page:"shop",button_text:"শপে প্রবেশ করুন",symbol:"🛍️"},
  {title:"Learning For Earning",subtitle:"শিখুন, প্রয়োগ করুন, জিতুন",target_page:"learning",button_text:"শেখা শুরু করুন",symbol:"📚"}
];
async function loadBanners(){
  try{
    const {data,error}=await supabase.from("app_banners").select("id,title,subtitle,image_url,button_text,target_page,sort_order,active").eq("active",true).order("sort_order",{ascending:true}).order("created_at",{ascending:true}).limit(8);
    return error||!data?.length?defaultBanners:data;
  }catch{return defaultBanners;}
}
function safeBannerUrl(value){
  try{const u=new URL(value);return u.protocol==="https:"?u.href.replaceAll('"','%22').replaceAll(String.fromCharCode(92),'%5C'):"";}catch{return "";}
}
function mountBanners(root,items){
  if(!root)return;
  const fingerprint=JSON.stringify(items);
  if(root.dataset.bannerFingerprint===fingerprint)return;
  root.dataset.bannerFingerprint=fingerprint;
  if(bannerTimers.has(root))clearInterval(bannerTimers.get(root));
  root.innerHTML='<div class="pm-slider">'+items.map((b,i)=>`<div class="pm-slide pm-slide-default ${i===0?"active":""}" data-slide="${i}" aria-hidden="${i===0?"false":"true"}">
    <div class="slide-copy"><span class="slide-kicker">✦ PEOPLE NETWORK MART</span><h2>${escapeHtml(b.title)}</h2><p>${escapeHtml(b.subtitle||"")}</p><button type="button" class="pm-gradient-btn" data-slide-target="${escapeAttr(b.target_page||"shop")}">${escapeHtml(b.button_text||"এখনই দেখুন")} ↗</button></div>
    ${safeBannerUrl(b.image_url)?"":`<div class="slide-3d" aria-hidden="true">✦<b>${escapeHtml(b.symbol||"PNM")}</b><small>PEOPLE NETWORK MART</small></div>`}
  </div>`).join("")+'</div><div class="pm-slider-dots">'+items.map((_,i)=>`<button type="button" class="pm-dot ${i===0?"active":""}" data-dot="${i}" aria-label="ব্যানার ${i+1}" aria-pressed="${i===0}"></button>`).join("")+'</div>';
  const slides=[...root.querySelectorAll(".pm-slide")],dots=[...root.querySelectorAll(".pm-dot")];
  let index=0;
  const activate=n=>{
    index=(n+slides.length)%slides.length;
    slides.forEach((s,i)=>{
      const active=i===index;s.classList.toggle("active",active);
      s.setAttribute("aria-hidden",String(!active));s.inert=!active;
    });
    dots.forEach((d,i)=>{d.classList.toggle("active",i===index);d.setAttribute("aria-pressed",String(i===index));});
  };
  slides.forEach((slide,i)=>{
    const image=safeBannerUrl(items[i].image_url);
    if(image)slide.style.backgroundImage='linear-gradient(90deg,#090713ed,#0907136b),url("'+image+'")';
  });
  root.querySelectorAll("[data-slide-target]").forEach(b=>b.onclick=()=>{
    pendingPage=b.dataset.slideTarget;
    if(currentUser&&currentProfile)renderPage(pendingPage);else openAuth("login");
  });
  dots.forEach((d,i)=>d.onclick=()=>{activate(i);restart();});
  function restart(){
    if(bannerTimers.has(root))clearInterval(bannerTimers.get(root));
    if(slides.length<2||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const timer=setInterval(()=>{
      if(!root.isConnected){clearInterval(timer);return;}
      if(root.getClientRects().length&&!(matchMedia("(hover: hover)").matches&&root.matches(":hover")))activate(index+1);
    },4800);
    bannerTimers.set(root,timer);
  }
  activate(0);restart();
}
function renderNews(){
  const active=newsNotice&&Date.parse(newsNotice.expires_at)>Date.now();
  document.querySelectorAll("[data-news-region]").forEach(region=>{
    const el=region.querySelector("[data-news-text]");
    const content=active?newsNotice.body:"এখন কোনো নতুন সংবাদ নেই।";
    if(el.textContent!==content)el.textContent=content;
    region.classList.toggle("has-news",Boolean(active));
  });
  if(newsExpiryTimer)clearTimeout(newsExpiryTimer);
  if(active)newsExpiryTimer=setTimeout(renderNews,Math.max(1,Date.parse(newsNotice.expires_at)-Date.now()+20));
}
async function refreshNews(){
  const request=++newsRequest;
  try{
    const {data,error}=await supabase.from("pm_news").select("body,expires_at").eq("id",1).gt("expires_at",new Date().toISOString()).maybeSingle();
    if(request!==newsRequest)return;
    if(!error)newsNotice=data||null;
  }catch{}
  if(request===newsRequest)renderNews();
}
async function refreshHomeBanner(){
  const items=await loadBanners();
  mountBanners($("homeBanner"),items);
  if(currentProfile&&activePage==="overview")mountBanners($("dashboardBanner"),items);
}
async function renderOverview(){
  const items=await loadBanners();
  if(activePage!=="overview"||!currentProfile)return;
  $("pageContent").innerHTML=`
    <section id="dashboardBanner" class="pm-dashboard-hero" aria-label="Dashboard banner"></section>
    <div class="pnm-news" data-news-region role="status"><span class="pnm-news-label"><i aria-hidden="true">✦</i> NEWS UPDATE</span><p data-news-text>এখন কোনো নতুন সংবাদ নেই।</p></div>
    <div id="walletSummary"></div>
    <div id="pnmDashboardQuiz"></div>
    <div class="dash-grid pm-member-stats">
      <div class="stat-card"><small>MEMBER ID</small><strong style="font-size:18px">${escapeHtml(currentProfile.member_code)}</strong></div>
      <div class="stat-card"><small>ACCOUNT STATUS</small><strong style="font-size:18px">${escapeHtml(currentProfile.status)}</strong></div>
      <div class="stat-card"><small>ACCOUNT TYPE</small><strong style="font-size:18px">${currentProfile.role==="admin"?"ADMIN":"MEMBER"}</strong></div>
    </div>
    <div class="pm-section-heading"><div><span>EXPLORE YOUR WORLD</span><h2>আপনার তিনটি জগৎ</h2><p>একটি অ্যাকাউন্ট, তিনটি অভিজ্ঞতা</p></div></div>
    <div class="pm-world-grid">
      <button class="pm-world-card world-video" data-go="reels"><span class="world-glow"></span><div class="world-visual"><span class="orbit-ring"></span><b>▶</b><i>✦</i></div><small>WATCH • CREATE • SHARE</small><h3>Entertainment</h3><p>ভিডিও দেখুন ও ইনকাম করুন</p><strong>ভিডিও দেখুন <b>↗</b></strong></button>
      <button class="pm-world-card world-shop" data-go="shop"><span class="world-glow"></span><div class="world-visual"><span class="orbit-ring"></span><b>🛍️</b><i>✦</i></div><small>DISCOVER • SHOP • SELL</small><h3>Shop</h3><p>পণ্য কেনা-বেচা করুন, আয় করুন</p><strong>শপে প্রবেশ করুন <b>↗</b></strong></button>
      <button class="pm-world-card world-learn" data-go="learning"><span class="world-glow"></span><div class="world-visual"><span class="orbit-ring"></span><b>🎓</b><i>✦</i></div><small>LEARN • PRACTICE • GROW</small><h3>Learning</h3><p>শিখুন, প্রয়োগ করুন, জিতুন</p><strong>শেখা শুরু করুন <b>↗</b></strong></button>
    </div>
    <div class="content-card"><h3>আপনার Referral Link</h3><p class="muted">এই লিংক শেয়ার করলে নতুন সদস্য রেজিস্ট্রেশনের সময় আপনার Member ID যুক্ত হবে।</p><div class="referral-box"><code id="myReferral">${escapeHtml(referralUrl())}</code><button class="small-btn" id="copyReferral">লিংক কপি</button></div></div>`;
  document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>renderPage(b.dataset.go));
  mountBanners($("dashboardBanner"),items);
  walletUI.mountSummary($("walletSummary"));
  quizUI.publicBoard($("pnmDashboardQuiz"));
  renderNews();
  refreshNews();
  $("copyReferral").onclick=async()=>{try{await navigator.clipboard.writeText(referralUrl());toast("Referral link কপি হয়েছে।");}catch{toast("লিংক কপি করা যায়নি; লিংকটি নির্বাচন করে কপি করুন।");}};
}
function renderReels(){
  $("pageContent").innerHTML=`<div class="pm-page-intro"><div><span>PEOPLE NETWORK MART ENTERTAINMENT</span><h2>ছোট ভিডিও, বড় আনন্দ! ✨</h2><p>কমিউনিটির ভিডিও দেখুন এবং নিজের ভিডিও শেয়ার করুন।</p></div><button class="pm-gradient-btn" id="goUpload">＋ ভিডিও Upload</button></div>
  <div class="reels-toolbar"><button class="reel-filter active">For You</button><button class="reel-filter">Following</button><button class="reel-filter">Trending</button></div>
  <div id="reelGrid" class="reel-grid"><div class="reel-placeholder"><b>▶</b><strong>People Network Mart Reels</strong><span>ভিডিও ফিড প্রস্তুত হচ্ছে…</span></div></div>
  <div class="content-card pm-note"><b>Creator হতে চান?</b><p>নিজের তৈরি ভিডিও আপলোড করুন। প্রকাশের আগে ভিডিওটি যাচাইয়ের জন্য জমা হবে।</p><button class="small-btn" id="goUpload2">ভিডিও জমা দিন</button></div>`;
  $("goUpload").onclick=()=>renderPage("upload");$("goUpload2").onclick=()=>renderPage("upload");
  loadReels();
}
async function loadReels(){
  const box=$("reelGrid");if(!box)return;
  try{
    const {data,error}=await supabase.from("pm_videos").select("id,title,description,storage_path,created_at").eq("status","approved").order("created_at",{ascending:false}).limit(12);
    if(error)throw error;
    const videos=await Promise.all((data||[]).map(async v=>{
      const {data:signed,error:signedError}=await supabase.storage.from("pm-videos").createSignedUrl(v.storage_path,3600);
      return {...v,playUrl:signedError?"":signed?.signedUrl||""};
    }));
    box.innerHTML=videos.length?videos.map(v=>`<article class="reel-card"><video controls playsinline preload="metadata" src="${escapeAttr(v.playUrl)}"></video><div><b>${escapeHtml(v.title)}</b><p>${escapeHtml(v.description||"People Network Mart Creator")}</p></div></article>`).join(""):`<div class="reel-empty"><div>▶</div><h3>এখনো কোনো Public Reel নেই</h3><p>আপনার প্রথম ভিডিওটি জমা দিন। Admin অনুমোদনের পর এটি এখানে দেখা যাবে।</p><button class="pm-gradient-btn" id="firstUpload">ভিডিও Upload করুন</button></div>`;
    const first=$("firstUpload");if(first)first.onclick=()=>renderPage("upload");
  }catch(err){box.innerHTML=`<div class="reel-empty"><h3>ভিডিও ফিড চালু করতে সেটআপ প্রয়োজন</h3><p>${escapeHtml(err.message)}</p><small>নতুন SQL schema ও Storage policy প্রয়োগ করুন।</small></div>`;}
}
function renderUpload(){
  $("pageContent").innerHTML=`<div class="pm-page-intro"><div><span>CREATOR STUDIO</span><h2>আপনার ভিডিও শেয়ার করুন</h2><p>শুধু নিজের তৈরি বা ব্যবহারের অনুমতি আছে এমন ভিডিও আপলোড করুন।</p></div><div class="upload-3d">＋</div></div>
  <form id="videoUploadForm" class="content-card pm-upload-form">
    <label>ভিডিওর শিরোনাম<input id="videoTitle" maxlength="100" required placeholder="ভিডিওর নাম লিখুন"></label>
    <label>সংক্ষিপ্ত বিবরণ<textarea id="videoDesc" maxlength="500" rows="3" placeholder="ভিডিও সম্পর্কে কিছু লিখুন"></textarea></label>
    <label class="file-drop"><span>🎬</span><b>ভিডিও ফাইল নির্বাচন করুন</b><small>MP4 / WebM • সর্বোচ্চ 100 MB</small><input id="videoFile" type="file" accept="video/mp4,video/webm" required></label>
    <div id="uploadProgress" class="muted">আপলোডের পর Admin যাচাই করবেন। অনুমোদন না হওয়া পর্যন্ত ভিডিও Public হবে না।</div>
    <button class="btn btn-primary btn-submit" type="submit">ভিডিও জমা দিন →</button>
  </form>`;
  $("videoUploadForm").onsubmit=async e=>{
    e.preventDefault();
    const file=$("videoFile").files[0],title=$("videoTitle").value.trim();
    if(!file||file.size>100*1024*1024){toast("১০০ MB-এর মধ্যে MP4/WebM ভিডিও দিন।");return;}
    if(!["video/mp4","video/webm"].includes(file.type)){toast("শুধু MP4 বা WebM ভিডিও গ্রহণযোগ্য।");return;}
    const btn=e.currentTarget.querySelector("button[type=submit]");btn.disabled=true;
    $("uploadProgress").textContent="ভিডিও আপলোড হচ্ছে…";
    try{
      const ext=file.type==="video/webm"?"webm":"mp4",path=`${currentUser.id}/${crypto.randomUUID()}.${ext}`;
      const {error:upErr}=await supabase.storage.from("pm-videos").upload(path,file,{contentType:file.type,upsert:false});
      if(upErr)throw upErr;
      const {error:dbErr}=await supabase.from("pm_videos").insert({user_id:currentUser.id,title,description:$("videoDesc").value.trim(),storage_path:path,status:"pending"});
      if(dbErr){await supabase.storage.from("pm-videos").remove([path]);throw dbErr;}
      $("uploadProgress").textContent="ভিডিও জমা হয়েছে। Admin অনুমোদনের পর Reels-এ দেখা যাবে।";$("videoUploadForm").reset();toast("ভিডিও সফলভাবে জমা হয়েছে।");
    }catch(err){$("uploadProgress").textContent="আপলোড হয়নি: "+err.message;toast("ভিডিও জমা হয়নি। Storage/SQL সেটআপ পরীক্ষা করুন।");}
    finally{btn.disabled=false;}
  };
}
function renderShop(){
  const cats=[["👕","টি-শার্ট","tshirt"],["👔","শার্ট","shirt"],["👖","প্যান্ট ও জিন্স","pants"],["👗","নারী ও শিশু পোশাক","family"],["🧥","শীতের পোশাক","winter"],["👟","জুতা ও এক্সেসরিজ","shoes"]];
  $("pageContent").innerHTML=`<div class="pm-shop-hero"><div><span>PEOPLE NETWORK MART SUPER SHOP</span><h2>আপনার পছন্দের<br><em>শপিং গন্তব্য</em></h2><p>সাশ্রয়ী দামে প্রয়োজনীয় পণ্য—এক জায়গায়।</p><button class="pm-gradient-btn" id="browseClothes">পোশাক দেখুন ↗</button></div><div class="shop-hero-art">🛍️<span>✦</span><b>PM</b></div></div>
  <div class="pm-section-heading"><div><span>SHOP BY CATEGORY</span><h2>পোশাকের ক্যাটাগরি</h2><p>আপনার পছন্দের বিভাগ নির্বাচন করুন</p></div></div>
  <div class="category-grid">${cats.map(c=>`<button class="category-card" data-cat="${c[2]}"><span>${c[0]}</span><b>${c[1]}</b><small>কালেকশন দেখুন ↗</small></button>`).join("")}</div>
  <section class="content-card pnm-shop-card-preview"><div class="card-preview-art" aria-hidden="true">✦<b>PNM</b><small>SHOP CARD</small></div><div><span class="shop-card-coming">COMING SOON</span><h3>PNM Shop Card</h3><p class="muted">ভবিষ্যতে অনুমোদিত ইউনিক QR কার্ড দিয়ে নির্ধারিত PNM Shop-এ বিশেষ ছাড় পাওয়া যাবে। এখনো আবেদন বা QR যাচাই চালু হয়নি।</p></div></section>
  <div class="content-card pm-note"><b>People Network Mart Shop</b><p>এই ধাপে ক্যাটাগরি ও শপ পেজের নকশা তৈরি হয়েছে। পণ্য, মূল্য, অর্ডার ও পেমেন্ট মডিউল পরবর্তী ধাপে যুক্ত হবে।</p></div>`;
  $("browseClothes").onclick=()=>renderPage("clothing");
  document.querySelectorAll("[data-cat]").forEach(b=>b.onclick=()=>{renderPage("clothing");});
}
function renderClothing(){
  $("pageContent").innerHTML=`<div class="pm-page-intro"><div><span>FASHION COLLECTION</span><h2>পোশাকের কালেকশন</h2><p>নতুন কালেকশন ও প্রয়োজনীয় পোশাকের বিভাগ।</p></div><button class="small-btn" id="backShop">← Shop</button></div>
  <div class="category-grid">${[["👕","Men's T-Shirt"],["👔","Men's Shirt"],["👖","Jeans & Pants"],["👗","Women's Wear"],["🧒","Kids Wear"],["🧥","Winter Collection"],["👟","Footwear"],["👜","Accessories"]].map(c=>`<div class="category-card"><span>${c[0]}</span><b>${c[1]}</b><small>শীঘ্রই আসছে</small></div>`).join("")}</div>
  <div class="content-card pm-note">পণ্য তালিকা ও অর্ডার সুবিধা পরবর্তী ধাপে যুক্ত হবে।</div>`;
  $("backShop").onclick=()=>renderPage("shop");
}
function renderLearning(){
  const qs=[{q:"বাংলাদেশের জাতীয় ফুল কোনটি?",a:["গোলাপ","শাপলা","জবা"],correct:1,explain:"শাপলা বাংলাদেশের জাতীয় ফুল।"},{q:"কম্পিউটারের মস্তিষ্ক বলা হয় কোনটিকে?",a:["CPU","Monitor","Mouse"],correct:0,explain:"CPU নির্দেশনা প্রক্রিয়াকরণ করে।"},{q:"পানির রাসায়নিক সংকেত কী?",a:["CO₂","O₂","H₂O"],correct:2,explain:"পানির রাসায়নিক সংকেত H₂O।"}];
  $("pageContent").innerHTML=`<div class="pm-learn-hero"><div><span>PEOPLE NETWORK MART LEARNING</span><h2>আজ কিছু নতুন শিখুন! 🎓</h2><p>ছোট লেসন, সহজ কুইজ, প্রতিদিন একটু এগিয়ে যান।</p></div><div class="learn-orb">📚</div></div>
  <div class="pnm-quiz-spot"><div><span class="pnm-quiz-kicker">LIVE QUIZ</span><h3>PNM Quiz Championship</h3><p>নির্ধারিত সময়ে অংশ নিন ও ফলাফল দেখুন।</p></div><button class="btn btn-primary" id="pnmOpenQuiz">Live Quiz →</button></div>
  <div class="pm-section-heading"><div><span>LEARN & GROW</span><h2>শেখার বিষয়</h2><p>প্রাথমিক শিক্ষামূলক বিভাগ</p></div></div>
  <div class="learn-grid">${[["💻","ডিজিটাল দক্ষতা","কম্পিউটার ও ইন্টারনেটের বেসিক"],["🗣️","ইংরেজি শিক্ষা","দৈনন্দিন ইংরেজি চর্চা"],["💡","ব্যবসা শিক্ষা","ব্যবসার প্রাথমিক ধারণা"]].map(x=>`<article class="learn-card"><span>${x[0]}</span><h3>${x[1]}</h3><p>${x[2]}</p><small>শীঘ্রই লেসন যুক্ত হবে</small></article>`).join("")}</div>
  <div class="pm-section-heading"><div><span>QUICK KNOWLEDGE CHECK</span><h2>আজকের কুইজ</h2><p>সঠিক উত্তরে ১০ শেখার পয়েন্ট (ডেমো)</p></div></div>
  <div class="content-card quiz-card"><div id="quizArea"></div></div>
  <p class="pm-disclaimer">নোট: এই ধাপের কুইজ পয়েন্ট কেবল শেখার অগ্রগতি দেখানোর ডেমো। এটি নগদ অর্থ, কমিশন বা উত্তোলনযোগ্য ব্যালেন্স নয়।</p>`;
  $("pnmOpenQuiz").onclick=()=>renderPage("quiz");
  let qi=0,score=0;
  function showQuestion(){
    const q=qs[qi];$("quizArea").innerHTML=`<div class="quiz-top"><b>প্রশ্ন ${qi+1}/${qs.length}</b><span>স্কোর: ${score*10} পয়েন্ট</span></div><h3>${q.q}</h3><div class="quiz-options">${q.a.map((a,i)=>`<button data-answer="${i}">${a}</button>`).join("")}</div><p id="quizFeedback" class="muted"></p>`;
    document.querySelectorAll("[data-answer]").forEach(b=>b.onclick=()=>{
      document.querySelectorAll("[data-answer]").forEach(x=>x.disabled=true);
      const ok=Number(b.dataset.answer)===q.correct;if(ok)score++;
      $("quizFeedback").textContent=(ok?"সঠিক উত্তর! +১০ শেখার পয়েন্ট। ":"সঠিক উত্তর: "+q.a[q.correct]+". ")+q.explain;
      const next=document.createElement("button");next.className="pm-gradient-btn";next.textContent=qi===qs.length-1?"ফলাফল দেখুন":"পরের প্রশ্ন →";next.onclick=()=>{qi++;if(qi<qs.length)showQuestion();else $("quizArea").innerHTML=`<div class="quiz-result"><span>🏆</span><h3>কুইজ সম্পন্ন!</h3><b>${score*10} / 30 পয়েন্ট</b><p>আরও শিখুন, আবার অনুশীলন করুন।</p><button class="pm-gradient-btn" id="retryQuiz">আবার খেলুন</button></div>`,$("retryQuiz").onclick=()=>{qi=0;score=0;showQuestion();};};
      $("quizArea").append(next);
    });
  }
  showQuestion();
}
function escapeAttr(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function renderProfile(){
  $("pageContent").innerHTML=`<div class="content-card"><h3>সদস্য তথ্য</h3><div class="profile-grid">
    ${profileItem("পূর্ণ নাম",currentProfile.full_name)}
    ${profileItem("ইমেইল",currentProfile.email||currentUser.email)}
    ${profileItem("মোবাইল",currentProfile.phone)}
    ${profileItem("Member ID",currentProfile.member_code)}
    ${profileItem("Account Role",currentProfile.role)}
    ${profileItem("Account Status",currentProfile.status)}
    ${profileItem("যোগদানের তারিখ",new Date(currentProfile.created_at).toLocaleDateString("bn-BD"))}
  </div></div>`;
}
function profileItem(label,value){return `<div class="profile-item"><small>${label}</small><b>${escapeHtml(value||"—")}</b></div>`;}
async function renderReferrals(){
  $("pageContent").innerHTML=`<div class="content-card"><h3>আপনার Referral Link</h3><div class="referral-box"><code>${escapeHtml(referralUrl())}</code><button class="small-btn" id="copyReferral2">কপি</button></div></div><div class="content-card"><h3>সরাসরি আমন্ত্রিত সদস্য</h3><div id="referralRows" class="empty-state">তথ্য লোড হচ্ছে…</div></div>`;
  $("copyReferral2").onclick=()=>navigator.clipboard.writeText(referralUrl()).then(()=>toast("কপি হয়েছে।")).catch(()=>toast("কপি করা যায়নি।"));
  try{
    const {data,error}=await supabase.from("profiles").select("full_name,member_code,status,created_at").eq("sponsor_id",currentUser.id).order("created_at",{ascending:false});
    if(error)throw error;
    $("referralRows").innerHTML=data.length?`<table class="data-table"><thead><tr><th>নাম</th><th>Member ID</th><th>অবস্থা</th></tr></thead><tbody>${data.map(r=>`<tr><td>${escapeHtml(r.full_name)}</td><td>${escapeHtml(r.member_code)}</td><td>${escapeHtml(r.status)}</td></tr>`).join("")}</tbody></table>`:"এখনো কোনো সরাসরি Referral সদস্য নেই।";
  }catch(err){$("referralRows").textContent="তথ্য আনা যায়নি: "+readableError(err);}
}
async function renderAdmin(){
  if(currentProfile.role!=="admin"){toast("এই অংশ ব্যবহারের অনুমতি নেই।");renderPage("overview");return;}
  editingBannerId=null;
  $("pageContent").innerHTML=`<div class="admin-banner"><b>People Network Mart • Administration</b><div>সদস্য, কনটেন্ট ও সাইট ব্যবস্থাপনা</div></div><div class="dash-grid"><div class="stat-card"><small>মোট সদস্য</small><strong id="totalUsers">…</strong></div><div class="stat-card"><small>সক্রিয় সদস্য</small><strong id="activeUsers">…</strong></div><div class="stat-card"><small>স্থগিত সদস্য</small><strong id="blockedUsers">…</strong></div></div><div class="content-card admin-hub"><h3>Management Center</h3><div class="admin-hub-grid">
    <button type="button" data-admin-jump="adminMembers">👥 <b>সদস্য তালিকা</b><small>অনুসন্ধান ও তথ্য সম্পাদনা</small></button>
    <button type="button" data-admin-jump="adminBanners">🖼️ <b>ব্যানার</b><small>যোগ, পরিবর্তন, সরান</small></button>
    <button type="button" data-admin-jump="adminNews">📢 <b>News Update</b><small>প্রকাশ ও সরান</small></button>
    <button type="button" data-admin-jump="adminVideos">▶ <b>ভিডিও</b><small>অনুমোদন ও প্রত্যাখ্যান</small></button>
    <button type="button" data-admin-page="wallet-admin">৳ <b>Payment Management</b><small>নম্বর ও আবেদন</small></button>
    <button type="button" data-admin-page="quiz-admin">🏆 <b>Quiz Control</b><small>সময়সূচি ও ফলাফল</small></button>
    <button type="button" data-admin-page="overview">◈ <b>আমার Dashboard</b><small>ব্যক্তিগত অ্যাকাউন্ট</small></button>
    </div></div>
    <div class="content-card admin-pending"><h3>উন্নয়ন বাকি</h3><ul><li>নিরাপদ সদস্য স্থগিতকরণ, লেনদেনের বিস্তারিত ইতিহাস</li><li>Shop: পণ্য, স্টক ও অর্ডার</li><li>Learning: কোর্স ও লেসন</li><li>Creator Monetization ও Ads</li><li>Rewards, কমিশন, কুপন ও পূর্ণ রিপোর্ট</li></ul></div>
    <div class="content-card" id="adminBanners"><h3>হোমপেজ ব্যানার নিয়ন্ত্রণ</h3><p class="muted">এখান থেকে Homepage এবং User Dashboard-এর স্লাইডিং ব্যানারের লেখা, ছবি ও গন্তব্য পরিবর্তন করুন। ছবির জন্য সরাসরি HTTPS image URL দিন।</p><form id="bannerForm" class="banner-admin-form"><input id="bannerTitle" required maxlength="90" placeholder="ব্যানারের শিরোনাম"><input id="bannerSubtitle" maxlength="180" placeholder="ছোট বিবরণ"><input id="bannerImage" type="url" placeholder="ছবির HTTPS URL (ঐচ্ছিক)"><div class="form-row"><input id="bannerButton" maxlength="30" placeholder="বাটনের লেখা"><select id="bannerTarget"><option value="shop">Shop</option><option value="reels">Entertainment</option><option value="learning">Learning</option></select></div><div class="form-row"><input id="bannerOrder" type="number" value="1" min="1" placeholder="ক্রম"><label class="check-label"><input id="bannerActive" type="checkbox" checked> সক্রিয়</label></div><button class="btn btn-primary" type="submit">＋ ব্যানার যোগ করুন</button></form><div id="bannerAdminRows" class="banner-admin-rows">ব্যানার লোড হচ্ছে…</div></div><div class="content-card" id="adminNews"><h3>News Update — ২৪ ঘণ্টা</h3><p class="muted">একবারে একটি সংবাদ প্রকাশিত থাকবে। নতুন সংবাদ পুরোনোটিকে বদলে দেবে। প্রকাশের ২৪ ঘণ্টা পর নিজে থেকেই অদৃশ্য হবে।</p><form id="newsForm" class="banner-admin-form"><label for="newsBody">সংবাদের লেখা (সর্বোচ্চ ৫০০ অক্ষর)</label><textarea id="newsBody" required maxlength="500" rows="3" placeholder="নতুন সংবাদ লিখুন"></textarea><button type="submit" class="btn btn-primary">সংবাদ প্রকাশ করুন</button></form><div id="adminNewsStatus" class="banner-admin-rows" role="status">সংবাদ লোড হচ্ছে…</div><button id="removeNews" type="button" class="small-btn danger-btn hidden">সংবাদ সরান</button></div><div class="content-card" id="adminVideos"><h3>Creator Video Approval</h3><p class="muted">সদস্যদের জমা দেওয়া ভিডিও অনুমোদন করলে Reels-এ দেখা যাবে।</p><div id="adminVideoRows" class="banner-admin-rows">ভিডিও লোড হচ্ছে…</div></div><div class="content-card" id="adminMembers"><h3>Member Management</h3>
    <form id="memberSearchForm" class="member-search"><label for="memberSearch">সদস্য খুঁজুন</label><div><input id="memberSearch" type="search" maxlength="200" placeholder="নাম, মোবাইল, ইমেইল বা Member ID"><button class="small-btn" type="submit">খুঁজুন</button><button class="small-btn" id="memberSearchClear" type="button">সব দেখুন</button></div></form>
    <form id="memberEditForm" class="banner-admin-form member-edit hidden">
      <h4 id="memberEditTitle">সদস্যের তথ্য পরিবর্তন</h4>
      <label>পূর্ণ নাম<input name="fullName" required minlength="2" maxlength="80" autocomplete="off"></label>
      <label>মোবাইল নম্বর<input name="phone" required type="tel" minlength="7" maxlength="20" autocomplete="off"></label>
      <div class="member-actions"><button class="btn btn-primary" type="submit">পরিবর্তন সংরক্ষণ করুন</button><button class="small-btn" id="memberEditCancel" type="button">বাতিল</button></div>
      <p id="memberEditStatus" role="status"></p>
    </form>
    <div id="memberListStatus" class="muted" role="status"></div><div id="adminRows" class="member-list"></div>
    <div class="member-paging"><button id="memberPrev" class="small-btn" type="button" disabled>← আগে</button><span id="memberPageInfo">১</span><button id="memberNext" class="small-btn" type="button" disabled>পরের পাতা →</button></div></div>`;
  document.querySelectorAll("[data-admin-jump]").forEach(b=>b.onclick=()=>$(b.dataset.adminJump)?.scrollIntoView({behavior:"smooth",block:"start"}));
  document.querySelectorAll("[data-admin-page]").forEach(b=>b.onclick=()=>renderPage(b.dataset.adminPage));
  bindNewsAdmin();
  bindMemberAdmin();
  await loadAdminBanners();
  await loadAdminVideos();
  if(activePage!=="admin"||!$("bannerForm"))return;
  $("bannerForm").onsubmit=async e=>{
    e.preventDefault();
    const payload={title:$("bannerTitle").value.trim(),subtitle:$("bannerSubtitle").value.trim(),image_url:$("bannerImage").value.trim()||null,button_text:$("bannerButton").value.trim()||"এখনই দেখুন",target_page:$("bannerTarget").value,sort_order:Number($("bannerOrder").value)||1,active:$("bannerActive").checked,created_by:currentUser.id};
    try{
      const query=editingBannerId
        ? supabase.from("app_banners").update(payload).eq("id",editingBannerId)
        : supabase.from("app_banners").insert(payload);
      const {error}=await query;if(error)throw error;
      editingBannerId=null;$("bannerForm").reset();$("bannerActive").checked=true;
      $("bannerForm").querySelector('button[type="submit"]').textContent="＋ ব্যানার যোগ করুন";
      toast("ব্যানার সংরক্ষণ হয়েছে।");await loadAdminBanners();refreshHomeBanner();
    }catch(err){toast("ব্যানার সংরক্ষণ হয়নি: "+err.message);}
  };
  try{
    const {count:total,error:e1}=await supabase.from("profiles").select("*",{count:"exact",head:true});if(e1)throw e1;
    const {count:active,error:e2}=await supabase.from("profiles").select("*",{count:"exact",head:true}).eq("status","active");if(e2)throw e2;
    const {count:blocked,error:e3}=await supabase.from("profiles").select("*",{count:"exact",head:true}).eq("status","suspended");if(e3)throw e3;
    $("totalUsers").textContent=total??0;$("activeUsers").textContent=active??0;$("blockedUsers").textContent=blocked??0;
  }catch(err){
    if(activePage==="admin"&&$("totalUsers")) $("totalUsers").textContent="—";
    console.warn("Member count unavailable",err?.message);
  }
}

function bindMemberAdmin(){
  const root=$("adminMembers"),list=$("adminRows"),status=$("memberListStatus"),search=$("memberSearch"),searchForm=$("memberSearchForm");
  const edit=$("memberEditForm"),editStatus=$("memberEditStatus"),prev=$("memberPrev"),next=$("memberNext"),info=$("memberPageInfo");
  if(!root||!list||!status||!search||!searchForm||!edit||!prev||!next||!info)return;
  const adminId=currentUser?.id;
  const alive=()=>root.isConnected&&activePage==="admin"&&currentUser?.id===adminId&&currentProfile?.role==="admin";
  const size=25;
  let offset=0,term="",seq=0,editing=null,loading=false,saving=false;
  function clearEdit(){editing=null;edit.reset();editStatus.textContent="";hide(edit);}
  function dateLabel(value){const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("bn-BD",{timeZone:"Asia/Dhaka"});}
  function displayRows(rows){
    list.innerHTML=rows.length?rows.map((r,i)=>`<article class="member-record">
      <div class="member-record-head"><div><b>${escapeHtml(r.full_name)}</b><small>${escapeHtml(r.email||"—")}</small></div><span class="member-state">${escapeHtml(r.role)} · ${escapeHtml(r.status)}</span></div>
      <dl><div><dt>Member ID</dt><dd>${escapeHtml(r.member_code)}</dd></div><div><dt>মোবাইল</dt><dd>${escapeHtml(r.phone||"—")}</dd></div><div><dt>রেফারার</dt><dd>${escapeHtml(r.sponsor_code||"—")}</dd></div><div><dt>যোগদান</dt><dd>${escapeHtml(dateLabel(r.created_at))}</dd></div></dl>
      ${r.role==="member"?`<button type="button" class="small-btn" data-member-edit="${i}">নাম / মোবাইল Edit</button>`:'<small class="muted">সুরক্ষিত Admin অ্যাকাউন্ট</small>'}
      </article>`).join(""):"<p>কোনো সদস্য পাওয়া যায়নি।</p>";
    list.querySelectorAll("[data-member-edit]").forEach(b=>b.onclick=()=>{
      if(!alive()||saving||loading)return;
      const r=rows[Number(b.dataset.memberEdit)];if(!r||r.role!=="member")return;
      editing=r.id;edit.elements.fullName.value=r.full_name||"";edit.elements.phone.value=r.phone||"";
      $("memberEditTitle").textContent="Edit: "+r.member_code;
      editStatus.textContent="";show(edit);edit.scrollIntoView({behavior:"smooth",block:"start"});edit.elements.fullName.focus();
    });
  }
  async function load(){
    if(!alive()||saving)return;
    const request=++seq;
    loading=true;clearEdit();prev.disabled=true;next.disabled=true;list.replaceChildren();status.textContent="সদস্য লোড হচ্ছে…";
    try{
      const {data,error}=await supabase.rpc("pnm_v7_member_search",{p_search:term,p_limit:size+1,p_offset:offset});
      if(error)throw error;
      if(!alive()||request!==seq)return;
      if(!Array.isArray(data))throw Error("সদস্য তালিকার response সঠিক নয়।");
      const rows=data.slice(0,size);displayRows(rows);
      status.textContent=rows.length?`ফলাফল ${offset+1}–${offset+rows.length}`:"কোনো ফলাফল নেই।";
      info.textContent=`পৃষ্ঠা ${Math.floor(offset/size)+1}`;
      prev.disabled=offset===0;next.disabled=data.length<=size;
    }catch(err){if(alive()&&request===seq){status.textContent="সদস্য তালিকা লোড হয়নি: "+readableError(err);prev.disabled=offset===0;}}
    finally{if(request===seq)loading=false;}
  }
  searchForm.onsubmit=e=>{e.preventDefault();if(saving)return;term=search.value.trim();offset=0;load();};
  $("memberSearchClear").onclick=()=>{if(saving)return;search.value="";term="";offset=0;load();};
  prev.onclick=()=>{if(saving||loading||offset===0)return;offset=Math.max(0,offset-size);load();};
  next.onclick=()=>{if(saving||loading||next.disabled)return;offset+=size;load();};
  $("memberEditCancel").onclick=()=>{if(!saving)clearEdit();};
  edit.onsubmit=async e=>{
    e.preventDefault();if(!alive()||saving||!editing)return;
    const id=editing,name=edit.elements.fullName.value.trim(),phone=edit.elements.phone.value.trim();
    if(name.length<2||name.length>80||!/^\+?[0-9]{7,19}$/.test(phone)){editStatus.textContent="সঠিক নাম ও মোবাইল নম্বর লিখুন।";return;}
    if(!confirm("এই সদস্যের নাম ও মোবাইল পরিবর্তন করবেন?"))return;
    const submit=edit.querySelector('button[type="submit"]');saving=true;submit.disabled=true;editStatus.textContent="সংরক্ষণ হচ্ছে…";
    let success=false;
    try{
      const {data,error}=await supabase.rpc("pnm_v7_member_edit",{p_id:id,p_name:name,p_phone:phone});
      if(error)throw error;if(data!==true)throw Error("পরিবর্তন নিশ্চিত হয়নি।");
      success=true;if(alive())toast("সদস্যের তথ্য সংরক্ষণ হয়েছে।");
    }catch(err){if(alive())editStatus.textContent=readableError(err);}
    finally{saving=false;submit.disabled=false;}
    if(success&&alive())load();
  };
  load();
}

function bindNewsAdmin(){
  const form=$("newsForm"),remove=$("removeNews"),status=$("adminNewsStatus");
  if(!form||!remove||!status)return;
  const submit=form.querySelector('button[type="submit"]');
  async function load(){
    try{
      const {data,error}=await supabase.from("pm_news").select("body,published_at,expires_at").eq("id",1).maybeSingle();
      if(error)throw error;
      if(!status.isConnected)return;
      const active=data&&Date.parse(data.expires_at)>Date.now();
      status.textContent=active?data.body+" — মেয়াদ শেষ: "+new Date(data.expires_at).toLocaleString("bn-BD"):"এখন কোনো সক্রিয় সংবাদ নেই।";
      remove.classList.toggle("hidden",!data);
    }catch(err){status.textContent="নিউজ লোড হয়নি: "+readableError(err)+" — V4 SQL Update চালান।";}
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const body=$("newsBody").value.trim();
    if(!body||body.length>500){toast("১ থেকে ৫০০ অক্ষরের সংবাদ লিখুন।");return;}
    submit.disabled=true;remove.disabled=true;
    try{
      const {error}=await supabase.from("pm_news").upsert({id:1,body},{onConflict:"id"});
      if(error)throw error;
      form.reset();toast("সংবাদ ২৪ ঘণ্টার জন্য প্রকাশিত হয়েছে।");
      await load();await refreshNews();
    }catch(err){status.textContent="প্রকাশ হয়নি: "+readableError(err);}
    finally{submit.disabled=false;remove.disabled=false;}
  };
  remove.onclick=async()=>{
    if(!confirm("বর্তমান সংবাদটি সরিয়ে ফেলবেন?"))return;
    submit.disabled=true;remove.disabled=true;
    try{
      const {error}=await supabase.from("pm_news").delete().eq("id",1);
      if(error)throw error;
      toast("সংবাদ সরানো হয়েছে।");await load();await refreshNews();
    }catch(err){status.textContent="সরানো হয়নি: "+readableError(err);}
    finally{submit.disabled=false;remove.disabled=false;}
  };
  load();
}
async function loadAdminVideos(){
  const box=$("adminVideoRows");if(!box)return;
  try{
    const {data,error}=await supabase.from("pm_videos").select("id,title,description,status,created_at").order("created_at",{ascending:false}).limit(30);
    if(error)throw error;
    box.innerHTML=data.length?data.map(v=>`<div class="banner-admin-row"><div><b>${escapeHtml(v.title)}</b><small>${escapeHtml(v.status)} • ${new Date(v.created_at).toLocaleDateString("bn-BD")}</small></div><div class="video-admin-actions">${v.status==="pending"?`<button class="small-btn" data-video-approve="${v.id}">Approve</button><button class="small-btn danger-btn" data-video-reject="${v.id}">Reject</button>`:""}</div></div>`).join(""):"কোনো ভিডিও জমা পড়েনি।";
    document.querySelectorAll("[data-video-approve],[data-video-reject]").forEach(btn=>btn.onclick=async()=>{
      const id=btn.dataset.videoApprove||btn.dataset.videoReject,status=btn.dataset.videoApprove?"approved":"rejected";
      const {error:updateError}=await supabase.from("pm_videos").update({status}).eq("id",id);
      if(updateError)toast("আপডেট হয়নি: "+updateError.message);else{toast(status==="approved"?"ভিডিও অনুমোদিত হয়েছে।":"ভিডিও Reject হয়েছে।");await loadAdminVideos();}
    });
  }catch(err){box.textContent="ভিডিও মডারেশন চালু হয়নি: "+err.message+" — V2 SQL চালান।";}
}
async function loadAdminBanners(){
  const box=$("bannerAdminRows");if(!box)return;
  try{
    const {data,error}=await supabase.from("app_banners").select("*").order("sort_order",{ascending:true});
    if(error)throw error;
    box.innerHTML=data.length?data.map(b=>`<div class="banner-admin-row"><div><b>${escapeHtml(b.title)}</b><small>${b.active?"সক্রিয়":"বন্ধ"} • ${escapeHtml(b.target_page)}</small></div><div class="video-admin-actions"><button class="small-btn" data-edit-banner="${b.id}">Edit</button><button class="small-btn danger-btn" data-delete-banner="${b.id}">মুছুন</button></div></div>`).join(""):"এখনো কোনো কাস্টম ব্যানার নেই। ডিফল্ট ব্যানার দেখা যাবে।";
    document.querySelectorAll("[data-edit-banner]").forEach(btn=>btn.onclick=()=>{
      const b=data.find(x=>x.id===btn.dataset.editBanner);if(!b)return;
      editingBannerId=b.id;$("bannerTitle").value=b.title;$("bannerSubtitle").value=b.subtitle||"";
      $("bannerImage").value=b.image_url||"";$("bannerButton").value=b.button_text||"";
      $("bannerTarget").value=b.target_page;$("bannerOrder").value=b.sort_order;$("bannerActive").checked=b.active;
      $("bannerForm").querySelector('button[type="submit"]').textContent="পরিবর্তন সংরক্ষণ করুন";
      $("bannerForm").scrollIntoView({behavior:"smooth",block:"center"});
    });
    document.querySelectorAll("[data-delete-banner]").forEach(btn=>btn.onclick=async()=>{
      if(!confirm("এই ব্যানারটি মুছে ফেলবেন?"))return;
      const {error}=await supabase.from("app_banners").delete().eq("id",btn.dataset.deleteBanner);
      if(error)toast("মুছতে সমস্যা: "+error.message);else{toast("ব্যানার মুছে ফেলা হয়েছে।");await loadAdminBanners();refreshHomeBanner();}
    });
  }catch(err){box.textContent="ব্যানার ব্যবস্থাপনা চালু হয়নি: "+err.message+" — SQL schema আপডেট করুন।";}
}
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

refreshHomeBanner();
quizUI.publicBoard($("pnmPublicQuiz"));
setInterval(()=>{if(!$("publicView").classList.contains("hidden"))quizUI.publicBoard($("pnmPublicQuiz"));},60000);
refreshNews();
setInterval(refreshNews,15000);
setInterval(refreshHomeBanner,60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden){refreshNews();refreshHomeBanner();}});
// Register before awaiting session initialization to receive PASSWORD_RECOVERY.
supabase.auth.onAuthStateChange((event,session)=>{
  if(event==="PASSWORD_RECOVERY"&&session?.user){
    recoveryMode=true;recoveryUserId=session.user.id;
    showRecovery();return;
  }
  if(event==="SIGNED_OUT"){showSignedOut();if(recoveryMode){recoveryUserId=null;hide($("recoveryForm"));}return;}
  if(event==="SIGNED_IN"&&session?.user&&!currentUser&&!recoveryMode){
    setTimeout(()=>{if(!recoveryMode&&!currentUser)loadApp(session.user);},0);
  }
});
if(recoveryMode)showRecovery();
const {data:{session},error:sessionError}=await supabase.auth.getSession();
if(recoveryMode){
  if(!recoveryUserId){hide($("recoveryForm"));authMessage("লিংকটি যাচাই হয়নি বা মেয়াদ শেষ। লগইনে ফিরে গিয়ে নতুন Reset Link নিন।");}
}else if(session?.user&&!sessionError)await loadApp(session.user);
else if(adminEntry)openAuth("login");
