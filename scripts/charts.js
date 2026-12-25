'use strict';
const levels = [
  {name:'轻松',en:'EASY',color:'#7af4c2'},
  {name:'普通',en:'NORMAL',color:'#ffde59'},
  {name:'挑战',en:'HARD',color:'#ff8eb5'}
];

// The songbook includes all built-in tracks, including the original remix grid.
function makeChart(song,diff,short) {
  const beat=60/song.bpm, half=beat/2;
  const start=short ? song.phase+song.clip[0]*beat*4 : 0;
  const end=short ? Math.min(song.duration,song.phase+song.clip[1]*beat*4) : song.duration;
  const notes=[];
  const add=(idx,lane,len=0)=>{
    const t=song.phase+idx*half-start, hold=len*half;
    if(t<-.0001 || t+hold>end-start-.14) return;
    notes.push({t:Math.max(0,t),lane,hold,status:0});
  };
  if(song.maps){
    for(const [ms,side,sustain] of song.maps[diff]){
      const t=ms/1000-start, hold=sustain/1000;
      if(t<-.02 || t+hold>end-start-.1)continue;
      for(const lane of side===2?[0,1]:[side])notes.push({t:Math.max(0,t),lane,hold,status:0});
    }
  } else {
    // Imported songs keep the user's recording. Density follows onset energy,
    // with space for the melody and deliberate rests after long notes.
    let last=-20, run=0, prev=0, lock=0;
    const steps=song.pulses;
    for(let i=0;i<steps.length;i++){
      const q=steps[i], k=i%8;
      if(q<.075 || i<lock || (i<2&&!short))continue;
      if(k%2 && (diff===0 || q<(diff===2?.4:.78))) continue;
      if(k%4 && q<[.51,.24,.13][diff]) continue;
      if(diff===0 && i-last<2) continue;
      const lane=(run>1 || i-last<2) ? 1-prev : ((i>>2)+(i>>4)+(q>.75?1:0))%2;
      const long=diff!==0 && k===0 && q>.48 && i+4<steps.length && Math.max(...steps.slice(i+1,i+4))<q*.62;
      if(diff===2 && i%16===0 && q>.84 && !long && i-last>=2) add(i,1-lane);
      add(i,lane,long?3:0); lock=i+(long?5:1);
      run=prev===lane?run+1:1; prev=lane; last=i;
    }
  }
  notes.sort((a,b)=>a.t-b.t || a.lane-b.lane);
  for(let i=1;i<notes.length;i++){
    if(notes[i].t===notes[i-1].t) notes[i].pair=notes[i-1].pair=true;
  }
  const peaks=(song.peaks||[]).map(([a,b])=>[song.phase+4*beat*a-start,song.phase+4*beat*b-start])
    .filter(([a,b])=>b>0 && a<end-start);
  return {notes,beat,start,duration:end-start,phase:song.phase-start,short,peaks};
}

// A first play is 44 beats. Its notes use the normal press, hold and chord
// engine, but never share a note object or a score with the chosen song.
const lessonBars=[0,6,12,20,28,34,44];
function teachingChart(song,from=0){
  const useGuide=song.bpm<88||song.bpm>176||song.duration<44*60/song.bpm+1;
  const beat=useGuide?.55:60/song.bpm;
  const duration=44*beat;
  const lastBeat=Math.floor((song.duration-duration-song.phase)/beat);
  const start=useGuide?0:song.phase+clamp(Math.round((song.preview-song.phase)/beat),0,lastBeat)*beat;
  const notes=[];
  const add=(step,n,lane,hold=0)=>{
    if(step>=from)notes.push({step,t:(lessonBars[step]+n)*beat,lane,hold:hold*beat,status:0});
  };
  add(0,3,0);add(1,3,1);
  for(let i=0;i<4;i++)add(2,2+i,i%2);
  add(3,3,0,2);
  add(4,3,0);add(4,3,1);
  add(5,2,0);add(5,3,1);add(5,4,0);add(5,6,1);add(5,7,0);
  return {lesson:true,notes,beat,start,duration,phase:0,short:false,useGuide};
}

