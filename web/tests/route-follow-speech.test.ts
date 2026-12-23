import { afterEach, expect, it, vi } from 'vitest';
import { RouteFollowSpeech } from '../src/route-follow-speech';

class Utterance {
  lang = '';
  voice?: { lang: string };
  onstart?: () => void;
  onend?: () => void;
  onerror?: () => void;
  constructor(readonly text: string) {}
}

function setup() {
  const synth = { getVoices: () => [{ lang: 'en-US' }, { lang: 'zh-CN' }], speak: vi.fn<(u: Utterance) => void>(), cancel: vi.fn() };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  const onError = vi.fn();
  return { synth, onError, speech: new RouteFollowSpeech(onError) };
}

afterEach(() => vi.unstubAllGlobals());

it('默认静音，每段的同类提示只读一次', () => {
  const { synth, speech } = setup();
  speech.speak('release', '松开踏板。');
  expect(synth.speak).not.toHaveBeenCalled();
  speech.setEnabled(true);
  speech.speak('release', '松开踏板。');
  speech.speak('release', '松开踏板。');
  expect(synth.speak).toHaveBeenCalledTimes(1);
  expect(synth.speak.mock.calls[0][0]).toMatchObject({ text: '松开踏板。', lang: 'zh-CN', voice: { lang: 'zh-CN' } });
  speech.newStep();
  speech.speak('step', '挂 R 挡，左打满。');
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  speech.speak('release', '松开踏板。');
  expect(synth.speak).toHaveBeenCalledTimes(2);
  synth.speak.mock.calls[1][0].onend?.();
  expect(synth.speak).toHaveBeenCalledTimes(3);
});

it('一个重算提示等待当前语音说完，关闭后立即停播', () => {
  const { synth, onError, speech } = setup();
  speech.setEnabled(true);
  speech.speak('release', '松开踏板。');
  speech.speak('replan', '先停稳，再点重算。');
  speech.speak('replan', '先停稳，再点重算。');
  expect(synth.speak).toHaveBeenCalledTimes(1);
  const release = synth.speak.mock.calls[0][0];
  release.onend?.();
  release.onerror?.();
  expect(synth.speak.mock.calls[1][0].text).toBe('先停稳，再点重算。');
  speech.setEnabled(false);
  synth.speak.mock.calls[1][0].onerror?.();
  expect(onError).not.toHaveBeenCalled();
  expect(synth.cancel).toHaveBeenCalledTimes(1);
  speech.speak('step', '挂 D 挡，回正。');
  expect(synth.speak).toHaveBeenCalledTimes(2);
});

it('自动切段时让松踏板播报说完，再播下一段', () => {
  const { synth, speech } = setup();
  speech.setEnabled(true);
  speech.speak('release', '松开踏板。');
  const release = synth.speak.mock.calls[0][0];
  release.onstart?.();
  speech.newStep(true);
  speech.speak('step', '挂 R 挡，左打满。');
  expect(synth.cancel).not.toHaveBeenCalled();
  expect(synth.speak).toHaveBeenCalledTimes(1);
  expect(speech.speaking).toBe(release.text);
  release.onend?.();
  synth.speak.mock.calls[1][0].onstart?.();
  expect(speech.speaking).toBe('挂 R 挡，左打满。');
  synth.speak.mock.calls[1][0].onend?.();
  expect(speech.lastSpoken).toBe('挂 R 挡，左打满。');
});

it('设备播报失败时停止语音，并允许在当前段重试', () => {
  const { synth, onError, speech } = setup();
  speech.setEnabled(true);
  speech.speak('replan', '先停稳，再点重算。');
  synth.speak.mock.calls[0][0].onerror?.();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(speech.enabled).toBe(false);
  speech.setEnabled(true);
  speech.speak('replan', '先停稳，再点重算。');
  expect(synth.speak).toHaveBeenCalledTimes(2);
});
