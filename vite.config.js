import { defineConfig } from 'vite';

export default defineConfig({
    base: './',
    server: {
        port: 5190,
        open: true
    },
    build: {
        outDir: 'dist',
        assetsInlineLimit: 0
    }
});
