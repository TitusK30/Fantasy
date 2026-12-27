import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// Relative base, so the app works from any path (GitHub Pages serves it under /Fantasy/).
export default defineConfig({ base: './', plugins: [preact()], build: { target: 'es2022' } });
