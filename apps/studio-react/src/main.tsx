import { mountTools } from '../../shared/app/tools';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { makeStudio } from '../../shared/app/create-session';
import { shortcuts } from '../../shared/app/shortcuts';
import { sceneRows, selectedEntity } from '../../shared/features/hierarchy/selection';
import { commitName, commitNumber, editKey } from '../../shared/features/inspector/inputs';
import { fieldValue, transformFields } from '../../shared/features/inspector/transform-fields';
import { connectViewport } from '../../shared/viewport/connect';
import '../../shared/styles/workspace.css';

function Studio({ session }: { session: StudioSession }) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const viewport = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [scene] = snapshot.project.scenes;
  const rows = sceneRows(snapshot);
  const selected = selectedEntity(snapshot);
  const report = (result: CommandResult) => setError(result.ok ? '' : result.message);

  useEffect(() => {
    const disconnect = connectViewport(viewport.current!, session, setError);
    const removeTools = mountTools(tools.current!, viewport.current!, session, setError);
    const onKey = (event: KeyboardEvent) => shortcuts(session, event);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      disconnect();
      removeTools();
      session.dispose();
    };
  }, [session]);

  return <div className="studio">
    <header className="topbar">
      <div className="brand"><span className="brand-icon" aria-hidden="true">✦</span><div><strong>ARCADE<span> STUDIO</span></strong><small>{snapshot.project.name}</small></div></div>
      <div className="toolbar" aria-label="Edit history">
        <button disabled={!snapshot.canUndo} onClick={() => report(session.undo())}><span aria-hidden="true">↶</span> Undo</button>
        <button disabled={!snapshot.canRedo} onClick={() => report(session.redo())}><span aria-hidden="true">↷</span> Redo</button>
      </div>
      <div className="framework"><span className="indicator" /> React editor</div>
    </header>

    <div ref={tools} />
    <main className="workspace">
      <aside className="hierarchy" aria-label="Scene hierarchy">
        <div className="panel-heading"><h2>Hierarchy</h2><button className="add-button" onClick={() => report(session.add())}><span aria-hidden="true">＋</span> Add entity</button></div>
        <div className="scene-title"><span aria-hidden="true">▾</span> <span aria-hidden="true">▦</span> {scene.name}</div>
        <ul className="entity-list">
          {rows.map(({ entity, depth }) => <li key={entity.id} className="entity-entry" style={{ paddingInlineStart: depth * 16 }}>
            {entity.childrenIds.length > 0 && <button className="branch-toggle" aria-label={`Toggle ${entity.name} branch`}
              aria-expanded={!snapshot.entityView.collapsed.includes(entity.id)}
              onClick={() => report(session.toggleEntityView(entity.id, 'collapsed'))}>
              <span aria-hidden="true">{snapshot.entityView.collapsed.includes(entity.id) ? '▸' : '▾'}</span>
            </button>}
            <button className="entity-row" data-hidden-in-editor={snapshot.entityView.hidden.includes(entity.id)} aria-pressed={selected?.id === entity.id} onClick={() => session.select(entity.id)}>
              <span className={`entity-icon ${entity.components[1]?.assetId ?? ''}`} aria-hidden="true">◇</span>{entity.name}
              {snapshot.entityView.hidden.includes(entity.id) && <span className="entity-state" aria-hidden="true">Hidden</span>}
              {snapshot.entityView.locked.includes(entity.id) && <span className="entity-state" aria-hidden="true">Locked</span>}
            </button>
          </li>)}
        </ul>
        <section className="assets" aria-label="Built-in sprites">
          <h2>Built-in sprites</h2>
          <div className="asset-grid">{(['ship', 'drone', 'beacon'] as const).map((asset) =>
            <button key={asset} aria-label={`Add ${asset} sprite`} onClick={() => report(session.add(asset))}>
              <span className={`entity-icon ${asset}`} aria-hidden="true">{asset === 'ship' ? '▲' : asset === 'drone' ? '✚' : '◆'}</span>{asset}
            </button>)}</div>
        </section>
      </aside>

      <section className="viewport-panel" aria-label="Viewport">
        <div className="panel-heading"><h2>Scene</h2><span className="metadata">2D · {snapshot.project.settings.width} × {snapshot.project.settings.height}</span></div>
        <div className="viewport" ref={viewport} />
        <div className="viewport-footer"><span>Drag to transform · Scroll to zoom · Alt-drag to pan</span><span>{rows.length} entities</span></div>
      </section>

      <aside className="inspector" aria-label="Inspector">
        <div className="panel-heading"><h2>Inspector</h2></div>
        {selected ? <>
          <div className="selection"><span className={`entity-icon ${selected.components[1]?.assetId ?? ''}`} aria-hidden="true">◇</span><strong>{selected.name}</strong></div>
          <fieldset className="inspector-fields" key={selected.id} disabled={session.isLocked(selected.id)}>
            <label className="field full"><span>Name</span><input key={selected.name} defaultValue={selected.name} onKeyDown={(event) => editKey(event.key, event.currentTarget)} onBlur={(event) => report(commitName(session, selected, event.currentTarget))} /></label>
            <h3>Transform</h3>
            <div className="field-grid">
              {transformFields.map(({ key, label, unit }) => <label className={`field ${key === 'rotation' ? 'full' : ''}`} key={key}>
                <span>{label}</span><span className="field-input"><input key={fieldValue(selected, key)} defaultValue={fieldValue(selected, key)} inputMode="decimal"
                  onKeyDown={(event) => editKey(event.key, event.currentTarget)} onBlur={(event) => report(commitNumber(session, selected, key, event.currentTarget))} /><span aria-hidden="true">{unit}</span></span>
              </label>)}
            </div>
            {selected.components[1] && <><h3>Sprite</h3><div className="sprite-value"><span>Asset</span><strong>{selected.components[1].assetId}</strong></div></>}
          </fieldset>
        </> : <p className="empty">Select an entity to inspect its properties.</p>}
        <div className="inspector-tools" />
      </aside>
    </main>

    <footer className="statusbar"><span role="status" className={error ? 'error' : ''}>{error || 'Editing scene'}</span><span>Revision {snapshot.revision}</span></footer>
  </div>;
}

const session = makeStudio();
createRoot(document.getElementById('app')!).render(<Studio session={session} />);
