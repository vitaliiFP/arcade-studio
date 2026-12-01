import {
  animatedProperties, clipTime, easings, getEntity, readAnimatedProperty,
  type AnimatedProperty, type Animation, type Clip, type Easing, type Track,
} from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, numberInput, select } from '../../ui/widgets';

export function mountTimeline(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Timeline');
  host.append(panel);
  let time = 0;
  let frame: number | undefined;
  let property: AnimatedProperty = 'x';
  let selectedKey: number | undefined;
  let lastAnimation: Animation | undefined;
  let lastEntity: string | undefined;
  let selectedClip: string | undefined;
  let lastDocument: number | undefined;
  const stop = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    session.scrub(undefined);
  };
  const commit = (animation: Animation) => {
    const result = session.dispatch({ type: 'animation.update', animation });
    report(result.ok ? '' : result.message);
  };
  const draw = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const animation = project.animation ?? { clips: [] };
    let clip = animation.clips.find(({ id }) => id === selectedClip) ?? animation.clips.find(({ id }) => id === animation.active);
    const entityId = selectedEntityIds[0];
    lastAnimation = project.animation;
    lastEntity = entityId;
    lastDocument = session.documentVersion;
    content.replaceChildren();
    const newClip = button('Add clip', () => {
      const id = crypto.randomUUID();
      selectedClip = id;
      selectedKey = undefined;
      time = 0;
      commit({ clips: [...animation.clips, { id, name: `Clip ${animation.clips.length + 1}`, duration: 2, loop: true, tracks: [] }], active: id });
    });
    content.append(newClip);
    if (!animation.clips.length) return;
    clip ??= animation.clips[0]!;
    const current: Clip = clip;
    const applyClip = (next: Clip) => commit({ ...animation, clips: animation.clips.map((item) => item.id === next.id ? next : item) });
    const picker = select(animation.clips.map(({ id, name }) => [id, name]), current.id);
    picker.onchange = () => {
      stop();
      time = 0;
      selectedKey = undefined;
      selectedClip = picker.value;
      draw();
    };
    const name = element('input');
    name.value = current.name;
    name.onchange = () => applyClip({ ...current, name: name.value });
    const length = numberInput(current.duration, .01, 600);
    length.onchange = () => applyClip({ ...current, duration: length.valueAsNumber });
    const loop = element('input');
    loop.type = 'checkbox';
    loop.checked = current.loop;
    loop.onchange = () => applyClip({ ...current, loop: loop.checked });
    const active = element('input');
    active.type = 'checkbox';
    active.checked = animation.active === current.id;
    active.onchange = () => commit({ ...animation, active: active.checked ? current.id : undefined });
    content.append(label('Clip', picker), label('Clip name', name), label('Duration in seconds', length),
      label('Loop', loop), label('Play clip in game', active));
    const slider = element('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = String(current.duration);
    slider.step = '.001';
    slider.value = String(Math.min(time, current.duration));
    const timeLabel = element('output', `${Number(slider.value).toFixed(2)} s`);
    const paint = (next: number) => {
      time = next;
      slider.value = String(time);
      timeLabel.value = `${time.toFixed(2)} s`;
      session.scrub(current, time);
    };
    slider.oninput = () => paint(slider.valueAsNumber);
    const preview = button('Preview clip', () => {
      stop();
      if (time >= current.duration) time = 0;
      const start = performance.now() - time * 1000;
      const update = (now: number) => {
        const elapsed = (now - start) / 1000;
        paint(clipTime(current, elapsed));
        if (current.loop || elapsed < current.duration) frame = requestAnimationFrame(update);
        else frame = undefined;
      };
      frame = requestAnimationFrame(update);
    });
    content.append(label('Scrub time', slider), timeLabel, preview, button('Clear preview', stop),
      button('Remove clip', () => {
        stop();
        selectedClip = undefined;
        commit({ clips: animation.clips.filter(({ id }) => id !== current.id),
          active: animation.active === current.id ? undefined : animation.active });
      }));

    const entity = entityId && getEntity(project.scenes[0], entityId);
    if (!entity) { content.append(element('p', 'Select an entity to keyframe its properties.', 'tool-note')); return; }
    content.append(element('strong', entity.name));
    const propertyPicker = select(animatedProperties.filter((key) => key !== 'opacity' || entity.components[1]).map((key) => [key, key]), property);
    propertyPicker.onchange = () => { property = propertyPicker.value as AnimatedProperty; selectedKey = undefined; draw(); };
    content.append(label('Animated property', propertyPicker));
    const track = current.tracks.find((item) => item.entity === entity.id && item.property === property);
    const selected = track?.keys.find((key) => key.time === selectedKey);
    const editTime = numberInput(selected?.time ?? time, 0, current.duration);
    const raw = selected?.value ?? readAnimatedProperty(entity, property);
    const value = numberInput(property === 'rotation' ? Number((raw * 180 / Math.PI).toFixed(4)) : raw);
    const easing = select(easings.map((kind) => [kind, kind]), selected?.easing ?? 'linear');
    const saveTrack = (keys: Track['keys']) => {
      const rest = current.tracks.filter((item) => item.entity !== entity.id || item.property !== property);
      const next = keys.length ? [...rest, { entity: entity.id, property, keys }] : rest;
      applyClip({ ...current, tracks: next });
    };
    const keyList = element('div', '', 'timeline-keys');
    for (const key of track?.keys ?? []) {
      const marker = button(`${key.time}s`, () => { selectedKey = key.time; paint(key.time); draw(); });
      marker.setAttribute('aria-pressed', String(selectedKey === key.time));
      keyList.append(marker);
    }
    content.append(keyList, label('Keyframe time', editTime), label(property === 'rotation' ? 'Keyframe value (degrees)' : 'Keyframe value', value),
      label('Segment easing', easing), button(selected ? 'Update keyframe' : 'Add keyframe', () => {
        const nextTime = editTime.valueAsNumber;
        const keys = (track?.keys ?? []).filter((key) => key.time !== selected?.time);
        if (keys.some((key) => key.time === nextTime)) { report('Choose a unique keyframe time.'); return; }
        selectedKey = nextTime;
        saveTrack([...keys, { time: nextTime, value: property === 'rotation' ? value.valueAsNumber * Math.PI / 180 : value.valueAsNumber,
          easing: easing.value as Easing }].sort((a, b) => a.time - b.time));
      }));
    if (selected) content.append(button('Remove keyframe', () => { selectedKey = undefined; saveTrack(track!.keys.filter((key) => key !== selected)); }),
      button('New keyframe', () => { selectedKey = undefined; draw(); }));
  };
  const update = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const editing = session.playback?.editing !== false;
    panel.hidden = !editing;
    if (!editing && frame !== undefined) stop();
    const changedDocument = session.documentVersion !== lastDocument;
    if (changedDocument || project.animation !== lastAnimation || selectedEntityIds[0] !== lastEntity) {
      stop();
      if (changedDocument) {
        selectedClip = undefined;
        selectedKey = undefined;
        time = 0;
      }
      draw();
    }
  };
  panel.ontoggle = () => { if (!panel.open) stop(); };
  const one = session.subscribe(update);
  const two = session.playback?.subscribe(update);
  draw();
  return () => { stop(); one(); two?.(); panel.remove(); };
}
