'use strict';
// DOM event timestamps and performance.now() use milliseconds. Older webviews
// sometimes supply Unix time. Ignore impossible values, never predict a hit.
function eventAge(event){
  if(!event?.timeStamp)return 0;
  let stamp=event.timeStamp;
  if(stamp>1e12)stamp-=performance.timeOrigin;
  const age=performance.now()-stamp;
  return age>=0 && age<250?age/1000:0;
}
// Integrated loudness measurements of the local masters. Apply only part
// of the difference, keeping natural level changes within each song.
const masterLU={cookie:-7.5,ditto:-9.5,'hype-boy':-8.4,'super-shy':-8.5,eta:-8.8,attention:-7.9,
  supernatural:-6.9,'how-sweet':-8.2,'omg-frnk':-8.5,'new-jeans':-9.1,'bubble-gum':-7.8,
  hurt:-8.4,omg:-7.8,'get-up':-9,'cool-with-you':-9.4,asap:-11.5,zero:-9.5,'right-now':-8.7};
function masterGain(song){
  const correction=clamp(((-8.4)-(masterLU[song.id]??-8.4))*.74,-1.1,2.4);
  return 10**(correction/20);
}
const variation=[0,1,2,3];
const swing=[1,.95,1,.97,.96,1,.94,1];
const pitches=[1,1.08,.91,1.15];
class Sound {
  constructor(){
    this.mode='off';this.bank=new Map();this.revision=0;
    this.resetStrikes();
    this.voices=new Set();this.samples=new Map();this.progress=null;
  }
  unlock(){
    if(!this.ctx){
      const Audio=window.AudioContext || window.webkitAudioContext;
      let ctx;
      try{ctx=new Audio({latencyHint:'interactive'})}catch{ctx=new Audio()}
      this.ctx=ctx;
      this.out=ctx.createGain();
      if(ctx.createWaveShaper){
        // The 1/2 pre-gain and 2x curve domain cancel at normal levels.
        // Round off only the summed peaks. No look-ahead or judgement delay.
        const trim=ctx.createGain(),limit=ctx.createWaveShaper();
        trim.gain.value=.5;
        const curve=new Float32Array(4097);
        for(let i=0;i<curve.length;i++){
          const x=i/1024-2,u=Math.abs(x);
          curve[i]=u<=.71?x:Math.sign(x)*(.71+.205*Math.tanh((u-.71)/.205));
        }
        limit.curve=curve;
        this.out.connect(trim).connect(limit).connect(ctx.destination);
        this.ceiling=1;
      }else{this.out.connect(ctx.destination);this.ceiling=.68}
      this.fx=ctx.createGain();this.fx.connect(this.out);
      this.ui=ctx.createGain();this.ui.connect(this.out);
      this.music=ctx.createGain();this.music.connect(this.out);
      this.sync();this.prepareSounds();
      ctx.addEventListener('statechange',()=>{
        if(ctx.state!=='running' && this.mode==='play')pauseGame();
      });
    }
    if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
  }
  sync(){
    if(!this.ctx)return;
    const t=this.ctx.currentTime;
    this.out.gain.setTargetAtTime(prefs.mute?0:this.ceiling,t,.008);
    this.music.gain.setTargetAtTime(prefs.music/100,t,.012);
    this.fx.gain.setTargetAtTime(prefs.fx/100,t,.01);
    this.ui.gain.setTargetAtTime(prefs.ui/100,t,.01);
  }
  // Sample the output timeline once per start, including after switching
  // headphones. Holding it fixed during play avoids jumps from noisy estimates.
  deviceDelay(){
    const ctx=this.ctx;
    if(!ctx || !prefs.autoDelay)return 0;
    const reported=(ctx.outputLatency||0)+(ctx.baseLatency||0);
    try{
      const ts=ctx.getOutputTimestamp?.();
      if(ts?.contextTime>0 && ts.performanceTime>0){
        const age=(performance.now()-ts.performanceTime)/1000;
        const lag=ctx.currentTime-ts.contextTime-age;
        if(age>=-.05 && age<.25 && lag>.001 && lag<.45)return lag;
      }
    }catch{}
    return reported>0 && reported<.45?reported:0;
  }
  update(song,stage,percent=0,bytes=0){
    if(this.controller?.signal.aborted)return;
    this.progress={id:song.id,stage,percent,bytes};
    this.onprogress?.(this.progress);
  }
  cancelLoad(){
    this.controller?.abort();this.pending?.abort();
    this.bank.clear();this.progress=null;this.onprogress=null;
  }
  async load(song){
    if(this.bank.has(song.id))return this.bank.get(song.id);
    this.controller?.abort();this.bank.clear();
    const controller=this.controller=new AbortController(),signal=controller.signal;
    const task=(async()=>{
      let bytes;
      this.update(song,'读取音频');
      if(song.blob)bytes=await song.blob.arrayBuffer();
      else if(window.embedded?.[song.path]){
        const uri=window.embedded[song.path];
        const chars=atob(uri.slice(uri.indexOf(',')+1));
        bytes=new Uint8Array(chars.length);
        for(let i=0;i<chars.length;i++)bytes[i]=chars.charCodeAt(i);
        bytes=bytes.buffer;
      }else{
        let timer;
        const watchdog=()=>{
          clearTimeout(timer);timer=setTimeout(()=>controller.abort(),25000);
        };
        watchdog();
        try{
          const res=await fetch(song.path,{signal});
          if(!res.ok)throw Error('音频未找到');
          const total=Number(res.headers.get('Content-Length'))||0;
          if(res.body?.getReader){
            const reader=res.body.getReader(),chunks=[];
            let loaded=0,last=-100;
            for(;;){
              const {value,done}=await reader.read();
              if(done)break;
              watchdog();chunks.push(value);loaded+=value.byteLength;
              const now=performance.now();
              if(now-last>85 && !signal.aborted){
                last=now;
                this.update(song,'下载音乐',total?Math.min(94,Math.floor(loaded*94/total)):0,loaded);
              }
            }
            const data=new Uint8Array(loaded);
            let i=0;
            for(const chunk of chunks){data.set(chunk,i);i+=chunk.byteLength}
            bytes=data.buffer;
          }else bytes=await res.arrayBuffer();
        }finally{clearTimeout(timer)}
      }
      if(signal.aborted)throw Error('已取消');
      this.update(song,'解码音乐',95);
      // decodeAudioData cannot be aborted. Serialize it and drop obsolete
      // queued requests before they allocate a full stereo PCM buffer.
      if(this.decoding)await this.decoding;
      if(signal.aborted)throw Error('已取消');
      const decode=new Promise((resolve,reject)=>this.ctx.decodeAudioData(bytes,resolve,reject));
      this.decoding=decode.then(()=>{},()=>{});
      const buf=await decode;
      if(signal.aborted)throw Error('已取消');
      this.update(song,'准备就绪',100);
      return buf;
    })();
    this.bank.set(song.id,task);
    task.catch(()=>{if(this.bank.get(song.id)===task)this.bank.delete(song.id)});
    return task;
  }
  stop(fade=.035){
    this.revision++;
    for(const src of this.voices)if(src.scheduled){
      try{src.stop()}catch{}
      this.voices.delete(src);
    }
    if(this.source){
      const t=this.ctx.currentTime;
      const gain=this.gate.gain,level=gain.value;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(level,t);
      gain.linearRampToValueAtTime(0,t+Math.max(.005,fade));
      try{this.source.stop(t+fade)}catch{}
      this.source=null;this.gate=null;
    }
    this.mode='off';
  }
  channel(buffer){
    const ctx=this.ctx;
    const source=this.source=ctx.createBufferSource();
    source.buffer=buffer;
    const gate=this.gate=ctx.createGain();
    source.connect(gate).connect(this.music);
    source.onended=()=>{source.disconnect();gate.disconnect();source.onended=null};
    return source;
  }
  async preview(song){
    this.unlock();
    this.stop(.18);
    const ticket=this.revision;
    this.mode='preview';
    try{
      const buf=await this.load(song);
      if(ticket!==this.revision)return;
      const src=this.channel(buf),t=this.ctx.currentTime;
      const len=Math.min(buf.duration-song.preview,64*60/song.bpm);
      src.loop=true; src.loopStart=song.preview; src.loopEnd=song.preview+len;
      this.gate.gain.setValueAtTime(0,t);
      this.gate.gain.linearRampToValueAtTime(.805*masterGain(song),t+.36);
      this.previewAnchor=t-song.preview;
      src.start(t,song.preview);
    }catch{
      if(ticket===this.revision){this.mode='off';topBar();if(view==='select')setup();notify('试听失败，请检查音频或重新导入。');}
    }
  }
  // Chart zero, source playback and count clicks share one scheduled anchor.
  start(buffer,chart,offset,lead,beats,preroll=0){
    this.stop();this.resetStrikes();
    const src=this.channel(buffer),level=1.04*masterGain(current());
    this.mode='play';
    const ticket=this.revision;
    if(this.ctx.state!=='running')setTimeout(()=>{
      if(this.revision===ticket && this.ctx.state!=='running'){
        pauseGame();notify('音频未启动，请点继续演出。');
      }
    },700);
    const t=this.ctx.currentTime;
    this.anchor=t+lead-offset;
    const begin=t+lead-preroll, first=chart.start+offset-preroll;
    const len=Math.min(chart.duration+chart.start,buffer.duration)-first;
    if(len>0){
      this.gate.gain.setValueAtTime(0,begin);
      this.gate.gain.linearRampToValueAtTime(level,begin+Math.min(.025,len*.1));
      this.gate.gain.setValueAtTime(level,begin+len-Math.min(.35,len*.25));
      this.gate.gain.linearRampToValueAtTime(0,begin+len);
      src.start(begin,Math.max(0,first),len);
    }
    for(let n=beats;n>0;n--)this.playSample(n===1?'ready':'count',this.ui,t+lead-n*chart.beat,true);
  }
  position(event){return this.ctx.currentTime-this.anchor-eventAge(event)}
  // A very short or unusually fast/slow import cannot cover all six tasks.
  // In that case synthesize a quiet metronome locally, reusing its own clock.
  guideTrack(chart){
    const rate=22050,track=this.ctx.createBuffer(1,Math.ceil(rate*chart.duration),rate);
    const data=track.getChannelData(0);
    for(let i=0;i<44;i++){
      const begin=Math.round(i*chart.beat*rate);
      for(let n=0;n<rate*.11;n++){
        const t=n/rate;
        data[begin+n]=.27*Math.sin(t*Math.PI*2*(i%4?625:938))*Math.min(1,t/.003)*Math.exp(-62*t);
      }
    }
    return track;
  }
  // Generated WAVE data is PCM16 mono. Decode once without any network
  // roundtrip, sample-rate probe or asynchronous work on a touch event.
  prepareSounds(){
    if(typeof HIT_BANK==='undefined')return;
    for(const key of Object.keys(HIT_BANK)){
      const data=atob(HIT_BANK[key]), frames=(data.length-44)>>1;
      const buffer=this.ctx.createBuffer(1,frames,24000),samples=buffer.getChannelData(0);
      for(let j=0,k=44;j<frames;j++,k+=2){
        const v=data.charCodeAt(k)|(data.charCodeAt(k+1)<<8);
        samples[j]=(v<<16>>16)/32768;
      }
      this.samples.set(key,buffer);
    }
  }
  resetStrikes(){
    this.hands=[0,0];this.drySteps=[0,0];this.lastDry=[-10,-10];this.lastMistake=-10;this.lastMilestone=0;
  }
  playSample(key,bus,when,scheduled=false,level=1,rate=1){
    const ctx=this.ctx,buffer=this.samples.get(key);
    if(!ctx||!buffer||prefs.mute)return;
    const src=ctx.createBufferSource();src.buffer=buffer;src.scheduled=scheduled;
    const gain=ctx.createGain();
    src.playbackRate.value=rate;
    gain.gain.value=scheduled?1:level/Math.sqrt(1+Math.max(0,this.voices.size-1)*.21);
    src.connect(gain).connect(bus);
    if(this.voices.size>=10){
      for(const old of this.voices)if(!old.scheduled){old.stop();this.voices.delete(old);break}
    }
    this.voices.add(src);
    src.onended=()=>{this.voices.delete(src);src.disconnect();gain.disconnect();src.onended=null};
    src.start(when??ctx.currentTime);
  }
  strike(kind,lane=0,state={}){
    if(prefs.mute || !prefs.fx)return;
    const kit=prefs.timbre,now=this.ctx?.currentTime??performance.now()/1000;
    let key,rate=1,level=1;
    if(kind==='tap'){
      if(now-this.lastDry[lane]<.084)return;
      this.lastDry[lane]=now;
      // A dry tap has a little movement but never consumes the next
      // scored variation or the sound for a combo milestone.
      const dry=this.drySteps[lane]++%4;
      this.playSample('tap'+lane,this.fx,undefined,false,.74,pitches[dry]);
      return;
    }
    if(kind==='miss'||kind==='release'||kind==='split'){
      if(now-this.lastMistake<.045 && kind==='miss')return;
      this.lastMistake=now;this.lastMilestone=0;
      this.playSample(kind,this.fx);return;
    }
    if(kind==='fever'){
      this.playSample('fever',this.fx,undefined,false,.84);return;
    }
    if(kind==='wait'||kind==='roll'){
      this.playSample(kind+lane,this.fx,undefined,false,1,kind==='roll'?.91+.45*(state.progress||0):1);return;
    }
    const step=this.hands[lane]++,index=variation[step%variation.length];
    level=swing[step%swing.length];
    if(kind==='sync'||kind==='pair'){
      key=kind+kit;rate=pitches[index];
    }else if(kind==='good'||kind==='tail'||kind==='hold'){
      key=kind+kit+lane;rate=pitches[index];
    }else{
      key=(kind==='plus'?'plus':'hit')+kit+lane+index;
    }
    if(state.fever){rate*=1.055;level*=1.08}
    this.playSample(key,this.fx,undefined,false,level,rate);
    const combo=state.combo||0;
    if(combo<this.lastMilestone)this.lastMilestone=0;
    if(kind!=='hold' && combo>=10 && Math.floor(combo/10)>Math.floor(this.lastMilestone/10)){
      this.lastMilestone=combo;
      this.playSample('combo',this.fx,undefined,false,.94,combo%50===0?1.25:1);
    }
  }
  cue(type,rate=1){
    if(/^(?:hit|plus|good|tail)[01]$/.test(type))return this.strike(type.slice(0,-1),Number(type.slice(-1)));
    if(['sync','pair','miss','fever'].includes(type))return this.strike(type);
    if(!prefs.ui || prefs.mute)return;
    this.playSample(type,this.ui,undefined,false,1,rate);
  }
}

