/**
 * Lazy entry point for the MCP runtime.
 * The build bundles this file (and the MCP SDK) into dist/mcp-runtime.js, which the
 * host entry imports only when a probe or an MCP command needs the runtime.
 */
export { createMcpRuntime, type McpRuntimeOptions } from './runtime'
export type { McpRuntime } from './runtime'
