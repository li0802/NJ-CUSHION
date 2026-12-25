'use strict';
const W=$('world'), c=W.getContext('2d');
const INK='#28134d', PINK='#ff579e', GOLD='#ffcf2d', AQUA='#31d5fa';
const palette=[PINK,GOLD], lanes=[388,653];
let width=1600,height=900, hitX=400, scaleScreen=1, displayScale=1;
const qualityModes=[
  {dpr:1.15,pixels:920000,particles:26,stars:18},
  {dpr:2,pixels:2080000,particles:64,stars:40},
  {dpr:3,pixels:3800000,particles:104,stars:55}
];
const particles=Array.from({length:104},()=>({}));
let activeParticles=0,leftSafe=0,rightSafe=0,topSafe=0,bottomSafe=0;
let quality=qualityModes[1],gradients={},resizePending=false,pauseRoom=150;
let viewportReady=false,skipRoom=0;
function resize(){
  if(!viewportReady)return;
  const stage=$('stage'),screen=window.visualViewport;
  // Round outwards for the last subpixel at the edge of iOS browser bars.
  const vw=Math.ceil(screen?.width||innerWidth),vh=Math.ceil(screen?.height||innerHeight);
  if(!vw || !vh)return;
  const playing=view==='run'||!!padEdit;
  const rotated=playing && vh>=vw;
  stage.style.left=Math.round(screen?.offsetLeft||0)+'px';
  stage.style.top=Math.round(screen?.offsetTop||0)+'px';
  if(padEdit?.drag && rotated!==stage.classList.contains('rotated'))dropPadDrag();
  stage.classList.toggle('rotated',rotated);
  const w=rotated?vh:vw,h=rotated?vw:vh;
  stage.style.width=w+'px';stage.style.height=h+'px';
  stage.style.transform=rotated?'translateX('+vw+'px) rotate(90deg)':'none';
  stage.style.setProperty('--screen-h',h+'px');
  stage.style.setProperty('--screen-w',w+'px');
  quality=qualityModes[prefs.quality]||qualityModes[1];
  const d=Math.min(devicePixelRatio||1,quality.dpr,Math.sqrt(quality.pixels/(w*h)),4096/w,4096/h);
  const px=Math.round(w*d),py=Math.round(h*d);
  if(W.width!==px || W.height!==py){W.width=px;W.height=py}
  const css=getComputedStyle($('run'));
  const top=playing?parseFloat(css.paddingTop)||0:0;
  const bottom=playing?parseFloat(css.paddingBottom)||0:0;
  displayScale=Math.max(1,h-top-bottom)/900;
  topSafe=top/displayScale;bottomSafe=bottom/displayScale;
  leftSafe=playing?(parseFloat(css.paddingLeft)||0)/displayScale:0;
  rightSafe=playing?(parseFloat(css.paddingRight)||0)/displayScale:0;
  pauseRoom=playing?Math.max(137,($('pause').offsetWidth+27)/displayScale):150;
  skipRoom=playing?($('skipLesson').offsetWidth+12)/displayScale:0;
  height=900;width=w/displayScale;scaleScreen=W.height*displayScale/h;
  $('flightLayer').style.clipPath=mobile()?'none':`inset(0 0 0 ${101*displayScale}px)`;
  hitX=leftSafe+clamp((width-leftSafe-rightSafe)*.255,270,463);
  c.setTransform(scaleScreen,0,0,scaleScreen,0,top*W.height/h);
  c.imageSmoothingEnabled=false;c.lineJoin='round';c.lineCap='round';
  gradients={};dirty=true;
  if(playing)calculatePads();
  if(padEdit){
    stage.classList.toggle('shortPads',h-top-bottom<260);
    stage.classList.toggle('flatPads',h-top-bottom<240 && (width-leftSafe-rightSafe)*displayScale>=550);
    positionEditor();
  }
}
function requestResize(){
  if(resizePending)return;
  resizePending=true;
  requestAnimationFrame(()=>{resizePending=false;resize()});
}
let viewportTimers=[];
function settleViewport(){
  requestResize();
  // On several iOS releases the toolbar, visual viewport and env() insets
  // finish rotating on different frames. Coalesce late updates, never poll.
  for(const id of viewportTimers)clearTimeout(id);
  viewportTimers=[90,330,740].map(ms=>setTimeout(requestResize,ms));
}
function watchViewport(){
  viewportReady=true;
  watchFullScreen();
  window.addEventListener('resize',requestResize);
  window.addEventListener('orientationchange',settleViewport);
  window.addEventListener('pageshow',settleViewport);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)settleViewport()});
  window.visualViewport?.addEventListener('resize',requestResize);
  window.visualViewport?.addEventListener('scroll',requestResize,{passive:true});
  if(window.ResizeObserver)new ResizeObserver(requestResize).observe(document.documentElement);
  settleViewport();
}
function gradient(key,x,y,x2,y2,from,to){
  if(!gradients[key]){
    const g=c.createLinearGradient(x,y,x2,y2);
    g.addColorStop(0,from);g.addColorStop(1,to);gradients[key]=g;
  }
  return gradients[key];
}
function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function box(x,y,w,h,r,fill,stroke,border=4){
  c.beginPath();
  if(c.roundRect)c.roundRect(x,y,w,h,r);
  else if(w>0&&h>0&&r>0){
    const radius=Math.min(r,w/2,h/2);
    c.moveTo(x+radius,y);
    c.arcTo(x+w,y,x+w,y+h,radius);c.arcTo(x+w,y+h,x,y+h,radius);
    c.arcTo(x,y+h,x,y,radius);c.arcTo(x,y,x+w,y,radius);c.closePath();
  }else c.rect(x,y,w,h);
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=border;c.strokeStyle=stroke;c.stroke()}
}
function disk(x,y,r,fill,stroke,border=4){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.lineWidth=border;c.strokeStyle=stroke;c.stroke()}
}
function line(x,y,a,b,w,color){
  c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function label(str,x,y,size=30,color='#fff',stroke=INK,lw=7,align='center',face='Lilita',limit=500){
  c.font=`${size}px ${face},Smiley,sans-serif`;c.textBaseline='middle';c.textAlign=align;
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.strokeText(str,x,y,limit)}
  c.fillStyle=color;c.fillText(str,x,y,limit);
}
function sparkle(x,y,r,color){
  const d=Math.round(r/3);
  if(!d)return;
  x=Math.round(x);y=Math.round(y);
  rect(x-d/2,y-3*d,d,6*d,color);rect(x-3*d,y-d/2,6*d,d,color);rect(x-d,y-d,d*2,d*2,color);
}
const patterns={
  cloud:[
    '..........www.............','.........wwwww..ww........','.......wwwwwwwwwwww.......',
    '....wwwWWWwwwwWWwwww......','...wwwwwwwwwwwwwllwww.ww..','..wwwllwwwwwwwwllllwwwww..',
    'wwwllwwwwwwwlllllllllwwwww','....lllllll..lllllll......'
  ],
  heart:['..XXX...XXX..','.XhhhX.XhhhX.','XhwwhhXhhhhhX','XhwhhhhhhhhhX','XhhhhhhhhhhhX','XhhhhhppppppX','.XhhpppppppX.','..XpppppppX..','...XpppppX...','....XpppX....','.....XpX.....','......X......'],
  star:['......X......','.....XyX.....','.....XyX.....','....XywyX....','.XXXywwyXXX..','XyyyyyyyyyyXX','.XyyyyyyyyyX.','..XyyyyyyyX..','...XyyyyyX...','..XyyyoyyyX..','..XyoXXXoyX..','..XoX...XoX..','..XX.....XX..'],
  music:['.....XXXXXXX','...XXhhhhhhX','...XhhhhhhhX','...XhhhXXXhX','...XhXX..XhX','...XhX...XhX','...XhX..XXhX','..XXhX.XhhhX','.XhhhX.XpppX','XhhhX...XXX.','XpppX.......','.XXX........'],
  wing:['.XXX..........','XwwwXXX.......','XwwwwwwXX.....','.XwwwwwwwXX...','..XwwwwwwwwXX.','.XwwwwwwwwwwwX','..XwwwwwwwwwX.','...XXwwwwwwX..','....XwwwllX...','.....XXllX....','.......XX.....'],
  pink:[
    '....XXXXX.....XXXXX....','...XaaaaaX...XaaaaaX...','..XawwhhhhX.XahhhhhpX..',
    '.XawwhhhhhhXahhhhhhhpX.','.XawhhhhhhhhhhhhhhhhpX.','XahhhhhhhhhhhhhhhhhhppX',
    'XahhhhhhXXhhhXXhhhhhppX','XhhhhhhhXWhhhXWhhhhhppX','XhhhhhhhXXhhhXXhhhhhppX',
    '.XhhhrrrXXhhhXXhrrrhppX','.XhhhhhhhhhhhhhhhhhppX.','..XhhhhhhhXXXhhhhhppX..',
    '...XhhhhhhhhhhhhhppX...','....XpphhhhhhhhpppX....','.....XXpphhhhpppXX.....',
    '.......XXpppppXX.......','.........XpppX.........','..........XpX..........','...........X...........'
  ],
  gold:[
    '..........XXX..........','.........XyyyX.........','.........XywyX.........',
    '........XywwyyX........','........XywyyyX........','.......XyyyyyyyX.......',
    '..XXXXXyyyyyyyyyXXXXX..','.XwwyyyyyyyyyyyyyyyyyX.','XwwyyyyyyyyyyyyyyyyyyoX',
    'XyyyyyyXXyyyyyXXyyyyyoX','.XyyyyyXWyyyyyXWyyyyoX.','..XyyyyXXyyyyyXXyyyoX..',
    '...XyrrXXyyyyyXXrryX...','....XyyyyyXXXyyyyyX....','....XyyyyyyyyyyyyyX....',
    '...XyyyyyyyoyyyyyyoX...','...XyyyyyyoXoyyyyyoX...','...XyyyooXX.XXooyyoX...',
    '...XyooXX.....XXoooX...','...XoXX.........XXoX...','....X.............X....'
  ]
};
const pixColors={X:INK,W:'#fff',w:'#fff',l:'#b0a4ff',a:'#ffb7d5',h:'#ff6aaa',p:'#e63382',r:'#ff806c',y:'#ffe259',o:'#ff982b'};
const stamps={};
for(const [key,grid] of Object.entries(patterns)){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(...grid.map(r=>r.length));canvas.height=grid.length;
  const pen=canvas.getContext('2d');
  grid.forEach((row,y)=>[...row].forEach((ch,x)=>{
    if(ch!=='.'){pen.fillStyle=pixColors[ch];pen.fillRect(x,y,1,1)}
  }));
  stamps[key]=canvas;
}
function stamp(id,x,y,u,flip=false){
  const im=stamps[id],w=im.width*u,h=im.height*u;
  if(flip){c.save(); c.translate(x,y); c.scale(-1,1); c.drawImage(im,-w/2,-h/2,w,h);c.restore()}
  else c.drawImage(im,x-w/2,y-h/2,w,h);
}
function menuSky(t){
  c.clearRect(0,0,width,height);
  const song=current(),beat=60/song.bpm;
  const audition=sound.mode==='preview'&&!prefs.mute&&t!==0;
  const clock=audition?(sound.legacy?sound.element?.currentTime:
    sound.source?sound.ctx.currentTime-sound.previewAnchor:0):t;
  const wave=(clock?(clock-song.phase)/beat:0)*Math.PI*2;
  if(view==='home'){
    const unit=Math.min(5,Math.max(2,width/246));
    for(let i=0;i<5;i++){
      const span=width+unit*50;
      const x=span-((t*(i%2?4:7)+span*(.15+i*.293))%span)-unit*25;
      c.globalAlpha=i%2?.48:.72;
      stamp('cloud',Math.round(x),[113,161,229,620,680][i],unit*(i%2?1:.72));
    }
  }
  for(let i=0;i<(prefs.quality===0?25:52);i++){
    const x=(i*147.9+30+Math.sin(i)*120+width*3-t*(5+i%5))%width;
    const y=26+((i*97)%595); const k=i%3?Math.sin(t*2.1+11*i):.45*Math.cos(wave)+.55*Math.sin(i+t*1.8);
    c.globalAlpha=.51+.38*k;
    sparkle(x,y,(i%4+1)*2+4*k,'white');
  }
  c.globalAlpha=1;
  if(view!=='home')return;
  const u=Math.min(width/1600,1);
  const ornaments=width<=height ? [
    [-607,-259,'heart',4.2,-.2],[-685,154,'music',3.6,-.25],[610,-249,'music',4.5,.19],
    [684,145,'star',4,.3],[-370,211,'star',3.3,-.25],[410,206,'heart',3.2,.2],
    [-275,-342,'star',3.1,-.22],[287,-352,'heart',3.2,.2]
  ] : [
    [-589,-194,'heart',3.8,-.2],[-648,-56,'music',3,-.25],[582,-176,'music',4.2,.19],
    [669,-28,'star',3.4,.3],[-393,133,'star',2.8,-.25],[395,119,'heart',2.8,.2],
    [-337,-324,'star',2.5,-.22],[337,-324,'heart',2.35,.2]
  ];
  ornaments.forEach(([x,y,k,s,a],i)=>{
    c.save(); c.translate(width/2+x*u,height/2+(width<970?y*.86:y)+10*Math.sin(t*2+i));
    c.rotate(a+.08*Math.sin(t*1.75+i));stamp(k,0,0,s*u);c.restore();
  });
}
// Broken notes reuse their own pixel grid. A bounded pool keeps the pieces
// alive for a fraction of a second after the engine has consumed the note.
const shards=['pink','gold'].map(id=>{
  const grid=patterns[id],image=stamps[id];
  const parts=Array.from({length:6},()=>{
    const tile=document.createElement('canvas');
    tile.width=image.width;tile.height=image.height;return tile;
  });
  const pens=parts.map(tile=>tile.getContext('2d'));
  grid.forEach((row,y)=>[...row].forEach((ch,x)=>{
    if(ch==='.')return;
    const j=(y%4===0?1:y%4===2?-1:0);
    const col=x<8+j?0:x>=15-j?2:1;
    const band=y<image.height*.48+(x%5<2?1:-1)?0:3;
    const pen=pens[col+band];
    pen.fillStyle=pixColors[ch];pen.fillRect(x,y,1,1);
  }));
  return parts;
});
const impacts=Array.from({length:8},()=>({born:-40,life:0}));
const touches=[{time:-100},{time:-100}];
function touchResponse(lane,across,h,t){
  if(prefs.focus||prefs.less)return;
  const p=touches[lane];
  p.x=across;p.y=h;p.time=t;
}
function drawTouches(t){
  if(prefs.focus||prefs.less)return;
  for(let i=0;i<2;i++){
    const p=touches[i],f=(t-p.time)/.198;
    if(f<0||f>=1)continue;
    const x=width*p.x,y=p.y*(height+topSafe+bottomSafe)-topSafe;
    const r=26+(1-(1-f)**2)*63;
    c.globalAlpha=.72*(1-f);
    disk(x,y,r,null,palette[i],9);
    disk(x,y,r-7,null,'white',4);
    for(let j=0;j<4;j++){
      const sign=j%2?1:-1;
      sparkle(x+(j<2?r+14:0)*sign,y+(j>=2?r+14:0)*sign,12*(1-f),'white');
    }
  }
  c.globalAlpha=1;
}
const punch={time:-100,side:0,amplitude:0,duration:0};
let impactSlot=0;
function clearSparks(){
  activeParticles=0;impactSlot=0;punch.time=-100;punch.amplitude=0;
  for(const h of impacts)h.life=0;
  for(const p of touches)p.time=-100;
}
function hitMotion(g,lane,kind,note){
  if(prefs.less||prefs.focus||kind==='wait'||kind==='tap')return;
  const t=g.time,pair=kind==='sync'||kind==='pair',miss=kind==='miss'||kind==='release';
  const lift=kind==='tail',gold=kind==='plus'||kind==='sync'||lift;
  if(!miss && kind!=='split' && kind!=='single' && prefs.shake){
    const amount=kind==='fever'?18:pair?15:lift?13:kind==='plus'?9:kind==='good'?4:7;
    if(t-punch.time>.048 || amount>punch.amplitude){
      punch.time=t;punch.amplitude=amount;punch.side=lane?1:-1;
      punch.duration=amount>=13?.175:.133;
    }
  }
  if(kind==='fever'||kind==='hold')return;
  const h=impacts[impactSlot++%impacts.length];
  h.born=t;h.lane=lane;h.miss=miss;h.gold=gold;h.tail=lift;
  h.power=miss?.55:kind==='good'||kind==='single'?.7:pair||lift?1.14:1;
  // A regular hit tumbles as a recognisable note before it breaks up.
  // Gold hits alternate that drop with an immediate, wider starburst.
  h.drop=miss||kind==='single'||kind==='good'||kind==='perfect'||(kind==='plus'&&g.combo%3===1);
  h.life=h.drop?.396:lift?.419:.365;
  h.tilt=(impactSlot&1)?1:-1;
  h.behind=miss&&note&&!note.hold?Math.max(-.16,note.t-t):0;
}
function drawBrokenNotes(t,speed){
  for(const h of impacts){
    const age=t-h.born;
    if(!h.life||age<0||age>=h.life)continue;
    const lane=h.lane,m=h.miss?1:0,energy=h.power;
    const fx=age/h.life,crush=Math.min(1,age/.042);
    const x=hitX+Math.max(-87,h.behind*speed),y=lanes[lane];
    const v=clamp((age-.026)/(h.life-.026),0,1),travel=1-(1-v)**2;
    const split=h.drop?clamp((age-.156)/(h.life-.156),0,1):v,spread=1-(1-split)**2;
    const ink=palette[lane],gold=h.gold?GOLD:ink;
    c.save();c.translate(x,y);
    if(!m && age<.15){
      const a=age/.15;
      c.globalAlpha=.56*(1-a);
      disk(0,0,31+31*a,ink);
      c.globalAlpha=.96*(1-a);
      for(let i=0;i<8;i++){
        c.rotate(Math.PI/4);
        const len=(i%2?31:54)*energy*(1-a),from=41+51*a;
        rect(from,-5,len,10,i%2?gold:'white');rect(from,-2,len*.75,4,'white');
      }
    }
    // The wings shear away, followed by the six interlocking fragments.
    const alpha=clamp((1-fx)*2.85,0,1);
    if(!h.tail && fx<.86){
      for(let sign=-1;sign<=1;sign+=2){
        c.save();
        c.globalAlpha=alpha*(1-fx*.55);
        c.translate(sign*(48+energy*52*travel)-58*v,-5-74*travel*energy+141*v*v);
        c.rotate(sign*travel*(2.15+.44*h.tilt));
        stamp('wing',0,0,2.65*(1-fx*.81),sign>0);c.restore();
      }
    }
    const k=1-v*.53;
    if(h.drop && age>=.027){
      c.translate(-63*travel,243*v*v-37*travel);
      c.rotate(h.tilt*travel*1.4);
    }
    if(age<.027){
      c.scale(1+crush*.26,1-crush*.49);
      stamp(lane?'gold':'pink',0,0,4.1);
    }else{
      const fragments=shards[lane];
      for(let j=0;j<fragments.length;j++){
        const side=j%3-1,lower=j>2,bit=fragments[j];
        const dx=h.drop?side*52*spread:side*(lower?71:89)*spread*energy-70*v+h.tilt*(side?3:16)*spread;
        const dy=h.drop?(lower?23:-43)*spread:
          (lower?-5:-69)*energy*spread+(227+(j%3)*18)*v*v-(h.tail?46*spread:0);
        const size=k*4.1;
        c.save();c.globalAlpha=alpha;
        c.translate(dx,dy);c.rotate((side||h.tilt)*(lower?1.7:-1.23)*v);
        if(age<.085){
          const squash=(.085-age)/.058;
          c.scale(1+.2*squash,1-.32*squash);
        }
        c.drawImage(bit,-bit.width*size*.5,-bit.height*size*.5,bit.width*size,bit.height*size);
        c.restore();
      }
    }
    if(!h.drop && age<.135){
      c.globalAlpha=1-age/.135;
      sparkle(0,-35*fx,energy*(h.gold?30:17),'#fff');
    }
    c.restore();
  }
}
function stageBackground(t,pulse,boost,peak){
  const elapsed=t-punch.time;
  const shake=prefs.shake&&!prefs.less&&!prefs.focus&&elapsed>=0 && elapsed<punch.duration;
  if(shake){
    const u=elapsed/punch.duration,amount=punch.amplitude*(prefs.shake===2?1.65:1)*(1-u)**2;
    const dx=punch.side*amount*.78*Math.sin(u*15+.9),dy=amount*Math.cos(u*11);
    // Overscan just the scenery. The hit plane, notes and touch field stay fixed.
    const zx=1+amount*2.15/width,zy=1+amount*2.15/(height+topSafe+bottomSafe);
    c.save();
    c.translate(dx-amount*1.075,dy-amount*1.075+(zy-1)*topSafe);c.scale(zx,zy);
  }
  playSky(t,pulse,boost,peak);road(t,boost);
  if(shake)c.restore();
}

