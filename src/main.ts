import {
  auth,
  db,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  type User
} from './firebase';

/* ================= STARFIELD (animated, persistent behind the whole app) ================= */
(function(){
  const s=document.getElementById('stars')!;
  if(!s) return;
  for(let i=0;i<220;i++){
    const wrap=document.createElement('div');
    wrap.className='star-drift';
    wrap.style.left=(Math.random()*140-20)+'%';
    wrap.style.top=(Math.random()*140-20)+'%';
    const dur=30+Math.random()*40;
    wrap.style.animationDuration=dur+'s';
    wrap.style.animationDelay='-'+(Math.random()*dur)+'s';
 
    const st=document.createElement('div');
    const big=Math.random()<0.28;
    st.className='star'+(big?' big':'');
    st.style.animationDuration=(1.8+Math.random()*2.4)+'s';
    st.style.animationDelay=(Math.random()*4)+'s';
    const size=big?(Math.random()*2.6+3):(Math.random()*1.8+1);
    st.style.width=st.style.height=size+'px';
    wrap.appendChild(st);
    s.appendChild(wrap);
  }
  function launchShootingStar(){
    const sh=document.createElement('div');
    sh.className='shootingstar';
    sh.style.left=(Math.random()*60)+'%';
    sh.style.top=(Math.random()*30)+'%';
    sh.style.animation='shoot 1.6s ease-out forwards';
    s.appendChild(sh);
    setTimeout(()=>sh.remove(),1700);
    setTimeout(launchShootingStar, 4000+Math.random()*6000);
  }
  setTimeout(launchShootingStar, 2000);
})();
 
/* ================= SOUND (tiny WebAudio beeps, togglable) ================= */
let SOUND_ON=true;
let audioCtx: any=null;
function beep(freq: number, dur: number, type?: OscillatorType){
  if(!SOUND_ON) return;
  try{
    if(!audioCtx) audioCtx=new ((window as any).AudioContext||(window as any).webkitAudioContext)();
    const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type=type||'square'; o.frequency.value=freq;
    g.gain.value=0.05;
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime+dur);
    o.stop(audioCtx.currentTime+dur);
  }catch(e){}
}
function sfxTick(){ beep(880,.05); }
function sfxCoin(){ beep(1200,.08); setTimeout(()=>beep(1600,.1),80); }
function sfxDone(){ beep(660,.1); setTimeout(()=>beep(880,.12),100); setTimeout(()=>beep(1100,.15),220); }
const muteBtn=document.getElementById('muteBtn');
if(muteBtn){
  muteBtn.onclick=()=>{
    SOUND_ON=!SOUND_ON;
    muteBtn.textContent=SOUND_ON?'🔊':'🔇';
  };
}
 
/* ================= FACTS ================= */
const FACTS=[
"The universe holds roughly 2 trillion galaxies — more than every grain of sand on Earth's beaches.",
"A blue whale's heart weighs about as much as a small car and beats only 8-10 times per minute.",
"Iceland has almost no mosquitoes — one of the few places on Earth without them.",
"The world's largest football stadium, Rungrado 1st of May, holds over 114,000 people.",
"The musical note \"A440\" is the international pitch standard agreed upon in 1955.",
"The world's first paper money appeared in China during the Tang Dynasty.",
"\"Tea taster\" is a real profession that requires years of trained tasting skill.",
"Honey never spoils — archaeologists have found 3,000-year-old edible honey in Egyptian tombs.",
"A day on Venus is longer than a year on Venus.",
"Bamboo is the fastest-growing plant on Earth, able to grow almost a meter in a single day.",
"Pi has been calculated to over 100 trillion digits using supercomputers.",
"Norway's coastline exceeds 100,000km once every fjord is counted.",
"Economists call the phenomenon where prices fall as supply rises the \"law of supply and demand.\"",
"Football players run an average of 10-12km over a 90-minute match.",
"The first working MP3 encoding was successfully demonstrated in 1993 in Germany."
];
 
/* ================= STORAGE HELPERS (OFFLINE — uses browser localStorage) ================= */
const LS_PREFIX='studyos95_';
async function sGet(key: string, shared?: boolean): Promise<any>{
  try{
    const raw=localStorage.getItem(LS_PREFIX+key);
    return raw!==null ? JSON.parse(raw) : null;
  }catch(e){ console.error('storage get failed:', key, e); return null; }
}
async function sSet(key: string, val: any, shared?: boolean): Promise<boolean>{
  try{
    if(val===null || val===undefined){ localStorage.removeItem(LS_PREFIX+key); return true; }
    localStorage.setItem(LS_PREFIX+key, JSON.stringify(val));
    return true;
  }catch(e){
    console.error('storage set failed:', key, e);
    toast('⚠️ Save error — local storage may be full or disabled in this browser.');
    return false;
  }
}
 
/* ================= APP STATE ================= */
let CURRENT_USER: User | null = null;
let USER_NAME: string | null = null;
let USER_EMAIL: string | null = null;
let USER_PHOTO: string | null = null;
let DATA: any = null;
let weekOffset = 0;
let pomoTimer: any = null, pomoSeconds = 25 * 60, pomoRunning = false;

async function loadUserData(uid?: string) {
  if (uid) {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const cloudData = snap.data();
        if (cloudData && cloudData.studyData) {
          return cloudData.studyData;
        }
      }
    } catch (err) {
      console.warn('Could not fetch from Firestore, using local fallback:', err);
    }
  }
  return await sGet('userdata', false);
}

let syncTimeout: any = null;
async function syncToCloud() {
  if (!CURRENT_USER || !DATA) return;
  const syncInd = document.getElementById('syncIndicator');
  if (syncInd) {
    syncInd.style.display = 'inline-flex';
    syncInd.textContent = '☁️ Syncing...';
    syncInd.style.opacity = '0.7';
  }
  clearTimeout(syncTimeout);
  syncTimeout = setTimeout(async () => {
    try {
      await setDoc(doc(db, 'users', CURRENT_USER!.uid), {
        profile: {
          name: USER_NAME || '',
          email: USER_EMAIL || '',
          photoURL: USER_PHOTO || '',
          lastUpdated: new Date().toISOString()
        },
        studyData: DATA
      }, { merge: true });
      if (syncInd) {
        syncInd.textContent = '☁️ Synced';
        syncInd.style.opacity = '1';
      }
    } catch (err) {
      console.error('Error saving to cloud Firestore:', err);
      if (syncInd) {
        syncInd.textContent = '☁️ Offline Cache';
        syncInd.style.opacity = '0.8';
      }
    }
  }, 400);
}

async function saveData() {
  if (!USER_NAME) return;
  await sSet('userdata', DATA, false);
  const cc = document.getElementById('coinCount');
  if (cc) cc.textContent = DATA.coins;
  if (CURRENT_USER) {
    syncToCloud();
  }
}
 
function defaultData(email?: string){
  return {
    email: email||"",
    coins:0,
    streakDates:[] as string[],
    streakAwarded:{3:false,7:false,15:false,30:false,60:false} as Record<number, boolean>,
    studyMinutes:{} as Record<string, number>,
    dailyAwardFlags:{} as Record<string, any>,
    weeklyAwardFlags:{} as Record<string, any>,
    pomoFocusCount:0,
    flags:{
      firstNote:false,
      firstBuy:false,
      collector5:false,
      collector10:false,
      weekendWarrior:false,
      dashView:false,
      dashTasks25:false,
      dashHabit80:false,
      dashTopRank:false,
      dashFullWeek:false
    },
    weeklyPlanner:{ weeklyListByWeek:{} as Record<string, any[]>, days:{} as Record<string, any>, habitsByWeek:{} as Record<string, any[]> },
    notebook:{ folders:[{id:'f1',name:'General notes',notes:[] as any[]}] },
    gallery:{ owned:[] as string[] },
    lastVisit:null as string | null
  };
}
function migrateWeekKeys(obj: any, prefix?: string){
  prefix=prefix||'';
  var re=new RegExp('^'+prefix+'(\\d{4})-W(\\d{1})$');
  Object.keys(obj).forEach(function(k){
    var m=k.match(re);
    if(m){
      var newKey=prefix+m[1]+'-W0'+m[2];
      if(obj[newKey]===undefined){ obj[newKey]=obj[k]; delete obj[k]; }
    }
  });
}
function ensureNewFields(){
  if(!DATA.pomoFocusCount) DATA.pomoFocusCount=DATA.pomoFocusCount||0;
  if(!DATA.flags) DATA.flags={firstNote:false, firstBuy:false, collector5:false, collector10:false, weekendWarrior:false, dashView:false, dashTasks25:false, dashHabit80:false, dashTopRank:false, dashFullWeek:false};
  if(DATA.flags.dashView===undefined) DATA.flags.dashView=false;
  if(DATA.flags.dashTasks25===undefined) DATA.flags.dashTasks25=false;
  if(DATA.flags.dashHabit80===undefined) DATA.flags.dashHabit80=false;
  if(DATA.flags.dashTopRank===undefined) DATA.flags.dashTopRank=false;
  if(DATA.flags.dashFullWeek===undefined) DATA.flags.dashFullWeek=false;
  if(DATA.streakAwarded[60]===undefined) DATA.streakAwarded[60]=false;
  if(!DATA.weeklyAwardFlags) DATA.weeklyAwardFlags={};
  if(!DATA.weeklyPlanner.habitsByWeek) DATA.weeklyPlanner.habitsByWeek={};
  if(!DATA.weeklyPlanner.weeklyListByWeek){
    DATA.weeklyPlanner.weeklyListByWeek={};
    // migrate old single flat weekly list (pre-per-week version) into the real current week, once
    if(Array.isArray(DATA.weeklyPlanner.weeklyList) && DATA.weeklyPlanner.weeklyList.length){
      DATA.weeklyPlanner.weeklyListByWeek[weekKeyFor(0)]=DATA.weeklyPlanner.weeklyList;
    }
    delete DATA.weeklyPlanner.weeklyList;
  }
  migrateWeekKeys(DATA.weeklyPlanner.habitsByWeek);
  migrateWeekKeys(DATA.weeklyPlanner.weeklyListByWeek);
  migrateWeekKeys(DATA.weeklyAwardFlags);
  migrateWeekKeys(DATA.weeklyAwardFlags, 'allweek-');
}
 