// Pick the most mistakes in one ten-second span. On a tie stay with the
// earliest cluster. Leave lead-in and recovery space without losing an error.
function errorSpan(run){
  const chart=run.chart,errors=run.errors.slice().sort((a,b)=>a-b);
  if(!errors.length||!chart.notes.length||run.auto||chart.review)return null;
  const length=Math.min(10,chart.duration);
  let start=0,end=0;
  for(let i=0,j=0;j<errors.length;j++){
    while(errors[j]-errors[i]>length+EPS)i++;
    if(j-i>end-start){start=i;end=j}
  }
  const middle=(errors[start]+errors[end])*.5;
  const center=clamp(middle-length/2,0,chart.duration-length);
  let a=center,b=a+length;
  if(!chart.notes.some(n=>n.t>=a-EPS && n.t<=b+EPS)){
    // If a player repeatedly taps in a silent intro, start near the first
    // playable note. The result screen labels this as a suggested passage.
    const closest=chart.notes.reduce((x,y)=>Math.abs(x.t-middle)<=Math.abs(y.t-middle)?x:y);
    a=clamp(closest.t-length/2,0,chart.duration-length);b=a+length;
  }
  // Schedule the four guide clicks on the song grid. Leading audio and
  // any notes it contains are preserved, including a hold crossing the edge.
  const onBeat=t=>Math.max(0,chart.phase+Math.floor((t-chart.phase+EPS)/chart.beat)*chart.beat);
  a=onBeat(a);
  for(let i=chart.notes.length-1;i>=0;i--){
    const n=chart.notes[i];
    if(n.hold && n.t<a-EPS && n.t+n.hold>a+EPS)a=onBeat(n.t);
  }
  for(const n of chart.notes){
    if(n.t>b+EPS)break;
    if(n.hold && n.t+n.hold>b-.1)b=Math.min(chart.duration,n.t+n.hold+.16);
  }
  return {a,b,count:errors.filter(t=>t>=a-EPS && t<=b+EPS).length};
}
function reviewChart(chart,span){
  const {a,b}=span;
  const notes=chart.notes.filter(n=>n.t>=a-EPS && n.t+n.hold<=b+EPS)
    .map(n=>({t:Math.max(0,n.t-a),hold:n.hold,lane:n.lane,status:0}));
  return {...chart,review:true,short:true,start:chart.start+a,duration:b-a,
    phase:chart.phase-a,notes,peaks:chart.peaks.map(([x,y])=>[x-a,y-a])};
}

// Rate the actual selected span, including local imports. Two-second peaks
// give short alternating runs more weight than overall note counts alone.
function chartStats(chart,diff){
  const list=chart.notes;
  let peak=0,holds=0,doubles=0,left=0,overlaps=0,tail=0,quick=0,busy=0;
  const handEnd=[-10,-10],hands=[0,0];
  for(let i=0;i<list.length;i++){
    const n=list[i];
    while(list[left].t<=n.t-2)hands[list[left++].lane]--;
    busy=Math.max(busy,++hands[n.lane]);
    if(n.t-handEnd[n.lane]<.32)quick++;
    handEnd[n.lane]=n.t+n.hold;
    peak=Math.max(peak,i-left+1);
    if(n.t<tail)overlaps++;
    if(n.hold){holds++;tail=n.t+n.hold}
    if(n.pair && n.lane===0)doubles++;
  }
  const density=list.length/chart.duration, perSecond=peak/2, size=Math.max(1,list.length);
  // Account for fast same-thumb returns and the busiest hand in the
  // two-second window, as well as how many gestures need both thumbs.
  const load=density*1.28+perSecond*.38+busy*.11+(10*doubles+3*holds+7*overlaps+4*quick)/size;
  const stars=clamp(Math.round(load+[-.9,.12,.93][diff]),[1,3,6][diff],[4,7,10][diff]);
  return {stars,density,peak:perSecond,holds,doubles,overlaps,quick,busy};
}
const chartRatings=new WeakMap();
function starsFor(song,diff,short){
  let cache=chartRatings.get(song);
  if(!cache){cache=[];chartRatings.set(song,cache)}
  const id=diff+(short?3:0);
  return cache[id]??(cache[id]=chartStats(makeChart(song,diff,short),diff).stars);

}

