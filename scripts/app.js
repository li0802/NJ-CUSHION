'use strict';
const keyName='nj-cushion-v1';
function read(key,fallback){try{return JSON.parse(localStorage.getItem(keyName+key))??fallback}catch{return fallback}}
function save(key,data){try{localStorage.setItem(keyName+key,JSON.stringify(data));return true}catch{return false}}
const controlMessage=()=>mobile()?(prefs.flip?'左手下轨　右手上轨':'左手上轨　右手下轨'):'F 上轨　 J 下轨';
const defaults={pads:padSettings(),flip:false,member:1,diff:1,speed:1,music:94,fx:78,ui:60,timbre:0,shake:1,mixVersion:2,haptic:1,quality:1,brightness:92,laneAlpha:74,focus:false,split:50,skipGrip:false,autoDelay:true,mute:false,offset:0,less:matchMedia('(prefers-reduced-motion: reduce)').matches};
const savedPrefs=read('prefs',{});
const prefs={...defaults,...savedPrefs,pads:padSettings(savedPrefs.pads)};
// Upgrade the untouched old preset only. Preserve custom sliders, mute and calibration.
if(!savedPrefs.mixVersion && prefs.music===76 && prefs.fx===56 && prefs.ui===52){
  prefs.music=defaults.music;prefs.fx=defaults.fx;prefs.ui=defaults.ui;
}
// The old offset was a total delay. Never add hardware compensation to it twice.
if(savedPrefs.autoDelay===undefined && savedPrefs.offset)prefs.autoDelay=false;
let preparing=false,gripMask=0,loadToken=0,lastAuto=false,runDelay=0,countBeats=3;
let dirty=true,lastMenuFrame=-100,lastBuzz=-100;
const historyMap=read('records',{});
const favorites=new Set(read('favorites',[]));
let recent=read('recent',[]);
let seenLesson=read('lesson',Object.keys(historyMap).length>0);
let lesson=null,forceLesson=false,lastReview=null,priorScore=null,hotspot=null;
let posterURL='',posterJob=0;
const firstVisit=!seenLesson&&savedPrefs.diff===undefined&&!read('track',null);
const lastTrack=read('track',firstVisit?'hype-boy':null);
if(firstVisit){prefs.diff=0;save('track',lastTrack)}
let view='home',modal='',selected=Math.max(0,songs.findIndex(s=>s.id===lastTrack)),shortMode=read('shortMode',firstVisit),paused=false,buffer=null,game=null;
let resumeAt=0,starting=false,toastTimer,priorFocus,previousBest=false;
const current=()=>songs[selected];
const versionName=song=>song.id==='omg'?'原版':song.mix;
const songLabel=song=>[song.title,versionName(song)?.split(' · ')[0]].filter(Boolean).join(' · ');
const chartKey=()=>current().id+'/'+prefs.diff+'/'+(shortMode?'clip':'full');
const member=()=>crew[prefs.member];
const modeText=()=>shortMode?'短版练习':'完整版';
const fmtScore=v=>String(v).padStart(7,'0');
const newChart=()=>makeChart(current(),prefs.diff,shortMode);
function notify(message){
  $('toast').textContent=message; $('toast').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2800);
}
function configure(){
  const saved=save('prefs',prefs);save('shortMode',shortMode);sound.sync();$('stage').classList.toggle('quiet',prefs.less);
  $('stage').style.setProperty('--split',prefs.split+'%');
  dirty=true;return saved;
}
function square(action,glyph,label,cls=''){
  return `<button class="square ${cls}" data-act="${action}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`;
}
function topBar(){
  $('top').hidden=view==='run';
  if(view==='run')return;
  const song=current(), playing=sound.mode==='preview' && !prefs.mute;
  const back=`<button class="small back" data-act="home">${icon('arrow')}返回首页</button>`;
  const nowPlaying=`<button class="music ${playing?'spinning':''}" data-act="preview" title="${playing?'停止':'点击'}试听" aria-label="${playing?'停止':'开始'}试听 ${clean(songLabel(song))}">
    <span class="record"></span><span class="musicInfo"><strong>${clean(songLabel(song))}</strong>
    <small>${clean(song.artist)}</small></span>
    <span class="bars"><b></b><b></b><b></b><b></b></span></button>`;
  $('top').innerHTML=(view==='home'?nowPlaying:back)+`<div class="tools">
    ${square('mute',prefs.mute?'mute':'sound',prefs.mute?'打开声音':'静音')}
    ${square('settings','gear','设置')}
    ${fullButton()}
    </div>`;
}
function drawCast(){
  // The last value anchors the beam inside a solid part of all four GIF frames.
  const pose=[[7,52,15,51],[28,35,15.25,56],[50,26,17,48],[72,35,15.5,48],[93,52,14.9,62]];
  $('cast').innerHTML=crew.map((m,i)=>{
    const [x,y,h,anchor]=pose[i];
    return `<div class="pilot" style="z-index:${5-i};--x:${x}%;--y:${y}%;--w:${h*m.width/m.height}%;--ratio:${m.width}/${m.height};--delay:${-i*.55}s;--idle:${[2.51,2.02,2.88,2.37,2.69][i]}s;--tint:${m.color};--anchor:${anchor}%">
      <div class="figure"><div class="tail" aria-hidden="true"><b></b><b></b></div>
      <span class="cropped"><img alt="${m.name}" draggable="false" src="${prefs.less?m.src:m.gif}" style="${prefs.less?'':`width:${240/m.width*100}%;height:${240/m.height*100}%;left:${-m.x/m.width*100}%;top:${-m.y/m.height*100}%`}"></span>
      </div></div>`;
  }).join('');
}
function setView(next){
  closePop();view=next;dirty=true;
  if(next!=='run'){
    preparing=false;paused=false;buffer=null;
    lesson=null;forceLesson=false;$('skipLesson').hidden=true;
    fingers.clear();$('grip').hidden=true;$('grip').replaceChildren();
    if(next!=='results'){game=null;lastReview=null;hotspot=null;priorScore=null;previousBest=false}
    $('lead').removeAttribute('src');$('partner').removeAttribute('src');
  }
  if(next==='home'){$('scenery').style.removeProperty('background-image');delete $('scenery').dataset.scene}
  for(const id of ['home','select','run','results'])$(id).hidden=id!==next;
  $('stage').dataset.view=view;
  if(next==='select')setup();
  if(next==='results')showResults();
  topBar();resize();
}
function showSelect(){
  if(starting)return;
  sound.unlock();sound.preview(current());
  setView('select');
}
function setup(){
  const song=current(),hero=member(),chart=newChart(),best=historyMap[chartKey()];
  const scene=prepareScene(song.scene);
  if($('scenery').dataset.scene!==(song.scene||'bay')){
    $('scenery').style.backgroundImage='url("'+scene.src+'")';
    $('scenery').dataset.scene=song.scene||'bay';
  }
  const len=chart.duration, step=songs.length>1;
  const liked=favorites.has(song.id);
  const suggested=!seenLesson && song.id==='hype-boy' && prefs.diff===0 && shortMode;
  const record=best?`BEST  ${fmtScore(best.score)}  /  ${clean(best.rank)}${best.fullCombo||best.everFC?'　<b>全连</b>':''}`:controlMessage();
  if(!song.blob)save('track',song.id);
  const playing=sound.mode==='preview'&&!prefs.mute;
  $('select').innerHTML=`<div class="card board">
    <div class="cover" style="--hero:${hero.color}">
      <img class="miniLogo" src="${fileURL('art/title.png')}" alt="NJ CUSHION">
      <div class="vinyl"><div class="record"></div><div class="picture"><img src="${hero.src}" alt="${hero.name}"></div></div>
      <div class="nameTag">${icon('heart')}${hero.name}</div>
    </div>
    <div class="controls">
      <div class="pickerLine">
        <div class="eyebrow">TRACK ${pad(selected+1)} / ${pad(songs.length)}</div>
        <button class="library favorite" data-act="favorite" aria-pressed="${liked}">${icon('heart')}${liked?'已收藏':'收藏'}</button>
        <button class="library" data-act="library">${icon('note')}全部曲目</button>
      </div>
      <div class="songRow">
        ${step?square('prev','left','上一首','minibtn'):''}
        <div class="songCopy">
          <h2 title="${clean(song.title)}">${clean(song.title)}</h2>
          <p>${clean([song.artist,versionName(song),suggested?'新手推荐':''].filter(Boolean).join(' · '))}</p>
        </div>
        ${step?square('next','right','下一首','minibtn'):''}
        ${square('preview',playing?'pause':'play',playing?'停止试听':'试听','minibtn')}
      </div>
      <div class="row metadata"><span>${song.bpm} BPM</span><span>${timeText(len)}</span><span>${chart.notes.length} NOTES</span>
        <button data-act="import" class="import" ${sound.legacy?'hidden':''}>${icon('plus')}导入音乐</button>
      </div>
      <div class="row segment">${['完整版','短版练习'].map((n,i)=>`<button data-act="mode" data-i="${i}" aria-pressed="${shortMode===!!i}" class="tab ${shortMode===!!i?'active':''}">${n}</button>`).join('')}</div>
      <div class="row segment">${levels.map((l,i)=>`<button data-act="level" data-i="${i}" style="--pick:${l.color}" aria-pressed="${prefs.diff===i}" class="level ${prefs.diff===i?'active':''}">${l.name} <small>${icon('star')}${starsFor(song,i,shortMode)}</small></button>`).join('')}</div>
      <div class="sectionName">选择角色 <span>${record}</span></div>
      <div class="avatars">${crew.map((m,i)=>`<button data-act="member" data-i="${i}" style="--pick:${m.color}" aria-pressed="${i===prefs.member}" class="portrait ${i===prefs.member?'active':''}"><img src="${m.src}" alt="">${m.name}${i===prefs.member?icon('check'):''}</button>`).join('')}</div>
      <div class="row goRow">
        <button class="ordinary quick" data-act="auto">${icon('pad')}自动演示</button>
        <button class="primary" data-act="begin">${icon('play')}开始演出</button>
      </div>
    </div>
  </div>`;
}
function togglePreview(){
  if(sound.mode==='preview' && !prefs.mute)sound.stop(.1);
  else {prefs.mute=false;configure();sound.preview(current())}
  topBar();if(view==='select')setup();
}
function changeSong(step){
  selected=(selected+step+songs.length)%songs.length;
  if(!current().blob)save('track',current().id);
  sound.preview(current());setup();
}
function pop(type,title,html,closable=true){
  if(!modal)priorFocus=document.activeElement;
  modal=type;
  $('modal').innerHTML=`<div class="card pop ${type}"><h2>${title}</h2>${closable?`<button class="close" aria-label="关闭" data-act="close">${icon('close')}</button>`:''}${html}</div>`;
  $('modal').setAttribute('aria-label',title);
  $('modal').hidden=false;
  for(const el of [$('top'),$(view)])el.inert=true;
  $('modal').querySelector('button:not(.close)')?.focus({preventScroll:true});
}
function closePop(){
  if(!modal)return;
  if(padEdit)return finishPads(false);
  if(modal==='calibrate')endCalibration();
  if(modal==='poster'){
    posterJob++;
    if(posterURL)URL.revokeObjectURL(posterURL);
    posterURL='';
  }
  for(const el of [$('top'),$(view)])el.inert=false;
  $('modal').hidden=true;$('modal').innerHTML='';modal='';
  if(priorFocus?.isConnected)priorFocus.focus({preventScroll:true});
}
function help(){
  pop('help','玩法说明',`
    <div class="how">${icon('heart')}<p>${mobile()?`<strong>上轨爱心</strong>　按${prefs.flip?'右':'左'}半屏`:'<span class="key">F</span>　<strong>上轨爱心</strong>　也可以按 D'}</p></div>
    <div class="how">${icon('star')}<p>${mobile()?`<strong>下轨星星</strong>　按${prefs.flip?'左':'右'}半屏`:'<span class="key amber">J</span>　<strong>下轨星星</strong>　也可以按 K'}</p></div>
    <p>音符中心与判定圈重合时按下。带尾条的音符要按到尾端，竖线连接的两个音符要同时按。</p>
    <p>双押尽量同时按下。连续空击会扣能量、降分并断连。连续命中会触发 FEVER。${mobile()?'可以在设置里互换左右手，用耳机时建议先跟拍校准。':'鼠标可以点击上、下半屏，手机使用左右手分区。'}</p>
    <p class="info">${mobile()?'竖屏锁定时，请将手机向左转到横屏。点右上角暂停。':'空格 / Esc 暂停　·　Enter 确认　·　M 静音'}</p>
    <button class="primary" data-act="teach">${icon('pad')}互动教学 · Hype Boy</button>
    <button class="ordinary" data-act="select">${icon('play')}去选曲</button>`);
}
function records(){
  // Resolve old scores through their stable ID, including pre-update remix scores.
  const list=Object.entries(historyMap).map(([key,r])=>{
    const song=songs.find(s=>s.id===key.split('/')[0]);
    return song?{...r,title:songLabel(song)}:r;
  }).sort((a,b)=>b.when-a.when);
  pop('records','最佳成绩',list.length?`<div class="history">${list.map(r=>`<div class="entry"><div>${clean(r.title)}<small>${levels[r.diff].name} · ${r.mode} · ${r.accuracy.toFixed(2)}%</small></div>${fmtScore(r.score)} <em>${r.rank}</em></div>`).join('')}</div>`:`<p class="center">还没有记录，完成一次演出就能上榜。</p>`);
  if(!list.length)$('modal').firstElementChild.insertAdjacentHTML('beforeend','<button class="primary" data-act="select">去选曲</button>');
}
function unit(key){
  const v=prefs[key];return key==='offset'?(v>0?'+':'')+v+' ms':key==='speed'?v.toFixed(2)+'×':v+'%';
}
function settings(){
  const range=(name,key,min,max,step)=>`<label class="controlRow">${name}<input type="range" data-pref="${key}" min="${min}" max="${max}" step="${step}" value="${prefs[key]}"><output id="out-${key}">${unit(key)}</output></label>`;
  const choices=(name,key,values)=>`<fieldset class="choices"><legend>${name}</legend><div>${values.map((n,i)=>`<button type="button" data-act="option" data-key="${key}" data-i="${i}" aria-pressed="${prefs[key]===i}">${n}</button>`).join('')}</div></fieldset>`;
  const check=(name,key)=>`<label class="toggle">${name}<input type="checkbox" data-pref="${key}" ${prefs[key]?'checked':''}></label>`;
  pop('settings','游戏设置',`
    <div class="settingList" tabindex="0" aria-label="滑动查看更多设置">
    <button class="padEntry" data-act="editPads">${icon('pad')}<strong>${mobile()?'按键布局':'手机按键布局'}</strong><span>大小 · 位置 · 间距</span>${icon('next')}</button>
    ${range('音乐音量','music',0,100,1)}
    ${range('打击音量','fx',0,100,1)}
    ${range('界面音量','ui',0,100,1)}
    ${choices('打击音色','timbre',['街机','铃音','鼓点'])}
    <div class="hearRow" role="group" aria-label="打击试听">
      <span>试听</span>${['爱心','星星','双押'].map((label,i)=>`<button data-act="hear" data-i="${i}">${i!==1?icon('heart'):''}${i!==0?icon('star'):''}${label}</button>`).join('')}
    </div>
    ${sound.legacy?'<p class="info">当前使用原生播放器。部分浏览器只能播放音乐，无法同时播放打击音。</p>':''}
    ${choices('触觉反馈','haptic',['关闭','轻度','标准'])}
    ${typeof navigator.vibrate==='function'?'':'<p class="info">当前浏览器未提供震动，游玩时会自动跳过。</p>'}
    ${range('音符流速','speed',.75,1.75,.05)}
    ${range('左右分界','split',35,65,1)}
    <div id="splitDemo" aria-hidden="true"><span></span><span></span></div>
    <label class="toggle">左右手互换 <span id="flipNote">${prefs.flip?'左星星 · 右爱心':'左爱心 · 右星星'}</span><input type="checkbox" data-pref="flip" ${prefs.flip?'checked':''}></label>
    ${check('跳过横握引导','skipGrip')}
    ${sound.legacy?'':check('自动补偿音频输出延迟','autoDelay')}
    ${range('判定延迟','offset',-400,400,5)}
    <div class="calibrationRow"><p class="info">LATE 偏多就调大，EARLY 偏多就调小。切换耳机或自动补偿后建议重测。流速只影响画面。</p>
      ${sound.legacy?'':'<button class="library" data-act="calibrate">跟拍校准</button>'}</div>
    ${choices('背景震动','shake',['关闭','轻度','强烈'])}
    ${choices('画质','quality',['流畅','标准','高品质'])}
    ${range('背景亮度','brightness',10,100,1)}
    ${range('轨道不透明度','laneAlpha',30,100,1)}
    ${check('专注模式','focus')}
    <p class="info">专注模式会固定背景，压暗场景，减少拖尾和粒子。判定与得分不变。</p>
    ${check('减少闪光和背景动效','less')}
    </div>
    <div class="row goRow"><button class="ordinary" data-act="reset">恢复默认</button><button class="primary" data-act="close">完成</button></div>`);
  $('splitDemo').classList.toggle('flipped',prefs.flip);
  const list=$('modal').querySelector('.settingList');
  const indicate=()=>list.parentElement.classList.toggle('moreBelow',list.scrollTop+list.clientHeight<list.scrollHeight-4);
  list.addEventListener('scroll',indicate,{passive:true});indicate();
}
function option(key,value,button){
  if(!['timbre','haptic','quality','shake'].includes(key))return;
  prefs[key]=value;
  for(const el of button.parentElement.children)el.setAttribute('aria-pressed',el===button);
  configure();
  if(key==='timbre')hear(0);
  if(key==='haptic')buzz('plus',true);
  if(key==='quality')resize();
}
function hear(i){
  if(!prefs.fx || prefs.mute){notify('先打开声音并调高打击音量。');return}
  sound.strike(i===2?'sync':'plus',i%2);
  buzz(i===2?'sync':'plus',true);
}
function comparison(r){
  if(game.auto)return '自动演示 · 不计成绩';
  if(game.chart.review)return '片段练习 · 不计成绩';
  if(priorScore===null)return r.score?'首次上榜':'暂无历史最佳';
  const delta=r.score-priorScore;
  return delta?'比历史最佳 '+(delta>0?'+':'−')+Math.abs(delta).toLocaleString('en-US'):'追平历史最佳';
}
function resultTitle(r){
  if(game.auto)return '演示结束';
  if(game.chart.review)return '片段完成';
  return r.fullCombo?(r.good?'全连达成':'全部完美'):'演出结束';
}
function resultSpan(){
  if(game.chart.review)return '片段重练';
  return modeText();
}
function spanText(){
  if(!hotspot)return '';
  return timeText(game.chart.start+hotspot.a)+' – '+timeText(game.chart.start+hotspot.b);
}
function showResults(){
  const r=game.grade,h=member(),special=r.fullCombo&&!game.auto;
  const badge=special?r.good?'FULL COMBO':'ALL PERFECT':'';
  const metric=(title,value,cls='')=>`<div class="metric ${cls}"><span>${title}</span><strong>${value}</strong></div>`;
  const advise=game.auto?'看准音符中心，试试亲自挑战。':game.chart.review?'本次重练已结束，可返回原谱再挑战。':
    r.breaks?'连续空击会断连，跟着对应轨道按。':r.unsynced?'双押不同步 × '+r.unsynced+'，两边再靠近一点。':
    game.count===r.miss?'先试试轻松难度，音符进圈再按。':
    r.early>r.late+2?'偏早较多，稍等音符进圈。':r.late>r.early+2?'偏晚较多，试着提前一点按。':
    '击打中位偏差 '+(r.offset>0?'+':'')+r.offset+' ms';
  $('results').innerHTML=`<div class="card ticket ${special?r.good?'fc':'ap':''}">
    <div class="ticketTop">
      <h2>${resultTitle(r)} ${badge?' <em>'+badge+'</em>':''}</h2>
      <p><b>${clean(songLabel(current()))}</b> · ${levels[game.diff].name} · ${resultSpan()}</p>
    </div>
    <div class="ticketBody">
      <div class="cover award" style="--hero:${h.color}">
        <img src="${h.src}" draggable="false" alt="${h.name}"><strong class="grade">${r.rank}</strong>
        ${special?Array.from({length:8},(_,i)=>`<i aria-hidden="true" style="--i:${i};--x:${[8,31,73,82,13,62,23,80][i]}%;--y:${[19,4,9,37,45,72,78,68][i]}%">${icon(r.good?'heart':'star')}</i>`).join(''):''}
      </div>
      <div class="total">
        <div class="scoreHead">SCORE ${previousBest?'<em class="newBest">NEW RECORD</em>':''}</div>
        <div class="finalScore">${fmtScore(r.score)}</div>
        <span class="difference">${comparison(r)}</span>
      </div>
      <div class="keyStats">
        ${metric('准确率',r.accuracy.toFixed(2)+'%')}
        ${metric('MAX COMBO',r.combo)}
        ${metric('FEVER',r.bursts)}
      </div>
      <div class="counts">
        ${metric('PERFECT+',r.plus,'sun') + metric('PERFECT',r.perfect,'gold')}
        ${metric('GOOD',r.good,'mint') + metric('MISS',r.miss,'rose')}
        ${metric('EARLY',r.early) + metric('LATE',r.late)}
      </div>
    </div>
    <div class="debrief">
      ${hotspot?' <strong>'+(hotspot.count?'失误集中':'建议练习')+'　'+spanText()+'</strong>':''}<span>${advise}</span>
    </div>
    <div class="ticketActions">
      <button class="ordinary" data-act="select">${icon('note')}返回选曲</button>
      <button class="primary" data-act="begin">${icon('loop')}${game.auto?'亲自挑战':game.chart.review?'回到原谱':'再来一次'}</button>
      <button class="ordinary" data-act="review" ${hotspot?'':'disabled'}>${icon('pad')}练习失误片段</button>
      <button class="ordinary" data-act="poster">${icon('save')}保存成绩图片</button>
    </div>
  </div>`;
}

