import { defineConfig } from 'vite'
import { gui } from '@opencode/plugin/gui/vite'

// One prebuilt CommonJS file for `./gui-experimental`, which the desktop app loads.
export default defineConfig({ plugins: [gui()] })
