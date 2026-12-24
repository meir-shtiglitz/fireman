'use strict';
const https = require('node:https');
const { URL } = require('node:url');
const SCOPES = ['fireman.read', 'fireman.write', 'fireman.publish'];

function secureUrl(value, name) {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.search) throw new Error('Invalid ' + name);
    return u;
}
function config(env) {
    if (env.FIREMAN_MCP_ENABLED !== 'true') return null;
    const resource = secureUrl(env.FIREMAN_MCP_RESOURCE, 'resource');
    if (resource.pathname !== '/mcp') throw new Error('MCP resource must be /mcp');
    const issuer = secureUrl(env.FIREMAN_MCP_ISSUER, 'issuer');
    const introspection = secureUrl(env.FIREMAN_MCP_INTROSPECTION_URL, 'introspection URL');
    const clientId = env.FIREMAN_MCP_CLIENT_ID;
    const secret = env.FIREMAN_MCP_CLIENT_SECRET;
    const subjects = new Set((env.FIREMAN_MCP_ALLOWED_SUBJECTS || '').split(',').map(s => s.trim()).filter(Boolean));
    if (!clientId || !secret || !subjects.size) throw new Error('Missing MCP OAuth settings');
    const origins = new Set([resource.origin, ...(env.FIREMAN_MCP_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)]);
    return { resource: resource.href, issuer: env.FIREMAN_MCP_ISSUER, introspection, clientId, secret, subjects, origins,
        metadata: resource.origin + '/.well-known/oauth-protected-resource/mcp' };
}
function introspect(token, cfg) {
    const form = new URLSearchParams({ token, token_type_hint: 'access_token' }).toString();
    const basic = Buffer.from(encodeURIComponent(cfg.clientId) + ':' + encodeURIComponent(cfg.secret)).toString('base64');
    return new Promise((resolve, reject) => {
        const req = https.request(cfg.introspection, {
            method: 'POST', headers: { Authorization: 'Basic ' + basic,
                'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(form),
                Accept: 'application/json' },
        }, res => {
            if (res.statusCode !== 200) { res.resume(); reject(new Error('OAuth unavailable')); return; }
            let size = 0; const chunks = [];
            res.on('data', chunk => {
                size += chunk.length;
                if (size > 32768) { req.destroy(new Error('OAuth response too large')); return; }
                chunks.push(chunk);
            });
            res.on('error', reject);
            res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); } });
        });
        req.setTimeout(5000, () => req.destroy(new Error('OAuth timeout')));
        req.on('error', reject);
        req.end(form);
    });
}
function verifiedIdentity(data, cfg, now = Date.now() / 1000) {
    // Require an access token bound to this exact resource and an explicitly allowed identity.
    if (!data || data.active !== true || data.iss !== cfg.issuer ||
        !(Array.isArray(data.aud) ? data.aud : [data.aud]).includes(cfg.resource) ||
        !Number.isFinite(data.exp) || data.exp <= now ||
        (data.nbf !== undefined && (!Number.isFinite(data.nbf) || data.nbf > now)) ||
        typeof data.sub !== 'string' || !cfg.subjects.has(data.sub) ||
        (data.token_type && String(data.token_type).toLowerCase() !== 'bearer')) return null;
    const scopes = new Set(typeof data.scope === 'string' ? data.scope.split(/\s+/) : []);
    if (!scopes.has('fireman.read')) return null;
    return { subject: data.sub, scopes };
}
function createAuthenticator(cfg, inspect = introspect) {
    return async header => {
        const token = header?.match(/^Bearer ([^\s,]{1,8192})$/i)?.[1];
        if (!token) return null;
        return verifiedIdentity(await inspect(token, cfg), cfg);
    };
}
module.exports = { config, introspect, verifiedIdentity, createAuthenticator, SCOPES };
