'use strict';
const $ = id => document.getElementById(id);
const clamp = (v,lo,hi) => Math.max(lo,Math.min(v,hi));
const pad = n => String(n).padStart(2,'0');
function timeText(s) { const v=Math.floor(s+1e-6);return Math.floor(v/60)+':'+pad(v%60); }
const clean = raw => String(raw).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const fileURL = path => (window.embedded || {})[path] || path;
const crew = ['Minji','Hanni','Danielle','Haerin','Hyein'].map((name,i)=>{
  const prefix='game-assets/';
  const link=label=>fileURL(prefix+label);
  const color=['#78bbff','#ff84bf','#ffcf42','#a6ed74','#c797ff'][i];
  const src=link('sprites/'+name+'_sprite.png');
  const gif=link('animated/'+pad(10+4*i)+'-'+name+'单人像素.gif');
  const fly=link('animated/'+pad(9+4*i)+'-'+name+'飞行-无字.gif');
  const disk=link('notes/'+name+'_note.png');
  const trail=link('sprites/'+name+'_fly_trail.png');
  const width=[116,172,140,124,148][i], height=[124,132,128,120,124][i];
  const x=[60,32,48,56,44][i],y=[56,52,56,60,56][i];
  return {name,color,src,gif,fly,disk,trail,width,height,x,y};
});
function loadArt(src) { const im=new Image(); im.src=src; return im; }
const sceneArt={};
function prepareScene(scene='bay'){
  scene=scene||'bay';
  if(!sceneArt[scene])sceneArt[scene]=loadArt(fileURL('art/'+scene+'.png'));
  return sceneArt[scene];
}
function preparePlayer(m,animate){
  for(const kid of crew)if(!kid.still)kid.still=loadArt(kid.src);
  if(!m.comet)m.comet=loadArt(m.trail);
  $('flightLayer').hidden=!animate;
  if(animate){
    for(const id of ['lead','partner']){
      if($(id).getAttribute('src')!==m.fly)$(id).src=m.fly;
    }
  }
}
// Small glyphs share a single grid so the controls keep the same line weight.
const icons = {
  save:'M2 2H15V4H17V6H19V18H2ZM6 4V9H14V4H12V7H10V4ZM6 12V16H15V12Z',
  play:'M5 2H8V4H11V6H14V8H17V12H14V14H11V16H8V18H5Z',
  pause:'M4 3H8V17H4ZM12 3H16V17H12Z',
  next:'M4 4H7V6H10V8H13V12H10V14H7V16H4ZM14 4H17V16H14Z',
  arrow:'M8 2H11V5H8V8H18V12H8V15H11V18H8V16H5V13H2V7H5V4H8Z',
  right:'M6 2H10V5H13V8H16V12H13V15H10V18H6V14H9V11H12V9H9V6H6Z',
  left:'M14 2H10V5H7V8H4V12H7V15H10V18H14V14H11V11H8V9H11V6H14Z',
  close:'M3 3H7V6H9V8H11V6H13V3H17V7H14V9H12V11H14V13H17V17H13V14H11V12H9V14H7V17H3V13H6V11H8V9H6V7H3Z',
  note:'M7 3H13V2H18V14H16V16H12V15H11V12H13V11H16V6H13V7H9V16H7V18H3V17H2V14H4V13H7Z',
  sound:'M1 7H5V5H7V3H10V17H7V15H5V13H1ZM12 6H14V8H15V12H14V14H12ZM15 2H17V4H18V6H19V14H18V16H17V18H15V15H16V13H17V7H16V5H15Z',
  mute:'M1 7H5V5H7V3H10V17H7V15H5V13H1ZM12 7H14V9H16V7H18V9H16V11H18V13H16V11H14V13H12V11H14V9H12Z',
  expand:'M2 2H9V5H5V9H2ZM11 2H18V9H15V5H11ZM2 11H5V15H9V18H2ZM15 11H18V18H11V15H15Z',
  shrink:'M6 2H9V9H2V6H6ZM11 2H14V6H18V9H11ZM2 11H9V18H6V14H2ZM11 11H18V14H14V18H11Z',
  gear:'M8 1H12V3H14V2H16V4H18V6H17V8H19V12H17V14H18V16H16V18H14V17H12V19H8V17H6V18H4V16H2V14H3V12H1V8H3V6H2V4H4V2H6V3H8ZM8 6V7H7V8H6V12H7V13H8V14H12V13H13V12H14V8H13V7H12V6Z',
  heart:'M3 3H8V5H12V3H17V5H19V10H17V12H15V14H13V16H11V18H9V16H7V14H5V12H3V10H1V5H3Z',
  star:'M9 1H11V3H12V6H15V7H19V10H17V12H15V15H16V18H13V16H11V15H9V16H7V18H4V15H5V12H3V10H1V7H5V6H8V3H9Z',
  cup:'M5 2H15V4H19V9H17V11H14V12H12V14H11V16H15V18H5V16H9V14H8V12H6V11H3V9H1V4H5ZM3 6V8H5V6ZM15 6V8H17V6ZM7 4V8H8V9H9V4Z',
  pad:'M4 4H16V5H18V8H19V12H20V16H16V15H14V13H6V15H4V16H0V12H1V8H2V5H4ZM5 6V8H3V10H5V12H7V10H9V8H7V6ZM12 9V11H14V9ZM15 7V9H17V7Z',
  plus:'M8 2H12V8H18V12H12V18H8V12H2V8H8Z',
  check:'M1 9H4V11H6V13H8V11H10V9H12V7H14V5H16V3H19V7H17V9H15V11H13V13H11V15H9V17H5V15H3V13H1Z',
  home:'M8 2H12V4H14V6H16V8H18V10H19V12H17V18H12V12H8V18H3V12H1V10H2V8H4V6H6V4H8Z',
  loop:'M7 2H15V4H17V6H19V14H17V16H15V18H5V15H14V13H16V7H14V5H7V7H10V10H2V2H5V4H7Z'
};
function icon(name) {return `<svg aria-hidden="true" viewBox="0 0 20 20"><path fill="currentColor" fill-rule="evenodd" d="${icons[name]}"/></svg>`}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));

let usingTouch=matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints>0 && !matchMedia('(hover:hover)').matches);
const mobile=()=>usingTouch;
window.addEventListener('pointerdown',e=>{
  const next=e.pointerType==='touch'||e.pointerType==='pen';
  if(next!==usingTouch && (next||e.pointerType==='mouse')){
    usingTouch=next;
    if(typeof resize==='function')resize();
  }
},{capture:true,passive:true});