// Build a local, portrait-sized keepsake from the same scene and sprites.
// No screenshot, canvas pixels or score data leave the device.
async function drawPoster(){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=1080;canvas.height=1440;
  const run=game,song=current(),r=run.grade,m=member();
  const title=document.querySelector('h1 img'),bg=prepareScene(song.scene);
  const hero=m.still||loadArt(m.src);
  const note=songLabel(song),caption=comparison(r),mode=resultSpan();
  const mark=previousBest,complete=r.fullCombo&&!run.auto;
  const banner=run.auto?'AUTO PLAY':run.chart.review?'片段练习':complete?(r.good?'FULL COMBO':'ALL PERFECT'):'演出结束';
  await Promise.all([document.fonts?.ready,...[title,bg,hero].map(im=>im.decode?.().catch(()=>{}))]);
  ctx.imageSmoothingEnabled=false;ctx.lineJoin='round';
  function text(str,x,y,size,fill=INK,align='center',max=920,edge=0,face='Lilita'){
    ctx.font=`${size}px ${face},Smiley,sans-serif`;
    ctx.textAlign=align;ctx.textBaseline='middle';
    if(edge){ctx.lineWidth=edge;ctx.strokeStyle=INK;ctx.strokeText(str,x,y,max)}
    ctx.fillStyle=fill;ctx.fillText(str,x,y,max);
  }
  function panel(x,y,w,h,fill,edge=0){
    ctx.beginPath();
    if(ctx.roundRect)ctx.roundRect(x,y,w,h,Math.min(30,h*.21));else ctx.rect(x,y,w,h);
    ctx.fillStyle=fill;ctx.fill();
    if(edge){ctx.strokeStyle=INK;ctx.lineWidth=edge;ctx.stroke()}
  }
  function art(im,x,y,w,h){
    const iw=im.naturalWidth??im.width,ih=im.naturalHeight??im.height;
    if(!iw||!ih)return;
    const scale=Math.min(w/iw,h/ih);
    const pw=Math.round(iw*scale),ph=Math.round(ih*scale);
    ctx.drawImage(im,Math.round(x-pw/2),Math.round(y-ph/2),pw,ph);
  }
  panel(0,0,1080,1440,'#66caff');
  if(bg.naturalWidth){
    const scale=Math.max(1080/bg.naturalWidth,1440/bg.naturalHeight);
    const w=bg.naturalWidth*scale,h=bg.naturalHeight*scale;
    ctx.drawImage(bg,(1080-w)/2,1440-h,w,h);
  }
  for(let i=0;i<22;i++){
    const x=19+(i*197)%1037,y=21+(i*107)%316;
    ctx.fillStyle='#ffffffb9';
    ctx.fillRect(x-3,y-14,6,28);ctx.fillRect(x-14,y-3,28,6);
  }
  art(title,384,156,636,230);
  art(hero,868,169,294,265);
  panel(48,315,984,1010,INK);
  panel(48,299,984,1010,'#fffcff',12);
  text(note,540,398,82,INK,'center',888);
  text(levels[run.diff].name+'  ·  '+mode+'  ·  '+song.bpm+' BPM',540,474,41,'#7158a7');
  panel(99,541,294,305,m.color,9);
  for(let y=568;y<826;y+=26)for(let x=119;x<384;x+=26){
    ctx.fillStyle='#fff7';ctx.fillRect(x,y,5,5);
  }
  ctx.save();ctx.translate(246,692);ctx.rotate(-.09);
  text(r.rank,0,12,176,'#ff7caf','center',250,22);
  text(r.rank,0,0,176,'#ffe86b','center',250,18);ctx.restore();
  text('SCORE',448,587,34,'#7851a2','left',196,0,'Pixel');
  if(mark){
    panel(688,553,291,69,'#e33279');text('NEW RECORD',834,590,42,'white');
  }
  text(fmtScore(r.score),442,706,133,INK,'left',539);
  text(caption,448,803,40,'#68418e','left',530);
  panel(97,886,886,132,'#372260');
  const features=[['准确率',r.accuracy.toFixed(2)+'%'],['MAX COMBO',r.combo],['FEVER',r.bursts]];
  features.forEach(([label,n],i)=>{
    const x=246+294*i;
    text(label,x,924,33,'#efe6ff');text(n,x,978,53,'#ffe854');
  });
  const counts=[['PERFECT+',r.plus,'#ffe689'],['PERFECT',r.perfect,'#fff2bf'],['GOOD',r.good,'#bbf6fc'],
    ['MISS',r.miss,'#ffdaeb'],['EARLY',r.early,'#efe6ff'],['LATE',r.late,'#efe6ff']];
  counts.forEach(([label,n,fill],i)=>{
    const x=97+i%2*452,y=1045+77*Math.floor(i/2);
    panel(x,y,435,65,fill);
    text(label,x+25,y+35,37,INK,'left',248);text(n,x+409,y+35,42,INK,'right',132);
  });
  text(banner,540,1375,58,'#ffed78','center',720,13);
  art(stamps.heart,250,1368,65,60);art(stamps.star,830,1368,65,60);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(blob)resolve(blob);else reject(Error('图片编码失败'));
    canvas.width=canvas.height=1;
  },'image/png'));
}
async function savePoster(){
  if(!game||view!=='results'||modal)return;
  const job=++posterJob;
  pop('poster','成绩图片','<p class="center" id="painting">正在制作成绩图片…</p>');
  try{
    const blob=await drawPoster();
    if(modal!=='poster'||job!==posterJob)return;
    const url=posterURL=URL.createObjectURL(blob);
    $('painting').outerHTML=`<img id="scoreImage" src="${url}" alt="本次演出的成绩图片">
      <div class="posterControls"><p>手机可长按图片保存</p>
      <a href="${url}" download="NJ-CUSHION-${pad(selected+1)}-${game.score}.png" class="primary">${icon('save')}下载图片</a></div>`;
  }catch{
    if(job===posterJob && modal==='poster')$('painting').textContent='当前浏览器保存图片失败，可以回到结算页截图。';
  }
}

