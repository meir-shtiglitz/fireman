'use strict';
const { obj, str, choice, num, int, arr, bool, id, date, nullable } = require('./schema');
const { publicError } = require('./production');

const level = choice('adults', 'kids', 'kindergarten', 'mixed');
const trickStatus = choice('idea', 'planning', 'building', 'ready');
const brand = choice('fireman', 'ravmag');
const { BRAND_FILTERS } = require('../trickBrands');
const brandFilter = choice(...BRAND_FILTERS);
const title = str(140, 1);
const notes = str(10000);
const page = { offset: int(0, 100000), limit: int(1, 100) };
const trickFields = {
    title, description: notes, durationMinutes: num(0, 600), level, status: trickStatus,
    notes, isActive: bool, tags: arr(str(80, 1), 50), energyLevel: int(1, 5),
    brands: arr(brand, 2),
};
const equipmentFields = {
    name: str(200, 1), quantityNeeded: int(0, 10000), quantityOwned: nullable(int(0, 10000)),
    preparation: choice('unknown', 'needed', 'in_progress', 'ready', 'not_required'), notes,
};
const lineup = arr(obj({ trickId: id, notes: str(2000) }, ['trickId']), 100);
const showFields = { title, brand, notes, isActive: bool, tricks: lineup };
const status = choice('scheduled', 'confirmed', 'completed', 'cancelled');
const paymentStatus = choice('unpaid', 'partial', 'paid');
const customer = obj({ recipient: str(200), contactPerson: str(200), phone: str(60), email: str(200) });
const eventFields = {
    quoteId: id, customer, activityType: str(200), eventDate: date,
    eventTime: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
    duration: num(0, 600), childrenCount: int(0, 100000), childrenAges: str(200),
    address: str(500), price: num(), notes, status, paymentStatus,
    receiptIssued: bool, amountPaid: num(), reminder: obj({ enabled: bool, sendBeforeHours: int(0, 720) }),
};
const quoteFields = {
    customer, service: obj({ activityType: str(200), date, duration: str(100), notes }),
    price: num(), customFields: arr(obj({ section: str(100), label: str(150), value: str(2000) }), 100),
};
const image = obj({url: str(2000,1), alt: str(240,1)}, ['url','alt']);
const draft = obj({
    headline: str(140,1), biography: str(6000,1), heroImage: nullable(image),
    gallery: arr(image,24),
    testimonials: arr(obj({ quote: str(1200,1), attribution: str(160,1), approved: bool }, ['quote','attribution','approved']),20),
    videos: arr(obj({ title: str(140,1), src: str(2000,1), poster: nullable(str(2000)), captions: nullable(str(2000)) }, ['title','src']),8),
    contact: obj({ email: str(160), phone: str(30) }),
}, ['headline','biography','heroImage','gallery','testimonials','videos','contact']);

