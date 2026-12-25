'use strict';
// Fullscreen capability and the launch context are independent. Some iPhone
// webviews never expose an element fullscreen API but can still show the guide.
function phonePlatform(){
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
}
function homeScreenMode(){
  return navigator.standalone===true || matchMedia('(display-mode: standalone)').matches ||
    (mobile() && !fullElement() && matchMedia('(display-mode: fullscreen)').matches);
}
function fullElement(){
  return document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement;
}
function fullscreenMethod(){
  const el=document.documentElement;
  if(document.fullscreenEnabled!==false && typeof el.requestFullscreen==='function')return el.requestFullscreen;
  if(document.webkitFullscreenEnabled!==false){
    return el.webkitRequestFullscreen || el.webkitRequestFullScreen;
  }
}
function fullButton(){
  const active=fullElement();
  const title=active?'退出全屏':homeScreenMode()?'已从主屏幕打开':fullscreenMethod()?'全屏':'全屏游玩指引';
  return square('full',active?'shrink':'expand',title);
}
function fullHelp(){
  if(modal || view==='run' || starting)return;
  const apple=phonePlatform(),local=location.protocol==='file:';
  const embedded=/MicroMessenger|QQ\/|QQBrowser|Weibo|DingTalk|Bytedance|AlipayClient|FBAN|Instagram/i.test(navigator.userAgent)
    || (apple && !/Safari\//i.test(navigator.userAgent));
  const steps=local?
    ['电脑可试用浏览器自带的全屏功能。','手机请用扫码版或已部署的游戏网址打开。']:
    apple?[
      embedded?'点右上角「…」选择在浏览器中打开，或把链接复制到 Safari。':'在 Safari 打开本页，轻点底部或顶部的「分享」。',
      embedded?'在 Safari 点「分享」，选择「添加到主屏幕」。':'向下找到「添加到主屏幕」，再点「添加」。',
      '从主屏幕点开 NJ CUSHION，横握手机游玩。'
    ]:mobile()?['请在系统浏览器中打开本页。','点全屏按钮，或在浏览器菜单中选择「添加到主屏幕」。']:
      ['当前窗口未能进入全屏，可用浏览器菜单中的「全屏」。','也可以在独立浏览器窗口中打开游戏。'];
  pop('fullGuide','全屏游玩',`
    <p class="guideNote">已铺满当前窗口。${apple&&!local?'从主屏幕启动可隐藏浏览器工具栏。':'浏览器可能会保留工具栏。'}</p>
    <ol>${steps.map((line,i)=>`<li><span>${i+1}</span><p>${line}</p></li>`).join('')}</ol>
    ${local?'':'<input class="gameAddress" aria-label="游戏链接" readonly hidden><p class="copyState" role="status" hidden></p>'}
    <div class="guideBtns">${local?'':'<button class="ordinary" data-act="copyGame">复制游戏链接</button>'}
      <button class="primary" data-act="close">知道了</button></div>`);
}
async function copyGame(){
  const field=$('modal').querySelector('.gameAddress'),msg=$('modal').querySelector('.copyState');
  if(!field || location.protocol==='file:')return;
  field.value=location.href;
  let ok=false;
  if(navigator.clipboard?.writeText){
    try{await navigator.clipboard.writeText(field.value);ok=true}catch{}
  }
  if(!field.isConnected)return;
  if(!ok){
    field.hidden=false;field.focus();field.select();field.setSelectionRange(0,field.value.length);
    try{ok=document.execCommand('copy')}catch{}
  }
  field.hidden=ok;msg.hidden=false;msg.textContent=ok?'已复制游戏链接':'请长按上方链接，选择「复制」。';
}
let fullAttempt=0,fullTimeout=0;
function fullChanged(){
  if(fullElement()){clearTimeout(fullTimeout);fullTimeout=0;fullAttempt++}
  topBar();settleViewport();
}
function fullDenied(id){
  if(id!==fullAttempt)return;
  clearTimeout(fullTimeout);fullTimeout=0;fullAttempt++;
  if(!fullElement()&&!homeScreenMode())fullHelp();
  settleViewport();
}
async function toggleScreen(){
  if(fullElement()){
    try{
      const exit=document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
      if(exit)await exit.call(document);
    }catch{notify('请用系统手势或浏览器菜单退出全屏。')}
    settleViewport();return;
  }
  if(homeScreenMode()){
    notify('已从主屏幕打开，游戏已铺满可用屏幕。');settleViewport();return;
  }
  const request=fullscreenMethod();
  if(typeof request!=='function'){fullHelp();return}
  clearTimeout(fullTimeout);
  const id=++fullAttempt;
  // Old prefixed methods sometimes return void even when the host refuses.
  fullTimeout=setTimeout(()=>fullDenied(id),1200);
  try{
    const el=document.documentElement;
    if(request===el.requestFullscreen)await request.call(el,{navigationUI:'hide'});
    else await request.call(el);
    if(fullElement()&&id===fullAttempt)fullChanged();
  }catch{fullDenied(id)}
}
function watchFullScreen(){
  for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,fullChanged);
  for(const name of ['fullscreenerror','webkitfullscreenerror']){
    document.addEventListener(name,()=>{if(fullTimeout)fullDenied(fullAttempt)});
  }
}

