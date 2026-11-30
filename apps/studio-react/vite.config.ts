import { standalonePlayer } from '../shared/standalone/vite-plugin';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ base: './', plugins: [react(), standalonePlayer()] });
