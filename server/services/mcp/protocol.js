'use strict';
const { validate } = require('./schema');
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const result = (id, value) => ({ jsonrpc: '2.0', id, result: value });

function createProtocol({ tools, audit }) {
    const registry = new Map(tools.map(tool => [tool.name, tool]));
    if (registry.size !== tools.length) throw new Error('Duplicate MCP tools');
    return async function dispatch(message, identity) {
        if (!message || Array.isArray(message) || typeof message !== 'object' || message.jsonrpc !== '2.0' ||
            typeof message.method !== 'string' ||
            (message.id !== undefined && typeof message.id !== 'string' && !Number.isSafeInteger(message.id))) {
            return rpcError(null, -32600, 'Invalid Request');
        }
        const { id, method, params = {} } = message;
        if (id === undefined) return null; // Notifications must never trigger writes.
        if (!params || Array.isArray(params) || typeof params !== 'object') return rpcError(id, -32602, 'Invalid params');
        if (method === 'initialize') {
            if (typeof params.protocolVersion !== 'string') return rpcError(id, -32602, 'Missing protocolVersion');
            return result(id, { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
                capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'fireman-management', version: '1.0.0' } });
        }
        if (method === 'ping') return result(id, {});
        if (method === 'tools/list') {
            return result(id, { tools: tools.filter(t => identity.scopes.has(t.scope)).map(({run, scope, ...tool}) => tool) });
        }
        if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
        const tool = registry.get(params.name);
        if (!tool) return rpcError(id, -32602, 'Unknown tool');
        if (!identity.scopes.has(tool.scope)) return rpcError(id, -32602, 'Insufficient scope');
        let args;
        try { args = validate(tool.inputSchema, params.arguments === undefined ? {} : params.arguments); }
        catch (e) { return rpcError(id, -32602, e.message); }
        try {
            if (tool.annotations.destructiveHint && args.confirm !== true) throw new Error('Explicit user confirmation is required');
            if (!tool.annotations.readOnlyHint) {
                // Fail closed if audit storage is unavailable; never log raw user/customer data or tokens.
                await audit({ operator: 'mcp:' + identity.subject, command: tool.name,
                    target: args.id || args.trickId || args.eventId || args.brand || undefined });
            }
            const data = await tool.run(args);
            const structured = { data };
            const content = JSON.stringify(structured);
            // Never silently truncate a successful result.
            if (Buffer.byteLength(content) > 512 * 1024) {
                return result(id, { isError: true, content: [{ type: 'text', text: 'Result exceeds size limit; use filters or a smaller page. For writes, verify current state before retrying.' }] });
            }
            return result(id, { structuredContent: structured, content: [{ type: 'text', text: content }] });
        } catch (e) {
            return result(id, { isError: true, content: [{ type: 'text', text: e.publicMessage || (e.message === 'Explicit user confirmation is required' ? e.message : 'Operation failed. Verify current state before retrying.') }] });
        }
    };
}
module.exports = { VERSIONS, createProtocol };
