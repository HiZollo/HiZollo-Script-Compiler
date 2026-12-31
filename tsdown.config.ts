import { defineConfig } from 'tsdown';
import type { TsdownPlugin } from 'tsdown';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { minify } from 'uglify-js';

const runtimeFiles: Record<string, string> = {
  '\0virtual:hzscript-bootstrap': fileURLToPath(new URL('./src/runtime/bootstrap.js', import.meta.url)),
  '\0virtual:hzscript-entry': fileURLToPath(new URL('./src/runtime/entry.js', import.meta.url))
};

const runtimePlugin: TsdownPlugin = {
  name: 'hzscript-runtime',
  resolveId(id) {
    return '\0' + id in runtimeFiles ? '\0' + id : null;
  },
  load(id) {
    const path = runtimeFiles[id];
    if (!path) return null;
    this.addWatchFile(path);

    const result = minify(readFileSync(path, 'utf8'));
    if (result.error) this.error(result.error)
    if (result.code === undefined) this.error(`Failed to minify ${path}`);
    return `export default ${JSON.stringify(result.code)};`;
  }
};

export default defineConfig({
	clean: true,
	dts: true,
	entry: ['index.ts'],
	format: ['esm', 'cjs'],
	minify: true,
	sourcemap: true,
	target: 'es2021',
  deps: {
    neverBundle: true,
  },
  plugins: [runtimePlugin]
});