function cometSparks(lane,kind){
  if(prefs.less||prefs.focus||kind==='wait')return;
  const miss=kind==='miss'||kind==='release'||kind==='split';
  const gold=kind==='plus'||kind==='sync'||kind==='tail';
  const bright=game.fever&&!miss;
  const count=miss?5:kind==='good'?4:gold?(bright?22:17):bright?14:10;
  for(let i=0;i<count && activeParticles<quality.particles;i++){
    const p=particles[activeParticles++];
    const a=i*2.4+lane,v=130+Math.random()*(gold?300:190);
    p.x=Math.cos(a)*38;p.y=lanes[lane]+Math.sin(a)*38;
    p.vx=Math.cos(a)*v*.72;p.vy=miss?130+v*.5:Math.sin(a)*v-55;
    p.born=game.time;p.life=miss?.26:gold?.34:.24;
    p.color=miss?'#aba1cb':i%3===0?'white':gold?'#ffe452':palette[lane];
    if(bright && i%3===1)p.color=crew[i%5].color;
    p.star=(gold||bright)&&i%2===0;p.s=(gold?6:4)+Math.random()*9;
  }
}
function drawSparks(t){
  for(let i=activeParticles-1;i>=0;i--){
    const p=particles[i],age=t-p.born;
    if(age>=p.life){
      particles[i]=particles[--activeParticles];particles[activeParticles]=p;continue;
    }
    const u=1-age/p.life;
    c.globalAlpha=clamp(u,0,1);
    const x=hitX+p.x+p.vx*age,y=p.y+p.vy*age+440*age*age;
    if(p.star)sparkle(x,y,p.s*u*1.8,p.color);
    else rect(x,y,p.s*u,p.s*u,p.color);
  }
  c.globalAlpha=1;
}
function playSky(t,pulse,boost,peak){
  const bg=prepareScene(current().scene);
  const still=prefs.less||prefs.focus,extent=height+topSafe+bottomSafe;
  if(bg.naturalWidth){
    const ratio=bg.naturalWidth/bg.naturalHeight;
    const span=Math.max(width*1.08,extent*ratio);
    const drift=still||!prefs.quality?0:Math.sin(t*.085);
    c.drawImage(bg,(width-span)*(.5+.45*drift),height+bottomSafe-span/ratio,span,span/ratio);
  }else rect(0,-topSafe,width,extent,'#78dbff');
  if(!still){
    c.globalAlpha=.021*pulse+peak*(.042+.018*pulse);
    rect(0,-topSafe,width,extent,'#fff6cc');
  }
  if(boost && !prefs.focus){
    c.globalAlpha=boost*(prefs.less?.12:.29+.027*pulse);
    rect(0,-topSafe,width,extent,gradient('sky',0,0,0,850,'#6214fc','#ff399a'));
  }
  if(!still){
    for(let i=0;i<quality.stars;i++){
      const x=width-((i*233+10000+t*(55+i%5*28))%(width+100));
      const y=126+(i*37)%637;
      if(Math.abs(y-lanes[0])<62 || Math.abs(y-lanes[1])<62)continue;
      c.globalAlpha=.49+.2*Math.sin(t*2+i)+.17*boost;
      sparkle(x,y,(i%4+2)*(1.8+boost*.9),boost&&i%2?'#fff899':'#fff');
    }
    if(boost){
      c.globalAlpha=.59*boost;
      for(let i=0;i<(prefs.quality?22:9);i++){
        const y=146+(i*157)%602;
        if(Math.abs(y-lanes[0])<80||Math.abs(y-lanes[1])<80)continue;
        const x=width-((i*377+12000+t*(740+47*(i%4)))%(width+200));
        rect(x,y,38+(i%4)*28,4,i%2?'#fff':crew[i%5].color);
      }
    }
  }
  c.globalAlpha=1;
}
function road(t,boost){
  const d=t*(prefs.less||prefs.focus?0:380),base=803;
  for(let x=-((d*.69+300)%100);x<width+100;x+=100){
    rect(x,751,10,62,'#685eaf');rect(x+2,752,4,50,'#ffc0e8');
    rect(x-3,748,16,8,'#805cbc');rect(x-2,746,13,4,'white');
  }
  for(let y of [761,786]){
    rect(0,y,width,6,'#6756a6');rect(0,y,width,3,'#eefcff');
  }
  rect(0,base-7,width,104,'#463080');rect(0,base,width,12,'#fff5f6');
  rect(0,base+12,width,25,'#8cdeff');
  rect(0,base+44,width,55+bottomSafe,'#8180e6');
  for(let x=-(d+1000)%80;x<width+80;x+=80){
    rect(x,base+3,5,34,'#574595');rect(x+5,base+12,5,25,'#a6a3ed');
    if(!prefs.quality||prefs.focus)continue;
    for(let y=0;y<12;y++)rect(x-y*4,base+45+4*y,38,4,'#674cae');
  }
  if(boost&&!prefs.focus){
    c.globalAlpha=boost*.65;
    rect(0,base+12,width,25,'#ff9ed2');rect(0,base+44,width,55+bottomSafe,'#e84a97');
    c.globalAlpha=1;
  }
  rect(0,base+17,width,8,'white');
  if(prefs.brightness<100||prefs.focus){
    c.globalAlpha=1-Math.min(prefs.brightness,prefs.focus?48:100)/100;
    rect(0,-topSafe,width,height+topSafe+bottomSafe,'#150e38');c.globalAlpha=1;
  }
}
function laneBar(index,t,speed,game){
  const y=lanes[index],color=palette[index];
  const bg=gradient('lane',hitX*.25,0,width,0,'#36368300','#423585');
  if(!gradients.shade){bg.addColorStop(.18,'#353375bb');gradients.shade=true}
  c.globalAlpha=Math.max(prefs.laneAlpha,prefs.focus?80:0)/100;
  rect(0,y-56,width,112,bg);c.globalAlpha=1;
  const edge=gradient('edge',0,0,hitX,0,'#ffffff00','#ffffffc5');
  for(const side of [-1,1]) {
    rect(0,y+side*56-2,width,4,edge);
    rect(hitX,y+side*51-1,width,2,color);
  }
  for(let i=0;i<width/speed/game.chart.beat+2;i++){
    const dt=game.chart.phase-t, b=game.chart.beat;
    const x=hitX+((dt%b+b)%b+i*b)*speed;
    rect(x,y-42,4,84,'#ffffff21');
    rect(x-3,y-4,10,8,'#fff8');
  }
  rect(hitX,y-1,width,2,'#ffffff47');
}
function laneTarget(index,t,game){
  const y=lanes[index],color=palette[index];
  const press=t-game.pressTime[index],now=game.down[index].size||press<.09;
  const wave=(t-game.chart.phase)*Math.PI*2/game.chart.beat;
  const breathe=prefs.less||prefs.focus?0:1.8*Math.cos(wave);
  const rebound=press>=0&&press<.18&&!prefs.less?-15*Math.sin(press*46)*Math.exp(-press*10):0;
  const hit=t-Math.max(game.hitTime[index],game.tailTime[index],game.pairTime);
  if(!prefs.focus && !prefs.less && hit>=0 && hit<.227){
    const f=hit/.227,span=405*(1-(1-f)**2),alpha=(1-f)**1.5;
    c.globalAlpha=alpha*.37;
    rect(hitX,y-49,65+span*.66,98,color);
    c.globalAlpha=alpha;
    for(let edge=-1;edge<=1;edge+=2){
      const rim=y+edge*52;
      rect(hitX,rim-4,span+48,8,color);
      rect(hitX+span*.71,rim-3,span*.29+48,6,'white');
      sparkle(hitX+span+48,rim,15-9*f,'white');
    }
    c.globalAlpha=1;
  }
  const r=61+breathe+rebound;
  disk(hitX,y,r,now?'#ffffffe0':'#30226499',INK,9);
  disk(hitX,y,r-5,null,'white',6);
  disk(hitX,y,r-13,null,color,8);
  disk(hitX,y,35,null,'#ffffff9a',3);
  disk(hitX,y,5,now?INK:'white');
  if(game.combo>=12){
    sparkle(hitX-72,y-33,7,color);sparkle(hitX+72,y+33,7,color);
    if(game.combo>=40){sparkle(hitX+72,y-33,8,'white');sparkle(hitX-72,y+33,8,'white')}
  }
  for(let sign of [-1,1]){
    const q=y+sign*73;
    c.beginPath();c.moveTo(hitX-12,q+sign*8);c.lineTo(hitX,q-sign*5);c.lineTo(hitX+12,q+sign*8);
    c.strokeStyle=INK;c.lineWidth=7;c.stroke();c.strokeStyle='white';c.lineWidth=3;c.stroke();
  }
}
function keyGuide(index,g,t){
  const y=lanes[index],color=palette[index],now=g.down[index].size||t-g.pressTime[index]<.09;
  const key=index===0?'F':'J';
  box(25,y-31,68,62,14,now?color:'white',INK,5);
  label(key,59,y+2,45,INK,null);
  if(hitX>345)label(index===0?'上轨':'下轨',58,y+54,23,'white',INK,5);
}
function flyNote(n,t,speed){
  const y=lanes[n.lane], color=palette[n.lane];
  const x=hitX+(n.t-t)*speed,head=n.status===1?hitX:x,x2=Math.max(head,x+n.hold*speed);
  if(n.status===3){
    // The first thumb has landed. Keep the note tucked in the ring until
    // the other thumb arrives or the normal chord window expires.
    const u=prefs.less||prefs.focus?1:clamp((t-n.t-n.delta)/.079,0,1);
    const ease=1-(1-u)**3;
    c.save();c.translate(hitX,y);
    if(!prefs.less && !prefs.focus){
      for(let sign=-1;sign<=1;sign+=2){
        const dx=sign*(63-27*ease);
        stamp('wing',dx,-3-13*ease,2.6-ease*1.15,sign===1);
        sparkle(sign*(75-28*ease),12+7*ease,12-4*ease,'#fff');
      }
    }
    c.scale(1+Math.sin(u*Math.PI)*.16,.76-.13*ease);
    stamp(n.lane?'gold':'pink',0,0,4.1-.68*ease);
    c.restore();
    return;
  }
  if(n.status===2){
    if((prefs.less||prefs.focus)&&n.outcome==='miss'&&t-n.judged<.17){
      c.globalAlpha=1-(t-n.judged)/.17;
      stamp(n.lane?'gold':'pink',x,y+290*(t-n.judged),3.7);
      c.globalAlpha=1;
    }
    return;
  }
  if(n.hold){
    box(head,y-23,Math.max(4,x2-head)+16,46,19,INK);
    box(head,y-18,Math.max(4,x2-head)+12,36,16,color,'white',4);
    const active=n.status===1&&!prefs.less&&!prefs.focus;
    const flow=active?(t*268)%44:0;
    if(active){
      const p=clamp((t-n.t)/n.hold,0,1);
      c.save();
      c.lineWidth=7;c.strokeStyle='white';
      c.beginPath();c.arc(head,y,73,-Math.PI*.5,(p*2-.5)*Math.PI);c.stroke();
      c.lineWidth=3;c.strokeStyle=color;c.stroke();
      const reach=Math.min(x2-head,158);
      c.globalAlpha=.65;
      rect(head+20,y-11,Math.max(0,reach-26),4,'#fff');
      c.globalAlpha=.87;
      for(let q=0;q<3;q++){
        const pulse=(t*3.15+q/3)%1;
        const ry=23+pulse*49;
        sparkle(head+22+33*pulse,y+(q%2?ry:-ry),11*(1-pulse),'white');
      }
      c.restore();
    }
    for(let a=x2-36-flow;a>head+28;a-=44){
      sparkle(a,y,n.status===1?11:7,'white');
      if(n.status===1)rect(a+9,y-3,10,6,'#ffffffb0');
    }
    disk(x2,y,22,color,INK,6);disk(x2,y,14,'white');
  }
  if(n.pair && n.lane===0){
    for(let j=61;j<lanes[1]-y-38;j+=21)rect(head-4,y+j,8,12,'white');
  }
  const charging=n.status===1&&!prefs.focus&&!prefs.less;
  const wingLift=charging?9*Math.sin(t*39):prefs.focus||prefs.less?0:Math.sin(18*t+head*.009)*4;
  stamp('wing',head-46,y-5+wingLift,2.8);
  stamp('wing',head+46,y-5+wingLift,2.8,true);
  stamp(n.lane===0?'pink':'gold',head,y,charging?4.2+.23*Math.sin(t*32):4.1);
  if(n.hold && n.status!==1)label('HOLD',head,y-61,18,'white',INK,5,'center','Pixel');
}
const flightBounds=[[225,75,93],[240,69,99],[240,72,96],[231,78,90],[225,75,93]];
function player(g,t,boost){
  const member=crew[prefs.member],still=prefs.less||prefs.focus;
  const lift=still?0:5*Math.sin((t-g.chart.phase)*Math.PI/g.chart.beat);
  const twin=$('partner'),age=t-g.pairTime;
  // A new press ends the chord afterimage immediately, except for an
  // actual hold which still needs its second sprite.
  const both=(age<.28 && Math.max(g.pressTime[0],g.pressTime[1])<=g.pairTime)||!!g.holds[1-g.lane];
  if(twin.hidden===both)twin.hidden=!both;
  // Resolve a chord directly onto its two lanes, including the frame on
  // which the second thumb lands. A lane change never crosses a note.
  const pose=both||still?g.lane:g.position();
  const level=Math.min(1,g.combo/48);
  function show(lane,clone){
    const elapsed=t-Math.max(g.hitTime[lane],g.tailTime[lane]);
    const u=clamp(elapsed/.185,0,1);
    const kick=still?0:Math.sin(u*Math.PI*2)*Math.exp(-u*2.3);
    const y=lanes[0]+(lanes[1]-lanes[0])*(clone?lane:pose)+lift;
    const targetX=hitX-181+33*kick;
    const opacity=clone&&!g.holds[lane]?(still?.86:clamp((.28-age)/.09,0,.94)):1;
    const h=(clone?135:143)+16*kick;
    c.save();
    c.translate(targetX,y);
    if(!still && (boost||level>.09||clone)){
      const tail=34+level*104+42*boost;
      const strength=clone?.94:Math.max(.83*boost,.75*level);
      const n=boost?5:3;
      for(let i=0;i<n;i++){
        const dx=tail*(.42+(i%3)*.23),dy=(i-(n-1)*.5)*11;
        c.globalAlpha=strength*opacity;
        rect(-41-dx,dy,dx+48,9,boost?crew[i].color:i===1?'#fff':palette[lane]);
        if(prefs.quality){
          const f=((t+11)*2.15+i*.35)%1;
          c.globalAlpha=strength*opacity*(1-f);
          sparkle(-45-dx-f*48,dy+6,10-4*f,'white');
        }
      }
    }
    c.globalAlpha=opacity;
    const slide=(t-g.move)/.15;
    const angle=(both||still||slide>=1?0:(g.lane?1:-1)*.19*Math.sin(slide*Math.PI))-.055*kick;
    if(angle)c.rotate(angle);
    const sprite=clone?twin:$('lead');
    const [gw,gy,gh]=flightBounds[prefs.member];
    if(!still && prefs.quality && sprite.naturalWidth){
      const k=h/gh;
      const tx=Math.round(displayScale*targetX),ty=Math.round(displayScale*(y+topSafe));
      sprite.style.transform=`translate3d(${tx}px,${ty}px,0) rotate(${angle}rad) scale(${k*displayScale}) translate(${79/k-gw}px,${-gy-gh/2}px)`;
      if(clone)sprite.style.opacity=String(opacity);
    }else if(member.comet.naturalWidth){
      const w=h*member.comet.naturalWidth/member.comet.naturalHeight;
      c.drawImage(member.comet,79-w,-h/2,w,h);
    }
    if(!still&&u<1&&prefs.quality){
      c.beginPath();c.arc(15,0,67+13*u,-.76,.91);
      c.strokeStyle=both?palette[lane]:'white';c.lineWidth=(1-u)*11;c.stroke();
    }
    c.restore();
  }
  if(both)show(1-g.lane,true);
  show(g.lane,false);
}
const feedbackNames={plus:'PERFECT+',perfect:'PERFECT',good:'GOOD',miss:'MISS',hold:'HOLD',wait:'',release:'提前松手'};
function drawFeedback(g,t,speed){
  drawSparks(t);
  drawBrokenNotes(t,speed);
  const gap=t-g.pairTime;
  if(gap>=0 && gap<.265 && !prefs.less && !prefs.focus){
    const f=gap/.265,mid=(lanes[0]+lanes[1])*.5;
    c.save();c.globalAlpha=1-f*f;
    const w=(1-f)*16;
    for(let i=0;i<12;i++){
      const offset=Math.round(Math.sin(i*1.4+f*8)*2)*4;
      const y=mid+(i-6)*11;
      rect(hitX+offset-w/2,y,w,13,i<6?PINK:GOLD);
      rect(hitX+offset-w/4,y,w*.5,12,'white');
    }
    sparkle(hitX,mid,30*(1-f),'white');
    const rise=36+f*65;
    for(let sign=-1;sign<=1;sign+=2)sparkle(hitX+sign*rise,mid,(1-f)*15,GOLD);
    c.restore();
  }
  for(let i=0;i<2;i++){
    const fb=g.feedback[i],px=hitX,py=lanes[i];
    const stray=t-g.extraTime[i];
    if(stray>=0&&stray<.18){
      c.globalAlpha=1-stray/.18;
      label('空击',px-107,py+85,26,'#fff',INK,5);c.globalAlpha=1;
    }
    if(!fb||fb.kind==='wait')continue;
    const dt=t-fb.time;
    const holding=fb.kind==='hold'&&!!g.holds[i];
    if((dt>.4&&!holding)||dt<0)continue;
    const kind=fb.kind,tail=t-g.tailTime[i]<.22;
    const gold=kind==='plus'||tail;
    const bad=kind==='miss'||kind==='release';
    const color=gold?'#ffea52':bad?'#ff90b3':kind==='good'?'#aaffff':palette[i];
    c.save();c.globalAlpha=holding?1:clamp((.4-dt)*6,0,1);
    if(!prefs.less && dt<.21 && !bad && kind!=='wait'){
      c.save();
      const f=dt/.21,r=55+(gold?57:42)*(1-(1-f)**2);
      c.globalAlpha=(1-f)*(kind==='good'?.56:.95);
      disk(px,py,r,null,color,Math.max(1,(gold?16:11)*(1-f)));
      if(!prefs.focus && gold && f>.16){
        disk(px,py,41+(f-.16)*61,null,'white',Math.max(1,9*(1-f)));
      }
      if(g.fever&&!prefs.focus){
        disk(px,py,r-9,null,'#fff2ac',5*(1-f));
        for(let j=0;j<4;j++)sparkle(px+(j%2?1:-1)*r*.67,py+(j>1?1:-1)*r*.61,12-8*f,crew[j].color);
      }
      if(!prefs.focus && (gold || kind==='perfect')){
        const steps=prefs.quality?20:10;
        for(let j=0;j<steps;j++){
          const angle=j*Math.PI*2/steps;
          rect(px+Math.cos(angle)*(r+6)-4,py+Math.sin(angle)*(r+6)-4,8,8,'white');
        }
      }
      c.restore();
    }
    // Text stays outside the 112-unit lanes, including the second GOOD line.
    c.translate(px,py-110-Math.min(.36,dt)*24);
    const factor=prefs.less||prefs.focus?1:1+.255*Math.sin(Math.min(1,dt/.121)*Math.PI)*Math.exp(-dt*5);
    c.scale(factor,factor);
    label(feedbackNames[kind],0,0,kind==='release'?34:42,holding?'#d9ffff':color,INK,8);
    if(kind==='good' && fb.delta!==0)label(fb.delta<0?'EARLY':'LATE',0,29,16,'white',INK,5,'center','Pixel');
    c.restore();
  }
  if(!g.combo && t-g.warningTime<.48)label('连续空击 · 断连',width*.53,512,35,'#ffcdde',INK,7);
  else if(t-g.syncTime<.36)label(g.syncLabel,hitX+200,512,38,g.syncLabel==='SYNC!'?'#ffec4a':'white',INK,8);
}

