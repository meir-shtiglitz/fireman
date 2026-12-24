'use strict';
const BRANDS = Object.freeze(['ravmag', 'fireman']);
const BRAND_FILTERS = Object.freeze([...BRANDS, 'both', 'unassigned']);

function validBrands(value) {
    return Array.isArray(value) && value.length <= BRANDS.length &&
        value.every(brand => BRANDS.includes(brand)) && new Set(value).size === value.length;
}

// Empty/missing marks existing or intentionally unassigned tricks; do not infer brand from audience.
function brandQuery(value) {
    if (value === undefined || value === '') return {};
    if (!BRAND_FILTERS.includes(value)) throw new Error('Invalid brand filter');
    if (value === 'both') return { brands: { $all: [...BRANDS] } };
    if (value === 'unassigned') return { $or: [{ brands: null }, { brands: { $size: 0 } }] };
    return { brands: value };
}

module.exports = { BRANDS, BRAND_FILTERS, validBrands, brandQuery };