// Detect drum attacks in 5 ms windows, align them on a common eighth-note grid,
// then preserve local energy so a quiet break never fills with random hits.
function analyzeAudio(samples,sampleRate){
  const hz=200, n=Math.floor(samples.length*hz/sampleRate);
  const flux=new Float32Array(n);
  let slow=0, mid=0, prev=[0,0,0], back=[0,0,0], peak=0;
  const a=1-Math.exp(-2*Math.PI*155/sampleRate), b=1-Math.exp(-2*Math.PI*2300/sampleRate);
  for(let i=0;i<n;i++){
    let bass=0,body=0,treble=0;
    const limit=Math.floor((i+1)*sampleRate/hz);
    for(let j=Math.floor(i*sampleRate/hz);j<limit;j++){
      const v=samples[j]; slow+=a*(v-slow); mid+=b*(v-mid);
      bass+=Math.abs(slow); body+=Math.abs(mid-slow); treble+=Math.abs(v-mid);
    }
    const now=[bass,body,treble*2.5].map(x=>Math.log(1+x*.5));
    const rise=now.reduce((s,x,p)=>s+Math.max(0,x-.5*(prev[p]+back[p]))*(p===0?1.4:1),0);
    flux[i]=rise; peak=Math.max(peak,rise); back=prev;prev=now;
  }
  if(peak<.005) throw Error('没有检测到音乐，请检查音频。');
  const attacks=[];
  for(let i=3;i<n-5;i++){
    if(flux[i]<peak*.045 || flux[i]<flux[i-1] || flux[i]<=flux[i+1])continue;
    if(attacks.length && i-attacks[attacks.length-1][0]<12){
      if(flux[i]>attacks[attacks.length-1][1]) attacks.pop(); else continue;
    }
    attacks.push([i,flux[i]]);
  }
  if(attacks.length<6)throw Error('节拍太少，换一段鼓点清晰的音乐试试。');
  const strong=attacks.slice().sort((a,b)=>b[1]-a[1]).slice(0,1200);
  function fit(bpm){
    const width=60*hz/bpm, res=48, bins=new Float64Array(res);
    for(const [t,w] of strong)bins[Math.round(t*res/width)%res]+=w;
    let best=0,pos=0;
    const bin=j=>bins[(j+res)%res];
    for(let j=0;j<res;j++){
      let score=0;
      for(let d=-3;d<=3;d++)score+=(4-Math.abs(d))*(bin(j+d)+.66*bin(j+d+24));
      if(score>best){best=score;pos=j}
    }
    return {bpm,score:best,phase:pos*width/res/hz};
  }
  let grid=fit(120);
  for(let k=750;k<=1900;k++){
    const candidate=fit(k/10); if(candidate.score>grid.score)grid=candidate;
  }
  const coarse=grid.bpm;
  for(let k=-10;k<=10;k++){
    const candidate=fit(Math.round((coarse+k*.01)*100)/100);
    if(candidate.score>grid.score)grid=candidate;
  }
  const half=30/grid.bpm;
  const cap=strong[Math.floor(strong.length*.12)][1], pulses=[];
  for(let k=0; k*half+grid.phase<n/hz;k++){
    const p=Math.round((k*half+grid.phase)*hz);
    let val=0;
    for(let j=Math.max(0,p-10);j<Math.min(n,p+11);j++)val=Math.max(val,flux[j]*(1-.035*Math.abs(j-p)));
    pulses.push(Math.min(1,val/cap));
  }
  return {bpm:grid.bpm,phase:grid.phase,pulses};
}