function hud(g,t,song){
  const available=width-leftSafe-rightSafe,compact=available<1450,right=width-rightSafe-pauseRoom;
  const left=compact?Math.min(available*.26,327):392;
  c.save();c.translate(leftSafe,0);
  box(32,29,left,89,24,'#fff',INK,6);
  const m=crew[prefs.member];
  disk(80,73,37,m.color);
  if(m.still.naturalWidth)c.drawImage(m.still,46,42,69,64);
  label(song.mix?songLabel(song):song.title,132,59,36,INK,null,0,'left','Lilita',left-117);
  label((g.chart.review?'片段重练  /  '+levels[g.diff].en:(g.auto?'AUTO  /  ':'')+levels[g.diff].en+'  •  '+song.bpm+' BPM'),132,95,22,'#8062ba',null,0,'left','Lilita',left-120);
  c.restore();
  label(String(g.score).padStart(7,'0'),right,73,compact?49:64,'#fff',INK,10,'right','Lilita',Math.min(available*.19,right-leftSafe-available*.60-12));
  const center=leftSafe+available*.472,bar=Math.min(356,available*.209);
  const until=Math.min(g.chart.duration,g.burstEnd);
  const charge=g.fever?clamp((until-t)/Math.max(.001,until-g.burstStart),0,1):g.charge/18;
  box(center-bar/2,67,bar,32,16,INK,'white',4);
  const fill=gradient('charge',center-bar/2,0,center+bar/2,0,'#ff5ba7','#ffed5a');
  if(!gradients.mid){fill.addColorStop(.55,'#ff928d');gradients.mid=true}
  const live=gradient('live',center-bar/2,0,center+bar/2,0,'#ff609c','#65eeff');
  if(!gradients.rainbow){live.addColorStop(.38,'#ffe949');live.addColorStop(.67,'#94ffaf');gradients.rainbow=true}
  if(charge>0)box(center-bar/2+6,73,(bar-12)*charge,20,11,g.fever?live:fill);
  for(let i=1;i<9;i++)rect(center-bar/2+i*bar/9,74,3,18,'#30125c80');
  stamp('star',center-bar/2,79,4.4);
  label(g.fever?'FEVER  '+Math.max(0,Math.ceil(until-t))+'s':'FEVER',center,41,33,g.fever?'#fff978':'white',INK,7);
  if(g.combo>1){
    const timing=t-Math.max(g.hitTime[0],g.hitTime[1],g.tailTime[0],g.tailTime[1]);
    const scale=prefs.less||prefs.focus?1:1+Math.max(0,.14-timing)*1.02;
    if(!prefs.less&&!prefs.focus && g.combo%10===0 && timing<.28){
      const f=timing/.28;
      c.globalAlpha=1-f;
      for(let sign=-1;sign<=1;sign+=2){
        stamp('wing',center+sign*(78+28*f),194-13*f,3.5,sign>0);
        sparkle(center+sign*(105+36*f),165,12,GOLD);
      }
      c.globalAlpha=1;
    }
    c.save();c.translate(center,199);c.scale(scale,scale);
    label(g.combo,0,-4,84,'white',INK,11);
    label('COMBO',0,51,23,'#fff15e',INK,7,'center','Pixel');c.restore();
  }
  if(g.fever)celebrate(g,t);
  const track=mobile()?padTrack:{x:leftSafe+39,w:available-69};
  paintTimeline(track,g.progress,timeText(Math.max(0,t))+' / '+timeText(g.chart.duration));
}
function lessonHud(g,t){
  const state=lesson,step=state.step;
  const x=leftSafe+26,avail=width-leftSafe-rightSafe,space=avail-pauseRoom-skipRoom-38;
  const left=mobile()?(prefs.flip?'右手':'左手'):'F 键';
  const right=mobile()?(prefs.flip?'左手':'右手'):'J 键';
  const main=step===0?left+'点爱心':step===1?right+'点星星':step===2?'爱心、星星交替':step===3?left+'按住爱心':step===4?'双手一起按':'跟着节奏连打';
  let hint=step<2?'等音符和判定圈重合，再按下':step===2?left+'开始，交替点 4 下':step===3?'按住，直到白色尾端进圈':step===4?'看竖线，两侧同时按下':'爱心、星星、爱心　停一拍　星星、爱心';
  if(g.holds[0])hint='继续按住，等白色尾端进圈';
  if(state.missed)hint=step===3?'别急着松手，再试一次':step===4?'两边要一起按，再试一次':'没关系，跟着下一轮再试';
  if(g.breaks)hint='只按亮起的一侧，下一轮再试';
  if(state.passed)hint=step===5?'六步完成！准备开始演出':'成功！准备下一步';
  const color=state.passed?'#79efbc':state.missed?'#ffbfcd':'#fff';
  const total=lessonBars[step+1]-lessonBars[step];
  const fraction=clamp((t/g.chart.beat-lessonBars[step])/total,0,1);
  box(x,23,space,105,23,'#fff',INK,6);
  box(x+10,33,Math.min(239,space*.36),85,17,INK);
  label('教学  '+(step+1)+' / 6',x+10+Math.min(239,space*.36)/2,76,40,'#fff',null,0,'center','Smiley',Math.min(204,space*.31));
  const sx=x+Math.min(239,space*.36)+35;
  const wide=space-(sx-x)>684;
  label(main,sx,79,48,INK,null,0,'left','Smiley',space-(sx-x)-(wide?327:22));
  if(wide){
    // Mirror the actual exercise. Filled markers show successful inputs.
    let index=0;
    for(const n of g.chart.notes){
      if(n.step!==step)continue;
      const px=x+space-62-(step===5?4:step===2?3:step===4?1:0)*57+index++*57;
      if(n.status===2&&n.outcome!=='miss')disk(px,75,28,'#90eecd');
      if(n.hold)rect(px-114,69,110,13,PINK);
      stamp(n.lane?'star':'heart',px,75,3.35);
    }
  }
  const mid=leftSafe+avail*.558;
  const w=Math.min(880,avail*.74);
  box(mid-w/2,160,w,84,20,'#291653e8',color,4);
  label(hint,mid,204,41,color,null,0,'center','Smiley',w-35);
  const barW=mobile()?Math.min(avail*.42,padTrack.w):avail*.42;
  const barX=mobile()?padTrack.x+(padTrack.w-barW)/2:leftSafe+(avail-barW)/2;
  const slot=barW/6,segment=slot-Math.min(11,slot*.25),inset=Math.min(4,segment*.16);
  for(let i=0;i<6;i++){
    const a=barX+i*slot;
    box(a,833,segment,28,10,i<step?'#75ffc9':INK,'white',4);
    if(i===step)box(a+inset,837,(segment-2*inset)*fraction,20,8,state.passed?'#75ffc9':GOLD);
  }
}
function renderPlay(g,count){
  const t=g.time, phase=(t-g.chart.phase)/g.chart.beat;
  const pulse=(1+Math.cos(phase*Math.PI*2))*.5;
  const boost=clamp(Math.min((t-g.burstStart)*4,(Math.min(g.burstEnd,g.chart.duration)-t)*1.65),0,1);
  const speed=Math.max(485,(width-hitX)/1.65)*prefs.speed;
  let peak=0;
  if(g.chart.peaks)for(const [a,b] of g.chart.peaks){
    if(t>=a && t<=b){peak=clamp(Math.min(t-a,b-t)/g.chart.beat,0,1);break}
  }
  stageBackground(t,pulse,boost,peak);
  drawTouches(t);
  for(let i=0;i<2;i++)laneBar(i,t,speed,g);
  // Raised pads must never conceal the judgement rings or incoming notes.
  if(mobile())thumbs(g,t);
  for(let i=0;i<2;i++)laneTarget(i,t,g);
  drawFeedback(g,t,speed);
  for(let i=g.visible;i<g.chart.notes.length;i++){
    const n=g.chart.notes[i];if(hitX+(n.t-t)*speed>width+110)break;
    if(g.chart.lesson && n.step!==lesson.step)continue;
    flyNote(n,t,speed);
  }
  player(g,t,boost);
  if(!mobile())for(let i=0;i<2;i++)keyGuide(i,g,t);
  if(g.chart.lesson)lessonHud(g,t);else hud(g,t,current());
  if(count>0){
    disk(width/2,519,58,'#321969d4','white',6);
    label(count,width/2,520,82,'#fff567',INK,9);
    if(mobile()&&!g.auto){
      const split=width*prefs.split/100;
      const holdLeft=g.holds[prefs.flip?1:0],holdRight=g.holds[prefs.flip?0:1];
      label(holdLeft?'重新按住':prefs.flip?'左手按星星':'左手按爱心',split/2,517,38,'white',INK,8);
      label(holdRight?'重新按住':prefs.flip?'右手按爱心':'右手按星星',(width+split)/2,517,38,'white',INK,8);
    }
  }else if(!g.chart.lesson && t<1.65 && g.chart.start===0 && !g.auto){
    if(!mobile())label('F  上轨     J  下轨',width/2,511,37,'white',INK,8);
  }
}

