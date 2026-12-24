'use strict';
const { brandQuery } = require('../trickBrands');

// Shared domain actions for structured equipment and reusable show templates.
function publicError(message) { return Object.assign(new Error(message), { publicMessage: message }); }
function equipmentView(trick) {
    const metadata = new Map((trick.equipment || []).map(item => [item.name, item]));
    return [...new Set(trick.props || [])].map(name => {
        const item = metadata.get(name);
        return { name, quantityNeeded: item?.quantityNeeded ?? 1,
            quantityOwned: item?.inventoryKnown ? item.quantityOwned : null,
            preparation: item?.preparation ?? 'unknown', notes: item?.notes ?? '' };
    });
}
function createProduction({ Trick, Show }) {
    async function requireTrick(id) {
        const trick = await Trick.findById(id);
        if (!trick) throw publicError('Trick not found');
        return trick;
    }
    async function getEquipment(trickId) {
        return equipmentView(await requireTrick(trickId));
    }
    async function changeEquipment({ trickId, name, action, changes = {} }) {
        const trick = await requireTrick(trickId);
        const old = trick.props.includes(name);
        const newName = changes.name ?? name;
        if (!name.trim() || !newName.trim()) throw publicError('Component name is required');
        if (action === 'add' ? old : !old) throw publicError(action === 'add' ? 'Component already exists' : 'Component not found');
        if (newName !== name && trick.props.includes(newName)) throw publicError('Component name already exists');
        const previous = equipmentView(trick).find(item => item.name === name);
        let props = [...trick.props];
        let equipment = (trick.equipment || []).filter(item => item.name !== name);
        if (action === 'remove') props = props.filter(n => n !== name);
        else {
            if (action === 'add') props.push(newName);
            else props = props.map(n => n === name ? newName : n);
            const merged = { quantityNeeded: 1, quantityOwned: null, preparation: 'unknown', notes: '', ...previous, ...changes, name: newName };
            equipment.push({ ...merged, inventoryKnown: merged.quantityOwned !== null, quantityOwned: merged.quantityOwned ?? 0 });
        }
        trick.props = props;
        trick.equipment = equipment;
        await trick.save();
        return equipmentView(trick);
    }
    async function tasks({ trickId, brand, brandLevel, kind }) {
        const filter = { isActive: true, ...brandQuery(brand) };
        if (trickId) filter._id = trickId;
        if (brandLevel) filter.level = brandLevel;
        const tricks = await Trick.find(filter).select('title props equipment brands').sort('title').lean();
        return tricks.flatMap(trick => equipmentView(trick).filter(item =>
            kind === 'shopping' ? item.quantityOwned === null || item.quantityOwned < item.quantityNeeded :
                !['ready', 'not_required'].includes(item.preparation)
        ).map(item => ({ trickId: trick._id, trick: trick.title, brands: trick.brands || [], ...item,
            shortage: item.quantityOwned === null ? null : Math.max(0, item.quantityNeeded - item.quantityOwned) })));
    }
    async function validateLineup(tricks) {
        const ids = [...new Set(tricks.map(t => t.trickId))];
        if (await Trick.countDocuments({ _id: { $in: ids } }) !== ids.length) throw publicError('One or more tricks do not exist');
    }
    async function createShow(data) {
        await validateLineup(data.tricks || []);
        return new Show(data).save();
    }
    async function updateShow({ id, version, changes }) {
        const show = await Show.findById(id);
        if (!show) throw publicError('Show not found');
        if (show.__v !== version) throw publicError('Show has changed; reload and retry');
        if (changes.tricks) await validateLineup(changes.tricks);
        show.set(changes);
        return show.save();
    }
    async function getShow(id) {
        const show = await Show.findById(id).populate('tricks.trickId');
        if (!show) throw publicError('Show not found');
        return show;
    }
    return { getEquipment, changeEquipment, tasks, createShow, updateShow, getShow };
}

module.exports = { createProduction, equipmentView, publicError };

