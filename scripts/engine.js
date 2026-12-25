'use strict';
// Seconds on the song clock. Small epsilon keeps exact millisecond boundaries inclusive.
const WINDOWS=[
  {plus:.035, perfect:.080, good:.150, tail:.045},
  {plus:.030, perfect:.065, good:.120, tail:.035},
  {plus:.022, perfect:.050, good:.095, tail:.025}
];
const EPS=1e-7;
class PerformanceRun {
  constructor(chart,diff,auto,emit=()=>{}){
    this.chart=chart; this.diff=diff; this.auto=auto; this.emit=emit;
    this.windows=WINDOWS[diff];
    this.combo=0; this.maxCombo=0; this.plus=0; this.perfect=0; this.good=0; this.miss=0;
    this.early=0; this.late=0; this.errors=[];
    this.deltas=[]; this.cursor=0; this.visible=0; this.time=-5;
    this.down=[new Set(),new Set()]; this.holds=[null,null];
    this.charge=0; this.burstStart=-100; this.burstEnd=-99; this.bursts=0;
    this.feedback=[null,null]; this.lane=1; this.move=-10; this.jumpFrom=1;
    this.hitTime=[-10,-10]; this.pressTime=[-10,-10]; this.pairTime=-10;
    this.blockBefore=-Infinity; this.graceUntil=-Infinity;
    this.emptyTimes=new Float64Array(8).fill(-Infinity);
    this.empty=0; this.penalties=0; this.breaks=0; this.pairFails=0;
    this.extraTime=[-10,-10]; this.warningTime=-10; this.syncTime=-10;
    this.syncLabel=''; this.syncCount=0; this.tailTime=[-10,-10];
    this.recentSingles=[-10,-10];this.recentEmpty=[-10,-10];this.redundant=0;
    const list=chart.notes;
    for(let i=1;i<list.length;i++){
      const a=list[i-1],b=list[i];
      if(a.t===b.t && a.lane!==b.lane && !a.hold && !b.hold){
        a.pair=b.pair=true;a.other=i;b.other=i-1;
      }
    }
  }
  get count(){return this.plus+this.perfect+this.good+this.miss}
  get points(){
    const raw=this.plus+this.perfect*.92+this.good*.6;
    return raw-Math.min(raw*.87,this.penalties*.72);
  }
  get score(){return Math.round(1000000*this.points/Math.max(1,this.chart.notes.length))}
  get accuracy(){return this.count ? 100*this.points/this.count : 100}
  get fever(){return this.time<this.burstEnd}
  get progress(){return clamp(this.time/this.chart.duration,0,1)}
  get complete(){return this.time>=this.chart.duration+.25 && this.count===this.chart.notes.length}
  get fullCombo(){return !this.miss&&!this.breaks&&!this.pairFails&&this.count===this.chart.notes.length}
  get rank(){
    if(this.fullCombo && this.plus===this.count)return 'SSS';
    return this.accuracy>=98?'SS':this.accuracy>=93?'S':this.accuracy>=85?'A':this.accuracy>=72?'B':'C';
  }
  get grade(){
    const shifts=this.deltas.slice().sort((a,b)=>a-b);
    const center=shifts.length?shifts[Math.floor(shifts.length/2)]:0;
    return {early:this.early,late:this.late,plus:this.plus,perfect:this.perfect,good:this.good,miss:this.miss,combo:this.maxCombo,
      score:this.score,rank:this.rank,accuracy:this.accuracy,offset:Math.round(center*1000),bursts:this.bursts,
      fullCombo:this.fullCombo,empty:this.empty,penalties:this.penalties,breaks:this.breaks,
      pairs:this.syncCount,unsynced:this.pairFails};
  }
  position(){
    // Smooth entry and exit, with a small return at the end of the arc.
    const u=clamp((this.time-this.move)/.116,0,1);
    const settle=clamp((this.time-this.move-.116)/.068,0,1);
    const ease=u*u*(3-2*u)+.032*Math.sin(Math.PI*settle)**2;
    return this.jumpFrom+(this.lane-this.jumpFrom)*ease;
  }
  switchLane(lane){
    // Movement follows the press even in a rest, after a miss or after a
    // streak of empty taps. Only hit() can start the hit effects.
    this.pressTime[lane]=this.time;
    if(lane===this.lane)return;
    // An occupied rail keeps its own sprite. Keep the original hold owner.
    this.jumpFrom=this.holds[this.lane]?lane:this.position();
    this.lane=lane;this.move=this.time;
  }
  judge(note,kind,delta=0,feedback=kind,silent=false){
    if(note.status===2)return;
    note.status=2;note.outcome=kind;note.judged=this.time;
    const lane=note.lane;
    this[kind]++;
    if(kind==='miss'||kind==='good')this.errors.push(note.t);
    if(kind==='good'){
      if(delta<0)this.early++;
      if(delta>0)this.late++;
    }
    if(kind==='miss'){
      this.combo=0;
      this.charge=Math.max(this.charge-3,0);
    }else{
      this.combo++;this.maxCombo=Math.max(this.combo,this.maxCombo);
      this.deltas.push(delta);
      if(!this.fever){
        this.charge+=kind==='good'?.6:1;
        if(this.charge>=18){
          this.bursts++; this.burstStart=this.time;
          this.burstEnd=this.time+16*this.chart.beat;
          this.charge=0;this.emit('fever',lane);
        }
      }
    }
    this.feedback[lane]={time:this.time,kind:feedback,delta};
    if(!silent)this.emit(feedback,lane,note);
  }
  // A first chord press is acknowledged immediately but only scored once its
  // partner arrives or expires. Neither side can steal the other side's timing.
  chord(note){
    const other=this.chart.notes[note.other];
    if(other.status===2){this.judge(note,note.grade,note.delta);return}
    if(other.status!==3){
      note.status=3;
      this.feedback[note.lane]={time:this.time,kind:'wait',delta:note.delta};
      this.emit('wait',note.lane);
      return;
    }
    const gap=Math.abs(note.delta-other.delta);
    const late=gap>.100+EPS, loose=gap>=.050-EPS;
    const cap=n=>late?'good':loose&&n.grade==='plus'?'perfect':n.grade;
    if(late){this.combo=0;this.pairFails++}
    else{
      this.syncCount++;this.pairTime=this.time;
      // Both sprites snap to the rails. Reverse from the visible position.
      this.jumpFrom=this.lane;
    }
    this.syncTime=this.time;this.syncLabel=late?'双押不同步':loose?'双押':'SYNC!';
    this.judge(other,cap(other),other.delta,cap(other),true);
    this.judge(note,cap(note),note.delta,cap(note),true);
    this.emit(late?'split':loose?'pair':'sync',note.lane);
  }
  hit(note,delta,source){
    const abs=Math.abs(delta);
    note.grade=abs<=this.windows.plus+EPS?'plus':abs<=this.windows.perfect+EPS?'perfect':'good';
    note.delta=delta;
    if(this.auto)this.switchLane(note.lane);
    this.hitTime[note.lane]=this.time;
    this.extraTime[note.lane]=-10;
    if(note.hold){
      note.status=1;note.owner=source;this.holds[note.lane]=note;
      this.feedback[note.lane]={time:this.time,kind:'hold',delta};
      this.emit('hold',note.lane);
    }else if(note.pair)this.chord(note);
    else this.judge(note,note.grade,delta);
  }
  stray(lane,t){
    if(t<0 || t<this.graceUntil || t>this.chart.duration)return;
    this.extraTime[lane]=this.time;
    const times=this.emptyTimes, i=this.empty++;
    // Count surplus simultaneous hits in either input order, even on sparse charts.
    const surplus=Math.abs(t-this.recentSingles[1-lane])<=.055;
    this.recentEmpty[lane]=t;
    if(surplus){this.redundant++;this.recentSingles[1-lane]=-10}
    // Index relative to the previous entries of the eight-event ring.
    const rapid=t-times[(i+6)%8]<=1.4;
    const sustained=t-times[(i+5)%8]<=4 || t-times[(i+2)%8]<=9;
    const repeated=this.redundant>=3 && surplus;
    times[i%8]=t;
    if(rapid || sustained || repeated)this.charge=Math.max(0,this.charge-1.5);
    if(sustained || repeated)this.breakCombo();
    this.emit('tap',lane);
  }
  breakCombo(){
    this.errors.push(this.time);this.penalties++;this.combo=0;this.breaks++;this.warningTime=this.time;
  }
  press(lane,source,t){
    if(this.auto || this.down[lane].has(source))return;
    this.advance(t);
    this.down[lane].add(source);
    const held=this.holds[lane];
    if(held && held.owner===null && t<=this.graceUntil+EPS){
      // If the tail passed during recovery, a new tap still belongs to the
      // next note on that lane. Do not consume that tap as a re-grip.
      if(t<held.t+held.hold){
        held.owner=source;this.switchLane(lane);return;
      }
      this.resolveHold(lane,t);
    }
    if(t<this.blockBefore-this.windows.good)return;
    this.switchLane(lane);
    if(this.holds[lane])return;
    let target=null,nearest=this.windows.good+EPS;
    for(let i=this.cursor;i<this.chart.notes.length;i++){
      const note=this.chart.notes[i],dt=note.t-t;
      if(dt>this.windows.good+EPS)break;
      if(t<this.blockBefore && note.t<this.blockBefore-EPS)continue;
      if(note.lane===lane && !note.status && Math.abs(dt)<=nearest){
        target=note;nearest=Math.abs(dt);
      }
    }
    if(!target){this.stray(lane,t);return}
    this.hit(target,t-target.t,source);
    if(!target.pair && t>=this.graceUntil){
      this.recentSingles[lane]=t;
      if(Math.abs(t-this.recentEmpty[1-lane])<=.055){
        this.recentEmpty[1-lane]=-10;
        if(++this.redundant>=3 && this.time-this.warningTime>.055)this.breakCombo();
      }
    }
  }
  lift(lane,source,t){
    if(this.auto || !this.down[lane].delete(source))return;
    if(t>=this.blockBefore)this.time=Math.max(this.time,t);
    const held=this.holds[lane];
    if(held && held.owner===source){
      if(t<this.graceUntil && held.recovering && t+this.windows.tail<held.t+held.hold){
        held.owner=null;return;
      }
      this.resolveHold(lane,t);
    }
    this.advance(t);
  }
  resolveHold(lane,t){
    const n=this.holds[lane];this.holds[lane]=null;
    const ok=(this.auto||n.owner!==null) && t+this.windows.tail+EPS>=n.t+n.hold;
    if(ok){
      this.tailTime[lane]=this.time;
      this.judge(n,n.grade,n.delta,n.grade,true);
      this.emit('tail',lane);
    }else this.judge(n,'miss',n.delta,'release');
  }
  checkpoint(t){
    this.down.forEach(group=>group.clear());
    for(const n of this.holds)if(n){n.owner=null;n.recovering=true}
    this.blockBefore=t;this.graceUntil=t+.32;
    this.emptyTimes.fill(-Infinity);this.recentSingles.fill(-10);this.recentEmpty.fill(-10);this.extraTime.fill(-10);
  }
  // Only defer expiration on animation frames, never enlarge a hit window.
  // Queued input events use the original hardware timestamp.
  advance(t,defer=0){
    if(t<this.blockBefore)return;
    this.time=Math.max(this.time,t);
    const list=this.chart.notes, cutoff=this.auto?t:t-defer;
    for(let lane=0;lane<2;lane++){
      const held=this.holds[lane];
      if(!held)continue;
      if(!this.auto && held.owner===null){
        if(cutoff>this.graceUntil)this.resolveHold(lane,t);
      }else if(cutoff+EPS>=held.t+held.hold)this.resolveHold(lane,t);
    }
    while(this.cursor<list.length){
      const note=list[this.cursor];
      if(!note.status){
        if(this.auto && t+EPS>=note.t){
          this.hit(note,0,'auto');
          if(note.hold && t+EPS>=note.t+note.hold)this.resolveHold(note.lane,t);
        }else if(cutoff>note.t+this.windows.good+EPS){
          const other=note.pair && list[note.other];
          if(other && other.status===3)this.judge(other,other.grade,other.delta,other.grade,true);
          this.judge(note,'miss');
        }else break;
      }
      this.cursor++;
    }
    while(this.visible<list.length && list[this.visible].t+list[this.visible].hold<t-.6)this.visible++;
  }
}