function thumbs(g,t){
  for(let i=0;i<2;i++){
    const p=padRects[i],lane=p.lane;
    const hot=g.down[lane].size||t-g.pressTime[lane]<.115;
    const next=g.chart.lesson?g.chart.notes[g.cursor]:null;
    const guide=next&&next.step===lesson.step && (next.pair||next.lane===lane) && !lesson.missed && !g.holds[0];
    if(hot&&!prefs.less){
      const color=palette[lane];
      const light=gradient('hand'+i,i?width:0,0,i?width-180:180,0,color+'bb',color+'00');
      rect(i?width-180:0,0,180,height,light);
    }
    paintThumb(p,hot,guide);
  }
}

// Stays inside the right-hand header, well above even a HOLD label.
function celebrate(g,t){
  const age=t-g.burstStart,remaining=Math.min(g.chart.duration,g.burstEnd)-t;
  if(age>2.65||remaining<=0)return;
  const still=prefs.less||prefs.focus;
  const w=Math.min(715,(width-leftSafe-rightSafe)*.397);
  const enter=clamp(age/.24,0,1),out=clamp((2.65-age)/.42,0,1);
  const alpha=Math.min(1,enter*2,remaining/.35,out);
  c.save();c.translate(width-rightSafe-w-8,214);
  c.scale(w/715,w/715);
  c.globalAlpha=alpha;
  if(!still){
    const flash=clamp(age/.49,0,1);
    if(flash<1){
      for(let i=0;i<15;i++){
        const y=(i%2?1:-1)*(50+27*flash),x=30+i*46;
        sparkle(x,y,(1-flash)*16,i%3?'#fff':crew[i%5].color);
      }
    }
    c.translate((1-enter)**3*112,0);
  }
  const fill=gradient('cutIn',0,0,715,0,'#7f169d00','#d03a81');
  if(!gradients.cut){fill.addColorStop(.31,'#7d399f');gradients.cut=true}
  rect(6,-49,700,98,fill);
  for(let j=0;j<5;j++){
    const y=j%2?-54:49;
    rect(115+j*116,y,104,5,crew[j].color);
  }
  if(!still){
    for(let i=0;i<6;i++){
      const x=630-((age*441+109*i)%504);
      rect(x,-45+17*i,76,4,'#fff5');
    }
  }
  for(let i=0;i<5;i++){
    const kid=crew[i];
    const wave=still?0:Math.sin(age*Math.PI/g.chart.beat-i*.76);
    const h=102+wave*5;
    const dx=232+i*105+(still?0:Math.max(0,.31-age+i*.028)*115);
    const y=(i%2?1:-5)-wave*7;
    if(kid.still.naturalWidth){
      const span=h*kid.still.naturalWidth/kid.still.naturalHeight;
      c.drawImage(kid.still,dx-span/2,y-h/2,span,h);
    }
    sparkle(dx+39,y+41*(i%2?1:-1),9+3*wave,'white');
  }
  c.rotate(-.085);label('FEVER!',84,12,56,'#fff466',INK,12);
  c.restore();
}