function buzz(kind,force=false){
  if(!prefs.haptic || !navigator.vibrate || (!force && game?.auto))return;
  const now=performance.now();
  if(!force && now-lastBuzz<58 && kind!=='fever')return;
  lastBuzz=now;
  const strong=prefs.haptic===2;
  const pulse=kind==='fever'?(strong?[19,22,17]:[11,19,9]):
    kind==='sync'||kind==='pair'?(strong?[15,14,12]:[9,12,7]):
    kind==='tail'?(strong?21:13):kind==='plus'?(strong?17:10):kind==='good'?(strong?7:4):(strong?12:7);
  try{navigator.vibrate(pulse)}catch{}
}
function rollTicks(g,t){
  // A soft repeating sound follows the held note, with no timer to outlive
  // an early release, pause, chart change or return to the menu.
  if(t<g.blockBefore)return;
  for(let lane=0;lane<2;lane++){
    const n=g.holds[lane];
    if(!n || n.owner===null || n.t+n.hold-t<.096)continue;
    const step=g.chart.beat*(g.chart.beat<.43?1:.5);
    const tick=Math.floor((t-n.t)/step);
    if(tick<1 || tick===(n.roll||0))continue;
    n.roll=tick;
    if(t-n.t-step*tick<.075)sound.strike('roll',lane,{progress:(t-n.t)/n.hold});
  }
}
function onJudge(kind,lane,note){
  if(kind==='miss' && note?.pair){
    // A partial chord still resolves the captured note. Let it fall away
    // quietly, without firing the success link or a second sound.
    const caught=game.chart.notes[note.other];
    if(caught.status===2 && caught.outcome!=='miss' && caught.judged===game.time){
      hitMotion(game,caught.lane,'single',caught);
    }
  }
  hitMotion(game,lane,kind,note);
  sound.strike(kind,lane,game);
  if(kind==='tap')return;
  if(kind==='fever'){buzz(kind);return}
  const pair=kind==='sync'||kind==='pair'||kind==='split';
  const miss=kind==='miss'||kind==='release';
  if(!miss && kind!=='wait' && kind!=='split')buzz(kind);
  cometSparks(lane,kind);
  if(pair){hitMotion(game,1-lane,kind);cometSparks(1-lane,kind)}
}
function playTime(event){return sound.position(event)-runDelay}
function updateLoad(info){
  if(!info||!starting||modal!=='loading'||info.id!==current().id)return;
  $('loadBar').style.width=(info.percent||3)+'%';
  $('loadInfo').textContent=info.stage+(info.percent?' · '+info.percent+'%':info.bytes?' · '+Math.round(info.bytes/1024)+' KB':'…');
}
function cancelLoad(){
  loadToken++;starting=false;sound.cancelLoad();sound.stop();closePop();
  if(view!=='select')setView('select');else setup();
}
async function begin(auto,review=null,teach=false){
  if(starting)return;
  sound.unlock();sound.stop();closePop();
  const song=current(),chart=review?reviewChart(newChart(),review):newChart(),ticket=++loadToken;
  lastReview=review;forceLesson=teach;
  if(!chart.notes.length){notify('这段没有可打的音符，请换一段音乐。');return}
  starting=true;lastAuto=auto;buffer=null;paused=true;
  const loading=setTimeout(()=>{
    if(!starting || ticket!==loadToken)return;
    pop('loading','准备音乐',`<p class="center">${clean(songLabel(song))}</p>
      <div class="loadTrack"><div id="loadBar"></div></div><p id="loadInfo" class="info center" role="status">读取音乐…</p>
      <div class="row goRow"><button class="ordinary" data-act="cancelLoad">返回选曲</button><button class="primary" data-act="reloadSong">重新加载</button></div>`,false);
    sound.onprogress=updateLoad;updateLoad(sound.progress);
  },180);
  try{
    const loaded=await sound.load(song);
    if(ticket!==loadToken || song!==current())return;
    buffer=loaded;lesson=null;$('skipLesson').hidden=true;
    game=new PerformanceRun(chart,prefs.diff,auto,onJudge);
    const useGif=!prefs.focus && !prefs.less && prefs.quality!==0;
    preparePlayer(member(),useGif);
    clearSparks();fingers.clear();
    paused=false;resumeAt=0;
    setView('run');
    if(!auto && !prefs.skipGrip)showGrip();
    else startPlay(false);
  }catch(e){
    if(ticket!==loadToken)return;
    paused=true;sound.stop();
    pop('loadError','未能载入音乐',`<p class="center">${clean(songLabel(song))}</p>
      <p class="info center">请检查网络连接或音频格式，再试一次。</p>
      <div class="row goRow"><button class="ordinary" data-act="cancelLoad">返回选曲</button><button class="primary" data-act="reloadSong">重试</button></div>`,false);
  }finally{
    clearTimeout(loading);
    if(ticket===loadToken){starting=false;sound.onprogress=null}
  }
}
function showGrip(){
  preparing=true;gripMask=0;dirty=true;
  $('pause').hidden=true;
  const padFor=side=>{
    const lane=prefs.flip?1-side:side;
    return `<button class="gripPad ${lane?'gripStar':'gripHeart'}" data-act="grip" data-i="${side}" aria-pressed="false">
      <span class="padIcon">${icon(lane?'star':'heart')}</span>
      <strong>${side?'右手':'左手'} · ${lane?'下轨星星':'上轨爱心'}</strong>
      <span class="padState">${mobile()?'点按此侧':lane?'按 J 或点这里':'按 F 或点这里'}</span></button>`;
  };
  $('grip').innerHTML=`${padFor(0)}${padFor(1)}
    <div class="gripTitle"><span class="rotatePhone" aria-hidden="true"></span>${mobile()?'横握手机，双手就位':'双手就位'}</div>
    <div class="gripActions">
      <button class="ordinary" data-act="select">返回选曲</button>
      <label><input type="checkbox" data-pref="skipGrip" ${prefs.skipGrip?'checked':''}>不再提示</label>
      <button class="primary" data-act="skip">跳过引导 ${icon('next')}</button>
    </div>`;
  $('grip').hidden=false;
  game.time=-3*game.chart.beat;
}
function grip(side){
  if(!preparing || gripMask & (1<<side))return;
  gripMask|=1<<side;
  const pad=$('grip').children[side],lane=prefs.flip?1-side:side;
  pad.setAttribute('aria-pressed','true');pad.querySelector('.padState').textContent='✓ 已就位';
  sound.cue('hit'+lane);buzz('perfect');
  if(gripMask===3){
    const run=game;
    setTimeout(()=>{if(game===run && preparing && !document.hidden)startPlay(false)},230);
  }
}
function teach(){
  closePop();
  selected=songs.findIndex(s=>s.id==='hype-boy');
  prefs.diff=0;shortMode=true;configure();save('track',current().id);
  setView('select');begin(false,null,true);
}
function startLesson(){
  const chart=teachingChart(current());
  lesson={main:game,step:0,missed:false,passed:false,retries:0,
    audio:chart.useGuide?sound.guideTrack(chart):buffer};
  $('skipLesson').hidden=false;resize();
  playLessonStep(chart);
}
function playLessonStep(chart){
  const step=lesson.step;
  game=new PerformanceRun(chart,0,false,onJudge);
  lesson.missed=lesson.passed=false;
  resumeAt=lessonBars[step]*chart.beat;
  clearSparks();fingers.clear();countBeats=0;
  runDelay=sound.deviceDelay()+prefs.offset/1000;
  sound.start(lesson.audio,chart,resumeAt,.09,0);
  game.time=playTime();
  if(document.hidden)pauseGame();
}
function updateLesson(){
  const state=lesson,step=state.step,notes=game.chart.notes;
  let done=true,missed=false;
  for(const n of notes)if(n.step===step){
    if(n.status!==2)done=false;
    if(n.outcome==='miss')missed=true;
  }
  state.missed=missed || game.breaks>0 || (step===4 && game.pairFails>0);
  state.passed=done&&!state.missed;
  if(game.time+EPS<lessonBars[step+1]*game.chart.beat)return;
  if(!state.passed){
    state.retries++;
    playLessonStep(teachingChart(current(),step));
  }else if(step===5)endLesson();
  else{state.step++;state.passed=false;state.retries=0}
}
function endLesson(){
  if(!lesson||paused||preparing)return;
  game=lesson.main;lesson=null;seenLesson=true;forceLesson=false;
  save('lesson',true);$('skipLesson').hidden=true;
  resumeAt=0;clearSparks();fingers.clear();startPlay(false);
}
function startPlay(resuming){
  if(view!=='run' || !buffer)return;
  preparing=false;paused=false;dirty=true;
  $('toast').hidden=true;
  $('pause').hidden=false;$('grip').hidden=true;$('grip').replaceChildren();resize();
  const chart=game.chart;
  if(!resuming && !game.auto && !chart.review && !lesson && (forceLesson||!seenLesson)){
    startLesson();return;
  }
  countBeats=chart.short && !resuming?4:3;
  const lead=chart.beat*countBeats+.075;
  const pre=chart.short && !resuming?Math.min(chart.start,chart.beat*4):0;
  runDelay=sound.deviceDelay()+prefs.offset/1000;
  sound.start(lesson?.audio||buffer,chart,resumeAt,lead,countBeats,pre);
  if(!resuming)game.time=playTime();
  if(document.hidden)pauseGame();
}
function pauseGame(){
  if(paused || preparing || view!=='run')return;
  paused=true;dirty=true;fingers.clear();
  const clock=playTime();
  if(clock>=resumeAt)resumeAt=clamp(clock,0,game.chart.duration);
  game.checkpoint(resumeAt);sound.stop();
  if(!resumeAt && !game.count && !game.holds.some(Boolean)){
    game.blockBefore=-Infinity;game.graceUntil=-Infinity;
  }
  pauseMenu();
}
function pauseMenu(){
  pop('pauseBox',lesson?'教学暂停':game.chart.review?'片段暂停':'演出暂停',`<p class="center">${clean(songLabel(current()))}　${timeText(resumeAt)} / ${timeText(game.chart.duration)}</p>
    <button class="primary" data-act="resume">${icon('play')}${lesson?'继续教学':'继续演出'}</button>
    <div class="pauseActions">
      <button class="ordinary" data-act="retry">${icon('loop')}重新开始</button>
      ${mobile()?`<button class="ordinary" data-act="editPads">${icon('pad')}按键布局</button>`:''}
    </div>
    <button class="ordinary" data-act="select">${icon('note')}返回选曲</button>
    ${game.holds.some(Boolean)&&!game.auto?'<p class="info">倒数时重新按住之前的长音即可继续。</p>':''}`,false);
}
function resume(){
  if(!paused || view!=='run' || !buffer)return;
  sound.unlock();closePop();
  startPlay(!!lesson || resumeAt>0 || !!game.count || game.holds.some(Boolean));
}
function finish(){
  sound.stop();sound.cue(game.fullCombo&&!game.auto?'win':'result');previousBest=false;priorScore=null;
  hotspot=errorSpan(game);
  if(!game.auto && !game.chart.review){
    const id=chartKey(),r=game.grade,old=historyMap[id];
    priorScore=old?.score??null;
    rememberPlay();
    previousBest=(!old||r.score>old.score)&&r.score>0;
    const everFC=!!(old?.everFC||old?.fullCombo||r.fullCombo);
    if(previousBest || (old && everFC && !old.everFC)){
      historyMap[id]=previousBest?{...r,everFC,title:songLabel(current()),mode:modeText(),diff:game.diff,when:Date.now()}:{...old,everFC};
      if(!save('records',historyMap))notify('当前浏览器不允许保存成绩。');
    }
  }
  setView('results');
}
function frame(ms){
  if(!document.hidden){
    if(padEdit){
      if(dirty)paintEditor();
    }else if(view==='run'){
      let count=0;
      if(!paused && !preparing){
        const t=playTime();
        count=clamp(Math.ceil((resumeAt-t)/game.chart.beat),0,countBeats);
        game.advance(t,.038);
        rollTicks(game,t);
        if(lesson){
          updateLesson();renderPlay(game,count);
        }else if(game.complete)finish();
        else renderPlay(game,count);
      }else if(dirty)renderPlay(game,0);
    }else if(dirty || (!prefs.less && ms-lastMenuFrame>=(prefs.quality===0?65:32))){
      menuSky(prefs.less?0:ms/1000);lastMenuFrame=ms;
    }
    dirty=false;
  }
  requestAnimationFrame(frame);
}
async function importSong(file){
  if(!file || starting || view!=='select')return;
  if(sound.legacy){notify('当前浏览器支持内置曲目。导入音乐需要支持 Web Audio 的浏览器。');return}
  if(file.size>120*1024*1024){notify('请选择小于 120 MB 的音频。');return}
  const id='local-'+file.name+'-'+file.size+'-'+file.lastModified;
  const existing=songs.findIndex(s=>s.id===id);
  if(existing>=0){changeSong(existing-selected);return}
  sound.stop();sound.unlock();
  pop('analyzing','正在听节拍','<p class="center">分析音频，准备三档谱面…</p>',false);
  const song={id,blob:file,title:file.name.replace(/.[^.]+$/,''),artist:'本地音乐',mix:''};
  try{
    const buf=await sound.load(song);
    if(buf.duration<5||buf.duration>900)throw Error('请选择 5 秒至 15 分钟的音频。');
    await new Promise(resolve=>setTimeout(resolve,60));
    const beatData=analyzeAudio(buf.getChannelData(0),buf.sampleRate);
    const bars=Math.floor(buf.duration*beatData.bpm/240);
    const start=bars>32?Math.floor(bars*.22/4)*4:0;
    Object.assign(song,beatData,{duration:buf.duration,preview:buf.duration*.23,clip:[start,start+24]});
    if(!makeChart(song,1,false).notes.length)throw Error('没有检测到足够的节拍。');
    songs.push(song);
    closePop();changeSong(songs.length-1-selected);
    notify('已生成谱面 · '+song.bpm+' BPM');
    for(const key of sound.bank.keys())if(key!==song.id && key.startsWith('local-'))sound.bank.delete(key);
  }catch(e){
    sound.bank.delete(id);closePop();setup();
    notify(e instanceof DOMException?'无法解码，请改用 MP3、WAV 或其他浏览器支持的音频。':e.message);
  }
}
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';importSong(file)};
function escapeAction(){
  if(modal==='analyzing')return;
  if(modal==='loading'||modal==='loadError')return cancelLoad();
  if(preparing)return showSelect();
  if(padEdit)return finishPads(false);
  if(modal==='pauseBox')return resume();
  if(modal)return closePop();
  if(view==='run')pauseGame();
  else if(view==='results')showSelect();
  else if(view==='select'){sound.stop();setView('home')}
}
function toggleMute(){
  prefs.mute=!prefs.mute;configure();topBar();if(view==='select')setup();
}
const actions={
  select:showSelect,hear,help,records,settings,preview:togglePreview,mute:toggleMute,library,
  song:i=>{closePop();changeSong(i-selected)},
  jumpTracks,grip,skip:()=>startPlay(false),cancelLoad,
  favorite,filter:i=>library(i),teach,skipLesson:endLesson,
  poster:()=>savePoster(),review:()=>{if(hotspot)begin(false,hotspot)},
  reloadSong:()=>{loadToken++;starting=false;sound.cancelLoad();begin(lastAuto,lastReview,forceLesson)},
  home:()=>{sound.stop();setView('home')},
  begin:()=>begin(false),auto:()=>begin(true),pause:pauseGame,resume,retry:()=>begin(game.auto,lastReview,!!lesson),
  close:closePop,calibrate,
  cancelCal:()=>{endCalibration();settings()},
  keepCal:()=>{if(Number.isFinite(cal?.result))prefs.offset=cal.result;configure();endCalibration();settings()},
  prev:()=>changeSong(-1),next:()=>changeSong(1),
  import:()=>$('file').click(),
  mode:i=>{shortMode=!!i;save('shortMode',shortMode);setup()},
  member:i=>{prefs.member=i;configure();setup()},
  level:i=>{prefs.diff=i;configure();setup()},
  full:toggleScreen,copyGame,editPads,choosePad,resetPads,savePads:()=>finishPads(true),cancelPads:()=>finishPads(false),
  reset:()=>{
    for(const k of Object.keys(defaults))if(k!=='member'&&k!=='diff')prefs[k]=defaults[k];
    resize();
    configure();drawCast();topBar();settings();
  }
};
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]');
  if(!button || button.disabled || (starting&&!['cancelLoad','reloadSong'].includes(button.dataset.act)))return;
  const act=button.dataset.act;
  sound.unlock();
  if(act==='option')return option(button.dataset.key,Number(button.dataset.i),button);
  const i=Number(button.dataset.i);
  if(act==='favorite')sound.cue(favorites.has(current().id)?'unheart':'heart');
  else if(['begin','auto','retry','teach','review'].includes(act))sound.cue('begin');
  else if(['close','home','pause','cancelLoad'].includes(act))sound.cue('back');
  else if(['settings','library','help','records'].includes(act))sound.cue('menu');
  else if(['prev','next','resume','select'].includes(act))sound.cue(act);
  else if(['member','level','mode','song','filter','jumpTracks'].includes(act))sound.cue('choose',[.89,1,1.122,1.19,1.335][i%5]);
  else if(act==='poster')sound.cue('save');
  else if(!['preview','mute','import','grip','skip','hear'].includes(act))sound.cue('click');
  actions[act]?.(Number(button.dataset.i));
});
$('modal').addEventListener('click',e=>{if(e.target===$('modal')&&!['analyzing','pauseBox','loading','loadError','padEditor'].includes(modal))closePop()});
$('stage').addEventListener('input',e=>{
  const el=e.target,k=el.dataset.pref;if(!k)return;
  prefs[k]=el.type==='checkbox'?el.checked:Number(el.value);
  if($('out-'+k))$('out-'+k).textContent=unit(k);
  if(el.type==='checkbox')sound.cue('toggle',el.checked?1.25:.9);
  if(k==='less')drawCast();
  if(k==='flip'){
    $('splitDemo').classList.toggle('flipped',prefs.flip);
    $('flipNote').textContent=prefs.flip?'左星星 · 右爱心':'左爱心 · 右星星';
    if(view==='select')setup();
  }
  if(['music','fx','ui'].includes(k)){prefs.mute=false;topBar()}
  configure();
});
$('modal').addEventListener('change',e=>{if(e.target.dataset.pref==='fx')sound.cue('hit0')});
const laneKeys={KeyF:0,KeyD:0,ArrowUp:0,KeyJ:1,KeyK:1,ArrowDown:1};
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
  if(starting && e.code!=='Escape')return;
  if(starting && e.code==='Escape'){e.preventDefault();cancelLoad();return}
  const code=e.code;
  if(e.repeat && (code in laneKeys || ['Space','Enter','Escape','KeyM'].includes(code))){e.preventDefault();return}
  if(code==='Escape'){e.preventDefault();escapeAction();return}
  if(code==='KeyM' && modal!=='calibrate'){e.preventDefault();toggleMute();return}
  if(modal){
    if(modal==='libraryPop' && ['ArrowUp','ArrowDown','Home','End'].includes(code)){
      e.preventDefault();
      const rows=$('modal').querySelectorAll('.trackRow');
      if(!rows.length)return;
      const i=Math.max(0,[...rows].indexOf(document.activeElement));
      const next=code==='Home'?0:code==='End'?rows.length-1:(i+rows.length+(code==='ArrowDown'?1:-1))%rows.length;
      rows[next].focus();return;
    }
    if(modal==='calibrate'&&['Space','KeyF','KeyJ'].includes(code)){
      e.preventDefault();if(!e.repeat)calTap(e);return;
    }
    if(code==='Tab'){
      const opts=[...$('modal').querySelectorAll('button:not(:disabled),input:not(:disabled),a[href]')];if(!opts.length)return;
      e.preventDefault();const i=opts.indexOf(document.activeElement);
      opts[(i+opts.length+(e.shiftKey?-1:1))%opts.length].focus();return;
    }
    if(modal==='pauseBox' && code==='Space'){e.preventDefault();resume()}
    return;
  }
  if(view==='run'){
    if(preparing){
      if(code in laneKeys){e.preventDefault();grip(prefs.flip?1-laneKeys[code]:laneKeys[code])}
      if(code==='Enter' || code==='Space'){e.preventDefault();startPlay(false)}
      return;
    }
    if(lesson && code==='Enter'){e.preventDefault();endLesson();return}
    if(code in laneKeys){
      e.preventDefault();game.press(laneKeys[code],code,playTime(e));
    }else if(code==='Space'){e.preventDefault();pauseGame()}
    return;
  }
  if(code==='Enter'||code==='NumpadEnter'){
    if(e.target.closest('button') && e.target.matches(':focus-visible'))return;
    e.preventDefault(); if(view==='home')showSelect();else begin(false);
  }
  if(view==='select'){
    if(code==='ArrowLeft'||code==='ArrowRight'){
      e.preventDefault();changeSong(code==='ArrowLeft'?-1:1);
    }
    if(code==='ArrowUp'||code==='ArrowDown'){
      e.preventDefault();actions.level((prefs.diff+(code==='ArrowDown'?1:2))%3);
    }
  }
});
window.addEventListener('keyup',e=>{
  if(view==='run'&&!paused && !preparing && e.code in laneKeys)game.lift(laneKeys[e.code],e.code,playTime(e));
});
const fingers=new Map(),field=$('touchField');
function fingerDown(id,x,y,event,touch){
  if(view!=='run'||paused||preparing||game.auto||fingers.has(id))return;
  const r=field.getBoundingClientRect();
  const rotated=$('stage').classList.contains('rotated');
  const h=rotated?(r.right-x)/r.width:(y-r.top)/r.height;
  const across=rotated?(y-r.top)/r.height:(x-r.left)/r.width;
  // Capture a lane on press. Sliding across the split never transfers a hold.
  const lane=touch?(touchHand(across,h) ^ Number(!!prefs.flip)):Number(h>=.56);
  fingers.set(id,lane);
  game.press(lane,id,playTime(event));
  if(touch)touchResponse(lane,across,h,game.time);
}
function fingerUp(id,event){
  const lane=fingers.get(id);
  if(lane===undefined)return;
  fingers.delete(id);
  if(view!=='run'||paused||preparing)return;
  if((event.type==='pointercancel'||event.type==='touchcancel'||event.type==='lostpointercapture') &&
      game.holds[lane]?.owner===id){
    // OS interruptions can cancel touches before visibilitychange is delivered.
    pauseGame();return;
  }
  game.lift(lane,id,playTime(event));
}
if(window.PointerEvent){
  field.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();
    fingerDown(e.pointerId,e.clientX,e.clientY,e,e.pointerType!=='mouse');
    try{field.setPointerCapture(e.pointerId)}catch{}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']){
    window.addEventListener(name,e=>fingerUp(e.pointerId,e),true);
  }
  $('grip').addEventListener('pointerdown',e=>{
    const pad=e.target.closest('.gripPad');
    if(!pad || e.button!==0)return;
    e.preventDefault();sound.unlock();grip(Number(pad.dataset.i));
  });
}else{
  // One input stream per device. Avoid synthetic mouse clicks after touchend.
  for(const name of ['touchstart','touchend','touchcancel']){
    field.addEventListener(name,e=>{
      e.preventDefault();
      for(const p of e.changedTouches){
        if(name==='touchstart')fingerDown(p.identifier,p.clientX,p.clientY,e,true);
        else fingerUp(p.identifier,e);
      }
    },{passive:false});
  }
  field.addEventListener('mousedown',e=>{if(e.button===0)fingerDown('mouse',e.clientX,e.clientY,e,false)});
  window.addEventListener('mouseup',e=>fingerUp('mouse',e));
}
for(const name of ['contextmenu','gesturestart','gesturechange','touchmove']){
  $('run').addEventListener(name,e=>{if(e.cancelable)e.preventDefault()},{passive:false});
}
function background(){
  if(padEdit)dropPadDrag();
  if(modal==='calibrate')closePop();
  if(preparing){gripMask=0;showGrip();return}
  if(view==='run')pauseGame();
  else if(sound.mode==='preview'){sound.stop();topBar();if(view==='select')setup()}
}
window.addEventListener('blur',()=>{if(view==='run')background()});
window.addEventListener('pagehide',background);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)background();
  else dirty=true;
});
window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()});
window.addEventListener('drop',e=>{
  e.preventDefault();if(starting || modal || view==='run')return;
  if(view!=='select')setView('select');importSong(e.dataTransfer?.files[0]);
});
bindSwipe();watchViewport();configure();drawCast();setView('home');
requestAnimationFrame(frame);

