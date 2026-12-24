export const TRICK_BRANDS = [
    { id: 'ravmag', label: 'רב־מג' },
    { id: 'fireman', label: 'פיירמנטש' },
];

export const BRAND_FILTERS = [
    { id: '', label: 'כל המותגים' },
    ...TRICK_BRANDS,
    { id: 'both', label: 'שני המותגים' },
    { id: 'unassigned', label: 'ללא שיוך' },
];

export function matchesBrand(trick, filter) {
    const brands = trick.brands || [];
    if (filter === 'both') return TRICK_BRANDS.every(brand => brands.includes(brand.id));
    if (filter === 'unassigned') return brands.length === 0;
    return !filter || brands.includes(filter);
}

export function brandDefaults(filter) {
    if (filter === 'both') return TRICK_BRANDS.map(brand => brand.id);
    return TRICK_BRANDS.some(brand => brand.id === filter) ? [filter] : [];
}
