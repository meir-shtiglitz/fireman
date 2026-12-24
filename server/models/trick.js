const mongoose = require('mongoose');
const { BRANDS, validBrands } = require('../services/trickBrands');

// The legacy props array is the canonical list of component names.
const equipmentSchema = new mongoose.Schema({
    name: { type: String, required: true },
    quantityNeeded: { type: Number, min: 0, default: 1 },
    quantityOwned: { type: Number, min: 0, default: 0 },
    inventoryKnown: { type: Boolean, default: false },
    preparation: { type: String, enum: ['unknown', 'needed', 'in_progress', 'ready', 'not_required'], default: 'unknown' },
    notes: String
}, { _id: false });

const trickSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String
    },
    props: [{
        type: String
    }],
    equipment: [equipmentSchema],
    brands: {
        type: [{ type: String, enum: BRANDS }],
        default: [],
        validate: { validator: validBrands, message: 'Choose Fireman, Ravmag, both, or neither' }
    },
    durationMinutes: {
        type: Number
    },
    level: {
        type: String,
        enum: ['adults', 'kids', 'kindergarten', 'mixed']
    },
    status: {
        type: String,
        enum: ['ready', 'planning', 'building', 'idea']
    },
    notes: {
        type: String
    },
    isActive: {
        type: Boolean,
        default: true
    },
    tags: [{
        type: String
    }],
    energyLevel: {
        type: Number,
        min: 1,
        max: 5
    }
}, {
    timestamps: true,
    optimisticConcurrency: true
});

// Legacy UI edits to props must not leave orphaned equipment metadata.
trickSchema.pre('validate', function(next) {
    const names = new Set(this.props || []);
    this.equipment = (this.equipment || []).filter(item => names.has(item.name));
    next();
});

module.exports = mongoose.model('trick', trickSchema);


