#!/usr/bin/env tsx
/**
 * Monority Project Memory — Local Low-Token MCP Server (stdio transport)
 *
 * Compatible with Claude Code, Claude Desktop, Cursor, Windsurf, and any MCP client.
 * Run locally via: npx tsx scripts/monomory-mcp.ts
 *
 * Reads JSON-RPC 2.0 lines from stdin and writes compact responses to stdout.
 */
import readline from 'node:readline';
import { handleMcpJsonRpc, type McpJsonRpcRequest } from '../server/mcpService';

const customDataFile = process.env.MONORITY_DATA_FILE?.trim() || undefined;

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  try {
    const req = JSON.parse(trimmed) as McpJsonRpcRequest;
    const { response } = handleMcpJsonRpc(req, { customDataFile });
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  } catch (err) {
    const errorResponse = {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32700,
        message: err instanceof Error ? err.message : 'JSON-RPC parse error',
      },
    };
    process.stdout.write(`${JSON.stringify(errorResponse)}\n`);
  }
});
