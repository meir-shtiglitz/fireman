const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

module.exports = function mountContentRollout(app) {
    const credentialPath = path.join(os.homedir(), '.fireman-operations', 'content-access.json');
    const stat = fs.lstatSync(credentialPath, { throwIfNoEntry: false });
    if (!stat) return;
    if (!stat.isFile() || (stat.mode & 0o077) !== 0) throw new Error('Content credentials must be an owner-only file');
    const tokens = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
    if (!['owner', 'agent'].every(key => typeof tokens[key] === 'string' && /^[a-f0-9]{64}$/.test(tokens[key])) ||
        tokens.owner === tokens.agent) throw new Error('Invalid content credentials');
    const createRouter = require('../routes/operations');
    const { createFiremanAdminVerifier } = require('../services/firemanAdminSession');
    const createPublic = require('../routes/brandContent');
    const { createBrandContentService } = require('../services/brandContent');
    const { createMediaStore } = require('../services/operationsMedia');
    const { Audit, PendingMedia } = require('../models/operations');
    const content = createBrandContentService(require('../services/mongoBrandContentStore'));
    app.use('/api/operations', createRouter({
        content,
        media: createMediaStore({ Media: PendingMedia, contentService: content, origin: 'https://fireman.msdevteam.com' }),
        audit: data => Audit.create(data),
        tokens: { owner: tokens.owner, agent: tokens.agent },
        verifyAdminSession: createFiremanAdminVerifier({
            User: require('../models/user'),
            secret: process.env.TOKEN_SECRET,
        }),
        contentOnly: true,
    }));
    app.use('/api/site-content', createPublic(content));
};
