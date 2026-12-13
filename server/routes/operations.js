const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { ContentError } = require('../services/brandContent');
const { ownerAuth, match } = require('../services/ownerAuth');

const codes = {
    INVALID_CONTENT: 400, NOT_FOUND: 404, NO_DRAFT: 409, REVISION_CONFLICT: 409,
    SCHEDULE_CONFLICT: 409, CALENDAR_NOT_READY: 503,
};

function createOperationsRouter({ content, calendar, media, inquiries, quotes, audit, tokens, verifyAdminSession, contentOnly = false }) {
    const router = express.Router();
    const json = express.json({ limit: '64kb' });
    const raw = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' });
    const multipart = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
    }).single('image');
    function parseImage(req, res, next) {
        if (req.is('multipart/form-data')) return multipart(req, res, next);
        return raw(req, res, next);
    }
    const run = operation => (req, res, next) => Promise.resolve().then(() => operation(req, res)).catch(next);
    const record = (req, command, target) => audit({
        operator: req.operator, command,
        target: typeof target === 'string' && /^[\w-]{1,100}$/.test(target) ? target : undefined,
    });

    router.get('/assets/:brand/:id', run(async (req, res) => {
        const item = await media.getPublic(req.params.brand, req.params.id);
        if (!item) return res.sendStatus(404);
        res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        return res.type(item.mime).send(item.bytes);
    }));
    router.get('/dashboard', (_req, res) => {
        res.set({
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex',
            'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        }).sendFile(path.join(__dirname, '../operations/dashboard.html'));
    });
    router.get('/dashboard.js', (_req, res) => res.sendFile(path.join(__dirname, '../operations/dashboard.js')));
    router.get('/dashboard.css', (_req, res) => res.sendFile(path.join(__dirname, '../operations/dashboard.css')));

    if (!contentOnly) router.post('/inquiries/ravmag', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        if (!match(req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1], tokens.intake)) {
            return res.status(401).json({ error: 'AUTH_REQUIRED' });
        }
        next();
    }, json, run(async (req, res) => {
        const id = await inquiries.create(req.body, req.get('idempotency-key'));
        res.status(201).json({ id });
    }));

    router.use(ownerAuth(tokens, verifyAdminSession));
    router.get('/capabilities', (_req, res) => res.json({ content: true, bookings: !contentOnly }));
    if (contentOnly) router.use(['/events', '/quotes', '/inquiries', '/summary'], (_req, res) => {
        res.status(404).json({ error: 'FEATURE_DISABLED' });
    });
    router.get('/preview-assets/:brand/:id', run(async (req, res) => {
        const item = await media.getPreview(req.params.brand, req.params.id);
        if (!item) return res.sendStatus(404);
        return res.set('X-Content-Type-Options', 'nosniff').type(item.mime).send(item.bytes);
    }));
    router.get('/content/:brand', run(async (req, res) => res.json(await content.readAdmin(req.params.brand))));
    router.put('/content/:brand', json, run(async (req, res) => {
        await record(req, 'save_content_draft', req.params.brand);
        res.json(await content.saveDraft(req.params.brand, req.body.revision, req.body.draft));
    }));
    router.post('/content/:brand/publish', json, run(async (req, res) => {
        await record(req, 'publish_content', req.params.brand);
        res.json(await content.publish(req.params.brand, req.body.revision));
    }));
    router.post('/content/:brand/restore', json, run(async (req, res) => {
        await record(req, 'restore_content', req.params.brand);
        res.json(await content.restore(req.params.brand, req.body.revision));
    }));
    router.post('/assets/:brand', parseImage, run(async (req, res) => {
        await record(req, 'upload_image', req.params.brand);
        const image = req.file ?? {
            mimetype: req.get('content-type')?.split(';')[0].trim().toLowerCase(),
            buffer: Buffer.isBuffer(req.body) ? req.body : null,
        };
        res.status(201).json(await media.upload(req.params.brand, image));
    }));
    router.get('/events', run(async (req, res) => {
        const { start, end, brand } = req.query;
        const events = await calendar.list(start, end, brand);
        if (events.length > 1000) return res.status(400).json({ error: 'RANGE_TOO_BROAD' });
        res.json({ events });
    }));
    router.post('/events', json, run(async (req, res) => {
        await record(req, 'create_event_draft', req.body.brand);
        res.status(201).json(await calendar.createDraft(req.body, req.get('idempotency-key'), req.operator));
    }));
    router.post('/events/:id/:action', json, run(async (req, res) => {
        await record(req, 'change_event', req.params.id);
        res.json(await calendar.change(req.params.id, req.body.revision, req.params.action, req.body.event));
    }));
    router.get('/inquiries', run(async (_req, res) => res.json({ inquiries: await inquiries.list() })));
    router.get('/quotes', run(async (_req, res) => res.json({ quotes: await quotes.list() })));
    router.post('/quotes', json, run(async (req, res) => {
        await record(req, 'create_quote', req.body.brand);
        res.status(201).json(await quotes.create(req.body, req.get('idempotency-key'), req.operator));
    }));
    router.put('/quotes/:id', json, run(async (req, res) => {
        await record(req, 'update_quote', req.params.id);
        res.json(await quotes.update(req.params.id, req.body.revision, req.body.quote));
    }));
    router.post('/quotes/:id/archive', json, run(async (req, res) => {
        await record(req, 'archive_quote', req.params.id);
        res.json(await quotes.update(req.params.id, req.body.revision, null, true));
    }));
    router.post('/inquiries/:id/status', json, run(async (req, res) => {
        await record(req, 'change_inquiry_status', req.params.id);
        res.json(await inquiries.changeStatus(req.params.id, req.body.status));
    }));
    router.get('/summary', run(async (req, res) => {
        const { start, end } = req.query;
        const [events, newInquiries] = await Promise.all([calendar.list(start, end), inquiries.countNew()]);
        if (events.length > 1000) return res.status(400).json({ error: 'RANGE_TOO_BROAD' });
        const byBrand = { fireman: {}, ravmag: {} };
        for (const event of events) {
            const counts = byBrand[event.brand];
            counts[event.status] = (counts[event.status] ?? 0) + 1;
        }
        res.json({ start, end, timeZone: 'Asia/Jerusalem', byBrand, newInquiries });
    }));
    router.use((_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
    router.use((error, _req, res, _next) => {
        if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
            return res.status(400).json({ error: 'INVALID_REQUEST' });
        }
        if (error instanceof ContentError) return res.status(codes[error.code] ?? 400).json({ error: error.code, message: error.message });
        if (error.status === 413) return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
        if (error.status === 400) return res.status(400).json({ error: 'INVALID_REQUEST' });
        res.status(503).json({ error: 'OPERATIONS_UNAVAILABLE' });
    });
    return router;
}

module.exports = createOperationsRouter;
