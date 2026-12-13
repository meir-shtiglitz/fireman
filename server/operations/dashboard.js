const byId = id => document.getElementById(id);
const content = byId('content');
const eventForm = byId('event');
const rangeForm = byId('range');
let credential = '';
let usesFiremanSession = false;

function firemanSessionToken() {
    try { return localStorage.getItem('token') ?? ''; }
    catch { return ''; }
}
let revision = 0;
let selected = null;
let draftKey = crypto.randomUUID();
let loadedBrand = null;

async function api(route, options = {}) {
    const headers = new Headers(options.headers);
    const token = usesFiremanSession ? firemanSessionToken() : credential;
    if (token) headers.set('Authorization', 'Bearer ' + token);
    let body = options.body;
    if (body && !(body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(body);
    }
    const response = await fetch('/api/operations/' + route, { ...options, headers, body, redirect: 'error' });
    const result = await response.json();
    if (!response.ok) {
        const messages = {
            AUTH_REQUIRED: usesFiremanSession ? 'נדרשת כניסה לחשבון מנהל בפיירמנטש.' : 'מפתח הניהול שגוי או בוטל.',
            AUTH_UNAVAILABLE: 'לא ניתן לאמת כרגע את ההתחברות לפיירמנטש. נסו שוב.',
            REVISION_CONFLICT: 'הנתונים השתנו. טענו אותם מחדש לפני שינוי.',
            SCHEDULE_CONFLICT: 'נמצאה חפיפה ביומן. בדקו את השעה ואת משך ההופעה.',
            CALENDAR_NOT_READY: 'אישור אירועים עדיין לא הופעל בשרת.',
            NO_DRAFT: 'אין גרסה שמורה לפעולה הזאת.',
        };
        throw new Error(messages[result.error] || result.message || 'הפעולה לא הושלמה (' + result.error + ')');
    }
    return result;
}

function action(handler) {
    return async event => {
        event.preventDefault();
        const button = event.submitter ?? (event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null);
        if (button) button.disabled = true;
        byId('status').textContent = '';
        try { await handler(event); }
        catch (error) { byId('status').textContent = error.message; }
        finally { if (button) button.disabled = false; }
    };
}

const val = (form, name) => form.elements.namedItem(name).value.trim();
const set = (form, name, value) => { form.elements.namedItem(name).value = value ?? ''; };
const brand = () => byId('brand').value;
const brandLabel = value => value === 'ravmag' ? 'רב־מג' : 'פיירמנטש';
const button = (label, handler) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', action(handler));
    return element;
};

const rowFields = {
    gallery: [['url', 'כתובת תמונה', 'url'], ['alt', 'תיאור חלופי', 'text']],
    reviews: [['quote', 'המלצה', 'text'], ['attribution', 'שם לפרסום', 'text'], ['approved', 'יש אישור לפרסום', 'checkbox']],
    videos: [['title', 'כותרת סרטון', 'text'], ['src', 'כתובת MP4', 'url'], ['poster', 'תמונת כרזה', 'url'], ['captions', 'כתובת כתוביות VTT', 'url']],
};

function addRow(kind, data = {}) {
    const row = document.createElement('fieldset');
    for (const [key, title, type] of rowFields[kind]) {
        const label = document.createElement('label');
        label.textContent = title;
        const input = document.createElement('input');
        input.dataset.key = key;
        input.type = type;
        if (type === 'checkbox') input.checked = data[key] === true;
        else input.value = data[key] ?? '';
        label.append(input);
        row.append(label);
    }
    row.append(button('הסרה מהטיוטה', () => row.remove()));
    byId(kind).append(row);
}
function rows(kind) {
    return Array.from(byId(kind).children, row => Object.fromEntries(
        Array.from(row.querySelectorAll('input'), input => [input.dataset.key, input.type === 'checkbox' ? input.checked : input.value.trim()]),
    ));
}

function currentDraft() {
    const heroUrl = val(content, 'heroUrl');
    return {
        headline: val(content, 'headline'), biography: val(content, 'biography'),
        heroImage: heroUrl ? { url: heroUrl, alt: val(content, 'heroAlt') } : null,
        gallery: rows('gallery'), testimonials: rows('reviews'), videos: rows('videos'),
        contact: { email: val(content, 'email'), phone: val(content, 'phone') },
    };
}

