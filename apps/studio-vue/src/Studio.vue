<script setup lang="ts">
import { mountTools } from '../../shared/app/tools';
import { computed, onMounted, onScopeDispose, ref, shallowRef } from 'vue';
import type { CommandResult } from '@arcade/editor';
import { makeStudio } from '../../shared/app/create-session';
import { shortcuts } from '../../shared/app/shortcuts';
import { sceneRows, selectedEntity } from '../../shared/features/hierarchy/selection';
import { commitName, commitNumber, editKey } from '../../shared/features/inspector/inputs';
import { fieldValue, transformFields } from '../../shared/features/inspector/transform-fields';
import { connectViewport } from '../../shared/viewport/connect';

const session = makeStudio();
const snapshot = shallowRef(session.getSnapshot());
const unsubscribe = session.subscribe(() => { snapshot.value = session.getSnapshot(); });
const scene = computed(() => snapshot.value.project.scenes[0]);
const rows = computed(() => sceneRows(snapshot.value));
const selected = computed(() => selectedEntity(snapshot.value));
const assets = ['ship', 'drone', 'beacon'] as const;
const viewport = ref<HTMLDivElement>();
const tools = ref<HTMLDivElement>();
const error = ref('');
const report = (result: CommandResult) => { error.value = result.ok ? '' : result.message; };
const showError = (message: string) => { error.value = message; };
const onKey = (event: KeyboardEvent) => shortcuts(session, event);
let disconnect: (() => void) | undefined;
let removeTools: (() => void) | undefined;

onMounted(() => {
  disconnect = connectViewport(viewport.value!, session, showError);
  removeTools = mountTools(tools.value!, viewport.value!, session, showError);
  window.addEventListener('keydown', onKey);
});
onScopeDispose(() => {
  window.removeEventListener('keydown', onKey);
  unsubscribe();
  disconnect?.();
  removeTools?.();
  session.dispose();
});
</script>

<template>
  <div class="studio">
    <header class="topbar">
      <div class="brand"><span class="brand-icon" aria-hidden="true">✦</span><div><strong>ARCADE<span> STUDIO</span></strong><small>{{ snapshot.project.name }}</small></div></div>
      <div class="toolbar" aria-label="Edit history">
        <button :disabled="!snapshot.canUndo" @click="report(session.undo())"><span aria-hidden="true">↶</span> Undo</button>
        <button :disabled="!snapshot.canRedo" @click="report(session.redo())"><span aria-hidden="true">↷</span> Redo</button>
      </div>
      <div class="framework"><span class="indicator" /> Vue editor</div>
    </header>

    <div ref="tools" />
    <main class="workspace">
      <aside class="hierarchy" aria-label="Scene hierarchy">
        <div class="panel-heading"><h2>Hierarchy</h2><button class="add-button" @click="report(session.add())"><span aria-hidden="true">＋</span> Add entity</button></div>
        <div class="scene-title"><span aria-hidden="true">▾</span> <span aria-hidden="true">▦</span> {{ scene.name }}</div>
        <ul class="entity-list">
          <li v-for="{ entity, depth } in rows" :key="entity.id" class="entity-entry" :style="{ paddingInlineStart: `${depth * 16}px` }">
            <button v-if="entity.childrenIds.length" class="branch-toggle" :aria-label="`Toggle ${entity.name} branch`"
              :aria-expanded="!snapshot.entityView.collapsed.includes(entity.id)" @click="report(session.toggleEntityView(entity.id, 'collapsed'))">
              <span aria-hidden="true">{{ snapshot.entityView.collapsed.includes(entity.id) ? '▸' : '▾' }}</span>
            </button>
            <button class="entity-row" :data-hidden-in-editor="snapshot.entityView.hidden.includes(entity.id)" :aria-pressed="selected?.id === entity.id" @click="session.select(entity.id)">
              <span :class="['entity-icon', entity.components[1]?.assetId]" aria-hidden="true">◇</span>{{ entity.name }}
              <span v-if="snapshot.entityView.hidden.includes(entity.id)" class="entity-state" aria-hidden="true">Hidden</span>
              <span v-if="snapshot.entityView.locked.includes(entity.id)" class="entity-state" aria-hidden="true">Locked</span>
            </button>
          </li>
        </ul>
        <section class="assets" aria-label="Built-in sprites">
          <h2>Built-in sprites</h2>
          <div class="asset-grid">
            <button v-for="asset in assets" :key="asset" :aria-label="`Add ${asset} sprite`" @click="report(session.add(asset))">
              <span :class="['entity-icon', asset]" aria-hidden="true">{{ asset === 'ship' ? '▲' : asset === 'drone' ? '✚' : '◆' }}</span>{{ asset }}
            </button>
          </div>
        </section>
      </aside>

      <section class="viewport-panel" aria-label="Viewport">
        <div class="panel-heading"><h2>Scene</h2><span class="metadata">2D · {{ snapshot.project.settings.width }} × {{ snapshot.project.settings.height }}</span></div>
        <div ref="viewport" class="viewport" />
        <div class="viewport-footer"><span>Drag to transform · Scroll to zoom · Alt-drag to pan</span><span>{{ rows.length }} entities</span></div>
      </section>

      <aside class="inspector" aria-label="Inspector">
        <div class="panel-heading"><h2>Inspector</h2></div>
        <template v-if="selected">
          <div class="selection"><span :class="['entity-icon', selected.components[1]?.assetId]" aria-hidden="true">◇</span><strong>{{ selected.name }}</strong></div>
          <fieldset :key="selected.id" class="inspector-fields" :disabled="session.isLocked(selected.id)">
            <label class="field full"><span>Name</span><input :key="selected.name" :value="selected.name" @keydown="editKey($event.key, $event.currentTarget as HTMLInputElement)" @blur="report(commitName(session, selected, $event.currentTarget as HTMLInputElement))" /></label>
            <h3>Transform</h3>
            <div class="field-grid">
              <label v-for="{ key, label, unit } in transformFields" :key="key" :class="['field', { full: key === 'rotation' }]">
                <span>{{ label }}</span><span class="field-input"><input :key="fieldValue(selected, key)" :value="fieldValue(selected, key)" inputmode="decimal"
                  @keydown="editKey($event.key, $event.currentTarget as HTMLInputElement)" @blur="report(commitNumber(session, selected, key, $event.currentTarget as HTMLInputElement))" /><span aria-hidden="true">{{ unit }}</span></span>
              </label>
            </div>
            <template v-if="selected.components[1]"><h3>Sprite</h3><div class="sprite-value"><span>Asset</span><strong>{{ selected.components[1].assetId }}</strong></div></template>
          </fieldset>
        </template>
        <p v-else class="empty">Select an entity to inspect its properties.</p>
        <div class="inspector-tools" />
      </aside>
    </main>

    <footer class="statusbar"><span role="status" :class="{ error }">{{ error || 'Editing scene' }}</span><span>Revision {{ snapshot.revision }}</span></footer>
  </div>
</template>
