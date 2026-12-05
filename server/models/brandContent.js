const mongoose = require('mongoose');
const { BRANDS } = require('../services/brandContent');

const brandContentSchema = new mongoose.Schema({
    // The brand is the document key, so MongoDB enforces one record per brand.
    _id: { type: String, enum: BRANDS, required: true },
    revision: { type: Number, default: 0, required: true },
    draft: { type: mongoose.Schema.Types.Mixed, default: null },
    published: { type: mongoose.Schema.Types.Mixed, default: null },
    previousPublished: { type: mongoose.Schema.Types.Mixed, default: null },
    publishedAt: Date,
}, { timestamps: true, collection: 'brand_content' });

module.exports = mongoose.model('BrandContent', brandContentSchema);
