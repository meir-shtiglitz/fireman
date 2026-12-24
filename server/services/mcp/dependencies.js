'use strict';
const { createTools } = require('./tools');
const { createProduction } = require('./production');
function createDependencies() {
    const Trick = require('../../models/trick');
    const Event = require('../../models/event');
    const Show = require('../../models/showTemplate');
    const { Audit } = require('../../models/operations');
    const content = require('../brandContent').createBrandContentService(require('../mongoBrandContentStore'));
    const tools = createTools({
        tricks: require('../../controlers/trick'), eventTricks: require('../../controlers/eventTrick'),
        events: require('../../controlers/event'), quotes: require('../../controlers/quote'),
        models: { Trick, Event, Show }, production: createProduction({Trick, Show}), content,
    });
    return { tools, audit: data => Audit.create(data) };
}
module.exports={createDependencies};
