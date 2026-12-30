import { defineConfig } from 'vite';

export default defineConfig({
  // 相对 base：构建产物在任意子路径（如 GitHub Pages 项目站点）下均可直接访问
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    emptyOutDir: false,
  },
});