/* date helpers */
function isoDate(d: Date){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function startOfWeek(offset: number){
  const now=new Date(); now.setHours(0,0,0,0);
  const day=(now.getDay()+6)%7;
  const monday=new Date(now); monday.setDate(now.getDate()-day+offset*7);
  return monday;
}
function weekDates(offset: number){
  const mon=startOfWeek(offset);
  const arr: Date[]=[];
  for(let i=0;i<7;i++){ const d=new Date(mon); d.setDate(mon.getDate()+i); arr.push(d); }
  return arr;
}
function isoWeekNumber(d: Date){
  const target=new Date(d.valueOf());
  const dayNr=(d.getDay()+6)%7;
  target.setDate(target.getDate()-dayNr+3);
  const firstThursday=new Date(target.getFullYear(),0,4);
  const diff=target.getTime() - firstThursday.getTime();
  return 1+Math.round(diff/(7*24*3600*1000));
}
const DOWNAMES=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const DOWSHORT=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
function fmtDMY(d: Date){ return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear(); }
function weekKeyFor(offset: number){ const mon=startOfWeek(offset); return mon.getFullYear()+'-W'+String(isoWeekNumber(mon)).padStart(2,'0'); }
 
/* subject color detection (English keywords) */
function subjClass(text: string){
  const t=(text||'').toLowerCase();
  if(t.includes('math')||t.includes('toán')) return 'subj-math';
  if(t.includes('literature')||t.includes('english lit')||t.includes('văn')) return 'subj-lit';
  if(t.includes('english')||t.includes('tiếng anh')||/\banh\b/.test(t)
    ||t.includes('tiếng hàn')||t.includes('hàn quốc')||t.includes('korean')
    ||t.includes('tiếng trung')||t.includes('trung quốc')||t.includes('chinese')||t.includes('mandarin')
    ||t.includes('tiếng nhật')||t.includes('nhật bản')||t.includes('japanese')
    ||t.includes('tiếng pháp')||t.includes('french')
    ||t.includes('tiếng đức')||t.includes('german')
    ||t.includes('toeic')||t.includes('ielts')||t.includes('toefl')||t.includes('sat')
    ||t.includes('hsk')||t.includes('jlpt')||/\bn[1-5]\b/.test(t)
  ) return 'subj-eng';
  if(t.includes('history')||t.includes('geography')||t.includes('economics')||t.includes('law')
    ||t.includes('lịch sử')||t.includes('sử')||t.includes('địa lý')||t.includes('địa lí')
    ||t.includes('kinh tế')||t.includes('pháp luật')) return 'subj-social';
  if(t.includes('physics')||t.includes('chemistry')||t.includes('biology')||t.includes('science')
    ||t.includes('vật lý')||t.includes('lý')
    ||t.includes('hóa học')||t.includes('hoá học')||t.includes('hóa')||t.includes('hoá')
    ||t.includes('sinh học')||t.includes('sinh')) return 'subj-sci';
  if(t.includes('tech')||t.includes('defense')||t.includes('security')||t.includes('computer')||t.includes('công nghệ')||t.includes('quốc phòng')||t.includes('an ninh')) return 'subj-tech';
  return 'subj-default';
}
const SUBJ_TT_COLOR: Record<string, string>={ 'subj-math':'#a9d3ff','subj-lit':'#bfe6bf','subj-eng':'#ffc4bd','subj-sci':'#ffd98f','subj-social':'#ffb9d6','subj-tech':'#a9dd97','subj-default':'#dcc6f0','subj-break':'#d8d2bd'};
 
/* ================= AUTH (Google Sign In & Cloud Sync) ================= */
const googleSignInBtn = document.getElementById('googleSignInBtn');
if (googleSignInBtn) {
  googleSignInBtn.onclick = handleGoogleSignIn;
}

async function handleGoogleSignIn() {
  const authMsg = document.getElementById('authMsg');
  if (authMsg) {
    authMsg.style.color = 'var(--blue)';
    authMsg.textContent = 'Connecting to Google...';
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    CURRENT_USER = user;
    USER_NAME = user.displayName || user.email?.split('@')[0] || 'Scholar';
    USER_EMAIL = user.email;
    USER_PHOTO = user.photoURL;

    // Load cloud Firestore data or initialize default
    let loadedData = await loadUserData(user.uid);
    if (!loadedData) {
      const localCached = await sGet('userdata', false);
      loadedData = localCached || defaultData(user.email || '');
    }
    DATA = loadedData;
    ensureNewFields();
    DATA.lastVisit = isoDate(new Date());

    await sSet('profile', { name: USER_NAME, email: USER_EMAIL, photoURL: USER_PHOTO, isGoogle: true }, false);
    await saveData();

    if (authMsg) authMsg.textContent = '';
    showGreeting(USER_NAME, USER_PHOTO);
  } catch (err: any) {
    console.error('Google Sign In error:', err);
    if (authMsg) {
      authMsg.style.color = 'var(--red)';
      if (err.code === 'auth/popup-closed-by-user') {
        authMsg.textContent = 'Sign-in window closed.';
      } else if (err.code === 'auth/popup-blocked') {
        authMsg.textContent = 'Popup blocked by browser. Please allow popups.';
      } else if (err.code === 'auth/cancelled-popup-request') {
        authMsg.textContent = '';
      } else {
        authMsg.textContent = err.message || 'Google sign-in failed. Please try again.';
      }
    }
  }
}

function showGreeting(name: string, photo?: string | null){
  const nameCard = document.getElementById('nameCard');
  if(nameCard) nameCard.style.display='none';
  const gc=document.getElementById('greetCard'); if(gc) gc.style.display='block';
  const greetTitle = document.getElementById('greetTitle');
  if(greetTitle){
    if(photo){
      greetTitle.innerHTML=`<img src="${photo}" class="user-avatar-img" style="width:34px;height:34px;margin-right:8px;" alt="Avatar" referrerpolicy="no-referrer"> Hello, ${escAttr(name)}!`;
    } else {
      greetTitle.textContent='Hello, '+name+'!';
    }
  }
  const fact=FACTS[Math.floor(Math.random()*FACTS.length)];
  const greetFact = document.getElementById('greetFact');
  if(greetFact) greetFact.innerHTML='<b>[ Fact ]</b> '+fact;
  const enterAppBtn = document.getElementById('enterAppBtn');
  if(enterAppBtn){
    enterAppBtn.onclick=()=>{
      const authEl = document.getElementById('auth');
      if(authEl) authEl.style.display='none';
      enterApp();
    };
  }
}

function updateTopbarUser(){
  const userLabel = document.getElementById('userLabel');
  const syncInd = document.getElementById('syncIndicator');

  if(userLabel){
    const avatarHtml = USER_PHOTO 
      ? `<img src="${USER_PHOTO}" class="user-avatar-img" alt="Avatar" referrerpolicy="no-referrer" title="${escAttr(USER_EMAIL||'')}">`
      : `<span style="font-size:18px;">👤</span>`;
    userLabel.innerHTML = `${avatarHtml} <span title="${escAttr(USER_EMAIL||'')}">${escAttr(USER_NAME || 'Scholar')}</span>`;
  }
  if(syncInd) syncInd.style.display = 'inline-flex';
  const cc = document.getElementById('coinCount');
  if(cc && DATA) cc.textContent = DATA.coins;
}

function enterApp(){
  const app = document.getElementById('app');
  if(app) app.style.display='flex';
  updateTopbarUser();
  renderScreen('home');
  tickTopbarClock();
}

async function initAuth(){
  onAuthStateChanged(auth, async (user) => {
    if(user){
      CURRENT_USER = user;
      USER_NAME = user.displayName || user.email?.split('@')[0] || 'Scholar';
      USER_EMAIL = user.email;
      USER_PHOTO = user.photoURL;
      DATA = (await loadUserData(user.uid)) || defaultData(user.email || '');
      ensureNewFields();
      DATA.lastVisit = isoDate(new Date());
      await saveData();
      const authEl = document.getElementById('auth');
      if(authEl) authEl.style.display = 'flex';
      showGreeting(USER_NAME, USER_PHOTO);
    } else {
      CURRENT_USER = null;
      USER_NAME = null;
      USER_EMAIL = null;
      USER_PHOTO = null;
      DATA = null;
      const appEl = document.getElementById('app');
      if(appEl) appEl.style.display = 'none';
      const greetCard = document.getElementById('greetCard');
      if(greetCard) greetCard.style.display = 'none';
      const nameCard = document.getElementById('nameCard');
      if(nameCard) nameCard.style.display = 'block';
      const authEl = document.getElementById('auth');
      if(authEl) authEl.style.display = 'flex';
    }
  });
}

const logoutBtn = document.getElementById('logoutBtn');
if(logoutBtn){
  logoutBtn.onclick=async ()=>{
    try {
      await signOut(auth);
    } catch(err) {
      console.warn('Sign out error:', err);
    }
    CURRENT_USER = null;
    USER_NAME = null;
    USER_EMAIL = null;
    USER_PHOTO = null;
    DATA = null;
    await sSet('profile', null, false);
    await sSet('userdata', null, false);

    const appEl = document.getElementById('app');
    if(appEl) appEl.style.display = 'none';
    const greetCard = document.getElementById('greetCard');
    if(greetCard) greetCard.style.display = 'none';
    const nameCard = document.getElementById('nameCard');
    if(nameCard) nameCard.style.display = 'block';
    const authEl = document.getElementById('auth');
    if(authEl) authEl.style.display = 'flex';
    const authMsg = document.getElementById('authMsg');
    if(authMsg) authMsg.textContent = '';
    toast('Signed out successfully 👋');
  };
}
 
function toast(msg: string){
  const t=document.createElement('div');
  t.className='toast'; t.textContent=msg;
  document.body.appendChild(t);
  setTimeout(()=>t.remove(),2600);
}
let topbarClockInt: any=null;
function tickTopbarClock(){
  clearInterval(topbarClockInt);
  const upd=()=>{ const c=document.getElementById('topbarClock'); if(!c){clearInterval(topbarClockInt);return;} c.textContent=new Date().toLocaleTimeString('en-GB'); };
  upd(); topbarClockInt=setInterval(upd,1000);
}
 
/* ================= STREAK & ACHIEVEMENTS ================= */
const ACHIEVEMENTS=[
  {id:'a25', icon:'⏱️', title:'Study 25 minutes (in a day)', reward:8},
  {id:'a30', icon:'⏳', title:'Study 30 minutes (in a day)', reward:15},
  {id:'s3', icon:'🔥', title:'3-day study streak', reward:20},
  {id:'s7', icon:'🔥🔥', title:'7-day study streak', reward:30},
  {id:'s15', icon:'🔥🔥🔥', title:'15-day study streak', reward:70},
  {id:'s30', icon:'👑', title:'30-day study streak', reward:110},
  {id:'s60', icon:'💎', title:'60-day study streak', reward:200},
  {id:'week', icon:'🗓️', title:'Build a weekly schedule', reward:40},
  {id:'allday', icon:'✅', title:'Complete every task in one day', reward:15},
  {id:'allweek', icon:'📋', title:'Finish the entire Weekly List', reward:35},
  {id:'weekend', icon:'🎉', title:'Study both Saturday & Sunday', reward:30},
  {id:'pomo10', icon:'🍅', title:'Complete 10 Pomodoro sessions', reward:40},
  {id:'firstNote', icon:'📝', title:'Write your first note', reward:15},
  {id:'firstBuy', icon:'🛍️', title:'Buy your first gallery item', reward:15},
  {id:'collector5', icon:'🎀', title:'Collect 5 gallery items', reward:55},
  {id:'collector10', icon:'💫', title:'Collect 10 gallery items', reward:100},
  {id:'dashView', icon:'📊', title:'Explore Dashboard analytics', reward:15},
  {id:'dashTasks25', icon:'🎯', title:'Complete 25 total study tasks', reward:35},
  {id:'dashHabit80', icon:'⭐', title:'Reach 80%+ Weekly Habit completion', reward:45},
  {id:'dashTopRank', icon:'🏆', title:'Achieve 100% weekly goals completion', reward:50},
  {id:'dashFullWeek', icon:'🌈', title:'Complete tasks across all 7 weekdays', reward:40},
];
 
function computeStreak(){
  const dates=new Set(DATA.streakDates);
  let streak=0;
  let d=new Date(); d.setHours(0,0,0,0);
  while(true){
    const iso=isoDate(d);
    if(dates.has(iso)){ streak++; d.setDate(d.getDate()-1); }
    else break;
  }
  return streak;
}

function computeLongestStreak(){
  const dateSet=new Set<string>();
  (DATA?.streakDates||[]).forEach((d: string)=>dateSet.add(d));
  Object.keys(DATA?.studyMinutes||{}).forEach((d: string)=>{
    if(DATA.studyMinutes[d]>=25) dateSet.add(d);
  });
  const days=DATA?.weeklyPlanner?.days||{};
  Object.keys(days).forEach((iso: string)=>{
    if(days[iso]?.tasks?.some((t: any)=>t.done)){
      dateSet.add(iso);
    }
  });

  const sorted=Array.from(dateSet).sort();
  if(!sorted.length) return 0;
  let maxStreak=0;
  let curStreak=0;
  let prevDate: Date|null=null;
  for(const iso of sorted){
    const cur=new Date(iso+'T00:00:00');
    if(!prevDate){
      curStreak=1;
    } else {
      const diffDays=Math.round((cur.getTime()-prevDate.getTime())/(1000*3600*24));
      if(diffDays===1){
        curStreak++;
      } else if(diffDays>1){
        curStreak=1;
      }
    }
    if(curStreak>maxStreak) maxStreak=curStreak;
    prevDate=cur;
  }
  return maxStreak;
}
 
function awardCoins(amount: number, reasonMsg: string){
  DATA.coins+=amount;
  sfxCoin();
  toast('🪙 +'+amount+' coins — '+reasonMsg);
}
 
async function registerStudyMinutes(date: string, minutes: number){
  DATA.studyMinutes[date]=(DATA.studyMinutes[date]||0)+minutes;
  DATA.pomoFocusCount=(DATA.pomoFocusCount||0)+1;
  if(DATA.pomoFocusCount===10) awardCoins(40,'Completed 10 Pomodoro sessions!');
  if(!DATA.dailyAwardFlags[date]) DATA.dailyAwardFlags[date]={a25:false,a30:false,allDone:false};
  const flags=DATA.dailyAwardFlags[date];
  const total=DATA.studyMinutes[date];
  if(total>=25 && !flags.a25){ flags.a25=true; awardCoins(8,'Studied 25 minutes today'); }
  if(total>=30 && !flags.a30){ flags.a30=true; awardCoins(15,'Studied 30 minutes today'); }
  if(total>=25 && !DATA.streakDates.includes(date)){
    DATA.streakDates.push(date);
    const streak=computeStreak();
    [[3,'s3'],[7,'s7'],[15,'s15'],[30,'s30'],[60,'s60']].forEach(([n])=>{
      const num=Number(n);
      if(streak>=num && !DATA.streakAwarded[num]){ DATA.streakAwarded[num]=true; awardCoins(({3:20,7:30,15:70,30:110,60:200} as any)[num],num+'-day streak!'); }
    });
    checkWeekendWarrior(date);
  }
  await saveData();
}
 
function checkWeekendWarrior(date: string){
  const d=new Date(date+'T00:00:00');
  const dow=d.getDay();
  if(dow!==0 && dow!==6) return;
  const mon=startOfWeek(0);
  const sat=new Date(mon); sat.setDate(mon.getDate()+5);
  const sun=new Date(mon); sun.setDate(mon.getDate()+6);
  const satIso=isoDate(sat), sunIso=isoDate(sun);
  if(DATA.streakDates.includes(satIso) && DATA.streakDates.includes(sunIso) && !DATA.flags.weekendWarrior){
    DATA.flags.weekendWarrior=true;
    awardCoins(30,'Studied through the whole weekend!');
  }
}
 
function checkAllDayDone(date: string){
  const day=DATA.weeklyPlanner.days[date];
  if(!day || !day.tasks.length) return;
  const allDone=day.tasks.every((t: any)=>t.done);
  if(!DATA.dailyAwardFlags[date]) DATA.dailyAwardFlags[date]={a25:false,a30:false,allDone:false};
  if(allDone && !DATA.dailyAwardFlags[date].allDone){
    DATA.dailyAwardFlags[date].allDone=true;
    awardCoins(15,'Finished every task today!');
  }
}
 
function checkWeeklyScheduleAchievement(){
  const dates=weekDates(0);
  const key=weekKeyFor(0);
  let count=0;
  dates.forEach(d=>{ const day=DATA.weeklyPlanner.days[isoDate(d)]; if(day) count+=day.tasks.filter((t: any)=>t.start&&t.end).length; });
  if(count>=5 && !DATA.weeklyAwardFlags[key]){
    DATA.weeklyAwardFlags[key]=true;
    awardCoins(40,'Built this week\'s schedule!');
  }
}

function checkDashboardAchievements(){
  if(!DATA || !DATA.flags) return;
  const s = computeDashboardStats();
  const wlStats = computeWeeklyListAndHabitStats();

  if(!DATA.flags.dashTasks25 && s.doneAll >= 25){
    DATA.flags.dashTasks25 = true;
    awardCoins(35, 'Completed 25 total study tasks!');
    saveData();
  }
  const hasHabit80 = (wlStats.habitPct >= 80 && wlStats.habitTotalChecks >= 7) || wlStats.top5Habits.some((h: any) => h.pct >= 80);
  if(!DATA.flags.dashHabit80 && hasHabit80){
    DATA.flags.dashHabit80 = true;
    awardCoins(45, 'Reached 80%+ Weekly Habit completion!');
    saveData();
  }
  const has100Pct = wlStats.top5Wl.some((w: any) => w.pct === 100) || wlStats.top5Habits.some((h: any) => h.pct === 100);
  if(!DATA.flags.dashTopRank && has100Pct){
    DATA.flags.dashTopRank = true;
    awardCoins(50, 'Achieved 100% weekly goals completion!');
    saveData();
  }
  const fullWeek = (s.perWeekday as any[]).length === 7 && (s.perWeekday as any[]).every((w: any) => w.done > 0);
  if(!DATA.flags.dashFullWeek && fullWeek){
    DATA.flags.dashFullWeek = true;
    awardCoins(40, 'Completed tasks across all 7 weekdays!');
    saveData();
  }
}
 
/* ================= NAV / RENDER ================= */
const SCREEN_TITLES: Record<string, string>={home:'Home', pomo:'Pomodoro', planner:'Weekly Planner', dashboard:'Dashboard', timetable:'Time Table', ach:'Achievements', notebook:'Notebook', gallery:'Gallery'};
document.querySelectorAll('#navBtns button').forEach(b=>{
  (b as HTMLElement).onclick=()=>renderScreen((b as HTMLElement).dataset.scr!);
});
function setActiveNav(scr: string){
  document.querySelectorAll('#navBtns button').forEach(b=>b.classList.toggle('active', (b as HTMLElement).dataset.scr===scr));
  const brand = document.getElementById('brandLabel');
  if(brand) brand.textContent='★ StudyOS 95 — '+SCREEN_TITLES[scr];
}
 
function renderScreen(scr: string){
  setActiveNav(scr);
  const el=document.getElementById('screen')!;
  if(scr==='home') return renderHome(el);
  if(scr==='pomo') return renderPomo(el);
  if(scr==='planner') return renderPlanner(el);
  if(scr==='dashboard') return renderDashboard(el);
  if(scr==='timetable') return renderTimetable(el);
  if(scr==='ach') return renderAch(el);
  if(scr==='notebook') return renderNotebook(el);
  if(scr==='gallery') return renderGallery(el);
}
 
/* ================= sticker helper ================= */
const PIXEL_BITMAPS: Record<string, string[]>={
  star:[
    "0001000",
    "0011100",
    "0111110",
    "1111111",
    "0111110",
    "0011100",
    "0001000"
  ],
  heart:[
    "0110110",
    "1111111",
    "1111111",
    "0111110",
    "0011100",
    "0001000"
  ],
  bow:[
    "1100000011",
    "1110000111",
    "0111001110",
    "0011111100",
    "0001111000",
    "0000110000"
  ]
};
function pixelIcon(type: string, color: string, px?: number, shadowColor?: string){
  const bmp=PIXEL_BITMAPS[type];
  px=px||4;
  const cols=bmp[0].length, rows=bmp.length;
  let rects='';
  bmp.forEach((row,y)=>{
    for(let x=0;x<row.length;x++){
      if(row[x]==='1'){
        rects+=`<rect x="${x*px!+1}" y="${y*px!+1}" width="${px}" height="${px}" fill="${shadowColor||'rgba(0,0,0,.25)'}"/>`;
      }
    }
  });
  bmp.forEach((row,y)=>{
    for(let x=0;x<row.length;x++){
      if(row[x]==='1'){
        rects+=`<rect x="${x*px!}" y="${y*px!}" width="${px}" height="${px}" fill="${color}"/>`;
      }
    }
  });
  return `<svg width="${cols*px+2}" height="${rows*px+2}" viewBox="0 0 ${cols*px+2} ${rows*px+2}" style="shape-rendering:crispEdges; display:block;">${rects}</svg>`;
}
function sticker(posCss: string, emoji: string, size?: number, rot?: number, delay?: number){
  size=size||26;
  return `<div class="sticker" style="${posCss}; --r:${rot||0}deg; animation-delay:${delay||0}s;">
    <div class="badge" style="font-size:${size}px; line-height:1; transform:rotate(${rot||0}deg);">${emoji}</div>
  </div>`;
}
function escAttr(s: string){ return (s||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }
 
/* ---------- HOME ---------- */
const QUOTES=[
  "A little study every day adds up to a big win every week.",
  "Discipline today is the grade tomorrow.",
  "Don't wait for motivation — build a streak instead.",
  "Every green checkbox is one step closer to your goal.",
  "A well-timed break is a smart strategy too."
];
function renderHome(el: HTMLElement){
  const streak=computeStreak();
  el.innerHTML=`
  <div class="home-grid">
    <div class="hero-panel">
      ${sticker('top:-14px; left:24px;', pixelIcon('star','#FF77B1',3), 18, -8, .2)}
      ${sticker('top:16px; right:-14px;', '🪩', 28, 10, .8)}
      ${sticker('bottom:-12px; left:38%;', pixelIcon('bow','#8B2942',3), 22, -10, 1.4)}
      <div class="pixel hologram-text" style="font-size:19px;">Hey there, ${USER_NAME}!</div>
      <div class="quote">"${QUOTES[Math.floor(Math.random()*QUOTES.length)]}"</div>
      <div class="tip">💡 Tip: open Weekly Planner to map out this week, then fire up Pomodoro for your first study session.</div>
      <div class="module-cards">
        <div class="mcard" data-go="pomo"><div class="ic">🍅</div><div class="lb">POMODORO</div></div>
        <div class="mcard" data-go="planner"><div class="ic">🗓️</div><div class="lb">PLANNER</div></div>
        <div class="mcard" data-go="timetable"><div class="ic">⏰</div><div class="lb">TIME TABLE</div></div>
        <div class="mcard" data-go="dashboard"><div class="ic">📊</div><div class="lb">DASHBOARD</div></div>
        <div class="mcard" data-go="notebook"><div class="ic">📓</div><div class="lb">NOTEBOOK</div></div>
        <div class="mcard" data-go="ach"><div class="ic">🏆</div><div class="lb">ACHIEVEMENTS</div></div>
        <div class="mcard" data-go="gallery"><div class="ic">🛍️</div><div class="lb">GALLERY</div></div>
      </div>
    </div>
    <div class="side-panel">
      ${sticker('top:-12px; right:-10px;', '🕶️', 22, 14, .3)}
      <div class="streak-top">
        <div class="streak-label">🔥 STREAK</div>
        <div class="streak-num">${streak}<small>day${streak===1?'':'s'}</small></div>
      </div>
      <div class="clockbox"><div class="time" id="homeClock">00:00:00</div></div>
      <div class="side-bottom">
        <div class="gif-guy">🕹️👾🕹️</div>
        <div class="coin-line">Coins: 🪙 ${DATA.coins}</div>
      </div>
    </div>
  </div>`;
  el.querySelectorAll('.mcard').forEach(c=>((c as HTMLElement).onclick=()=>renderScreen((c as HTMLElement).dataset.go!)));
  tickHomeClock();
}
let homeClockInt: any=null;
function tickHomeClock(){
  clearInterval(homeClockInt);
  const upd=()=>{ const c=document.getElementById('homeClock'); if(!c){clearInterval(homeClockInt); return;} c.textContent=new Date().toLocaleTimeString('en-GB'); };
  upd(); homeClockInt=setInterval(upd,1000);
}
 
/* ---------- POMODORO ---------- */
let pomoMode='focus';
const POMO_LABELS: Record<string, string>={ focus:'Learn', short:'Short Break', long:'Long Break' };
let pomoDurations: Record<string, number>={ focus:25, short:5, long:15 };
function renderPomo(el: HTMLElement){
  if(!pomoRunning) pomoSeconds=pomoDurations[pomoMode]*60;
  el.innerHTML=`
  <div class="window sticker-host" style="max-width:980px;"><div class="win-body">
  ${sticker('top:-14px; left:20px;', '🍅', 24, -10, .2)}
  ${sticker('top:-12px; right:24px;', pixelIcon('star','#FFB800',3), 16, 8, .9)}
  <h2 class="sec">🍅 POMODORO Y2K</h2>
  <div class="pomo-card">
    <div class="pomo-tabs" id="pomoModeTabs">
      ${['focus','short','long'].map(m=>`<button data-mode="${m}" class="${m===pomoMode?'active':''}">${POMO_LABELS[m]}</button>`).join('')}
    </div>
    <div class="pomo-time-display" id="pomoTime">${fmtClock(pomoSeconds)}</div>
    <div class="pomo-btn-row">
      <button class="start" id="pomoStart">▶ START</button>
      <button class="stop" id="pomoStop">■ STOP</button>
      <button class="reset" id="pomoReset">⟲ RESET</button>
    </div>
    <div class="pomo-durations">
      <div class="pomo-dur-box"><label>Learn</label><input type="number" min="1" max="180" id="durFocus" value="${pomoDurations.focus}"></div>
      <div class="pomo-dur-box"><label>Short</label><input type="number" min="1" max="60" id="durShort" value="${pomoDurations.short}"></div>
      <div class="pomo-dur-box"><label>Long</label><input type="number" min="1" max="90" id="durLong" value="${pomoDurations.long}"></div>
    </div>
    <hr class="pomo-divider">
    <div class="pomo-footer" id="pomoFooter">--</div>
  </div>
  <div class="pin-row">
    <button id="pinBtn" class="${pomoPinned?'active':''}">📌 ${pomoPinned?'Pinned':'Pin timer'}</button>
    <button id="popoutBtn" style="display:none;">🪟 Pop out</button>
  </div>
  <div class="praise-box" id="praiseBox" style="margin:12px auto 0; max-width:460px; background:var(--panel); border:2px solid var(--gold); border-radius:8px; padding:12px 16px; font-size:18px;">
    ${pomoMode==='focus' ? 'Pick a duration and hit START to begin your study session. Finish it to earn coins! 🪙' : 'Break time! Relax a little, then come back and keep going.'}
  </div>
  </div></div>`;
  el.querySelectorAll('#pomoModeTabs button').forEach(b=>((b as HTMLElement).onclick=()=>{
    if(pomoRunning) return;
    pomoMode=(b as HTMLElement).dataset.mode!;
    renderPomo(el);
  }));
  document.getElementById('pomoStart')!.onclick=startPomo;
  document.getElementById('pomoStop')!.onclick=stopPomo;
  document.getElementById('pomoReset')!.onclick=resetPomo;
  document.getElementById('pinBtn')!.onclick=togglePomoPin;
  if('documentPictureInPicture' in window){
    const pb=document.getElementById('popoutBtn');
    if(pb){
      pb.style.display='inline-flex';
      pb.onclick=openPomoPiP;
    }
  }
  ['focus','short','long'].forEach(m=>{
    const inp=document.getElementById('dur'+m[0].toUpperCase()+m.slice(1)) as HTMLInputElement;
    if(inp){
      inp.onchange=()=>{
        let v=parseInt(inp.value)||1;
        pomoDurations[m]=v;
        if(m===pomoMode && !pomoRunning){ pomoSeconds=v*60; updatePomoDisplays(); }
      };
    }
  });
  tickPomoFooter();
  updatePomoDisplays();
}
function fmtClock(s: number){ const m=Math.floor(s/60), ss=s%60; return String(m).padStart(2,'0')+':'+String(ss).padStart(2,'0'); }
function updatePomoDisplays(){
  const txt=fmtClock(pomoSeconds);
  const mainT=document.getElementById('pomoTime'); if(mainT) mainT.textContent=txt;
  const pfT=document.getElementById('pfTime'); if(pfT) pfT.textContent=txt;
  const pfM=document.getElementById('pfMode'); if(pfM) pfM.textContent=POMO_LABELS[pomoMode];
  if(pipTimeEl) pipTimeEl.textContent=txt;
  if(pipModeEl) pipModeEl.textContent=POMO_LABELS[pomoMode];
}
function startPomo(){
  if(pomoRunning) return;
  pomoRunning=true;
  const modeAtStart=pomoMode;
  pomoTimer=setInterval(()=>{
    pomoSeconds--;
    updatePomoDisplays();
    if(pomoSeconds<=0){
      clearInterval(pomoTimer); pomoRunning=false;
      sfxDone();
      const pb=document.getElementById('praiseBox');
      if(modeAtStart==='focus'){
        const today=isoDate(new Date());
        registerStudyMinutes(today, pomoDurations.focus);
        if(pb) pb.innerHTML='🎉 Great job! You just finished a '+pomoDurations.focus+'-minute study session. Take a short break, then come back!';
        toast('🎉 Finished a '+pomoDurations.focus+'-minute study session!');
      } else {
        if(pb) pb.innerHTML='⏰ Break\'s over! Ready to get back to it?';
        toast('⏰ Break\'s over, back to studying!');
      }
      pomoSeconds=pomoDurations[pomoMode]*60;
      updatePomoDisplays();
    }
  },1000);
}
function stopPomo(){
  // Pause exactly where the timer currently is — do NOT reset it.
  clearInterval(pomoTimer); pomoRunning=false;
}
function resetPomo(){
  clearInterval(pomoTimer); pomoRunning=false;
  pomoSeconds=pomoDurations[pomoMode]*60;
  updatePomoDisplays();
}
 
/* ---- pin-to-corner floating widget ---- */
let pomoPinned=false;
function togglePomoPin(){
  pomoPinned=!pomoPinned;
  document.getElementById('pomoFloat')!.classList.toggle('show', pomoPinned);
  const btn=document.getElementById('pinBtn');
  if(btn){ btn.classList.toggle('active', pomoPinned); btn.innerHTML='📌 '+(pomoPinned?'Pinned':'Pin timer'); }
  updatePomoDisplays();
}
const pfClose = document.getElementById('pfClose');
if(pfClose){
  pfClose.onclick=()=>{
    pomoPinned=false;
    document.getElementById('pomoFloat')!.classList.remove('show');
    const btn=document.getElementById('pinBtn');
    if(btn){ btn.classList.remove('active'); btn.innerHTML='📌 Pin timer'; }
  };
}
document.getElementById('pfStart')!.onclick=startPomo;
document.getElementById('pfStop')!.onclick=stopPomo;
document.getElementById('pfReset')!.onclick=resetPomo;
 
/* ---- optional true always-on-top pop-out (Chrome/Edge Document Picture-in-Picture) ---- */
let pipTimeEl: HTMLElement | null=null, pipModeEl: HTMLElement | null=null;
async function openPomoPiP(){
  if(!('documentPictureInPicture' in window)){ toast('Pop-out windows need a recent Chrome or Edge browser.'); return; }
  try{
    const pipWin=await (window as any).documentPictureInPicture.requestWindow({width:230,height:150});
    const style=pipWin.document.createElement('style');
    style.textContent="body{margin:0;background:#101820;color:#39ff6a;font-family:'Courier New',monospace;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;}"+
      ".t{font-size:42px;font-weight:bold;text-shadow:0 0 10px #39ff6a;}"+
      ".m{font-size:15px;color:#9fd47a;margin-top:8px;letter-spacing:1px;text-transform:uppercase;}";
    pipWin.document.head.appendChild(style);
    const wrap=pipWin.document.createElement('div');
    wrap.innerHTML='<div class="t" id="t">'+fmtClock(pomoSeconds)+'</div><div class="m" id="m">'+POMO_LABELS[pomoMode]+'</div>';
    pipWin.document.body.appendChild(wrap);
    pipTimeEl=pipWin.document.getElementById('t');
    pipModeEl=pipWin.document.getElementById('m');
    pipWin.addEventListener('pagehide', ()=>{ pipTimeEl=null; pipModeEl=null; });
  }catch(e){
    console.error('PiP failed:', e);
    toast('Could not open the pop-out window in this environment.');
  }
}
let pomoFooterInt: any=null;
function tickPomoFooter(){
  clearInterval(pomoFooterInt);
  const upd=()=>{ const c=document.getElementById('pomoFooter'); if(!c){clearInterval(pomoFooterInt);return;} const n=new Date(); c.textContent=DOWSHORT[(n.getDay()+6)%7].toUpperCase()+' · '+fmtDMY(n)+' · '+n.toLocaleTimeString('en-GB'); };
  upd(); pomoFooterInt=setInterval(upd,1000);
}
 
/* ---------- WEEKLY PLANNER ---------- */
function ensureDay(iso: string){
  if(!DATA.weeklyPlanner.days[iso]) DATA.weeklyPlanner.days[iso]={mainFocus:'',tasks:[],note:''};
  return DATA.weeklyPlanner.days[iso];
}
function ensureHabitsWeek(offset: number){
  const key=weekKeyFor(offset);
  if(!DATA.weeklyPlanner.habitsByWeek[key]) DATA.weeklyPlanner.habitsByWeek[key]=[];
  return DATA.weeklyPlanner.habitsByWeek[key];
}
function ensureWeeklyList(offset: number){
  const key=weekKeyFor(offset);
  if(!DATA.weeklyPlanner.weeklyListByWeek[key]) DATA.weeklyPlanner.weeklyListByWeek[key]=[];
  return DATA.weeklyPlanner.weeklyListByWeek[key];
}
function renderPlanner(el: HTMLElement){
  const dates=weekDates(weekOffset);
  const mon=dates[0], sun=dates[6];
  const wn=isoWeekNumber(mon);
  el.innerHTML=`
  <div class="window sticker-host" style="max-width:none;"><div class="win-body">
    ${sticker('top:-14px; right:26px;', pixelIcon('bow','#8B2942',3), 24, 14, .3)}
    <div class="wp-top">
      <h2 class="sec" style="margin:0;">🗓️ WEEKLY PLANNER</h2>
      <div class="week-nav">
        <button id="wkPrev">‹ PREV WEEK</button>
        <span>Week ${wn} · ${fmtDMY(mon)} – ${fmtDMY(sun)}</span>
        <button id="wkNext">NEXT WEEK ›</button>
      </div>
    </div>
    <div class="wp-layout">
      <div>
        <div class="calendar" id="calBox"></div>
        <div class="daily-progress-box window" style="box-shadow:none; margin-top:14px;">
          <div class="win-body">
            <div style="font-family:'Press Start 2P'; font-size:13px; color:var(--brown-text); margin-bottom:10px;">DAILY PROGRESS</div>
            <div class="dp-chart" id="dpChart"></div>
          </div>
        </div>
        <div class="weekly-list-box window" style="box-shadow:none; margin-top:14px;">
          <div class="win-body">
            <div style="font-family:'Press Start 2P'; font-size:13px; color:var(--brown-text); margin-bottom:8px;">WEEKLY LIST</div>
            <div id="wlList"></div>
            <button class="addtask-btn" id="wlAdd">+ Add weekly goal</button>
            <div class="hbar-wrap">
              <div class="hbar-outer"><div class="hbar-inner" id="wlBar" style="width:0%;"></div></div>
              <div id="wlPct" class="hbar-label">0%</div>
            </div>
            <div class="habits-box">
              <div class="habits-title">WEEKLY HABITS</div>
              <div style="overflow-x:auto;"><table class="habits-table" id="habitsTable"></table></div>
              <div class="habit-add-row">
                <input type="text" id="habitNewName" placeholder="New habit, press Enter">
                <button id="habitAddBtn">+</button>
              </div>
              <div class="habits-progress-label">Completion: <span id="habitsPctLabel">0%</span></div>
              <div class="habits-progress-outer"><div class="habits-progress-inner" id="habitsPctBar" style="width:0%;"></div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="days-row" id="daysRow"></div>
    </div>
  </div></div>`;
  document.getElementById('wkPrev')!.onclick=()=>{weekOffset--; renderPlanner(el);};
  document.getElementById('wkNext')!.onclick=()=>{weekOffset++; renderPlanner(el);};
  renderCalendar(mon);
  renderDailyProgressChart(dates);
  renderWeeklyList();
  renderHabits();
  renderDaysRow(dates);
}
 
function renderDailyProgressChart(dates: Date[]){
  const box=document.getElementById('dpChart');
  if(!box) return;
  const todayIso=isoDate(new Date());
  box.innerHTML=dates.map((d,i)=>{
    const iso=isoDate(d);
    const day=DATA.weeklyPlanner.days[iso];
    const pct= day && day.tasks.length ? Math.round(day.tasks.filter((t: any)=>t.done).length/day.tasks.length*100) : 0;
    const isToday=iso===todayIso;
    return `<div class="dp-bar-col">
      <div class="dp-bar-pct">${pct}%</div>
      <div class="dp-bar-track"><div class="dp-bar-fill${isToday?' today':''}" style="height:${pct}%;"></div></div>
      <div class="dp-bar-label">${DOWSHORT[i]}</div>
    </div>`;
  }).join('');
}
 
function renderCalendar(mon: Date){
  const box=document.getElementById('calBox');
  if(!box) return;
  const y=mon.getFullYear(), m=mon.getMonth();
  const first=new Date(y,m,1);
  const startDow=(first.getDay()+6)%7;
  const today=isoDate(new Date());
  const weekIsoSet=new Set(weekDates(weekOffset).map(isoDate));
  const MONTHNAMES=["January","February","March","April","May","June","July","August","September","October","November","December"];
  let html=`<div class="cal-head">${MONTHNAMES[m]} ${y}</div><div class="cal-grid">`;
  DOWSHORT.forEach(d=>html+=`<div class="dow">${d}</div>`);
 
  const gridStart=new Date(y,m,1-startDow);
  for(let i=0;i<42;i++){
    const d=new Date(gridStart); d.setDate(gridStart.getDate()+i);
    const iso=isoDate(d);
    const inMonth=d.getMonth()===m;
    let cls='cal-day'+(inMonth?'':' other-month');
    if(iso===today) cls+=' today';
    else if(weekIsoSet.has(iso)) cls+=' thisweek';
    html+=`<div class="${cls}">${d.getDate()}</div>`;
  }
  html+='</div>';
  box.innerHTML=html;
}
 
function renderWeeklyList(){
  const list=document.getElementById('wlList');
  if(!list) return;
  const items=ensureWeeklyList(weekOffset);
  list.innerHTML=items.map((it,i)=>`
    <div class="wl-item ${it.done?'done':''}">
      <input type="checkbox" data-i="${i}" class="wlCheck" ${it.done?'checked':''}>
      <input type="text" data-i="${i}" class="wlText" value="${escAttr(it.text)}" placeholder="Goal...">
      <button data-i="${i}" class="wlDel" style="border:none;background:none;cursor:pointer;">✖</button>
    </div>`).join('');
  list.querySelectorAll('.wlCheck').forEach(c=>((c as HTMLInputElement).onchange=()=>{ items[Number((c as HTMLElement).dataset.i)].done=(c as HTMLInputElement).checked; sfxTick(); updateWlBar(); saveData(); renderWeeklyList(); }));
  list.querySelectorAll('.wlText').forEach(t=>((t as HTMLInputElement).oninput=()=>{ items[Number((t as HTMLElement).dataset.i)].text=(t as HTMLInputElement).value; }));
  list.querySelectorAll('.wlText').forEach(t=>((t as HTMLElement).onblur=()=>saveData()));
  list.querySelectorAll('.wlDel').forEach(b=>((b as HTMLElement).onclick=()=>{ items.splice(Number((b as HTMLElement).dataset.i),1); saveData(); renderWeeklyList(); updateWlBar(); }));
  document.getElementById('wlAdd')!.onclick=()=>{ items.push({text:'',done:false}); saveData(); renderWeeklyList(); };
  updateWlBar();
}
function updateWlBar(){
  const items=ensureWeeklyList(weekOffset);
  const pct= items.length ? Math.round(items.filter(i=>i.done).length/items.length*100) : 0;
  const bar=document.getElementById('wlBar'), lbl=document.getElementById('wlPct');
  if(bar){ bar.style.width=pct+'%'; }
  if(lbl){ lbl.textContent=pct+'%'; }
  if(weekOffset===0 && pct===100 && items.length>0){
    const key='allweek-'+weekKeyFor(0);
    if(!DATA.weeklyAwardFlags[key]){
      DATA.weeklyAwardFlags[key]=true;
      awardCoins(35,'Finished the entire Weekly List!');
      saveData();
    }
  }
}
 
/* weekly habits tracker */
const HABIT_DAY_COLORS=['#3d8cff','#5aa86a','#a77bca','#ffb800','#3d8cff','#6b4f3d','#ff77b1'];
function renderHabits(){
  const table=document.getElementById('habitsTable');
  if(!table) return;
  const habits=ensureHabitsWeek(weekOffset);
  let html='<tr><th></th>'+DOWSHORT.map(d=>`<th>${d}</th>`).join('')+'<th></th></tr>';
  habits.forEach((h,hi)=>{
    html+=`<tr><td class="hname" title="${escAttr(h.name)}">${escAttr(h.name)}</td>`;
    for(let i=0;i<7;i++){
      html+=`<td><label class="habit-box" style="--col:${HABIT_DAY_COLORS[i]};">
        <input type="checkbox" data-h="${hi}" data-d="${i}" class="habitCheck" ${h.checks[i]?'checked':''}>
        <span class="box"></span>
      </label></td>`;
    }
    html+=`<td><button class="habit-del" data-h="${hi}">✖</button></td></tr>`;
  });
  table.innerHTML=html;
  table.querySelectorAll('.habitCheck').forEach(cb=>((cb as HTMLInputElement).onchange=()=>{
    habits[Number((cb as HTMLElement).dataset.h)].checks[Number((cb as HTMLElement).dataset.d)]=(cb as HTMLInputElement).checked;
    sfxTick(); saveData(); updateHabitsPct();
  }));
  table.querySelectorAll('.habit-del').forEach(b=>((b as HTMLElement).onclick=()=>{
    habits.splice(Number((b as HTMLElement).dataset.h),1); saveData(); renderHabits();
  }));
  document.getElementById('habitAddBtn')!.onclick=addHabit;
  (document.getElementById('habitNewName') as HTMLInputElement).onkeydown=(e)=>{ if(e.key==='Enter') addHabit(); };
  updateHabitsPct();
}
function addHabit(){
  const inp=document.getElementById('habitNewName') as HTMLInputElement;
  const name=inp.value.trim();
  if(!name) return;
  const habits=ensureHabitsWeek(weekOffset);
  habits.push({id:'h'+Date.now(), name, checks:[false,false,false,false,false,false,false]});
  inp.value='';
  saveData(); renderHabits();
}
function updateHabitsPct(){
  const habits=ensureHabitsWeek(weekOffset);
  let total=0, done=0;
  habits.forEach(h=>{ total+=7; done+=h.checks.filter(Boolean).length; });
  const pct= total? Math.round(done/total*100):0;
  const lbl=document.getElementById('habitsPctLabel'), bar=document.getElementById('habitsPctBar');
  if(lbl) lbl.textContent=pct+'%';
  if(bar) bar.style.width=pct+'%';
}
 
function renderDaysRow(dates: Date[]){
  const row=document.getElementById('daysRow');
  if(!row) return;
  row.innerHTML=dates.map((d,idx)=>{
    const iso=isoDate(d);
    ensureDay(iso);
    return `<div class="day-col" data-date="${iso}">
      <div class="day-col-head"><div class="dow">${DOWNAMES[idx]}</div><div class="dd">${fmtDMY(d)}</div></div>
      <div class="donut-wrap"><div class="donut" id="donut-${iso}"><span id="donutpct-${iso}">0%</span></div></div>
      <input type="text" class="focus-input" data-date="${iso}" placeholder="Main focus today..." value="${escAttr(DATA.weeklyPlanner.days[iso].mainFocus)}">
      <div class="task-list" id="tasks-${iso}"></div>
      <button class="addtask-btn" data-date="${iso}">+ Add task</button>
      <textarea class="note-area" data-date="${iso}" placeholder="Note...">${DATA.weeklyPlanner.days[iso].note}</textarea>
    </div>`;
  }).join('');
 
  row.querySelectorAll('.focus-input').forEach(inp=>{
    (inp as HTMLInputElement).oninput=()=>{ DATA.weeklyPlanner.days[(inp as HTMLElement).dataset.date!].mainFocus=(inp as HTMLInputElement).value; };
    (inp as HTMLElement).onblur=()=>saveData();
  });
  row.querySelectorAll('.note-area').forEach(ta=>{
    (ta as HTMLTextAreaElement).oninput=()=>{ DATA.weeklyPlanner.days[(ta as HTMLElement).dataset.date!].note=(ta as HTMLTextAreaElement).value; };
    (ta as HTMLElement).onblur=()=>saveData();
  });
  row.querySelectorAll('.addtask-btn').forEach(b=>{
    (b as HTMLElement).onclick=()=>{
      const iso=(b as HTMLElement).dataset.date!;
      DATA.weeklyPlanner.days[iso].tasks.push({text:'',start:'',end:'',done:false});
      saveData(); renderTasksFor(iso);
    };
  });
  dates.forEach(d=>renderTasksFor(isoDate(d)));
}
 
function renderTasksFor(iso: string){
  const wrap=document.getElementById('tasks-'+iso);
  if(!wrap) return;
  const day=ensureDay(iso);
  wrap.innerHTML=day.tasks.map((t: any,i: number)=>`
    <div class="task-item ${t.done?'done':''} ${subjClass(t.text)}" data-i="${i}">
      <div class="row1">
        <input type="checkbox" class="taskCheck" data-i="${i}" ${t.done?'checked':''}>
        <input type="text" class="taskText" data-i="${i}" value="${escAttr(t.text)}" placeholder="Task to do...">
        <button class="taskDel" data-i="${i}" style="border:none;background:none;cursor:pointer;">✖</button>
      </div>
      <div class="row2">
        <input type="time" class="taskStart" data-i="${i}" value="${t.start||''}">
        <span>-</span>
        <input type="time" class="taskEnd" data-i="${i}" value="${t.end||''}">
      </div>
    </div>`).join('');
  wrap.querySelectorAll('.taskCheck').forEach(c=>((c as HTMLInputElement).onchange=()=>{
    day.tasks[Number((c as HTMLElement).dataset.i)].done=(c as HTMLInputElement).checked;
    sfxTick();
    checkAllDayDone(iso);
    saveData(); renderTasksFor(iso); refreshDonut(iso);
  }));
  wrap.querySelectorAll('.taskText').forEach(t=>{
    (t as HTMLInputElement).oninput=()=>{ day.tasks[Number((t as HTMLElement).dataset.i)].text=(t as HTMLInputElement).value; (t as HTMLElement).closest('.task-item')!.className='task-item '+(day.tasks[Number((t as HTMLElement).dataset.i)].done?'done ':'')+subjClass((t as HTMLInputElement).value); };
    (t as HTMLElement).onblur=()=>saveData();
  });
  wrap.querySelectorAll('.taskStart').forEach(t=>((t as HTMLInputElement).onchange=()=>{ day.tasks[Number((t as HTMLElement).dataset.i)].start=(t as HTMLInputElement).value; saveData(); checkWeeklyScheduleAchievement(); }));
  wrap.querySelectorAll('.taskEnd').forEach(t=>((t as HTMLInputElement).onchange=()=>{ day.tasks[Number((t as HTMLElement).dataset.i)].end=(t as HTMLInputElement).value; saveData(); checkWeeklyScheduleAchievement(); }));
  wrap.querySelectorAll('.taskDel').forEach(b=>((b as HTMLElement).onclick=()=>{ day.tasks.splice(Number((b as HTMLElement).dataset.i),1); saveData(); renderTasksFor(iso); refreshDonut(iso); }));
  refreshDonut(iso);
}
function refreshDonut(iso: string){
  const day=ensureDay(iso);
  const pct= day.tasks.length? Math.round(day.tasks.filter((t: any)=>t.done).length/day.tasks.length*100):0;
  const d=document.getElementById('donut-'+iso), p=document.getElementById('donutpct-'+iso);
  if(d) d.style.background=`conic-gradient(#2f8f4e ${pct}%, #ddd ${pct}%)`;
  if(p) p.textContent=pct+'%';
  if(document.getElementById('dpChart')) renderDailyProgressChart(weekDates(weekOffset));
}

/* ---------- DASHBOARD ---------- */
const SUBJ_LABELS: Record<string, string>={'subj-math':'Math','subj-lit':'Literature','subj-eng':'Languages & Tests','subj-sci':'Science','subj-social':'Social Studies','subj-tech':'Technology','subj-default':'Other'};
function mondayOfDate(d: Date){
  const dow=(d.getDay()+6)%7;
  const mon=new Date(d); mon.setDate(d.getDate()-dow); mon.setHours(0,0,0,0);
  return mon;
}
function weekKeyForDate(d: Date){ return d.getFullYear()+'-W'+String(isoWeekNumber(d)).padStart(2,'0'); }

function computeDashboardStats(){
  const days=DATA.weeklyPlanner.days||{};
  const isoList=Object.keys(days).sort();
  let totalAll=0, doneAll=0;
  const perSubject: Record<string, {total: number, done: number}>={}; Object.keys(SUBJ_LABELS).forEach(k=>perSubject[k]={total:0,done:0});
  const perWeekday=[0,1,2,3,4,5,6].map(()=>({total:0,done:0}));
  const weekMap: Record<string, {total: number, done: number, monday: Date, pct?: number}>={};
  const dailyDoneCount: Record<string, number>={};

  isoList.forEach(iso=>{
    const day=days[iso];
    if(!day || !day.tasks || !day.tasks.length) return;
    const d=new Date(iso+'T00:00:00');
    const dow=(d.getDay()+6)%7;
    const wk=weekKeyForDate(d);
    if(!weekMap[wk]) weekMap[wk]={total:0,done:0,monday:mondayOfDate(d)};
    let doneToday=0;
    day.tasks.forEach((t: any)=>{
      totalAll++;
      const cls=subjClass(t.text);
      if(perSubject[cls]) perSubject[cls].total++;
      else perSubject['subj-default'].total++;
      perWeekday[dow].total++;
      weekMap[wk].total++;
      if(t.done){
        doneAll++;
        if(perSubject[cls]) perSubject[cls].done++;
        else perSubject['subj-default'].done++;
        perWeekday[dow].done++;
        weekMap[wk].done++;
        doneToday++;
      }
    });
    dailyDoneCount[iso]=doneToday;
  });

  const weekKeys=Object.keys(weekMap).sort();
  let bestWeek: {key: string, pct: number, monday: Date} | null=null;
  weekKeys.forEach(k=>{
    const w=weekMap[k];
    w.pct= w.total? Math.round(w.done/w.total*100):0;
    if(w.total>0 && (!bestWeek || w.pct>bestWeek.pct)) bestWeek={key:k, pct:w.pct, monday:w.monday};
  });
  let streak=0;
  for(let i=weekKeys.length-1;i>=0;i--){
    const w=weekMap[weekKeys[i]];
    if(w.total>0 && (w.pct || 0)>=50) streak++;
    else break;
  }
  const weeksTracked=weekKeys.filter(k=>weekMap[k].total>0).length;

  return {totalAll, doneAll, pctAll: totalAll? Math.round(doneAll/totalAll*100):0,
    perSubject, perWeekday, weekMap, weekKeys, bestWeek, streak, weeksTracked, dailyDoneCount};
}

function heatLevel(n: number){
  if(!n) return 0;
  if(n===1) return 1;
  if(n<=3) return 2;
  if(n<=5) return 3;
  return 4;
}
const HEAT_COLORS=['#e8e2d4','#f4c9c0','#e8927a','#c0432c','#7a1f16'];

function computeWeeklyListAndHabitStats(){
  const wlByWeek = (DATA && DATA.weeklyPlanner && DATA.weeklyPlanner.weeklyListByWeek) || {};
  const habitsByWeek = (DATA && DATA.weeklyPlanner && DATA.weeklyPlanner.habitsByWeek) || {};

  // 1. Weekly List statistics across all recorded weeks
  let wlTotal = 0, wlDone = 0;
  const wlWeekList: { key: string, weekNum: number, year: number, total: number, done: number, pct: number }[] = [];

  Object.keys(wlByWeek).forEach(k => {
    const list = wlByWeek[k] || [];
    if (Array.isArray(list) && list.length > 0) {
      const total = list.length;
      const done = list.filter((it: any) => it.done).length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      wlTotal += total;
      wlDone += done;
      const m = k.match(/(\d{4})-W(\d+)/);
      const year = m ? parseInt(m[1]) : new Date().getFullYear();
      const weekNum = m ? parseInt(m[2]) : 1;
      wlWeekList.push({ key: k, weekNum, year, total, done, pct });
    }
  });

  // 2. Weekly Habits statistics across all recorded weeks
  let habitTotalChecks = 0, habitDoneChecks = 0;
  const habitWeekList: { key: string, weekNum: number, year: number, total: number, done: number, pct: number }[] = [];

  Object.keys(habitsByWeek).forEach(k => {
    const habits = habitsByWeek[k] || [];
    if (Array.isArray(habits) && habits.length > 0) {
      let total = 0, done = 0;
      habits.forEach((h: any) => {
        total += 7;
        done += (h.checks || []).filter(Boolean).length;
      });
      if (total > 0) {
        const pct = Math.round((done / total) * 100);
        habitTotalChecks += total;
        habitDoneChecks += done;
        const m = k.match(/(\d{4})-W(\d+)/);
        const year = m ? parseInt(m[1]) : new Date().getFullYear();
        const weekNum = m ? parseInt(m[2]) : 1;
        habitWeekList.push({ key: k, weekNum, year, total, done, pct });
      }
    }
  });

  // Top 5 sortings (descending by completion percentage, then total items, then weekNum)
  const top5Wl = [...wlWeekList].sort((a, b) => b.pct - a.pct || b.done - a.done || b.weekNum - a.weekNum).slice(0, 5);
  const top5Habits = [...habitWeekList].sort((a, b) => b.pct - a.pct || b.done - a.done || b.weekNum - a.weekNum).slice(0, 5);

  // Highest completion week description calculation
  let highestWeekInfo = { weekNum: 0, pct: 0, year: 0, type: '' };
  const allWeeksCombined: { weekNum: number, pct: number, year: number, type: string }[] = [];
  
  wlWeekList.forEach(w => {
    allWeeksCombined.push({ weekNum: w.weekNum, pct: w.pct, year: w.year, type: 'Weekly List' });
  });
  habitWeekList.forEach(h => {
    allWeeksCombined.push({ weekNum: h.weekNum, pct: h.pct, year: h.year, type: 'Weekly Habit' });
  });

  allWeeksCombined.sort((a, b) => b.pct - a.pct || b.weekNum - a.weekNum);
  if (allWeeksCombined.length > 0) {
    highestWeekInfo = allWeeksCombined[0];
  }

  return {
    wlTotal,
    wlDone,
    wlPct: wlTotal ? Math.round((wlDone / wlTotal) * 100) : 0,
    habitTotalChecks,
    habitDoneChecks,
    habitPct: habitTotalChecks ? Math.round((habitDoneChecks / habitTotalChecks) * 100) : 0,
    top5Wl,
    top5Habits,
    highestWeekInfo,
    hasData: (wlTotal > 0 || habitTotalChecks > 0)
  };
}

let dashActivityYear = new Date().getFullYear();
let dashWeekSpan: number | 'all' = 26;

function renderDashboard(el: HTMLElement){
  if(DATA && DATA.flags && !DATA.flags.dashView){
    DATA.flags.dashView = true;
    awardCoins(15, 'Explored Dashboard analytics!');
    saveData();
  }
  checkDashboardAchievements();

  const s=computeDashboardStats();
  const wlHabitStats=computeWeeklyListAndHabitStats();
  const longestStreak=computeLongestStreak();
  const currentStreak=computeStreak();

  // Top 5 Weekly List bar chart columns
  const top5WlBarsHtml = wlHabitStats.top5Wl.length ? wlHabitStats.top5Wl.map((w, idx) => `
    <div class="top5-col">
      <div class="top5-pct">${w.pct}%</div>
      <div class="top5-track"><div class="top5-fill wl" style="height:${Math.max(6, w.pct)}%;"></div></div>
      <div class="top5-rank">#${idx + 1}</div>
      <div class="top5-label">Week ${w.weekNum}</div>
      <div class="top5-sublabel">${w.done}/${w.total} goals</div>
    </div>`).join('') : `<div class="dash-empty" style="width:100%; text-align:center;">No Weekly List data yet. Add goals in Weekly Planner to see rankings!</div>`;

  // Top 5 Weekly Habits bar chart columns
  const top5HabitBarsHtml = wlHabitStats.top5Habits.length ? wlHabitStats.top5Habits.map((h, idx) => `
    <div class="top5-col">
      <div class="top5-pct">${h.pct}%</div>
      <div class="top5-track"><div class="top5-fill habit" style="height:${Math.max(6, h.pct)}%;"></div></div>
      <div class="top5-rank">#${idx + 1}</div>
      <div class="top5-label">Week ${h.weekNum}</div>
      <div class="top5-sublabel">${h.done}/${h.total} checks</div>
    </div>`).join('') : `<div class="dash-empty" style="width:100%; text-align:center;">No Weekly Habit data yet. Track habits in Weekly Planner to see rankings!</div>`;

  // subject cards (all-time study history across all recorded days)
  const subjHtml=Object.keys(SUBJ_LABELS).map(k=>{
    const st=s.perSubject[k];
    const pct= st.total? Math.round(st.done/st.total*100):0;
    return `<div class="dash-subj-card">
      <div class="dash-subj-name">${SUBJ_LABELS[k]}</div>
      <div class="dash-subj-count">${st.done} / ${st.total} tasks · ${pct}%</div>
      <div class="dash-subj-bar-outer"><div class="dash-subj-bar-inner" style="width:${pct}%; background:${SUBJ_TT_COLOR[k]};"></div></div>
    </div>`;
  }).join('');

  // Continuous multi-week timeline for EACH WEEK (rich multi-column view)
  const today = new Date();
  const thisMon = mondayOfDate(today);

  let numWeeks = typeof dashWeekSpan === 'number' ? dashWeekSpan : 52;
  if (dashWeekSpan === 'all') {
    if (s.weekKeys.length > 0) {
      const firstRecordedMon = s.weekMap[s.weekKeys[0]]?.monday || thisMon;
      const diffWeeks = Math.max(26, Math.ceil((thisMon.getTime() - firstRecordedMon.getTime()) / (7 * 24 * 3600 * 1000)) + 1);
      numWeeks = Math.min(104, diffWeeks);
    } else {
      numWeeks = 26;
    }
  }

  const displayWeeks: { key: string, monday: Date, weekNum: number, total: number, done: number, pct: number, hasData: boolean, isCurrent: boolean }[] = [];
  const startMon = new Date(thisMon);
  startMon.setDate(startMon.getDate() - (numWeeks - 1) * 7);

  let curM = new Date(startMon);
  while (curM <= thisMon) {
    const wkKey = weekKeyForDate(curM);
    const wData = s.weekMap[wkKey] || { total: 0, done: 0, monday: new Date(curM), pct: 0 };
    const wkNum = isoWeekNumber(curM);
    const isCurrent = (curM.getTime() === thisMon.getTime());
    const pct = wData.total ? Math.round((wData.done / wData.total) * 100) : 0;
    displayWeeks.push({
      key: wkKey,
      monday: new Date(curM),
      weekNum: wkNum,
      total: wData.total,
      done: wData.done,
      pct,
      hasData: wData.total > 0,
      isCurrent
    });
    curM.setDate(curM.getDate() + 7);
  }

  const maxVol = Math.max(1, ...displayWeeks.map(w => w.total));
  const weekBarsHtml = displayWeeks.map(w => {
    const totalH = w.hasData ? Math.max(14, Math.round((w.total / maxVol) * 108)) : 8;
    const doneH = w.hasData ? Math.max(w.done > 0 ? 4 : 0, Math.round(totalH * (w.total ? w.done / w.total : 0))) : 0;
    const sundayDate = new Date(w.monday);
    sundayDate.setDate(sundayDate.getDate() + 6);
    const tooltip = w.hasData 
      ? `Week ${w.weekNum} (${fmtDMY(w.monday).slice(0,5)} – ${fmtDMY(sundayDate).slice(0,5)}): ${w.done}/${w.total} tasks completed (${w.pct}%)`
      : `Week ${w.weekNum} (${fmtDMY(w.monday).slice(0,5)} – ${fmtDMY(sundayDate).slice(0,5)}): No tasks scheduled`;

    return `<div class="dwc-col ${w.isCurrent ? 'is-current' : ''} ${!w.hasData ? 'empty-week' : ''}" title="${tooltip}">
      <div class="dwc-pct">${w.hasData ? w.pct + '%' : '-'}</div>
      <div class="dwc-bar-outer ${!w.hasData ? 'empty' : ''}" style="height:${totalH}px;">
        ${w.hasData ? `<div class="dwc-bar-inner" style="height:${doneH}px;"></div>` : ''}
      </div>
      <div class="dwc-date">${fmtDMY(w.monday).slice(0,5)}</div>
      <div class="dwc-week-badge">${w.isCurrent ? '★NOW' : 'W' + w.weekNum}</div>
    </div>`;
  }).join('');

  // activity heatmap for selected year (01/01/YYYY to 31/12/YYYY)
  const yearStart=new Date(dashActivityYear, 0, 1);
  const yearEnd=new Date(dashActivityYear, 11, 31);
  const startDow=(yearStart.getDay()+6)%7;
  const firstMon=new Date(yearStart);
  firstMon.setDate(yearStart.getDate()-startDow);

  const heatWeeks: Date[]=[];
  let currMon=new Date(firstMon);
  while(currMon<=yearEnd || (currMon.getFullYear()===dashActivityYear && currMon.getMonth()===11)){
    heatWeeks.push(new Date(currMon));
    currMon.setDate(currMon.getDate()+7);
  }

  let yearTasksDone=0;
  let heatHtml='';
  heatWeeks.forEach(mon=>{
    for(let d=0; d<7; d++){
      const dt=new Date(mon); dt.setDate(mon.getDate()+d);
      const inThisYear=(dt.getFullYear()===dashActivityYear);
      if(!inThisYear){
        heatHtml+=`<div class="dh-cell" style="background:transparent; border:1px dashed rgba(167,123,202,.2);" title="${fmtDMY(dt)} (outside year ${dashActivityYear})"></div>`;
      } else {
        const iso=isoDate(dt);
        const cnt=s.dailyDoneCount[iso]||0;
        yearTasksDone+=cnt;
        const lvl=heatLevel(cnt);
        heatHtml+=`<div class="dh-cell" style="background:${HEAT_COLORS[lvl]}; border:1px solid rgba(0,0,0,.08);" title="${fmtDMY(dt)}: ${cnt} task${cnt===1?'':'s'} completed"></div>`;
      }
    }
  });

  // completion by weekday
  (s.perWeekday as any[]).forEach(w=>{ w.pct = w.total? Math.round(w.done/w.total*100):0; });
  let bestDow=-1, bestPct=-1;
  (s.perWeekday as any[]).forEach((w,i)=>{ if(w.total>0 && w.pct>bestPct){bestPct=w.pct; bestDow=i;} });
  const completionInsight = bestDow>=0
    ? `${DOWNAMES[bestDow]} is your highest completion day — ${bestPct}% of tasks scheduled are completed.`
    : 'Not enough data yet — complete more tasks to see insights.';
  const compBarsHtml=(s.perWeekday as any[]).map((w,i)=>`
    <div class="dwk-col">
      <div class="dwk-pct">${w.pct}%</div>
      <div class="dwk-track"><div class="dwk-fill" style="height:${w.pct}%;"></div></div>
      <div class="dwk-label">${DOWSHORT[i]}</div>
    </div>`).join('');

  // distribution by weekday
  const totalDoneAll=s.perWeekday.reduce((a,w)=>a+w.done,0);
  let distDow=-1, distPct=-1;
  const distVals=(s.perWeekday as any[]).map(w=> totalDoneAll? Math.round(w.done/totalDoneAll*100):0);
  distVals.forEach((v,i)=>{ if(totalDoneAll>0 && v>distPct){distPct=v; distDow=i;} });
  const distInsight = distDow>=0
    ? `${DOWNAMES[distDow]} is your busiest day — ${distPct}% of all completed tasks happen on this day.`
    : 'Not enough data yet — complete more tasks to see your distribution.';
  const distBarsHtml=distVals.map((v,i)=>`
    <div class="dwk-col">
      <div class="dwk-pct">${v}%</div>
      <div class="dwk-track"><div class="dwk-fill" style="height:${v}%;"></div></div>
      <div class="dwk-label">${DOWSHORT[i]}</div>
    </div>`).join('');

  el.innerHTML=`<div class="window dash-window"><div class="win-body">
    <h2 class="sec">📊 DASHBOARD</h2>
    <div class="dash-stat-row">
      <div class="dash-stat-card">
        <div class="dsc-big">${s.totalAll}</div>
        <div class="dsc-label">TOTAL TASKS</div>
        <div class="dsc-sub">${s.doneAll} of ${s.totalAll} tasks completed (${s.pctAll}%)</div>
      </div>
      <div class="dash-stat-card">
        <div class="dsc-big">${wlHabitStats.wlPct}%</div>
        <div class="dsc-label">WEEKLY LIST COMPLETION</div>
        <div class="dsc-sub">${wlHabitStats.wlDone} of ${wlHabitStats.wlTotal} goals completed</div>
      </div>
      <div class="dash-stat-card">
        <div class="dsc-big">${wlHabitStats.habitPct}%</div>
        <div class="dsc-label">WEEKLY HABIT COMPLETION</div>
        <div class="dsc-sub">${wlHabitStats.habitDoneChecks} of ${wlHabitStats.habitTotalChecks} checks completed</div>
      </div>
      <div class="dash-stat-card">
        <div class="dsc-big">${longestStreak} <span style="font-size:16px;">DAYS</span></div>
        <div class="dsc-label">LONGEST STREAK</div>
        <div class="dsc-sub">All-time study record</div>
      </div>
      <div class="dash-stat-card">
        <div class="dsc-big">${currentStreak} <span style="font-size:16px;">DAYS</span></div>
        <div class="dsc-label">CURRENT STREAK</div>
        <div class="dsc-sub">Active consecutive days</div>
      </div>
    </div>

    <div class="dash-section">
      <div class="dash-section-title">📚 BY SUBJECT (ALL-TIME HISTORY)</div>
      <div class="dash-insight">Cumulative breakdown across your entire study history (${s.totalAll} tasks scheduled, ${s.doneAll} completed).</div>
      <div class="dash-subject-grid">${subjHtml}</div>
    </div>

    <div class="dash-section">
      <div class="dash-section-head">
        <div class="dash-section-title" style="margin:0;">📅 EACH WEEK (${displayWeeks.length} WEEKS)</div>
        <div class="dash-week-filters" id="dashWeekFilters">
          <button data-span="16" class="${dashWeekSpan===16?'active':''}">16W</button>
          <button data-span="26" class="${dashWeekSpan===26?'active':''}">26W (6M)</button>
          <button data-span="52" class="${dashWeekSpan===52?'active':''}">52W (1Y)</button>
          <button data-span="all" class="${dashWeekSpan==='all'?'active':''}">All</button>
        </div>
      </div>
      <div class="dash-insight">Bar height is that week's total task volume; green fill shows completed tasks. Hover over any column for details.</div>
      <div class="dash-week-chart" id="dashWeekChart">${weekBarsHtml}</div>
    </div>

    <div class="dash-section">
      <div class="dash-section-head">
        <div class="dash-section-title" style="margin:0;">🔥 ACTIVITY (01/01/${dashActivityYear} – 31/12/${dashActivityYear})</div>
        <div class="dash-year-nav">
          <button id="actPrevYear">‹ ${dashActivityYear - 1}</button>
          <span class="act-curr-year">Year ${dashActivityYear}</span>
          <button id="actNextYear">${dashActivityYear + 1} ›</button>
        </div>
      </div>
      <div class="dash-insight">${yearTasksDone} task${yearTasksDone===1?'':'s'} completed in ${dashActivityYear} (from 01/01/${dashActivityYear} to 31/12/${dashActivityYear}).</div>
      <div class="dash-heatmap-wrap"><div class="dash-heatmap">${heatHtml}</div></div>
      <div class="dash-heat-legend">Less <span style="background:${HEAT_COLORS[0]};"></span><span style="background:${HEAT_COLORS[1]};"></span><span style="background:${HEAT_COLORS[2]};"></span><span style="background:${HEAT_COLORS[3]};"></span><span style="background:${HEAT_COLORS[4]};"></span> More</div>
    </div>

    <div class="dash-section">
      <div class="dash-section-title">✅ COMPLETION BY WEEKDAY</div>
      <div class="dash-insight">${completionInsight}</div>
      <div class="dash-weekday-chart green">${compBarsHtml}</div>
    </div>

    <div class="dash-section">
      <div class="dash-section-title">📈 DISTRIBUTION BY WEEKDAY</div>
      <div class="dash-insight">${distInsight}</div>
      <div class="dash-weekday-chart red">${distBarsHtml}</div>
    </div>

    <div class="dash-section">
      <div class="dash-section-title">🏆 TOP 5 WEEKLY LIST & TOP 5 WEEKLY HABIT</div>
      <div class="dash-insight">Ranking weeks with the highest Weekly List and Weekly Habit completion rates.</div>
      
      <div class="top5-grid">
        <div class="top5-card">
          <div class="top5-title">🎯 TOP 5 WEEKLY LIST</div>
          <div class="top5-chart">${top5WlBarsHtml}</div>
        </div>

        <div class="top5-card">
          <div class="top5-title">⭐ TOP 5 WEEKLY HABIT</div>
          <div class="top5-chart">${top5HabitBarsHtml}</div>
        </div>
      </div>
    </div>
  </div></div>`;

  const prevBtn=document.getElementById('actPrevYear');
  if(prevBtn) prevBtn.onclick=()=>{ dashActivityYear--; renderDashboard(el); };
  const nextBtn=document.getElementById('actNextYear');
  if(nextBtn) nextBtn.onclick=()=>{ dashActivityYear++; renderDashboard(el); };

  el.querySelectorAll('#dashWeekFilters button').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const sp = (btn as HTMLElement).dataset.span;
      dashWeekSpan = sp === 'all' ? 'all' : parseInt(sp || '26');
      renderDashboard(el);
    };
  });

  const weekChartEl = document.getElementById('dashWeekChart');
  if (weekChartEl) {
    weekChartEl.scrollLeft = weekChartEl.scrollWidth;
  }
}

