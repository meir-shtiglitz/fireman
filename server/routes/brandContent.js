const express = require('express');
const { BRANDS } = require('../services/brandContent');

function createBrandContentRouter(contentService) {
    const router = express.Router();

    router.get('/:brand', async (request, response) => {
        response.set('Cache-Control', 'no-store');
        const { brand } = request.params;
        if (!BRANDS.includes(brand)) return response.status(404).json({ error: 'NOT_FOUND' });
        try {
            const content = await contentService.readPublished(brand);
            if (!content) return response.status(404).json({ error: 'NOT_FOUND' });
            return response.json({ version: 1, brand, content });
        } catch {
            return response.status(503).json({ error: 'CONTENT_UNAVAILABLE' });
        }
    });

    // Keep unmatched paths out of the legacy React catch-all.
    router.use((_request, response) => response.status(404).json({ error: 'NOT_FOUND' }));
    return router;
}

module.exports = createBrandContentRouter;
