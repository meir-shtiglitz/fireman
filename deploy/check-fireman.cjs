'use strict';

const fs = require('fs');
const https = require('https');
const path = require('path');
const os = require('os');
const assert = require('assert/strict');

const revision = process.argv[2];
const credentials = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.fireman-operations', 'content-access.json'), 'utf8'));
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

function request(route, token) {
    return new Promise((resolve, reject) => {
        const headers = { 'User-Agent': userAgent, 'Cache-Control': 'no-cache' };
        if (token) headers.Authorization = 'Bearer ' + token;
        const req = https.get('https://fireman.msdevteam.com' + route, { headers }, response => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { body += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
            response.on('error', reject);
        });
        req.setTimeout(5000, () => req.destroy(new Error('Timed out')));
        req.on('error', reject);
    });
}

async function main() {
    const [home, dashboard, anonymous, owner, agent, events, quotes, gated, tricks, mcp] = await Promise.all([
        request('/'),
        request('/api/operations/dashboard'),
        request('/api/operations/content/ravmag'),
        request('/api/operations/capabilities', credentials.owner),
        request('/api/operations/content/ravmag', credentials.agent),
        request('/api/events'),
        request('/api/quotes'),
        request('/api/operations/events', credentials.owner),
        request('/api/tricks'),
        request('/mcp'),
    ]);
    assert.equal(home.status, 200);
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.body.includes('ניהול המופעים'));
    if (revision) assert.equal(dashboard.headers['x-fireman-revision'], revision);
    assert.equal(anonymous.status, 401);
    assert.equal(owner.status, 200);
    assert.equal(JSON.parse(owner.body).bookings, false);
    assert.equal(agent.status, 200);
    assert.equal(typeof JSON.parse(agent.body).revision, 'number');
    assert.equal(events.status, 401);
    assert.equal(quotes.status, 401);
    assert.equal(gated.status, 404);
    assert.equal(tricks.status, 401);
    assert.ok([401, 404].includes(mcp.status));
    console.log('Fireman HTTPS checks passed');
}

main().catch(() => {
    console.error('Fireman HTTPS checks did not pass');
    process.exitCode = 1;
});

