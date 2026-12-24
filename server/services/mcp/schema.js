'use strict';

// Small strict JSON-schema subset; the very same schema is advertised and enforced.
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (maxLength = 1000, minLength = 0) => ({ type: 'string', minLength, maxLength });
const choice = (...values) => ({ type: 'string', enum: values });
const num = (minimum = 0, maximum = 1e9) => ({ type: 'number', minimum, maximum });
const int = (minimum = 0, maximum = 1e6) => ({ type: 'integer', minimum, maximum });
const arr = (items, maxItems = 100) => ({ type: 'array', items, maxItems });
const bool = { type: 'boolean' };
const id = { type: 'string', pattern: '^[a-fA-F0-9]{24}$' };
const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}(T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,3})?(Z|[+-]\\d{2}:\\d{2}))?$' };
const nullable = schema => ({ anyOf: [schema, { type: 'null' }] });
function validate(s, value, path = 'arguments') {
    const fail = () => { throw new Error('Invalid ' + path); };
    if (s.anyOf) {
        if (!s.anyOf.some(option => { try { validate(option, value, path); return true; } catch { return false; } })) fail();
        return value;
    }
    if (s.type === 'null') { if (value !== null) fail(); }
    else if (s.type === 'object') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
        for (const k of Object.keys(value)) {
            if (!Object.prototype.hasOwnProperty.call(s.properties, k)) fail();
            validate(s.properties[k], value[k], path + '.' + k);
        }
        for (const k of s.required) if (!Object.prototype.hasOwnProperty.call(value, k)) fail();
    } else if (s.type === 'array') {
        if (!Array.isArray(value) || value.length > s.maxItems) fail();
        value.forEach((v, i) => validate(s.items, v, path + '[' + i + ']'));
    } else if (s.type === 'string') {
        if (typeof value !== 'string' || value.length < (s.minLength || 0) ||
            value.length > (s.maxLength ?? 1000) || (s.enum && !s.enum.includes(value)) ||
            (s.pattern && !new RegExp(s.pattern).test(value))) fail();
    } else if (s.type === 'number' || s.type === 'integer') {
        if (!Number.isFinite(value) || (s.type === 'integer' && !Number.isSafeInteger(value)) ||
            value < s.minimum || value > s.maximum) fail();
    } else if (s.type === 'boolean') { if (typeof value !== 'boolean') fail(); }
    else fail();
    return value;
}
module.exports = { obj, str, choice, num, int, arr, bool, id, date, nullable, validate };