function updatePublishedLink(selectedBrand, publishedAt, publishedRevision) {
    const section = byId('published-site');
    section.hidden = selectedBrand !== 'ravmag' || !publishedAt;
    if (!section.hidden) {
        const url = new URL('https://ravmag.msdevteam.com/');
        url.searchParams.set('published', publishedRevision);
        byId('published-site-link').href = url.href;
    }
}

async function loadContent() {
    const requested = brand();
    loadedBrand = null;
    content.inert = true;
    byId('content-preview').hidden = true;
    byId('published-site').hidden = true;
    const result = await api('content/' + requested);
    if (brand() !== requested) return;
    loadedBrand = requested;
    revision = result.revision;
    updatePublishedLink(requested, result.publishedAt || result.published, result.revision);
    const current = result.draft ?? {};
    set(content, 'headline', current.headline);
    set(content, 'biography', current.biography);
    set(content, 'heroUrl', current.heroImage?.url);
    set(content, 'heroAlt', current.heroImage?.alt);
    set(content, 'email', current.contact?.email);
    set(content, 'phone', current.contact?.phone);
    for (const [kind, entries] of Object.entries({ gallery: current.gallery, reviews: current.testimonials, videos: current.videos })) {
        byId(kind).replaceChildren();
        (entries ?? []).forEach(item => addRow(kind, item));
    }
    content.inert = false;
}

function contentTarget() {
    if (loadedBrand !== brand()) throw new Error('יש לטעון את תוכן המותג לפני עריכה.');
    return 'content/' + loadedBrand;
}

async function connectDashboard() {
    const capabilities = await api('capabilities');
    document.querySelectorAll('[data-bookings]').forEach(section => { section.hidden = !capabilities.bookings; });
    await loadContent();
    byId('workspace').hidden = false;
    byId('login-panel').hidden = true;
}

byId('login').addEventListener('submit', action(async event => {
    credential = val(event.currentTarget, 'token');
    set(event.currentTarget, 'token', '');
    try { await connectDashboard(); }
    catch (error) {
        credential = '';
        throw error;
    }
}));

async function openDashboard() {
    if (firemanSessionToken()) {
        usesFiremanSession = true;
        try {
            await connectDashboard();
            return;
        } catch (error) {
            usesFiremanSession = false;
            byId('status').textContent = error.message;
        }
    }
    byId('login-panel').hidden = false;
}

byId('logout').onclick = () => {
    if (usesFiremanSession) {
        localStorage.removeItem('token');
        location.assign('/login');
    } else {
        location.reload();
    }
};
byId('brand').addEventListener('change', action(loadContent));
async function saveCurrentContent(publish) {
    if (!content.reportValidity()) return;
    const target = contentTarget();
    const selectedBrand = loadedBrand;
    const draft = currentDraft();
    if (publish && draft.testimonials.some(review => !review.approved)) {
        throw new Error('יש לסמן אישור לפרסום לכל המלצה לפני הפרסום.');
    }
    content.inert = true;
    byId('brand').disabled = true;
    try {
        const saved = await api(target, { method: 'PUT', body: { revision, draft } });
        revision = saved.revision;
        if (!publish) {
            byId('status').textContent = 'הטיוטה נשמרה. לפרסום באתר לחצו על ״שמירה ופרסום באתר״.';
            return;
        }
        const published = await api(target + '/publish', { method: 'POST', body: { revision } });
        revision = published.revision;
        updatePublishedLink(selectedBrand, published.publishedAt || published.published, revision);
        byId('status').textContent = 'התוכן נשמר ופורסם.';
    } finally {
        content.inert = false;
        byId('brand').disabled = false;
    }
}

