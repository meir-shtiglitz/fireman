const { createHash, timingSafeEqual } = require('node:crypto');

function match(candidate, expected) {
    if (!expected || expected.length < 32 || !candidate || candidate.length > 512) return false;
    const digest = value => createHash('sha256').update(value).digest();
    return timingSafeEqual(digest(candidate), digest(expected));
}

function ownerAuth(tokens) {
    if (tokens.owner && tokens.owner === tokens.agent) throw new Error('Owner and agent tokens must be distinct');
    const windows = new Map();
    return (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const now = Date.now();
        if (windows.size >= 2048) {
            for (const [key, item] of windows) if (item.until <= now) windows.delete(key);
        }
        const key = req.ip ?? 'local';
        const previous = windows.get(key);
        if (!previous && windows.size >= 2048) return res.sendStatus(429);
        const window = previous?.until > now ? previous : { until: now + 60_000, count: 0 };
        windows.set(key, window);
        if (++window.count > 150) return res.sendStatus(429);
        const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (match(token, tokens.owner)) req.operator = 'owner';
        else if (match(token, tokens.agent)) req.operator = 'agent';
        else return res.status(401).json({ error: 'AUTH_REQUIRED' });
        next();
    };
}

module.exports = { ownerAuth, match };