function jumpTracks(i){
  const list=$('modal').querySelector('.trackList');
  const row=list.children[i];
  list.scrollTop=row.offsetTop-list.firstElementChild.offsetTop;
  row.focus({preventScroll:true});
}
function favorite(){
  const id=current().id,liked=favorites.has(id);
  if(liked)favorites.delete(id);else favorites.add(id);
  if(!save('favorites',[...favorites]))notify('当前浏览器只能在本次打开期间记住收藏。');
  const button=$('select').querySelector('.favorite');
  button.setAttribute('aria-pressed',String(!liked));
  button.lastChild.textContent=liked?'收藏':'已收藏';
}
function rememberPlay(){
  const id=current().id;
  recent=[id,...recent.filter(item=>item!==id)].slice(0,12);
  save('recent',recent);
}
function library(filter=0){
  if(![1,2].includes(filter))filter=0;
  const indices=filter===2?recent.map(id=>songs.findIndex(s=>s.id===id)).filter(i=>i>=0):
    songs.map((s,i)=>i).filter(i=>!filter||favorites.has(songs[i].id));
  const builtIn=songs.filter(s=>!s.blob).length;
  const jumps=filter||builtIn<=9?'':`<div class="trackJumps" role="group" aria-label="跳转到曲目">
    <button data-act="jumpTracks" data-i="0">01–09</button>
    <button data-act="jumpTracks" data-i="9">10–${pad(builtIn)}</button>
  </div>`;
  const filters=`<div class="shelves" role="group" aria-label="曲目筛选">${['全部','我的收藏','最近游玩'].map((name,i)=>
    `<button data-act="filter" data-i="${i}" aria-pressed="${i===filter}">${name}</button>`).join('')}</div>`;
  pop('libraryPop','曲目列表',`${jumps}${filters}<div class="trackList">${indices.map(i=>{
    const s=songs[i],best=historyMap[s.id+'/'+prefs.diff+'/'+(shortMode?'clip':'full')];
    const stageName=({bay:'晴空海湾',night:'霓虹夜城',candy:'糖果小镇'})[s.scene]||'本地音乐';
    return `<button class="trackRow ${i===selected?'currentTrack':''}" data-act="song" data-i="${i}" aria-current="${i===selected}">
      <b>${pad(i+1)}</b><div><span>${clean(songLabel(s))}</span>
      <small>${stageName}　${s.bpm} BPM${best?'　'+clean(best.rank)+(best.everFC||best.fullCombo?' · FC':''):''}</small></div>
      ${favorites.has(s.id)?'<i class="liked">'+icon('heart')+'</i>':''}
      <em>${timeText(s.duration)}</em>${icon(i===selected?'check':'right')}</button>`
  }).join('')||`<p class="emptyList">${filter===1?'点选曲页的爱心，就能在这里找到喜欢的歌。':'完成一次演出后，曲目会出现在这里。'}</p>`}</div>`);
  const list=$('modal').querySelector('.trackList');
  const jumpsUI=$('modal').querySelectorAll('.trackJumps button');
  const mark=()=>{
    if(!jumpsUI.length)return;
    const second=list.children[9].offsetTop-list.children[0].offsetTop<=list.scrollTop+list.clientHeight*.5;
    jumpsUI.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===Number(second))));
  };
  list.addEventListener('scroll',mark,{passive:true});
  if(!indices.length)return;
  if(!filter && jumpsUI.length)jumpTracks(selected<9?0:9);
  const active=list.children[Math.max(0,indices.indexOf(selected))];
  active.focus({preventScroll:true});
  active.scrollIntoView({block:'nearest'});mark();
}