// Invoke the existing REST controllers rather than duplicate their business logic.
// All arguments are schema-validated and never pass arbitrary user-supplied paths or query operators.
async function invoke(controller, { params = {}, query = {}, body = {} } = {}) {
    let status = 200, payload, sent = false;
    const response = {
        status(code) { status = code; return this; },
        json(data) { payload = data; sent = true; return this; },
    };
    await controller({ params, query, body }, response);
    if (!sent || status >= 500) throw publicError('Fireman operation failed');
    if (status >= 400) throw publicError(status === 404 ? 'Record not found' : 'Invalid operation');
    return payload;
}
function paginate(list, { offset = 0, limit = 50 }) {
    return { items: list.slice(offset, offset + limit), total: list.length,
        nextOffset: offset + limit < list.length ? offset + limit : null };
}
function nonempty(changes) {
    if (!Object.keys(changes).length) throw publicError('No changes supplied');
    return changes;
}
function mergeNested(current, changes, fields) {
    const merged = { ...changes };
    for (const key of fields) {
        if (changes[key]) merged[key] = { ...(current[key]?.toObject?.() || current[key] || {}), ...changes[key] };
    }
    return merged;
}
function createTools({ tricks, eventTricks, events, quotes, production, models, content }) {
    const list = [];
    function add(name, description, schema, run, scope = 'fireman.read', destructive = false, idempotent = false) {
        list.push({ name, description, inputSchema: schema, scope, run, annotations: {
            readOnlyHint: scope === 'fireman.read', destructiveHint: destructive,
            idempotentHint: scope === 'fireman.read' || idempotent, openWorldHint: false,
        } });
    }
    const read = (n,d,s,r) => add(n,d,s,r);
    const write = (n,d,s,r,destructive=false,idempotent=false) => add(n,d,s,r,'fireman.write',destructive,idempotent);
    const item = obj({ id }, ['id']);
    const update = fields => obj({ id, changes: obj(fields) }, ['id','changes']);
    const confirmed = obj({ id, confirm: bool }, ['id','confirm']);
    read('list_tricks','List magic tricks; filter by brand (shared tricks included), both, unassigned, audience, readiness or activity. Results are paginated.',
        obj({ ...page, brand: brandFilter, level, status: trickStatus, isActive: bool, tags: arr(str(80,1),20) }),
        async ({offset,limit,tags,isActive,...query}) => paginate(await invoke(tricks.getTricks,{query:{...query,
            ...(tags?.length ? { tags: tags.join(',') } : {}), ...(isActive === undefined ? {} : {isActive:String(isActive)})}}),{offset,limit}));
    read('get_trick','Read full details of one trick, including existing equipment metadata.',item,
        ({id}) => invoke(tricks.getTrickById,{params:{id}}));
    write('create_trick','Create a magic trick. Set brands to ravmag, fireman, both as an array of two IDs, or leave unassigned if unknown. Do not assume missing equipment is owned.',
        obj({...trickFields, props:arr(str(200,1))},['title']),body => invoke(tricks.createTrick,{body}));
    write('update_trick','Patch a trick by ID, including brands (array of fireman and/or ravmag; empty clears). Use equipment tools for component edits.',update(trickFields),
        ({id,changes}) => invoke(tricks.updateTrick,{params:{id},body:nonempty(changes)}));
    write('archive_trick','Mark a trick inactive; preserve historical event and show references.',confirmed,
        ({id}) => invoke(tricks.updateTrick,{params:{id},body:{isActive:false}}),true,true);
    read('list_components','List component names, required quantity, known owned quantity and preparation state. Null owned quantity means unknown.',
        obj({trickId:id},['trickId']),({trickId}) => production.getEquipment(trickId));
    write('add_component','Add equipment to a trick; unspecified ownership remains unknown.',
        obj({trickId:id,name:str(200,1),details:obj(Object.fromEntries(Object.entries(equipmentFields).filter(([key])=>key!=='name')))},['trickId','name']),
        ({trickId,name,details}) => production.changeEquipment({trickId,name,action:'add',changes:details}));
    write('update_component','Update or rename a component, stock quantity or preparation status. Read the component first.',
        obj({trickId:id,name:str(200,1),changes:obj(equipmentFields)},['trickId','name','changes']),
        ({trickId,name,changes}) => production.changeEquipment({trickId,name,action:'update',changes:nonempty(changes)}));
    write('remove_component','Remove equipment metadata and its name from a trick; confirm with the user.',
        obj({trickId:id,name:str(200,1),confirm:bool},['trickId','name','confirm']),
        ({trickId,name}) => production.changeEquipment({trickId,name,action:'remove'}),true);
    for (const [name,kind] of [['get_shopping_list','shopping'],['get_preparation_list','preparation']]) {
        read(name,'List outstanding '+kind+' items; unknown ownership or preparation is explicitly identified.',
            obj({trickId:id,brand:brandFilter,brandLevel:level,...page}),
            async ({offset,limit,...filter}) => paginate(await production.tasks({...filter,kind}),{offset,limit}));
    }
    read('list_shows','List reusable show templates (distinct from scheduled events).',
        obj({brand,isActive:bool,...page}),async ({offset=0,limit=50,...filter}) => {
            const total=await models.Show.countDocuments(filter);
            const items=await models.Show.find(filter).sort('title').skip(offset).limit(limit).lean();
            return {items,total,nextOffset:offset+limit<total?offset+limit:null};
        });
    read('get_show','Read reusable show and ordered trick details. __v is the revision for editing.',item,({id})=>production.getShow(id));
    write('create_show','Create a reusable show template for Fireman or Ravmag.',
        obj(showFields,['title','brand']),data=>production.createShow(data));
    write('update_show','Update a reusable show, including its ordered lineup. Supply __v from get_show as version. Replacing lineup removes omitted entries.',
        obj({id,version:int(),changes:obj(showFields),confirm:bool},['id','version','changes','confirm']),
        ({id,version,changes})=>production.updateShow({id,version,changes:nonempty(changes)}),true);
    read('list_events','List scheduled events by range, status or payment status.',
        obj({start:date,end:date,status,paymentStatus,...page}),
        async ({offset,limit,...query})=>paginate(await invoke(events.getEvents,{query}),{offset,limit}));
    read('get_event','Read event details by ID.',item,({id})=>invoke(events.getEventById,{params:{id}}));
    write('create_event','Create a calendar event. Reminders default to disabled for AI-created events; enable explicitly if requested.',
        obj(eventFields,['activityType','eventDate','eventTime']),body=>invoke(events.createEvent,{body:{...body,reminder:{enabled:false,...body.reminder}}}));
    write('update_event','Update an event, including customer, schedule, payment and reminder settings. Confirm changes with user.',
        obj({id,changes:obj(eventFields),confirm:bool},['id','changes','confirm']),async ({id,changes})=>{
            const current=await invoke(events.getEventById,{params:{id}});
            return invoke(events.updateEvent,{params:{id},body:mergeNested(current,nonempty(changes),['customer','reminder'])});
        },true);
    write('cancel_event','Cancel an event and disable reminders using existing business rules.',confirmed,
        ({id})=>invoke(events.updateEvent,{params:{id},body:{status:'cancelled'}}),true,true);
    read('get_event_lineup','Read ordered tricks attached to a scheduled event.',
        obj({eventId:id},['eventId']),({eventId})=>invoke(eventTricks.getEventTricks,{params:{eventId}}));
    write('attach_event_trick','Attach an existing trick to a scheduled event.',
        obj({eventId:id,trickId:id,order:int(),notes,actualDurationMinutes:num(0,600)},['eventId','trickId']),
        async body=>{
            if (!await models.Event.exists({_id:body.eventId}) || !await models.Trick.exists({_id:body.trickId,isActive:true}))
                throw publicError('Event or active trick not found');
            return invoke(eventTricks.attachTrick,{body});
        });
    write('update_event_trick','Edit an attached trick performance state, notes or duration.',
        update({performed:bool,notes,actualDurationMinutes:num(0,600)}),
        ({id,changes})=>invoke(eventTricks.updateEventTrick,{params:{id},body:nonempty(changes)}));
    write('remove_event_trick','Remove a trick from a specific scheduled event.',confirmed,
        ({id})=>invoke(eventTricks.removeTrick,{params:{id}}),true);
    write('reorder_event_tricks','Reorder ALL existing event-trick link IDs (not trick IDs) in their intended sequence.',
        obj({eventId:id,linkIds:arr(id),confirm:bool},['eventId','linkIds','confirm']),async ({eventId,linkIds})=>{
            const current=await invoke(eventTricks.getEventTricks,{params:{eventId}});
            const known=new Set(current.map(item=>String(item._id)));
            const normalized=linkIds.map(v=>v.toLowerCase());
            if (normalized.length!==known.size || new Set(normalized).size!==known.size || normalized.some(v=>!known.has(v)))
                throw publicError('Provide each current link ID exactly once');
            return invoke(eventTricks.batchReorder,{body:{orders:normalized.map((_id,order)=>({_id,order}))}});
        },true,true);
    read('list_quotes','Search quotes by literal customer text or quote number.',
        obj({search:str(100),sortBy:choice('createdAt','quoteNumber','price'),order:choice('asc','desc'),...page}),
        async ({offset,limit,search,...query})=>paginate(await invoke(quotes.getQuotes,{query:{...query,
            ...(search?{search:search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}:{})}}),{offset,limit}));
    read('get_quote','Read quote details by ID.',item,({id})=>invoke(quotes.getQuoteById,{params:{id}}));
    write('create_quote','Create a quote record; does not send an email.',
        obj(quoteFields,['customer','service','price']),body=>invoke(quotes.createQuote,{body}));
    write('update_quote','Patch an existing quote without changing its assigned number.',update(quoteFields),
        async ({id,changes})=>invoke(quotes.updateQuote,{params:{id},body:mergeNested(
            await invoke(quotes.getQuoteById,{params:{id}}),nonempty(changes),['customer','service'])}));
    write('duplicate_quote','Duplicate an existing quote with a new quote number.',item,({id})=>invoke(quotes.duplicateQuote,{params:{id}}));
    read('get_site_content','Read draft and published content for one brand, including current revision.',
        obj({brand},['brand']),({brand})=>content.readAdmin(brand));
    write('save_site_draft','Save complete website content draft at the revision from get_site_content; does not publish.',
        obj({brand,revision:int(0,Number.MAX_SAFE_INTEGER-1),draft},['brand','revision','draft']),
        ({brand,revision,draft})=>content.saveDraft(brand,revision,draft));
    for (const [name,fn] of [['publish_site_content','publish'],['restore_site_content','restore']]) {
        add(name,'Change the public website. Requires explicit user confirmation and publication scope.',
            obj({brand,revision:int(0,Number.MAX_SAFE_INTEGER-1),confirm:bool},['brand','revision','confirm']),
            ({brand,revision})=>content[fn](brand,revision),'fireman.publish',true);
    }
    return list;
}
module.exports={createTools,invoke,paginate};