/* ---------- TIME TABLE (accurate proportional timeline, no 30-min alignment bugs) ---------- */
const TT_START_HOUR=6, TT_END_HOUR=23, TT_PX_PER_MIN=1.2, TT_TOP_PAD=16;
function renderTimetable(el: HTMLElement){
  const dates=weekDates(weekOffset);
  const mon=dates[0], sun=dates[6];
  const wn=isoWeekNumber(mon);
  el.innerHTML=`
  <div class="window" style="border-color:var(--blue);"><div class="win-body">
    <div class="wp-top">
      <h2 class="sec" style="margin:0;">⏰ TIME TABLE</h2>
      <div class="week-nav">
        <button id="ttPrev">‹ PREV WEEK</button>
        <span>Week ${wn} · ${fmtDMY(mon)} – ${fmtDMY(sun)}</span>
        <button id="ttNext">NEXT WEEK ›</button>
      </div>
    </div>
    <div style="overflow-x:auto;">
      <div style="min-width:820px;">
        <div class="tt-outer">
          <div class="tt-headrow"><div>Time</div>${dates.map((d,i)=>`<div>${DOWSHORT[i]}<br>${fmtDMY(d).slice(0,5)}</div>`).join('')}</div>
          <div class="tt-body" id="ttBody"></div>
        </div>
      </div>
    </div>
    <div style="margin-top:14px; font-size:17px; color:var(--brown-text);">🟩 Breaks are only auto-filled in the gap <b>between two tasks you've already entered</b> — never before the first one or after the last one. Fill in start/end times in the Weekly Planner to see them appear here.</div>
  </div></div>`;
  document.getElementById('ttPrev')!.onclick=()=>{weekOffset--; renderTimetable(el);};
  document.getElementById('ttNext')!.onclick=()=>{weekOffset++; renderTimetable(el);};
  buildTimetableGrid(dates);
}
function timeToMin(t: string){ if(!t) return null; const parts=t.split(':'); return parseInt(parts[0])*60+parseInt(parts[1]); }
function buildTimetableGrid(dates: Date[]){
  const body=document.getElementById('ttBody');
  if(!body) return;
  const totalMin=(TT_END_HOUR-TT_START_HOUR)*60;
  const heightPx=totalMin*TT_PX_PER_MIN + TT_TOP_PAD;
 
  const dayBlocks=dates.map(d=>{
    const iso=isoDate(d);
    const day=DATA.weeklyPlanner.days[iso];
    let tasks=(day?day.tasks:[]).filter((t: any)=>t.start&&t.end&&timeToMin(t.end)!>timeToMin(t.start)!);
    tasks=tasks.slice().sort((a: any,b: any)=>timeToMin(a.start)!-timeToMin(b.start)!);
    const blocks: any[]=[];
    tasks.forEach((t: any,idx: number)=>{
      const s=timeToMin(t.start)!, e=timeToMin(t.end)!;
      if(idx>0){
        const prevEnd=timeToMin(tasks[idx-1].end)!;
        if(s>prevEnd+4){
          blocks.push({start:prevEnd,end:s,label:'☕ Break',rng:tasks[idx-1].end+' - '+t.start,cls:'subj-break'});
        }
      }
      blocks.push({start:s,end:e,label:(t.text||'(task)'),rng:t.start+' - '+t.end,cls:subjClass(t.text)});
    });
    return blocks;
  });
  const hasAnyTask=dayBlocks.some(b=>b.length>0);
 
  if(!hasAnyTask){
    body.innerHTML=`<div class="tt-empty-msg" style="grid-column:1/-1;">📭 No study times filled in yet. Go to <b>Weekly Planner</b> and enter a start/end time (□□:□□ - □□:□□) for each task — your exact schedule will automatically appear here.</div>`;
    body.style.height='';
    return;
  }
 
  // hour column
  let hourHtml=`<div class="tt-hourcol" style="height:${heightPx}px;">`;
  for(let h=TT_START_HOUR; h<=TT_END_HOUR; h++){
    hourHtml+=`<div class="tt-hourlabel" style="top:${TT_TOP_PAD+(h-TT_START_HOUR)*60*TT_PX_PER_MIN}px;">${String(h).padStart(2,'0')}:00</div>`;
  }
  hourHtml+='</div>';
 
  const dayHtml=dates.map((d,ci)=>{
    let inner=`<div class="tt-daycol" style="height:${heightPx}px; background-position:0 ${TT_TOP_PAD}px; background-size:100% ${60*TT_PX_PER_MIN}px;">`;
    dayBlocks[ci].forEach(b=>{
      const top=TT_TOP_PAD+(Math.max(b.start,TT_START_HOUR*60)-TT_START_HOUR*60)*TT_PX_PER_MIN;
      const h=Math.max(14,(b.end-Math.max(b.start,TT_START_HOUR*60))*TT_PX_PER_MIN);
      const showText=h>=30;
      const content=showText ? (b.label+'<span class="rng">'+b.rng+'</span>') : '';
      inner+=`<div class="tt-block" style="top:${top}px; height:${h}px; background:${SUBJ_TT_COLOR[b.cls]||'#eee'};" title="${escAttr(b.label)} (${b.rng})">${content}</div>`;
    });
    inner+='</div>';
    return inner;
  }).join('');
 
  body.innerHTML=hourHtml+dayHtml;
}
 