// One swipe changes one track. Never dispatch the button under a drag.
function bindSwipe(){
  const area=$('select');
  let start=null,skipClickUntil=0;
  const down=(x,y,id)=>{start={x,y,id};skipClickUntil=0};
  const cancel=()=>{start=null};
  const up=(x,y,id)=>{
    if(!start||id!==start.id)return;
    const dx=x-start.x,dy=y-start.y;cancel();
    if(Math.abs(dx)<42 || Math.abs(dx)<1.55*Math.abs(dy)||view!=='select'||modal||starting)return;
    skipClickUntil=performance.now()+460;
    sound.unlock();sound.cue(dx<0?'next':'prev');changeSong(dx<0?1:-1);
    if(!prefs.less){
      const row=area.querySelector('.songCopy');
      row.animate?.([{opacity:.2,transform:'translateX('+(dx<0?17:-17)+'px)'},{opacity:1,transform:'none'}],{duration:155});
    }
  };
  area.addEventListener('click',e=>{
    if(e.detail && performance.now()<skipClickUntil){e.preventDefault();e.stopPropagation()}
  },true);
  if(window.PointerEvent){
    area.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return cancel();
      down(e.clientX,e.clientY,e.pointerId);
    });
    window.addEventListener('pointerup',e=>up(e.clientX,e.clientY,e.pointerId));
    area.addEventListener('pointercancel',cancel);
  }else{
    area.addEventListener('touchstart',e=>{
      const p=e.touches[0];if(e.touches.length!==1)return cancel();
      down(p.clientX,p.clientY,p.identifier);
    },{passive:true});
    area.addEventListener('touchend',e=>{
      const p=e.changedTouches[0];up(p.clientX,p.clientY,p.identifier);
    });
    area.addEventListener('touchcancel',cancel);
  }
}