// Percentages describe the player's reach within the usable area, not pixels
// on the device where the layout was edited. Inset 0 is the outer edge.
let padEdit=null, padRects=[], padTrack={x:0,w:0};
function padSettings(raw){
  const pct=(n,a,b,fallback)=>Number.isFinite(n)?clamp(Math.round(n),a,b):fallback;
  return [0,1].map(i=>{
    const p=raw?.[i];
    return {size:pct(p?.size,70,155,100),inset:pct(p?.inset,0,100,0),lift:pct(p?.lift,0,100,0)};
  });
}
function calculatePads(){
  const items=padEdit?padEdit.draft:prefs.pads;
  const area=width-leftSafe-rightSafe, edge=Math.max(21,8/displayScale);
  const base=Math.min(286,area*.178), gap=Math.max(45,18/displayScale);
  const w0=base*items[0].size/100,w1=base*items[1].size/100;
  const travel=Math.max(1,(area-2*edge-w0-w1-gap)/2);
  padRects=items.map((p,i)=>{
    const k=p.size/100,w=i?w1:w0,h=94*k;
    const start=i?width-rightSafe-edge-w:leftSafe+edge;
    const x=start+(i?-1:1)*travel*p.inset/100;
    const low=height-h-Math.max(15,6/displayScale)-8*k,high=height*.52;
    const y=low-(low-high)*p.lift/100;
    // Hit slop is independent of the six-pixel press animation.
    const dx=Math.max(4/displayScale,(44/displayScale-w)/2);
    const dy=Math.max(4/displayScale,(44/displayScale-h)/2);
    return {x,y,w,h,k,start,travel,low,high,dx,dy,lane:prefs.flip?1-i:i};
  });
  // Route the playback/lesson bar through the largest clear piece of the
  // bottom row, including the outer space when the two keys are close.
  let x=leftSafe+28,end=width-rightSafe-28;
  padTrack={x,w:0};
  for(const p of padRects){
    if(p.y+p.h+8*p.k<810)continue;
    const free=p.x-25-x;
    if(free>padTrack.w)padTrack={x,w:free};
    x=p.x+p.w+25;
  }
  if(end-x>padTrack.w)padTrack={x,w:end-x};
}
function touchHand(across,down){
  const x=across*width,y=down*(height+topSafe+bottomSafe)-topSafe;
  for(let i=0;i<padRects.length;i++){
    const p=padRects[i];
    if(x>=p.x-p.dx && x<=p.x+p.w+p.dx && y>=p.y-p.dy && y<=p.y+p.h+p.dy)return i;
  }
  return across>=prefs.split/100?1:0;
}
function onLowerTrack(p){
  return p.y<lanes[1]+61 && p.y+p.h+8*p.k>lanes[1]-61;
}
function paintThumb(p,hot,guide,edit=false){
  const {x,w,k,lane}=p, y=p.y+(hot?8*k:0);
  const color=palette[lane];
  c.save();c.translate(x,y);c.scale(k,k);
  const ww=w/k;
  if(!edit && onLowerTrack(p)){
    // A stationary star on a playable lane looks like a second incoming note.
    // Keep the outline, lane name and press feedback, with no duplicate sprite.
    const fx=hitX>=x && hitX<=x+w ? (hitX<x+w*.62 ? .79 : .22) : .5;
    c.globalAlpha=hot||guide ? .93 : .68;
    box(0,0,ww,85,25,hot||guide?color:'#26145270',INK,8);
    box(0,0,ww,85,25,null,hot||guide?'white':color,4);
    label(lane?'下轨':'上轨',ww*fx,42,34,'white',INK,6,'center','Smiley',ww*.38);
    c.restore();return;
  }
  box(0,6,ww,88,28,INK,INK,7);
  box(0,0,ww,82,26,hot?color:guide?(lane?'#ffeb8e':'#ffbade'):'#ffffffef',INK,6);
  stamp(lane?'gold':'pink',ww*.255,40,Math.min(2.5,ww/84));
  label(lane?'下轨':'上轨',ww*.666,41,41,INK,null,0,'center','Smiley',ww*.47);
  c.restore();
}
function paintTimeline(track,progress,text){
  const compact=track.w<440;
  const len=compact?track.w:track.w-201;
  const y=compact?870:846;
  box(track.x,y,len,18,9,'#45347f','white',4);
  if(progress>0)box(track.x+3,y+3,(len-6)*progress,12,6,'#ff77b5');
  stamp('heart',track.x+7+(len-14)*progress,y+8,3.4);
  label(text,track.x+track.w*(compact ? .5 : 1),compact?833:855,compact?25:28,'white',INK,6,
    compact?'center':'right','Lilita',compact?track.w:185);
}