/* ---------- ACHIEVEMENTS ---------- */
function renderAch(el: HTMLElement){
  checkDashboardAchievements();
  const streak=computeStreak();
  const todayIso=isoDate(new Date());
  const thisWeekKey=weekKeyFor(0);
  el.innerHTML=`<div class="window" style="border-color:var(--purple);"><div class="win-body">
    <h2 class="sec">🏆 ACHIEVEMENTS · 🪙 ${DATA.coins} coins · ${streak}-day streak</h2>
    <div style="font-size:17px; color:var(--brown-text); margin:-4px 0 12px;">⏱️ Daily and weekly badges reset automatically — complete them again each new day/week to earn more coins!</div>
    <div class="ach-grid">
    ${ACHIEVEMENTS.map(a=>{
      let unlocked=false;
      if(a.id==='a25'||a.id==='a30'){ unlocked=!!(DATA.dailyAwardFlags[todayIso]&&DATA.dailyAwardFlags[todayIso][a.id]); }
      else if(a.id==='allday'){ unlocked=!!(DATA.dailyAwardFlags[todayIso]&&DATA.dailyAwardFlags[todayIso].allDone); }
      else if(a.id==='week'){ unlocked=!!DATA.weeklyAwardFlags[thisWeekKey]; }
      else if(a.id==='allweek'){ unlocked=!!DATA.weeklyAwardFlags['allweek-'+thisWeekKey]; }
      else if(a.id==='weekend'){ unlocked=!!(DATA.flags&&DATA.flags.weekendWarrior); }
      else if(a.id==='pomo10'){ unlocked=(DATA.pomoFocusCount||0)>=10; }
      else if(a.id==='firstNote'){ unlocked=!!(DATA.flags&&DATA.flags.firstNote); }
      else if(a.id==='firstBuy'){ unlocked=!!(DATA.flags&&DATA.flags.firstBuy); }
      else if(a.id==='collector5'){ unlocked=!!(DATA.flags&&DATA.flags.collector5); }
      else if(a.id==='collector10'){ unlocked=!!(DATA.flags&&DATA.flags.collector10); }
      else if(a.id==='dashView'){ unlocked=!!(DATA.flags&&DATA.flags.dashView); }
      else if(a.id==='dashTasks25'){ unlocked=!!(DATA.flags&&DATA.flags.dashTasks25); }
      else if(a.id==='dashHabit80'){ unlocked=!!(DATA.flags&&DATA.flags.dashHabit80); }
      else if(a.id==='dashTopRank'){ unlocked=!!(DATA.flags&&DATA.flags.dashTopRank); }
      else if(a.id==='dashFullWeek'){ unlocked=!!(DATA.flags&&DATA.flags.dashFullWeek); }
      else { const n=parseInt(a.id.slice(1)); unlocked=!!DATA.streakAwarded[n]; }
      return `<div class="ach-card ${unlocked?'':'locked'}"><div class="ic">${a.icon}</div><div><div class="tt">${a.title}</div><div class="rw">+${a.reward} coins</div></div></div>`;
    }).join('')}
    </div>
  </div></div>`;
}
 
