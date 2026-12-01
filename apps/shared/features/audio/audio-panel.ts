import { playbackCue } from '@arcade/runtime';
import { createAudioOutput } from '../../playback/audio';
import type { AudioSettings } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, select } from '../../ui/widgets';

const audioTypes = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg'];

export function mountAudio(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Audio');
  host.append(panel);
  let active = true;
  let previousState = session.playback?.getSnapshot();
  let previous = session.getSnapshot().project.audio;
  const { release, play } = createAudioOutput(() => { if (active) report('The audio file could not be played.'); });
  const commit = (audio: AudioSettings) => {
    const result = session.dispatch({ type: 'audio.update', audio });
    report(result.ok ? '' : result.message);
  };
  let query = '';
  const draw = () => {
    const audio = session.getSnapshot().project.audio ?? { sounds: {} };
    content.replaceChildren();
    const upload = element('input');
    upload.hidden = true;
    upload.type = 'file';
    upload.accept = audioTypes.join(',');
    upload.setAttribute('aria-label', 'Upload sound file');
    upload.onchange = () => {
      const file = upload.files?.[0];
      if (!file) return;
      if (!audioTypes.includes(file.type) || file.size < 1 || file.size > 2 * 1024 * 1024) {
        report('Choose an MP3, WAV or Ogg sound under 2 MB.');
        return;
      }
      const documentVersion = session.documentVersion;
      const reader = new FileReader();
      reader.onload = () => {
        if (!active || session.documentVersion !== documentVersion) return;
        const present = session.getSnapshot().project.audio ?? { sounds: {} };
        commit({ ...present, sounds: { ...present.sounds, [crypto.randomUUID()]: { name: file.name.slice(0, 128), url: String(reader.result) } } });
      };
      reader.onerror = () => { if (active && session.documentVersion === documentVersion) report('The sound file could not be read.'); };
      reader.readAsDataURL(file);
    };
    content.append(button('Upload sound', () => upload.click()), upload);
    const options: (readonly [string, string])[] = [['', 'No sound'], ...Object.entries(audio.sounds).map(([id, { name }]) => [id, name] as const)];
    for (const cue of ['score', 'finish'] as const) {
      const list = select(options, audio[cue]);
      list.onchange = () => commit({ ...audio, [cue]: list.value || undefined });
      content.append(label(cue === 'score' ? 'Score sound' : 'Game-over sound', list));
    }
    const search = element('input');
    search.type = 'search';
    search.value = query;
    const results = element('div');
    content.append(label('Find a sound', search), results);
    const drawResults = () => {
      results.replaceChildren();
      const term = query.trim().toLowerCase();
      for (const [id, { name, url }] of Object.entries(audio.sounds)) {
        if (!name.toLowerCase().includes(term)) continue;
        const row = element('div', name, 'asset-result');
        const uses = Number(audio.score === id) + Number(audio.finish === id);
        row.append(element('small', `${uses} ${uses === 1 ? 'use' : 'uses'}`), button('Preview sound', () => play(url, true)), button('Remove sound', () => {
          const sounds = Object.fromEntries(Object.entries(audio.sounds).filter(([other]) => other !== id));
          commit({ sounds, score: audio.score === id ? undefined : audio.score, finish: audio.finish === id ? undefined : audio.finish });
        }));
        results.append(row);
      }
    };
    search.oninput = () => { query = search.value; drawResults(); };
    drawResults();
  };
  const one = session.subscribe(() => {
    const audio = session.getSnapshot().project.audio;
    if (audio !== previous) { previous = audio; release(); draw(); }
  });
  const two = session.playback?.subscribe(() => {
    const state = session.playback?.getSnapshot();
    if (!state) return;
    panel.hidden = state.mode !== 'Editing';
    const audio = session.getSnapshot().project.audio;
    const cue = playbackCue(audio, state, previousState);
    if (cue) play(cue);
    if (state.mode === 'Editing' || state.mode === 'Paused') release();
    previousState = state;
  });
  draw();
  return () => { active = false; one(); two?.(); release(); panel.remove(); };
}
