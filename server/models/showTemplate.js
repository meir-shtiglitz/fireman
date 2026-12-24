'use strict';
const mongoose = require('mongoose');
const showTemplateSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 140 },
    brand: { type: String, enum: ['fireman', 'ravmag'], required: true },
    notes: { type: String, maxlength: 10000 },
    isActive: { type: Boolean, default: true },
    tricks: [{
        trickId: { type: mongoose.Schema.Types.ObjectId, ref: 'trick', required: true },
        notes: { type: String, maxlength: 2000 },
    }],
}, { timestamps: true, optimisticConcurrency: true });
module.exports = mongoose.model('showTemplate', showTemplateSchema);