// The overlay edits a copy. Live chart, audio clock and the saved prefs stay
// untouched until the player confirms the layout.
function editPads(){
  if(padEdit || (modal!=='settings' && modal!=='pauseBox'))return;
  padEdit={origin:modal,duration:view==='run'?game.chart.duration:newChart().duration,scroll:$('modal').querySelector('.settingList')?.scrollTop||0,
    draft:padSettings(prefs.pads),selected:2,drag:null};
  $('stage').classList.add('editingPads');
  pop('padEditor','按键布局',`
    <div class="padToolbar">
      <span class="dragHint">按键外仍可点左右半屏</span>
      <button data-act="resetPads">还原</button>
      <button data-act="cancelPads">取消</button>
      <button class="primary" data-act="savePads">${icon('check')}保存</button>
    </div>
    <div class="padSlider scaleSlider">
      <label for="padSize">按键大小</label>
      <output id="padSizeText" for="padSize"></output>
      <div class="padWhich" role="group" aria-label="调整哪个按键">
        ${['双键','左键','右键'].map((title,i)=>`<button data-act="choosePad" data-i="${[2,0,1][i]}">${title}</button>`).join('')}
      </div>
      <input type="range" min="70" max="155" step="5" id="padSize">
    </div>
    <div class="padSlider gapSlider">
      <label for="padGap">两键间距</label>
      <output id="padGapText" for="padGap"></output>
      <small>近 ↔ 远</small>
      <input type="range" min="0" max="100" step="1" id="padGap">
    </div>`,false);
  for(let i=0;i<2;i++){
    const b=document.createElement('button');
    b.id='padMove'+i;b.className='padMove';
    b.setAttribute('aria-label',(i?'右':'左')+'键，拖动或使用方向键调整位置');
    b.type='button';$('modal').appendChild(b);
    bindPadMove(b,i);
  }
  $('padSize').oninput=e=>{
    const v=Number(e.target.value);
    for(const i of [0,1])if(padEdit.selected===2||padEdit.selected===i)padEdit.draft[i].size=v;
    refreshEditor();
  };
  $('padGap').oninput=e=>{
    // Keep any existing asymmetry until one key reaches its limit.
    const mean=100-Number(e.target.value),room=Math.min(mean,100-mean);
    const left=padEdit.draft[0],right=padEdit.draft[1];
    const offset=clamp(Math.round((left.inset-right.inset)/2),-room,room);
    left.inset=mean+offset;right.inset=mean-offset;
    refreshEditor();
  };
  for(const slider of [$('padSize'),$('padGap')])bindPadSlider(slider);
  const art=prepareScene(current().scene);
  if(!art.naturalWidth)art.addEventListener('load',()=>{dirty=true},{once:true});
  resize();refreshEditor();
}
// Some mobile range controls keep their unrotated touch axis after a
// parent transform. Map the finger to the visible track in portrait mode.
function bindPadSlider(slider){
  let active=null;
  function follow(e){
    if(e.type==='touchstart'){
      if(!$('stage').classList.contains('rotated') || e.touches.length!==1)return;
      active=e.changedTouches[0].identifier;
    }
    if(active===null)return;
    if(e.cancelable)e.preventDefault();
    for(let i=0;i<e.changedTouches.length;i++){
      const t=e.changedTouches[i];
      if(t.identifier!==active)continue;
      if(e.type==='touchend'||e.type==='touchcancel'){active=null;return}
      const box=slider.getBoundingClientRect(),radius=8;
      const fraction=clamp((t.clientY-box.top-radius)/Math.max(1,box.height-2*radius),0,1);
      const min=Number(slider.min),step=Number(slider.step);
      const v=min+step*Math.round(fraction*(Number(slider.max)-min)/step);
      if(Number(slider.value)!==v){
        slider.value=v;slider.dispatchEvent(new Event('input',{bubbles:true}));
      }
    }
  }
  for(const type of ['touchstart','touchmove','touchend','touchcancel']){
    slider.addEventListener(type,follow,{passive:false});
  }
}
function choosePad(i){
  if(!padEdit)return;
  padEdit.selected=i;refreshEditor();
}
function resetPads(){
  if(!padEdit)return;
  padEdit.draft=padSettings();padEdit.selected=2;refreshEditor();
}
function finishPads(apply){
  if(!padEdit)return;
  const {origin,scroll,draft}=padEdit;
  dropPadDrag();padEdit=null;
  $('stage').classList.remove('editingPads','shortPads','flatPads');
  let saved=false;
  if(apply){prefs.pads=padSettings(draft);saved=configure()}
  resize();
  if(origin==='pauseBox')pauseMenu();
  else{
    settings();
    $('modal').querySelector('.settingList').scrollTop=scroll;
  }
  if(apply)notify(saved?'按键布局已保存':'已应用按键布局，当前浏览器无法保存。');
}
function positionEditor(){
  for(let i=0;i<2;i++){
    const node=$('padMove'+i),p=padRects[i];
    if(!node)continue;
    const w=p.w*displayScale,h=Math.max(44,p.h*displayScale);
    node.style.left=(p.x*displayScale)+'px';node.style.width=w+'px';
    node.style.top=clamp((p.y+topSafe+p.h*.5)*displayScale-h*.5,topSafe*displayScale,(topSafe+height)*displayScale-h)+'px';
    node.style.height=h+'px';
  }
}
function refreshEditor(){
  const {draft,selected}=padEdit;
  const dual=selected===2, size=dual?Math.round((draft[0].size+draft[1].size)/10)*5:draft[selected].size;
  const gap=Math.round(100-(draft[0].inset+draft[1].inset)/2);
  $('padSize').value=size;
  $('padSizeText').textContent=dual&&draft[0].size!==draft[1].size?draft[0].size+'/'+draft[1].size+'%':size+'%';
  $('padGap').value=gap;$('padGapText').textContent=gap+'%';
  for(const node of $('modal').querySelectorAll('[data-act=choosePad]')){
    node.setAttribute('aria-pressed',String(Number(node.dataset.i)===selected));
  }
  for(let i=0;i<2;i++){
    const node=$('padMove'+i);
    node.setAttribute('aria-pressed',String(dual||selected===i));
    node.setAttribute('aria-label',(i?'右':'左')+'键，向内 '+draft[i].inset+'%，上移 '+draft[i].lift+'%。拖动或按方向键移动。');
  }
  calculatePads();positionEditor();
  const tip=$('modal').querySelector('.dragHint');
  const hint=padRects.some(onLowerTrack)?'轨道上的按键会变淡':'按键外仍可点左右半屏';
  if(tip.textContent!==hint)tip.textContent=hint;
  dirty=true;
}
function padPoint(touch){
  const stage=$('stage'),bounds=stage.getBoundingClientRect();
  const rotated=stage.classList.contains('rotated');
  return {
    x:(rotated?touch.clientY-bounds.top:touch.clientX-bounds.left)/displayScale,
    y:(rotated?bounds.right-touch.clientX:touch.clientY-bounds.top)/displayScale-topSafe
  };
}
function dropPadDrag(){
  if(!padEdit?.drag)return;
  const {i,id}=padEdit.drag;
  padEdit.drag=null;
  const node=$('padMove'+i);
  try{if(node?.hasPointerCapture?.(id))node.releasePointerCapture(id)}catch{}
  dirty=true;
}
function bindPadMove(node,i){
  function down(point,id){
    if(!padEdit||padEdit.drag)return;
    const p=padPoint(point),r=padRects[i];
    padEdit.drag={i,id,x:p.x-r.x,y:p.y-r.y};
    choosePad(i);sound.unlock();sound.strike('plus',r.lane);buzz('plus',true);
  }
  function move(point,id){
    const d=padEdit?.drag;
    if(!d||d.i!==i||d.id!==id)return;
    const p=padPoint(point),r=padRects[i],key=padEdit.draft[i];
    key.inset=clamp(Math.round((p.x-d.x-r.start)*(i?-100:100)/r.travel),0,100);
    key.lift=clamp(Math.round(100*(r.low-(p.y-d.y))/(r.low-r.high)),0,100);
    refreshEditor();
  }
  function end(id){
    if(padEdit?.drag?.i===i&&padEdit.drag.id===id)dropPadDrag();
  }
  if(window.PointerEvent){
    // The pad owns this gesture. Keep a fast drag from starting a native
    // scroll/fling, which can consume the next toolbar tap in Chromium.
    node.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
    node.addEventListener('pointerdown',e=>{
      if(e.button!==0||padEdit.drag)return;
      if(e.pointerType==='mouse')e.preventDefault();
      down(e,e.pointerId);
      try{node.setPointerCapture(e.pointerId)}catch{}
    });
    node.addEventListener('pointermove',e=>move(e,e.pointerId));
    for(const name of ['pointerup','pointercancel','lostpointercapture']){
      node.addEventListener(name,e=>end(e.pointerId));
    }
  }else{
    for(const name of ['touchstart','touchmove','touchend','touchcancel']){
      node.addEventListener(name,e=>{
        e.preventDefault();
        for(let j=0;j<e.changedTouches.length;j++){
          const t=e.changedTouches[j];
          if(name==='touchstart')down(t,t.identifier);
          else if(name==='touchmove')move(t,t.identifier);
          else end(t.identifier);
        }
      },{passive:false});
    }
  }
  node.addEventListener('keydown',e=>{
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();e.stopPropagation();
    const k=padEdit.draft[i],step=e.shiftKey?5:1;
    if(e.key==='ArrowUp'||e.key==='ArrowDown')k.lift=clamp(k.lift+(e.key==='ArrowUp'?step:-step),0,100);
    else k.inset=clamp(k.inset+(e.key==='ArrowRight'?step:-step)*(i?-1:1),0,100);
    choosePad(i);
  });
  node.addEventListener('click',()=>choosePad(i));
}
function paintEditor(){
  c.save();
  playSky(0,.45,0,0);road(0,0);
  rect(0,-topSafe,width,height+topSafe+bottomSafe,'#21105138');
  // A frozen view of the same play area; no notes are scored or simulated.
  const mid=leftSafe+(width-leftSafe-rightSafe)*.5;
  const split=width*prefs.split/100;
  for(let y=366;y<814;y+=30)rect(split-2,y,4,15,'#ffffff9e');
  for(let i=0;i<2;i++){
    const y=lanes[i];
    c.globalAlpha=.44;
    rect(0,y-56,width,112,'#311c69');
    rect(0,y-56,width,4,palette[i]);rect(0,y+52,width,4,palette[i]);
    disk(hitX,y,56,'#281b68','white',6);disk(hitX,y,45,null,palette[i],7);
    stamp(i?'gold':'pink',hitX,y,3.5);
    c.globalAlpha=1;
  }
  const wide=width-leftSafe-rightSafe>=1300;
  const size=wide?33:28;
  const moved=padEdit.drag?padEdit.draft[padEdit.drag.i]:null;
  const hint=moved?'向内 '+moved.inset+'%　上移 '+moved.lift+'%':'拖动按键调整位置';
  label(hint,mid,444,size,'white',INK,7,'center','Smiley',width*.48);
  for(let i=0;i<2;i++){
    const p=padRects[i],selected=padEdit.selected===2||padEdit.selected===i;
    const grabbed=padEdit.drag?.i===i;
    if(selected){
      c.save();
      c.setLineDash([15,10]);
      box(p.x-9,p.y-10,p.w+18,p.h+20,32,null,grabbed?GOLD:'white',5);
      c.restore();
    }
    paintThumb(p,grabbed,false,true);
  }
  const sec=padEdit.origin==='pauseBox'?Math.max(0,game.time):0;
  paintTimeline(padTrack,clamp(sec/padEdit.duration,0,1),timeText(sec)+' / '+timeText(padEdit.duration));
  c.restore();
}
