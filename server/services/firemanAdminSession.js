const jwt = require('jsonwebtoken');

function createFiremanAdminVerifier({ User, secret }) {
    return async token => {
        if (!secret || token.length > 512) return false;
        let id;
        try {
            // Fireman's login signs the user ObjectId as a string using HS256.
            id = jwt.verify(token, secret, { algorithms: ['HS256'] });
        } catch {
            return false;
        }
        if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return false;

        // Check the current role for every request, including content writes.
        const user = await User.findById(id).select('role').lean().exec();
        return typeof user?.role === 'number' && user.role > 3;
    };
}

module.exports = { createFiremanAdminVerifier };
