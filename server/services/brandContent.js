const BRANDS = Object.freeze(['fireman', 'ravmag']);

class ContentError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

function invalid(message) {
    throw new ContentError('INVALID_CONTENT', message);
}

function checkBrand(brand) {
    if (!BRANDS.includes(brand)) invalid('Unknown brand');
}

function text(value, name, max) {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
        invalid(name + ' must be non-empty text of at most ' + max + ' characters');
    }
    return value.trim();
}

function list(value, name, max, parseItem) {
    if (!Array.isArray(value) || value.length > max) invalid(name + ' must contain at most ' + max + ' items');
    return value.map(parseItem);
}

function assetUrl(value) {
    let url;
    try {
        url = new URL(text(value, 'Image URL', 2000));
    } catch {
        invalid('Image URL must be an absolute HTTPS URL');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port) {
        invalid('Use a public HTTPS image URL without credentials, query parameters or fragments');
    }
    return url.href;
}

function image(value) {
    return {
        url: assetUrl(value?.url),
        alt: text(value?.alt, 'Image alt text', 240),
    };
}

function testimonial(value) {
    return {
        quote: text(value?.quote, 'Testimonial', 1200),
        attribution: text(value?.attribution, 'Attribution', 160),
        approved: value?.approved === true,
    };
}

function normalizeDraft(value) {
    return {
        headline: text(value?.headline, 'Headline', 140),
        biography: text(value?.biography, 'Biography', 6000),
        heroImage: value?.heroImage == null ? null : image(value.heroImage),
        gallery: list(value?.gallery ?? [], 'Gallery', 24, image),
        testimonials: list(value?.testimonials ?? [], 'Testimonials', 20, testimonial),
        videos: list(value?.videos ?? [], 'Videos', 8, clip => ({
            title: text(clip?.title, 'Video title', 140),
            src: assetUrl(clip?.src),
            poster: clip?.poster ? assetUrl(clip.poster) : null,
            captions: clip?.captions ? assetUrl(clip.captions) : null,
        })),
        contact: {
            email: value?.contact?.email ? text(value.contact.email, 'Email', 160) : '',
            phone: value?.contact?.phone ? text(value.contact.phone, 'Phone', 30) : '',
        },
    };
}

function publishedContent(draft) {
    const normalized = normalizeDraft(draft);
    if (normalized.testimonials.some(review => !review.approved)) {
        invalid('Every testimonial needs publication approval');
    }
    return {
        headline: normalized.headline,
        biography: normalized.biography,
        heroImage: normalized.heroImage,
        gallery: normalized.gallery,
        videos: normalized.videos,
        contact: normalized.contact,
        testimonials: normalized.testimonials.map(({ quote, attribution }) => ({ quote, attribution })),
    };
}

function checkRevision(revision) {
    if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER) {
        invalid('A valid expected revision is required');
    }
}

function createBrandContentService(store) {
    async function saveDraft(brand, expectedRevision, input) {
        checkBrand(brand);
        checkRevision(expectedRevision);
        const draft = normalizeDraft(input);
        const result = await store.compareAndSet(brand, expectedRevision, { draft });
        if (!result) throw new ContentError('REVISION_CONFLICT', 'Reload content before saving');
        return result;
    }

    async function publish(brand, expectedRevision) {
        checkBrand(brand);
        checkRevision(expectedRevision);
        const current = await store.read(brand);
        if (!current?.draft) throw new ContentError('NO_DRAFT', 'Save a draft before publishing');
        if (current.revision !== expectedRevision) throw new ContentError('REVISION_CONFLICT', 'Reload content before publishing');
        const snapshot = publishedContent(current.draft);
        const result = await store.compareAndSet(brand, expectedRevision, {
            published: snapshot, previousPublished: current.published ?? null, publishedAt: new Date(),
        });
        if (!result) throw new ContentError('REVISION_CONFLICT', 'Reload content before publishing');
        return result;
    }

    async function readAdmin(brand) {
        checkBrand(brand);
        return await store.read(brand) ?? { brand, revision: 0, draft: null, published: null };
    }

    async function readPublished(brand) {
        checkBrand(brand);
        const current = await store.read(brand);
        return current?.published ?? null;
    }

    async function restore(brand, expectedRevision) {
        checkBrand(brand);
        checkRevision(expectedRevision);
        const current = await store.read(brand);
        if (!current?.previousPublished) throw new ContentError('NO_DRAFT', 'No previous publication');
        if (current.revision !== expectedRevision) throw new ContentError('REVISION_CONFLICT', 'Reload content before restoring');
        const result = await store.compareAndSet(brand, expectedRevision, {
            published: current.previousPublished, previousPublished: current.published, publishedAt: new Date(),
        });
        if (!result) throw new ContentError('REVISION_CONFLICT', 'Reload content before restoring');
        return result;
    }

    return { saveDraft, publish, restore, readAdmin, readPublished };
}

module.exports = { BRANDS, ContentError, createBrandContentService };