content.addEventListener('submit', action(() => saveCurrentContent(false)));
byId('publish').addEventListener('click', action(() => saveCurrentContent(true)));
byId('restore').addEventListener('click', action(async () => {
    const target = contentTarget();
    const selectedBrand = loadedBrand;
    content.inert = true;
    byId('brand').disabled = true;
    try {
        const result = await api(target + '/restore', { method: 'POST', body: { revision } });
        revision = result.revision;
        updatePublishedLink(selectedBrand, result.publishedAt || result.published, revision);
        byId('status').textContent = 'הפרסום הקודם שוחזר.';
    } finally {
        content.inert = false;
        byId('brand').disabled = false;
    }
}));
byId('review-add').onclick = () => addRow('reviews');
byId('video-add').onclick = () => addRow('videos');
byId('gallery-add').onclick = () => addRow('gallery');
byId('upload-button').addEventListener('click', action(async () => {
    const file = byId('upload').files[0];
    if (!file || file.size > 5 * 1024 * 1024) throw new Error('בחרו תמונה במשקל עד 5MB.');
    contentTarget();
    const requested = loadedBrand;
    const form = new FormData();
    form.set('image', file);
    const result = await api('assets/' + requested, { method: 'POST', body: form });
    if (loadedBrand !== requested) return;
    set(content, 'heroUrl', result.url);
    byId('upload').value = '';
    byId('status').textContent = 'התמונה הועלתה. הוסיפו תיאור חלופי ושמרו את הטיוטה.';
}));
byId('preview').addEventListener('click', action(async () => {
    const draft = currentDraft();
    const panel = byId('content-preview');
    const h = document.createElement('h3');
    const p = document.createElement('p');
    h.textContent = draft.headline;
    p.textContent = draft.biography;
    panel.replaceChildren(h, p);
    for (const review of draft.testimonials) {
        const q = document.createElement('blockquote');
        q.textContent = review.quote + ' — ' + review.attribution;
        panel.append(q);
    }
    if (draft.heroImage) {
        const url = new URL(draft.heroImage.url);
        if (url.protocol === 'https:') {
            const img = document.createElement('img');
            img.alt = draft.heroImage.alt;
            if (url.origin === location.origin && /^\/api\/operations\/assets\/(fireman|ravmag)\/[a-f0-9]{64}$/.test(url.pathname)) {
                const response = await fetch(url.pathname.replace('/assets/', '/preview-assets/'), { headers: { Authorization: 'Bearer ' + credential }, redirect: 'error' });
                if (!response.ok) throw new Error('לא ניתן לטעון את התמונה.');
                const local = URL.createObjectURL(await response.blob());
                img.addEventListener('load', () => URL.revokeObjectURL(local), { once: true });
                img.addEventListener('error', () => URL.revokeObjectURL(local), { once: true });
                img.src = local;
            } else img.src = url.href;
            panel.append(img);
        }
    }
    panel.hidden = false;
}));

function selectEvent(event) {
    selected = event;
    draftKey = crypto.randomUUID();
    eventForm.reset();
    byId('event-title').textContent = event ? 'עריכת ' + event.title + ' · ' + brandLabel(event.brand) : 'אירוע חדש';
    if (!event) return;
    for (const key of ['title','date','time','duration','location','notes','quoteId']) set(eventForm, key, event[key]);
    set(eventForm, 'customerName', event.customer?.contactPerson);
    set(eventForm, 'customerPhone', event.customer?.phone);
    set(eventForm, 'customerEmail', event.customer?.email);
}
byId('new-event').onclick = () => selectEvent(null);
eventForm.addEventListener('submit', action(async () => {
    const data = Object.fromEntries(['title','date','time','location','notes'].map(key => [key, val(eventForm, key)]));
    data.brand = selected?.brand ?? brand();
    data.duration = Number(val(eventForm, 'duration')) || null;
    const quoteId = val(eventForm, 'quoteId');
    if (quoteId !== (selected?.quoteId ?? '')) data.quoteId = quoteId || null;
    data.customer = Object.fromEntries(['name','phone','email'].map(key => [key, val(eventForm, 'customer' + key[0].toUpperCase() + key.slice(1))]));
    const saved = selected
        ? await api('events/' + selected.id + '/update', { method: 'POST', body: { revision: selected.revision, event: data } })
        : await api('events', { method: 'POST', headers: { 'Idempotency-Key': draftKey }, body: data });
    selectEvent(saved);
    byId('status').textContent = 'האירוע נשמר.';
    if (rangeForm.checkValidity()) await loadCalendar();
}));