let cal=null;
function endCalibration(){
  if(!cal)return;
  clearTimeout(cal.timer);
  try{cal.node.stop()}catch{}
  cal.node.disconnect();cal=null;
}
function calibrate(){
  if(sound.legacy)return;
  if(prefs.mute||!prefs.fx){notify('请先打开声音和打击音量。');return}
  endCalibration();sound.stop();topBar();
  if(view==='select')setup();
  const ctx=sound.ctx, spacing=.92, beats=16;
  const sample=ctx.createBuffer(1,Math.round(ctx.sampleRate*spacing),ctx.sampleRate);
  const data=sample.getChannelData(0);
  for(let i=0;i<ctx.sampleRate*.088;i++){
    const t=i/ctx.sampleRate;
    data[i]=.57*Math.sin(2*Math.PI*1046*t)*Math.min(1,t/.002)*Math.exp(-t*76);
  }
  const node=ctx.createBufferSource();node.buffer=sample;node.loop=true;node.connect(sound.fx);
  const start=ctx.currentTime+.65;node.start(start);node.stop(start+beats*spacing);
  cal={start,spacing,node,delay:sound.deviceDelay(),values:[],last:-1,result:null};
  cal.timer=setTimeout(()=>{
    if(!cal||cal.result!==null)return;
    endCalibration();settings();notify('采样未完成，可以重新校准。');
  },16000);
  pop('calibrate','跟拍校准',`
    <p>听到提示音就点下方爱心，跟着声音连点 8 次。也可以用空格键。</p>
    <button id="calHit" aria-label="跟拍">${icon('heart')}<strong id="calCount">0 / 8</strong></button>
    <p class="info center" id="calInfo">请使用游玩时的耳机或扬声器。</p>
    <div class="goRow row"><button class="ordinary" data-act="cancelCal">返回设置</button><button id="calNext" class="primary" data-act="calibrate">重新测量</button></div>`,false);
  $('calHit').addEventListener(window.PointerEvent?'pointerdown':'touchstart',e=>{e.preventDefault();calTap(e)},{passive:false});
}
function calTap(event){
  if(!cal || cal.result!==null)return;
  const t=sound.ctx.currentTime-cal.start-cal.delay-eventAge(event);
  const n=Math.round(t/cal.spacing);
  if(n<0||n>=16||n<=cal.last||t<-.32)return;
  cal.last=n;cal.values.push(1000*(t-n*cal.spacing));
  $('calCount').textContent=cal.values.length+' / 8';
  if(!prefs.less)$('calHit').animate([{transform:'scale(.90)'},{transform:'scale(1)'}],{duration:135});
  if(cal.values.length===8){
    const sorted=cal.values.slice().sort((a,b)=>a-b);
    const mid=(sorted[3]+sorted[4])*.5;
    cal.node.stop();clearTimeout(cal.timer);
    cal.result=clamp(Math.round(mid/5)*5,-400,400);
    $('calCount').textContent=(cal.result>0?'+':'')+cal.result+' ms';
    const spread=Math.round(sorted[6]-sorted[1]),wide=Math.abs(mid)>400;
    const stability=wide?'超出范围，请重测':spread>75?'波动较大，建议重测':spread>42?'尚可，可重测':'稳定';
    $('calInfo').textContent=`${stability} · 中间 6 拍跨度 ${spread} ms · 自动补偿 ${Math.round(cal.delay*1000)} ms`;
    $('calNext').textContent='应用延迟';$('calNext').dataset.act='keepCal';
    $('calHit').disabled=true;
    $('modal').querySelector('[data-act=cancelCal]').insertAdjacentHTML('afterend','<button class="ordinary" data-act="calibrate">重测</button>');
  }
}
