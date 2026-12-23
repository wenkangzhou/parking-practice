import type { RouteVoiceCue } from './route-follow';

export class RouteFollowSpeech {
  enabled = false;
  private spoken = new Set<RouteVoiceCue>();
  private current?: { cue: RouteVoiceCue; utterance: SpeechSynthesisUtterance };
  private pending?: { cue: RouteVoiceCue; message: string };
  speaking?: string;
  lastSpoken?: string;

  constructor(private readonly onError: () => void) {}

  get available() {
    return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance === 'function';
  }
  setEnabled(enabled: boolean) {
    this.enabled = enabled && this.available;
    if (!this.enabled) {
      this.stop();
      this.lastSpoken = undefined;
    }
  }

  newStep(finishRelease = false) {
    this.pending = undefined;
    if (!finishRelease || this.current?.cue !== 'release') this.stop();
    if (!finishRelease) this.lastSpoken = undefined;
    this.spoken.clear();
  }

  stop() {
    this.pending = undefined;
    if (!this.current) return;
    this.current = undefined;
    this.speaking = undefined;
    speechSynthesis.cancel();
  }

  speak(cue: RouteVoiceCue, message: string) {
    if (!this.enabled || this.spoken.has(cue) || this.pending?.cue === cue) return;
    // Keep one pending cue. A replan replaces a queued instruction for the old route.
    if (this.current) {
      if (this.pending?.cue !== 'replan') this.pending = { cue, message };
      return;
    }
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'zh-CN';
    const voice = speechSynthesis.getVoices().find(item => /^zh[-_](cn|hans)([-_]|$)/i.test(item.lang));
    if (voice) utterance.voice = voice;
    this.current = { cue, utterance };
    this.spoken.add(cue);

    utterance.onstart = () => {
      if (this.current?.utterance !== utterance) return;
      this.speaking = this.lastSpoken = message;
    };
    utterance.onend = () => {
      if (this.current?.utterance !== utterance) return;
      this.current = undefined;
      this.speaking = undefined;
      const next = this.pending;
      this.pending = undefined;
      if (next) this.speak(next.cue, next.message);
    };
    const fail = () => {
      if (this.current?.utterance !== utterance) return;
      this.current = undefined;
      this.speaking = undefined;
      this.spoken.delete(cue);
      this.setEnabled(false);
      this.onError();
    };
    utterance.onerror = fail;
    try {
      speechSynthesis.speak(utterance);
    } catch {
      fail();
    }
  }
}