/* ---------- NOTEBOOK ---------- */
let nbActiveFolder: string | null=null, nbActiveNote: string | null=null;
const HIGHLIGHT_COLORS=['#FFB800','#FF77B1','#a9d3ff','#bfe6bf','#d8b6ff'];
function renderNotebook(el: HTMLElement){
  const folders=DATA.notebook.folders;
  if(!nbActiveFolder) nbActiveFolder=folders[0].id;
  el.innerHTML=`<div class="window" style="border-color:var(--deepteal);"><div class="win-body">
  <h2 class="sec">📓 NOTEBOOK</h2>
  <div class="nb-layout">
    <div class="nb-folders">
      <div id="nbFolderList"></div>
      <button class="addtask-btn" id="nbAddFolder">+ New folder</button>
    </div>
    <div class="nb-editor" id="nbEditorWrap"></div>
  </div>
  </div></div>`;
  document.getElementById('nbAddFolder')!.onclick=()=>{
    const name=prompt('New folder name:','New folder');
    if(!name) return;
    folders.push({id:'f'+Date.now(), name, notes:[]});
    saveData(); renderNotebook(el);
  };
  renderNbFolderList();
  renderNbEditor();
}
function renderNbFolderList(){
  const box=document.getElementById('nbFolderList');
  if(!box) return;
  const folders=DATA.notebook.folders;
  box.innerHTML=folders.map((f: any)=>`
    <div>
      <div class="nb-folder ${f.id===nbActiveFolder?'active':''}" data-id="${f.id}">📁 ${escAttr(f.name)}</div>
      <div class="nb-note-list" style="${f.id===nbActiveFolder?'':'display:none;'}">
        ${f.notes.map((n: any)=>`<div class="nb-note-item ${n.id===nbActiveNote?'active':''}" data-fid="${f.id}" data-nid="${n.id}"><span>📄 ${escAttr(n.title||'(untitled)')}</span><button class="del-x" data-delfid="${f.id}" data-delnid="${n.id}">✖</button></div>`).join('')}
        <div class="nb-note-item" data-newnote="${f.id}" style="color:var(--tan);">+ New note</div>
      </div>
    </div>`).join('');
  box.querySelectorAll('.nb-folder').forEach(d=>((d as HTMLElement).onclick=()=>{ nbActiveFolder=(d as HTMLElement).dataset.id!; nbActiveNote=null; renderNbFolderList(); renderNbEditor(); }));
  box.querySelectorAll('.nb-note-item[data-nid] span').forEach(sp=>((sp as HTMLElement).onclick=()=>{ const item=(sp as HTMLElement).closest('.nb-note-item') as HTMLElement; nbActiveFolder=item.dataset.fid!; nbActiveNote=item.dataset.nid!; renderNbFolderList(); renderNbEditor(); }));
  box.querySelectorAll('.del-x').forEach(b=>((b as HTMLElement).onclick=(e)=>{
    e.stopPropagation();
    const f=folders.find((x: any)=>x.id===(b as HTMLElement).dataset.delfid);
    if(!f) return;
    f.notes=f.notes.filter((n: any)=>n.id!==(b as HTMLElement).dataset.delnid);
    if(nbActiveNote===(b as HTMLElement).dataset.delnid) nbActiveNote=null;
    saveData(); renderNbFolderList(); renderNbEditor();
  }));
  box.querySelectorAll('[data-newnote]').forEach(d=>((d as HTMLElement).onclick=()=>{
    const f=folders.find((x: any)=>x.id===(d as HTMLElement).dataset.newnote);
    const note={id:'n'+Date.now(), title:'New note', html:''};
    f.notes.push(note); nbActiveFolder=f.id; nbActiveNote=note.id;
    if(!DATA.flags.firstNote){ DATA.flags.firstNote=true; awardCoins(15,'Wrote your first note!'); }
    saveData(); renderNbFolderList(); renderNbEditor();
  }));
}
function renderNbEditor(){
  const wrap=document.getElementById('nbEditorWrap');
  if(!wrap) return;
  const folder=DATA.notebook.folders.find((f: any)=>f.id===nbActiveFolder);
  const note=folder ? folder.notes.find((n: any)=>n.id===nbActiveNote) : null;
  if(!note){ wrap.innerHTML=`<div class="empty" style="color:var(--brown-text);">Select or create a note to start writing ✎</div>`; return; }
  wrap.innerHTML=`
    <input class="nb-title-input" id="nbTitle" value="${escAttr(note.title)}">
    <div class="nb-toolbar">
      <button data-cmd="bold"><b>B</b></button>
      <button data-cmd="italic"><i>I</i></button>
      <select id="nbSize">
        <option value="2">Small</option><option value="4" selected>Medium</option><option value="6">Large</option>
      </select>
      <input type="color" id="nbColor" value="#2b2117" title="Text color">
      ${HIGHLIGHT_COLORS.map(c=>`<button class="hl-swatch" data-hl="${c}" style="background:${c};" title="Highlight"></button>`).join('')}
      <button class="hl-swatch hl-clear" id="nbClearHl" title="Remove highlight">✖</button>
      <button id="nbFade" style="opacity:.6;">Fade</button>
    </div>
    <div class="nb-content" id="nbContent" contenteditable="true">${note.html||''}</div>
  `;
  (document.getElementById('nbTitle') as HTMLInputElement).oninput=(e)=>{ note.title=(e.target as HTMLInputElement).value; };
  (document.getElementById('nbTitle') as HTMLInputElement).onblur=()=>{ saveData(); renderNbFolderList(); };
  const content=document.getElementById('nbContent')!;
  content.oninput=()=>{ note.html=content.innerHTML; };
  content.onblur=()=>saveData();
  wrap.querySelectorAll('[data-cmd]').forEach(b=>((b as HTMLElement).onclick=()=>{ document.execCommand((b as HTMLElement).dataset.cmd!,false,null as any); content.focus(); }));
  (document.getElementById('nbSize') as HTMLSelectElement).onchange=(e)=>{ document.execCommand('fontSize',false,(e.target as HTMLSelectElement).value); content.focus(); };
  (document.getElementById('nbColor') as HTMLInputElement).oninput=(e)=>{ document.execCommand('foreColor',false,(e.target as HTMLInputElement).value); };
  wrap.querySelectorAll('.hl-swatch[data-hl]').forEach(b=>((b as HTMLElement).onclick=()=>{ document.execCommand('hiliteColor',false,(b as HTMLElement).dataset.hl); content.focus(); }));
  document.getElementById('nbClearHl')!.onclick=()=>{
    document.execCommand('hiliteColor',false,'transparent');
    document.execCommand('backColor',false,'transparent');
    content.focus();
  };
  document.getElementById('nbFade')!.onclick=()=>{ document.execCommand('foreColor',false,'#999999'); content.focus(); };
}
 
