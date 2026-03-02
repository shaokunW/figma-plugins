import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mainEntryPath = path.resolve(__dirname, 'src/main/code.ts');
const uiHtmlPath = path.resolve(__dirname, 'dist/index.html');

function readUiHtml(): string {
  if (!fs.existsSync(uiHtmlPath)) {
    return '<!doctype html><html><body><div id="root"></div></body></html>';
  }

  return fs.readFileSync(uiHtmlPath, 'utf8');
}

function inlineUiHtmlPlugin(): Plugin {
  return {
    name: 'inline-ui-html',
    buildStart() {
      this.addWatchFile(uiHtmlPath);
    },
    transform(code, id) {
      if (path.resolve(id) !== mainEntryPath) {
        return null;
      }

      const transformedCode = code
        .replace(/declare const __html__: string;\n?/, '')
        .replace(/\b__html__\b/g, JSON.stringify(readUiHtml()));

      return {
        code: transformedCode,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [inlineUiHtmlPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    minify: 'esbuild',
    sourcemap: true,
    // Figma plugin sandbox can reject ES2020 syntax (e.g. optional chaining).
    // Compile main code to ES2017 for broader runtime compatibility.
    target: 'es2017',
    lib: {
      entry: path.resolve(__dirname, 'src/main/code.ts'),
      fileName: () => 'code.js',
      formats: ['iife'],
      name: 'UacMain',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
