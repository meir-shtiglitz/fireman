const mongoose = require('mongoose');
const { Schema } = mongoose;
const CalendarLock = mongoose.model('OperationsLock', new Schema({
    _id: String, version: { type: Number, required: true },
}, { collection: 'operations_locks' }));
const Audit = mongoose.model('OperationsAudit', new Schema({
    operator: { type: String, required: true },
    command: { type: String, required: true },
    target: String,
}, { timestamps: true, collection: 'operations_audit' }));
const PendingMedia = mongoose.model('OperationsMedia', new Schema({
    _id: String, brand: String, mime: String, bytes: Buffer,
}, { timestamps: true, collection: 'operations_media' }));
const Inquiry = mongoose.model('OperationsInquiry', new Schema({
    _id: String, brand: String, name: String, phone: String, email: String, eventType: String,
    date: String, location: String, guests: String, message: String,
    status: { type: String, enum: ['new', 'handled', 'archived'], default: 'new' },
    fingerprint: String,
}, { timestamps: true, collection: 'operations_inquiries' }));
module.exports = { CalendarLock, Audit, PendingMedia, Inquiry };
