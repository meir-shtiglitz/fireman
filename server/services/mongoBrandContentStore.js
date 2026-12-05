const BrandContent = require('../models/brandContent');

function read(brand) {
    return BrandContent.findById(brand).lean().exec();
}

async function compareAndSet(brand, revision, changes) {
    const filter = { _id: brand, revision };
    const update = { $set: changes, $inc: { revision: 1 } };
    if (revision === 0) {
        // Initialize once. Concurrent first writes still compete on revision 0.
        try {
            await BrandContent.updateOne({ _id: brand }, { $setOnInsert: { revision: 0 } }, {
                upsert: true,
                timestamps: false,
                setDefaultsOnInsert: false,
            }).exec();
        } catch (error) {
            if (error?.code !== 11000) throw error;
        }
    }
    return BrandContent.findOneAndUpdate(filter, update, { new: true }).lean().exec();
}

module.exports = { read, compareAndSet };
