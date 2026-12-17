#!/usr/bin/env node
/**
 * Builds compiled, minified, zero-sourcemap Node 22 ESM bundles for npm & Docker
 * distribution so no TypeScript source files are shipped in the published package
 * or container image.
 *
 * Outputs:
 *   dist/cli/server.mjs    — compiled Express + SQLite WAL + MCP HTTP server
 *   dist/cli/mcp.mjs       — compiled stdio JSON-RPC 2.0 MCP server
 *   dist/cli/monomory.mjs  — executable CLI entry point (bin: "monomory")
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist', 'cli');

fs.mkdirSync(outDir, { recursive: true });

const sharedOptions = {
  bundle: true,
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: [
    'node:*',
    'express',
    'dotenv',
    'dotenv/config',
    'pg',
    '@google/genai',
    'vite',
    'esbuild',
  ],
};

await Promise.all([
  build({
    ...sharedOptions,
    entryPoints: [path.join(rootDir, 'server.ts')],
    outfile: path.join(outDir, 'server.mjs'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [path.join(rootDir, 'scripts', 'monority-mcp.ts')],
    outfile: path.join(outDir, 'mcp.mjs'),
  }),
  build({
    ...sharedOptions,
    entryPoints: [path.join(rootDir, 'bin', 'monomory.mjs')],
    outfile: path.join(outDir, 'monomory.mjs'),
  }),
]);

// Ship the zero-dependency Docker stdio->HTTP bridge alongside the compiled CLI
const bridgeSrc = path.join(rootDir, 'scripts', 'monomory-docker-mcp-bridge.mjs');
const bridgeDest = path.join(outDir, 'monomory-docker-mcp-bridge.mjs');
fs.copyFileSync(bridgeSrc, bridgeDest);

// Ensure executable permissions on the compiled CLI entry and bridge script
fs.chmodSync(path.join(outDir, 'monomory.mjs'), 0o755);
fs.chmodSync(bridgeDest, 0o755);

const sizes = [
  'monomory.mjs',
  'server.mjs',
  'mcp.mjs',
  'monomory-docker-mcp-bridge.mjs',
].map((file) => {
  const bytes = fs.statSync(path.join(outDir, file)).size;
  return `${file} (${(bytes / 1024).toFixed(1)} kB)`;
});
console.log(`Built compiled distribution bundles in dist/cli/: ${sizes.join(', ')}`);
