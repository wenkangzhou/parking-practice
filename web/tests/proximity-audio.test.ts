import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest';
import { ProximityAudio,proximitySignal } from '../src/proximity-audio';

class FakeContext {
  static latest:FakeContext;
  currentTime=0;state='suspended';destination={};
  voices:{start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>}[]=[];
  constructor(){FakeContext.latest=this;}
  async resume(){this.state='running';}
  createOscillator(){const voice={frequency:{value:0},type:'',connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn(),onended:null};this.voices.push(voice);return voice;}
  createGain(){return {gain:{setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()};}
}
beforeEach(()=>vi.stubGlobal('AudioContext',FakeContext));
afterEach(()=>vi.unstubAllGlobals());
describe('接近障碍的提示音',()=>{
  it('1.2 米外不响，越近间隔越短',()=>{
    expect(proximitySignal(Infinity)).toBeUndefined();expect(proximitySignal(1.21)).toBeUndefined();
    const signals=[1.2,.8,.45,.2,0].map(d=>proximitySignal(d)!);
    expect(signals.map(s=>s.interval)).toEqual([.9,.55,.26,.14,.14]);
  });
  it('用户手势解锁前不建音频，临近时加快，暂停和静音取消待发声',async()=>{
    const audio=new ProximityAudio();audio.update(.1,true);expect(audio.beepCount).toBe(0);
    await audio.unlock();const context=FakeContext.latest;
    audio.update(1,true);expect(audio.beepCount).toBe(1);
    context.currentTime=.1;audio.update(.1,true);
    context.currentTime=.25;audio.update(.1,true);expect(audio.beepCount).toBe(2);
    audio.update(.1,false);expect(context.voices[1].stop).toHaveBeenCalledTimes(2);
    audio.setEnabled(false);context.currentTime=2;audio.update(0,true);expect(audio.beepCount).toBe(2);
  });
  it('试听两声可立即取消，关闭后不会重新解锁或发声',async()=>{
    const audio=new ProximityAudio();await audio.audition();expect(audio.beepCount).toBe(2);
    audio.stop();expect(FakeContext.latest.voices.every(v=>v.stop.mock.calls.length===2)).toBe(true);
    audio.setEnabled(false);await audio.audition();expect(audio.beepCount).toBe(2);
  });
  it('不支持 AudioContext 时不影响驾驶',async()=>{
    vi.stubGlobal('AudioContext',undefined);const audio=new ProximityAudio();
    await audio.unlock();expect(audio.state).toBe('unavailable');expect(()=>audio.update(0,true)).not.toThrow();
  });
});
