'use strict';
const express = require('express');
const { createAuthenticator, SCOPES } = require('../services/mcp/auth');
const { createProtocol, VERSIONS } = require('../services/mcp/protocol');

function mountMcp(app, cfg, dependencies) {
    if (!cfg) {
        app.all('/mcp', (_req, res) => res.sendStatus(404));
        return;
    }
    const authenticate = dependencies.authenticate || createAuthenticator(cfg);
    const dispatch = createProtocol(dependencies);
    const metadata = (_req, res) => res.json({
        resource: cfg.resource, authorization_servers: [cfg.issuer],
        scopes_supported: SCOPES, bearer_methods_supported: ['header'],
    });
    app.get('/.well-known/oauth-protected-resource/mcp', metadata);
    app.get('/.well-known/oauth-protected-resource', metadata);
    const rate = new Map();
    app.all('/mcp', async (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const origin = req.get('origin');
        if (origin && !cfg.origins.has(origin)) return res.sendStatus(403);
        const now = Date.now();
        if (rate.size >= 4096) for (const [k, v] of rate) if (v.until <= now) rate.delete(k);
        const key = req.ip || 'unknown';
        if (!rate.has(key) && rate.size >= 4096) return res.sendStatus(429);
        let bucket = rate.get(key);
        if (!bucket || bucket.until <= now) { bucket = { until: now + 60000, count: 0 }; rate.set(key, bucket); }
        if (++bucket.count > 180) return res.sendStatus(429);
        try {
            req.mcpIdentity = await authenticate(req.get('authorization'));
            if (!req.mcpIdentity) {
                res.set('WWW-Authenticate', 'Bearer resource_metadata="' + cfg.metadata + '", scope="fireman.read fireman.write fireman.publish"');
                return res.sendStatus(401);
            }
        } catch { return res.sendStatus(503); }
        if (req.method !== 'POST') { res.set('Allow', 'POST'); return res.sendStatus(405); }
        const version = req.get('mcp-protocol-version');
        if (version && !VERSIONS.includes(version)) return res.status(400).json({ error: 'Unsupported MCP protocol version' });
        if (!req.is('application/json')) return res.sendStatus(415);
        const accept = req.get('accept') || '';
        if (!accept.includes('application/json') || !accept.includes('text/event-stream')) return res.sendStatus(406);
        next();
    });
    app.post('/mcp', express.json({ limit: '128kb', strict: true }), async (req, res) => {
        try {
            const reply = await dispatch(req.body, req.mcpIdentity);
            if (reply === null) return res.sendStatus(202);
            return res.json(reply);
        } catch { return res.sendStatus(500); }
    }, (err, _req, res, _next) => {
        if (err.type === 'entity.too.large') return res.sendStatus(413);
        return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    });
}
module.exports = { mountMcp };
