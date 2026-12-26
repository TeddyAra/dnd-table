import { defineConfig } from 'vite';

export default defineConfig({
    base: '/dnd-table/',

    build: {
        // The monsters are big, but they're data and only load when the DM looks for one
        chunkSizeWarningLimit: 1200
    }
});
