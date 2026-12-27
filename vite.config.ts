import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.mjs',
    },
    rollupOptions: {
      // napcat-types 是运行时由 NapCat 提供的，不需要打包
      // net, dns, dgram 是 Node.js 内置模块
      external: ['napcat-types', 'net', 'dns', 'dgram', 'fs', 'path', 'http', 'https', 'url'],
    },
    outDir: 'dist',
    emptyOutDir: true,
    minify: true,
  },
});