// Some embedded browsers can play MP3 but do not implement Web Audio.
// In that case the media element's playhead is the master gameplay clock.
class MediaSound extends Sound {
  constructor(){
    super();this.legacy=true;this.fx='fx';this.ui='ui';
    this.pool=[];this.timers=[];
  }
  unlock(){
    if(this.pool.length||typeof HIT_BANK==='undefined')return;
    // Keep the most recent samples ready for replay, especially the eight
    // alternating attacks. Only legacy players fetch the separate WAVs.
    for(let i=0;i<16;i++){
      const player=new Audio();
      player.preload='auto';player.setAttribute('playsinline','');
      player.preservesPitch=false;
      this.pool.push(player);
    }
  }
  voice(key){
    let i=this.pool.findIndex(v=>v.cue===key && v.paused);
    if(i<0)i=this.pool.findIndex(v=>v.paused);
    const el=this.pool.splice(Math.max(0,i),1)[0];
    this.pool.push(el);
    if(!el.paused)el.pause();
    if(el.cue!==key||el.error){
      el.cue=key;
      // Some native players report WAV support but reject data: and blob:.
      el.src=window.embedded?'data:audio/wav;base64,'+HIT_BANK[key]:'art/sfx/'+key+'.wav';
    }else if(el.currentTime>0)el.currentTime=0;
    return el;
  }
  warmAttacks(){
    if(prefs.mute||!prefs.fx||!this.pool.length||this.noMix)return;
    for(const lane of [0,1])for(const variant of variation){
      this.voice('plus'+prefs.timbre+lane+variant);
    }
  }
  playSample(key,bus,when,scheduled=false,level=1,rate=1){
    if(prefs.mute||!prefs[bus]||!this.pool.length||!HIT_BANK[key]||this.noMix)return;
    try{
      const active=this.pool.filter(v=>!v.paused && !v.error);
      if(active.length>=5)active[0].pause();
      const el=this.voice(key);
      el.volume=clamp(prefs[bus]*level/100,0,1);
      el.defaultPlaybackRate=el.playbackRate=rate;
      el.play()?.catch(()=>{});
    }catch{}
  }
  sync(){
    if(prefs.mute)for(const voice of this.pool)voice.pause();
    if(!this.element)return;
    this.element.muted=prefs.mute;
    const gain=this.mode==='preview'?.805*this.fadeLevel:1.04;
    this.element.volume=clamp(gain*masterGain(current())*prefs.music/100,0,1);
  }
  cancelTail(){
    clearInterval(this.fadeOut);
    this.tail?.pause();this.tail=null;
  }
  stop(fade=0){
    this.cancelTail();clearInterval(this.fadeIn);
    this.timers.forEach(clearTimeout);this.timers.length=0;
    const fadePrevious=this.mode==='preview' && fade>0 && !this.element?.paused;
    this.mode='off';this.revision++;
    clearTimeout(this.timer);clearTimeout(this.stall);
    if(this.element){
      this.element.onerror=this.element.onwaiting=this.element.onplaying=null;
      this.element.ontimeupdate=this.element.onpause=null;
      this.element.onended=null;
      const el=this.element;
      if(fadePrevious){
        const start=performance.now(),volume=el.volume;
        this.tail=el;
        this.fadeOut=setInterval(()=>{
          const left=1-(performance.now()-start)/(fade*1000);
          if(left<=0)return this.cancelTail();
          el.volume=prefs.mute?0:volume*left;
        },20);
      }else el.pause();
      this.element=null;
    }
  }
  load(song){
    if(this.bank.has(song.id))return this.bank.get(song.id);
    this.bank.clear();
    if(this.pending)this.pending.abort();
    const pending=this.pending=new AbortController();
    this.update(song,'读取音乐信息');
    const task=new Promise((resolve,reject)=>{
      const el=new Audio();
      const timer=setTimeout(()=>pending.abort(),25000);
      el.preload='auto';
      el.setAttribute('playsinline','');
      el.onloadedmetadata=()=>{
        if(this.pending===pending)this.pending=null;
        clearTimeout(timer);el.onloadedmetadata=el.onerror=null;
        this.update(song,'准备就绪',100);
        resolve(el);
      };
      pending.signal.addEventListener('abort',()=>{
        clearTimeout(timer);el.onerror=el.onloadedmetadata=null;
        el.pause();el.removeAttribute('src');el.load();reject(Error('已切换曲目'));
      },{once:true});
      el.onerror=()=>{clearTimeout(timer);reject(Error('当前浏览器不能播放这首歌。'))};
      el.src=fileURL(song.path);
      el.load();
    });
    this.bank.set(song.id,task);
    task.catch(()=>{if(this.bank.get(song.id)===task)this.bank.clear()});
    return task;
  }
  async preview(song){
    this.stop(.18);
    const ticket=this.revision;this.mode='preview';
    try{
      const el=await this.load(song);
      if(ticket!==this.revision)return;
      if(el===this.tail)this.cancelTail();
      this.fadeLevel=0;this.element=el;this.sync();
      el.currentTime=song.preview;
      const end=Math.min(el.duration-.2,song.preview+64*60/song.bpm);
      el.ontimeupdate=()=>{if(el.currentTime>end)el.currentTime=song.preview};
      await el.play();
      if(ticket!==this.revision)return;
      const start=performance.now();
      this.fadeIn=setInterval(()=>{
        this.fadeLevel=Math.min(1,(performance.now()-start)/360);this.sync();
        if(this.fadeLevel>=1)clearInterval(this.fadeIn);
      },20);
    }catch{
      if(ticket===this.revision){this.mode='off';topBar();if(view==='select')setup();notify('请点试听开启音乐。')}
    }
  }
  start(el,chart,offset,lead,beats,preroll=0){
    this.stop();this.resetStrikes();this.element=el;this.mode='play';this.sync();this.warmAttacks();
    for(let n=beats;n>0;n--){
      this.timers.push(setTimeout(()=>{
        if(this.mode==='play' && this.element===el)this.cue(n===1?'ready':'count');
      },Math.max(0,(lead-n*chart.beat)*1000)));
    }
    el.onpause=()=>{
      if(!el.paused||el.ended||document.hidden||this.mode!=='play'||this.element!==el)return;
      // Single-stream webviews must prioritize the music if an effect takes focus.
      if(this.pool.some(voice=>!voice.paused && !voice.error)){
        this.noMix=true;for(const voice of this.pool)voice.pause();
        el.play().catch(()=>{if(this.element===el && el.paused)pauseGame()});
      }else if(!el.seeking)pauseGame();
    };
    this.offset=offset-preroll;this.cut=chart.start;this.end=chart.duration;
    lead-=preroll;
    this.startAt=performance.now()/1000+lead;
    el.currentTime=chart.start+this.offset;
    const stalled=()=>{
      if(this.mode==='play' && this.element===el){
        pauseGame();this.bank.clear();notify('音乐连接中断，请重新开始或返回选曲重试。');
      }
    };
    el.onwaiting=()=>{clearTimeout(this.stall);this.stall=setTimeout(stalled,10000)};
    el.onplaying=()=>clearTimeout(this.stall);
    el.onerror=stalled;
    this.timer=setTimeout(()=>{
      const ticket=this.revision;
      el.play().catch(()=>{
        if(ticket===this.revision){pauseGame();notify('请点继续演出以开启音乐。')}
      });
    },lead*1000);
  }
  position(event){
    const lead=performance.now()/1000-this.startAt-eventAge(event);
    if(lead<0)return this.offset+lead;
    if(this.element.ended)return this.end+.7;
    return this.element.currentTime-this.cut-eventAge(event);
  }
}
const sound=(window.AudioContext||window.webkitAudioContext)?new Sound():new MediaSound();
