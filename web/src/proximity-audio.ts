/** Metres from the whole body, independently of the predictive guide overlay. */
export function proximitySignal(distance:number) {
  if(!Number.isFinite(distance)||distance>1.2)return undefined;
  if(distance>.8)return {interval:.9,frequency:780};
  if(distance>.45)return {interval:.55,frequency:920};
  if(distance>.2)return {interval:.26,frequency:1100};
  return {interval:.14,frequency:1250};
}

export class ProximityAudio {
  enabled=true;
  beepCount=0;
  private context?:AudioContext;
  private voices=new Set<OscillatorNode>();
  private nextBeep=0;
  private auditionUntil=0;
  private unavailable=false;
  get state(){return this.unavailable?'unavailable':!this.enabled?'muted':this.context?.state||'waiting';}

  // Called only from a real pointer/keyboard gesture, never from the render loop.
  async unlock() {
    if(!this.enabled||this.unavailable)return;
    try {
      this.context??=new AudioContext();
      if(this.context.state==='suspended')await this.context.resume();
    }catch{this.unavailable=true;this.stop();}
  }
  setEnabled(enabled:boolean) {
    this.enabled=enabled;
    if(!enabled)this.stop();
  }
  stop() {
    this.nextBeep=0;this.auditionUntil=0;
    for(const voice of this.voices){try{voice.stop();}catch{/* Already ended. */}}
    this.voices.clear();
  }
  private beep(frequency:number,delay=0) {
    const context=this.context;
    if(!this.enabled||context?.state!=='running')return;
    const oscillator=context.createOscillator(),gain=context.createGain();
    const start=context.currentTime+delay,end=start+.075;
    oscillator.type='sine';oscillator.frequency.value=frequency;
    gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.075,start+.008);gain.gain.exponentialRampToValueAtTime(.001,end);
    oscillator.connect(gain);gain.connect(context.destination);
    oscillator.onended=()=>{this.voices.delete(oscillator);oscillator.disconnect();gain.disconnect();};
    this.voices.add(oscillator);oscillator.start(start);oscillator.stop(end+.01);this.beepCount++;
  }
  async audition() {
    await this.unlock();
    if(!this.enabled||this.context?.state!=='running')return;
    this.stop();this.auditionUntil=this.context.currentTime+.5;
    this.beep(920);this.beep(1100,.23);
  }
  update(distance:number,active:boolean) {
    const context=this.context;
    if(!this.enabled||context?.state!=='running')return;
    if(context.currentTime<this.auditionUntil)return;
    const signal=active?proximitySignal(distance):undefined;
    if(!signal){if(this.voices.size||this.nextBeep)this.stop();return;}
    // A closer obstacle must shorten the pending wait immediately.
    this.nextBeep=Math.min(this.nextBeep,context.currentTime+signal.interval);
    if(context.currentTime>=this.nextBeep){this.beep(signal.frequency);this.nextBeep=context.currentTime+signal.interval;}
  }
}
