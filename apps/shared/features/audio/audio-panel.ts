import type { AudioSettings } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, select } from '../../ui/widgets';

const audioTypes = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg'];

export function mountAudio(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Audio');
  host.append(panel);
  let player: HTMLAudioElement | undefined;
  let active = true;
  let previousMode = session.playback?.mode;
  let previousScore = session.playback?.getSnapshot().hud?.value;
  let previous = session.getSnapshot().project.audio;
  const release = () => {
    if (!player) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
    player = undefined;
  };
  const play = (resource: string, explicit = false) => {
    release();
    player = new Audio(resource);
    void player.play().catch(() => { if (explicit && active) report('The audio file could not be played.'); });
  };
  const commit = (audio: AudioSettings) => {
    const result = session.dispatch({ type: 'audio.update', audio });
    report(result.ok ? '' : result.message);
  };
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
      const documentId = session.getSnapshot().project.id;
      const reader = new FileReader();
      reader.onload = () => {
        if (!active || session.getSnapshot().project.id !== documentId) return;
        const present = session.getSnapshot().project.audio ?? { sounds: {} };
        commit({ ...present, sounds: { ...present.sounds, [crypto.randomUUID()]: { name: file.name.slice(0, 128), url: String(reader.result) } } });
      };
      reader.onerror = () => { if (active) report('The sound file could not be read.'); };
      reader.readAsDataURL(file);
    };
    content.append(button('Upload sound', () => upload.click()), upload);
    const options: (readonly [string, string])[] = [['', 'No sound'], ...Object.entries(audio.sounds).map(([id, { name }]) => [id, name] as const)];
    for (const cue of ['score', 'finish'] as const) {
      const list = select(options, audio[cue]);
      list.onchange = () => commit({ ...audio, [cue]: list.value || undefined });
      content.append(label(cue === 'score' ? 'Score sound' : 'Game-over sound', list));
    }
    for (const [id, { name, url }] of Object.entries(audio.sounds)) {
      const row = element('div', name, 'asset-result');
      row.append(button('Preview sound', () => play(url, true)), button('Remove sound', () => {
        const sounds = Object.fromEntries(Object.entries(audio.sounds).filter(([other]) => other !== id));
        commit({ sounds, score: audio.score === id ? undefined : audio.score, finish: audio.finish === id ? undefined : audio.finish });
      }));
      content.append(row);
    }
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
    const score = state.hud?.value;
    const changedScore = state.mode === 'Playing' && previousMode === 'Playing' && score !== previousScore;
    const finished = state.mode === 'Finished' && previousMode !== 'Finished';
    const cue = finished ? audio?.finish : changedScore ? audio?.score : undefined;
    if (cue && audio?.sounds[cue]) play(audio.sounds[cue].url);
    if (state.mode === 'Editing' || state.mode === 'Paused') release();
    previousMode = state.mode;
    previousScore = score;
  });
  draw();
  return () => { active = false; one(); two?.(); release(); panel.remove(); };
}
