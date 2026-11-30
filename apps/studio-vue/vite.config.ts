import { standalonePlayer } from '../shared/standalone/vite-plugin';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({ base: './', plugins: [vue(), standalonePlayer()] });
