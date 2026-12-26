import { defineConfig } from 'vite';

export default defineConfig({
    base: '/dnd-table/',

    build: {
        // The rules are big, but they're data and load after the page
        chunkSizeWarningLimit: 1200,

        rolldownOptions: {
            // Two pages: the character sheet and the shared map
            input: {
                main: 'index.html',
                map: 'map.html'
            }
        }
    }
});
