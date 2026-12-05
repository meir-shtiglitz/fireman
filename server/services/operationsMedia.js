const { createHash } = require('node:crypto');
const { BRANDS, ContentError } = require('./brandContent');

function imageMime(bytes) {
    if (bytes.length < 16) return null;
    if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
        bytes.subarray(-2).equals(Buffer.from([255, 217]))) return 'image/jpeg';
    if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        bytes.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
    if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' &&
        bytes.readUInt32LE(4) + 8 === bytes.length) return 'image/webp';
    return null;
}

function createMediaStore({ Media, contentService, origin }) {
    function url(brand, id) {
        return new URL('/api/operations/assets/' + brand + '/' + id, origin).href;
    }

    async function upload(brand, file) {
        if (!BRANDS.includes(brand) || !file?.buffer) throw new ContentError('INVALID_CONTENT', 'Brand and image required');
        const mime = imageMime(file.buffer);
        if (!mime || mime !== file.mimetype) throw new ContentError('INVALID_CONTENT', 'Use a JPEG, PNG or WebP image');
        const id = createHash('sha256').update(brand).update(file.buffer).digest('hex');
        try {
            await Media.updateOne({ _id: id }, { $setOnInsert: { brand, mime, bytes: file.buffer } }, {
                upsert: true, timestamps: false,
            });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
        return { id, brand, url: url(brand, id) };
    }

    async function getPublic(brand, id) {
        if (!BRANDS.includes(brand) || !/^[a-f0-9]{64}$/.test(id)) return null;
        const content = await contentService.readPublished(brand);
        const referenced = [content?.heroImage, ...content?.gallery ?? []].some(image => image?.url === url(brand, id));
        return referenced ? getPreview(brand, id) : null;
    }

    function getPreview(brand, id) {
        if (!BRANDS.includes(brand) || !/^[a-f0-9]{64}$/.test(id)) return null;
        return Media.findOne({ _id: id, brand });
    }

    return { upload, getPublic, getPreview };
}

module.exports = { createMediaStore, imageMime };
