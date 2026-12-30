import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

const moduleOrder = [
  'src/types.ts',
  'src/geometry.ts',
  'src/parser.ts',
  'src/terrain.ts',
  'src/engine.ts',
  'src/combat.ts',
  'src/ai.ts',
  'src/presets.ts',
  'src/textures.ts',
  'src/atlas.ts',
  'src/sprites.ts',
  'src/canvas.ts',
  'src/sfx.ts',
  'src/bootcamp.ts',
  'src/guide.ts',
  'src/styles.ts',
  'src/main.ts',
];

function stripModuleSyntax(jsCode: string): string {
  return jsCode
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(?:const|let|var|async\s+function|function|class)\b)/gm, '');
}

const bundledChunks = moduleOrder.map((relPath) => {
  const fullPath = resolve(rootDir, relPath);
  const tsSource = readFileSync(fullPath, 'utf8');
  const stripped = stripTypeScriptTypes(tsSource, { mode: 'strip' });
  const cleaned = stripModuleSyntax(stripped).trim();
  return `// === ${relPath} ===\n${cleaned}`;
});

const bundledJs = `(() => {\n'use strict';\n\n${bundledChunks.join('\n\n')}\n\n})();`;

// Quick syntax check before writing HTML
new Function(bundledJs);

const html = `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>OPR Tabletop 2D — Co-Op vs AI</title>
</head>
<body>
  <div id="app"></div>
  <script>
${bundledJs}
  </script>
</body>
</html>
`;

const outPath = resolve(rootDir, 'index.html');
writeFileSync(outPath, html, 'utf8');
console.log(`Built standalone app: ${outPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