/* ---------- GALLERY ---------- */
function buildGalleryCatalog(){
  const cats=[
    {cat:'camera', emojis:['📷','📸','🎞️','🔭'], names:['Retro film camera','Mini pink polaroid','Vintage gold camera','Y2K zoom lens']},
    {cat:'shoes', emojis:['👟','🥾','🩴','⛸️','🧦'], names:['Y2K sneakers','Retro boots','Beach sandals','Roller skates','Rainbow toe socks']},
    {cat:'phones', emojis:['📱','📟','🔮','⌨️','🎗️'], names:['Silver flip phone','Retro pager','Transparent phone','Sparkly phone case','Phone charm strap']},
    {cat:'glasses', emojis:['🕶️','👓','🥽','🤿'], names:['Mini oval glasses','Ruby-tinted glasses','Retro round glasses','Chunky gold-rim glasses']},
    {cat:'keychains', emojis:['🧸','💗','⭐','💿','🟨'], names:['Teddy bear keychain','Heart keychain','Neon star keychain','CD keychain','Gold block keychain']},
    {cat:'bags', emojis:['🎒','👛','👜','🧺'], names:['Y2K backpack','Kiss-lock purse','Lazy crossbody bag','Clear jelly bag']},
    {cat:'watches_audio', emojis:['⌚','⏱️','🎧','💿','📻','💽'], names:['Teal digital watch','Limited gold watch','Ear-cup headphones','Portable CD player','Retro walkman','Mini vinyl disc']},
    {cat:'hair', emojis:['🎗️','📎','🦋','🧵'], names:['Denim scrunchie','Butterfly hair clip','Plastic butterfly clip','Wool bobo bow']},
    {cat:'pets', emojis:['🐥','🐱','🐉','🐹','🐰','🐶','🐢','🐧','🦊','🐼','🦄','🐸','🦉','🐙','👻','🤖'], names:['Pixel baby chick','Pixel kitten','Pixel baby dragon','Tama-hamster','Bouncy bunny pet','Pixel puppy','Shelly the turtle','Waddle penguin pet','Pixel fox cub','Baby panda pet','Sparkle unicorn pet','Pixel froggy','Night owl pet','Inky octopus pet','Ghosty companion','Robo-pet 3000']},
    {cat:'mystery', emojis:['🥚'], names:['Mystery egg']},
    {cat:'decor', emojis:['🌈','✨','🪩','🦋','🌟','🎀','🎸'], names:['Pixel rainbow','Sparkle effect','Disco ball','Wall butterfly','Neon star','Bow charm','Mini guitar']},
  ];
  const items: any[]=[];
  let id=1;
  const priceSeed=[80,30,1300,320,860,150,120,550,35,650,1200,20,60,410,210,930,78,1800,8,3,12,40,300,600,260,180,150,820,2000,970,580,1100,48,230,15,10,340,600,600,1600,260,500,520,540];
  cats.forEach(c=>{
    c.emojis.forEach((em,i)=>{
      const price = priceSeed[(id-1)%priceSeed.length] || (50+id*10);
      items.push({id:'g'+id, cat:c.cat, emoji:em, name:c.names[i]||c.cat, price: Math.min(2000, Math.max(5,price))});
      id++;
    });
  });
  return items;
}
const GALLERY_CATALOG=buildGalleryCatalog();
let galFilter='all';
function renderGallery(el: HTMLElement){
  const cats=['all',...new Set(GALLERY_CATALOG.map(i=>i.cat))];
  el.innerHTML=`<div class="window" style="border-color:var(--moss);"><div class="win-body">
  <h2 class="sec">🛍️ GALLERY · 🪙 ${DATA.coins}</h2>
  <div class="gal-tabs" id="galTabs">
    ${cats.map(c=>`<button data-c="${c}" class="${c===galFilter?'active':''}">${c==='all'?'ALL':c.toUpperCase()}</button>`).join('')}
  </div>
  <div class="gal-grid" id="galGrid"></div>
  <div class="showcase-label">DISPLAY CASE</div>
  <div class="showcase" id="showcase"></div>
  </div></div>`;
  document.querySelectorAll('#galTabs button').forEach(b=>((b as HTMLElement).onclick=()=>{ galFilter=(b as HTMLElement).dataset.c!; renderGallery(el); }));
  renderGalGrid();
  renderShowcase();
}
function renderGalGrid(){
  const grid=document.getElementById('galGrid');
  if(!grid) return;
  const items=GALLERY_CATALOG.filter(i=>galFilter==='all'||i.cat===galFilter);
  grid.innerHTML=items.map(i=>{
    const owned=DATA.gallery.owned.includes(i.id);
    return `<div class="gal-item">
      <div class="em">${i.emoji}</div>
      <div class="nm">${i.name}</div>
      <div class="pr">${i.price} coins</div>
      <button data-id="${i.id}" ${owned?'disabled':(DATA.coins<i.price?'disabled':'')}>${owned?'OWNED':'BUY'}</button>
    </div>`;
  }).join('');
  grid.querySelectorAll('button').forEach(b=>{
    if((b as HTMLButtonElement).disabled) return;
    (b as HTMLElement).onclick=()=>{
      const item=GALLERY_CATALOG.find(x=>x.id===(b as HTMLElement).dataset.id);
      if(DATA.coins<item.price){ toast('Not enough coins!'); return; }
      DATA.coins-=item.price;
      DATA.gallery.owned.push(item.id);
      if(!DATA.flags.firstBuy){ DATA.flags.firstBuy=true; awardCoins(15,'Bought your first item!'); }
      if(DATA.gallery.owned.length>=5 && !DATA.flags.collector5){ DATA.flags.collector5=true; awardCoins(55,'Collected 5 items!'); }
      if(DATA.gallery.owned.length>=10 && !DATA.flags.collector10){ DATA.flags.collector10=true; awardCoins(100,'Collected 10 items!'); }
      sfxCoin();
      saveData(); toast('Bought '+item.name+'! ✨');
      renderGalGrid(); renderShowcase();
      document.getElementById('coinCount')!.textContent=DATA.coins;
    };
  });
}
function renderShowcase(){
  const sc=document.getElementById('showcase');
  if(!sc) return;
  const owned=DATA.gallery.owned.map((id: string)=>GALLERY_CATALOG.find(i=>i.id===id)).filter(Boolean);
  if(!owned.length){
    sc.innerHTML=`<div class="empty">Your display case is empty — buy a few retro items to fill it up!</div>`;
    return;
  }
  const perRow=8;
  const rowCount=Math.max(2, Math.ceil((owned.length+2)/perRow));
  let html='';
  for(let r=0;r<rowCount;r++){
    html+='<div class="shelf-row">';
    for(let c=0;c<perRow;c++){
      const idx=r*perRow+c;
      if(owned[idx]) html+=`<div class="slot filled" title="${escAttr(owned[idx].name)}">${owned[idx].emoji}</div>`;
      else html+=`<div class="slot"></div>`;
    }
    html+='</div>';
  }
  sc.innerHTML=html;
}
 
/* ================= INIT ================= */
document.querySelectorAll('.badge[data-pixel]').forEach(b=>{
  const type=(b as HTMLElement).dataset.pixel!, color=(b as HTMLElement).dataset.color||'#FF1493', size=parseInt((b as HTMLElement).dataset.size||'22')||22;
  b.innerHTML=pixelIcon(type, color, Math.max(2,Math.round(size/7)));
});
 
initAuth();