async function loadCalendar() {
    const query = new URLSearchParams(new FormData(rangeForm));
    const [result, summary] = await Promise.all([api('events?' + query), api('summary?' + query)]);
    byId('week-summary').textContent = Object.entries(summary.byBrand)
        .map(([name, counts]) => brandLabel(name) + ': ' + Object.values(counts).reduce((sum, value) => sum + value, 0))
        .concat('פניות חדשות: ' + summary.newInquiries).join(' · ');
    byId('events').replaceChildren(...result.events.map(item => {
        const row = document.createElement('li');
        row.textContent = [item.date, item.time, brandLabel(item.brand), item.title, item.status].filter(Boolean).join(' · ');
        row.append(button('עריכה', () => selectEvent(item)));
        const ops = item.status === 'draft' ? [['confirm', 'אישור'], ['cancel', 'ביטול']]
            : ['confirmed', 'scheduled'].includes(item.status) ? [['complete', 'סימון כהושלם'], ['cancel', 'ביטול']] : [];
        for (const [op, label] of ops) {
            row.append(button(label, async () => {
                if (!window.confirm(label + ' — ' + item.title + '?')) return;
                const updated = await api('events/' + item.id + '/' + op, { method: 'POST', body: { revision: item.revision } });
                if (selected?.id === updated.id) selectEvent(updated);
                await loadCalendar();
            }));
        }
        return row;
    }));
}
rangeForm.addEventListener('submit', action(loadCalendar));
byId('inquiries-refresh').addEventListener('click', action(async () => {
    const { inquiries } = await api('inquiries');
    byId('inquiries').replaceChildren(...inquiries.map(item => {
        const row = document.createElement('li');
        row.textContent = [item.name, item.phone, item.email, item.eventType, item.date, item.location, item.message, item.status].filter(Boolean).join(' · ');
        row.append(button('סימון כטופלה', async () => {
            await api('inquiries/' + item._id + '/status', { method: 'POST', body: { status: 'handled' } });
            row.append(' · טופלה');
        }));
        return row;
    }));
}));

const quoteForm = byId('quote');
let quoteSelection = null;
let quoteKey = crypto.randomUUID();

function selectQuote(item) {
    quoteSelection = item;
    quoteKey = crypto.randomUUID();
    quoteForm.reset();
    if (!item) return;
    set(quoteForm, 'activity', item.service?.activityType);
    set(quoteForm, 'date', item.service?.date?.slice(0, 10));
    for (const key of ['duration', 'notes']) set(quoteForm, key, item.service?.[key]);
    for (const key of ['recipient', 'contactPerson', 'phone', 'email']) set(quoteForm, key, item.customer?.[key]);
    set(quoteForm, 'price', item.price);
}

async function listQuotes() {
    const { quotes } = await api('quotes');
    byId('quotes').replaceChildren(...quotes.map(item => {
        const row = document.createElement('li');
        row.textContent = [item.quoteNumber, brandLabel(item.brand), item.service?.activityType, item.customer?.recipient, item.price].join(' · ');
        row.append(button('עריכה', () => selectQuote(item)));
        row.append(button('פתיחת אירוע להצעה', () => {
            if (item.brand !== brand()) throw new Error('בחרו תחילה את מותג ההצעה.');
            selectEvent(null);
            set(eventForm, 'title', item.service?.activityType);
            set(eventForm, 'date', item.service?.date?.slice(0, 10));
            set(eventForm, 'customerName', item.customer?.contactPerson);
            set(eventForm, 'customerPhone', item.customer?.phone);
            set(eventForm, 'customerEmail', item.customer?.email);
            set(eventForm, 'quoteId', item.id);
            eventForm.elements.namedItem('title').focus();
        }));
        row.append(button('ארכוב', async () => {
            if (!window.confirm('לארכב את הצעה ' + item.quoteNumber + '?')) return;
            await api('quotes/' + item.id + '/archive', { method: 'POST', body: { revision: item.revision } });
            if (quoteSelection?.id === item.id) selectQuote(null);
            await listQuotes();
        }));
        return row;
    }));
}
byId('quotes-refresh').addEventListener('click', action(listQuotes));
byId('new-quote').onclick = () => selectQuote(null);
quoteForm.addEventListener('submit', action(async () => {
    const quote = {
        brand: quoteSelection?.brand ?? brand(),
        customer: Object.fromEntries(['recipient', 'contactPerson', 'phone', 'email'].map(key => [key, val(quoteForm, key)])),
        service: {
            activityType: val(quoteForm, 'activity'), date: val(quoteForm, 'date'),
            duration: val(quoteForm, 'duration'), notes: val(quoteForm, 'notes'),
        },
        price: val(quoteForm, 'price') === '' ? null : Number(val(quoteForm, 'price')),
        customFields: quoteSelection?.customFields ?? [],
    };
    const saved = quoteSelection
        ? await api('quotes/' + quoteSelection.id, { method: 'PUT', body: { revision: quoteSelection.revision, quote } })
        : await api('quotes', { method: 'POST', headers: { 'Idempotency-Key': quoteKey }, body: quote });
    selectQuote(saved);
    byId('status').textContent = 'ההצעה נשמרה.';
    await listQuotes();
}));

openDashboard();
