'use strict';
const assert = require('node:assert/strict');
const { config, verifiedIdentity, createAuthenticator } = require('../services/mcp/auth');
const { createProtocol } = require('../services/mcp/protocol');
const { createTools } = require('../services/mcp/tools');
const { equipmentView, createProduction } = require('../services/mcp/production');

(async () => {
    const resource='https://example.test/mcp', issuer='https://auth.example.test';
    const cfg=config({FIREMAN_MCP_ENABLED:'true',FIREMAN_MCP_RESOURCE:resource,FIREMAN_MCP_ISSUER:issuer,
        FIREMAN_MCP_INTROSPECTION_URL:issuer+'/introspect',FIREMAN_MCP_CLIENT_ID:'client',
        FIREMAN_MCP_CLIENT_SECRET:'secret',FIREMAN_MCP_ALLOWED_SUBJECTS:'owner'});
    const token={active:true,iss:issuer,aud:resource,exp:Date.now()/1000+60,sub:'owner',scope:'fireman.read fireman.write fireman.publish'};
    assert.equal(config({}),null);
    assert.throws(()=>config({FIREMAN_MCP_ENABLED:'true'}));
    for(const modify of [{active:false},{aud:'https://other.test/mcp'},{iss:'https://evil.test'},
        {sub:'stranger'},{exp:0},{scope:'fireman.write'},{nbf:Date.now()/1000+1000}])
        assert.equal(verifiedIdentity({...token,...modify},cfg),null);
    const auth=createAuthenticator(cfg, async received=>{assert.equal(received,'opaque');return token});
    assert.equal(await auth(undefined),null);
    assert.equal((await auth('Bearer opaque')).subject,'owner');
    const identities={read:verifiedIdentity({...token,scope:'fireman.read'},cfg),all:verifiedIdentity(token,cfg)};
    const calls=[], audit=[];
    const fake=(req,res)=>{calls.push(req);res.status(200).json({ok:true})};
    const trickId='a'.repeat(24),eventId='b'.repeat(24);
    const tools=createTools({
        tricks:{getTricks:(_req,res)=>res.json([{title:'Book'}]),getTrickById:fake,createTrick:fake,updateTrick:fake},
        eventTricks:{getEventTricks:(_req,res)=>res.json([{_id:trickId}]),batchReorder:fake},
        events:{createEvent:fake},quotes:{},production:{},models:{},content:{},
    });
    const dispatch=createProtocol({tools,audit:async value=>audit.push(value)});
    const request=(method,params,identity=identities.all)=>dispatch({jsonrpc:'2.0',id:1,method,params},identity);
    const call=(name,args,identity)=>request('tools/call',{name,arguments:args},identity);
    assert.equal((await request('initialize',{protocolVersion:'2025-11-25'})).result.protocolVersion,'2025-11-25');
    const readList=(await request('tools/list',{},identities.read)).result.tools;
    assert.ok(readList.length>0 && readList.every(t=>t.annotations.readOnlyHint));
    const allList=(await request('tools/list',{})).result.tools;
    assert.ok(allList.length>=25);
    assert.equal((await call('create_trick',{title:'Test'},identities.read)).error.code,-32602);
    assert.equal((await call('create_trick',{title:'Test',_id:'bad'})).error.code,-32602);
    assert.equal((await call('create_trick',{title:'Test',energyLevel:6})).error.code,-32602);
    assert.equal((await call('create_trick',{title:'Test',props:['box']})).result.structuredContent.data.ok,true);
    assert.equal(calls.length,1);assert.equal(audit.length,1);
    assert.equal((await call('archive_trick',{id:trickId,confirm:false})).result.isError,true);
    assert.equal(calls.length,1);
    assert.equal(await dispatch({jsonrpc:'2.0',method:'tools/call',params:{name:'create_trick',arguments:{title:'No'}}},identities.all),null);
    assert.equal(calls.length,1);
    assert.equal((await call('list_tricks',{})).result.structuredContent.data.items[0].title,'Book');
    assert.equal((await call('reorder_event_tricks',{eventId,linkIds:[eventId],confirm:true})).result.isError,true);
    assert.equal((await call('reorder_event_tricks',{eventId,linkIds:[trickId],confirm:true})).result.structuredContent.data.ok,true);
    assert.equal(calls.at(-1).body.orders[0]._id,trickId);
    assert.equal((await call('create_event',{activityType:'show',eventDate:'2026-12-25',eventTime:'19:00'})).result.structuredContent.data.ok,true);
    assert.equal(calls.at(-1).body.reminder.enabled,false);
    const trick={props:['book'],equipment:[],save:async()=>{}};
    assert.deepEqual(equipmentView(trick),[{name:'book',quantityNeeded:1,quantityOwned:null,preparation:'unknown',notes:''}]);
    const production=createProduction({Trick:{findById:async()=>trick},Show:{}});
    await production.changeEquipment({trickId,name:'book',action:'update',changes:{quantityOwned:1,preparation:'ready'}});
    assert.equal(equipmentView(trick)[0].quantityOwned,1);
    await production.changeEquipment({trickId,name:'book',action:'update',changes:{name:'new book'}});
    assert.equal(equipmentView(trick)[0].name,'new book');
    assert.equal(equipmentView(trick)[0].quantityOwned,1);
    await production.changeEquipment({trickId,name:'bottle',action:'add'});
    assert.equal(equipmentView(trick)[1].quantityOwned,null);
    await production.changeEquipment({trickId,name:'bottle',action:'remove'});
    assert.deepEqual(trick.props,['new book']);
    let called=false;
    const failClosed=createProtocol({tools:[{name:'write',description:'test',scope:'fireman.write',
        inputSchema:{type:'object',properties:{},required:[],additionalProperties:false},annotations:{readOnlyHint:false},run:()=>{called=true}}],
        audit:async()=>{throw Error('db unavailable')}});
    assert.equal((await failClosed({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'write',arguments:{}}},identities.all)).result.isError,true);
    assert.equal(called,false);
    console.log('MCP protocol, OAuth identity, scopes, schema validation, audit, ordering and equipment tests passed ('+allList.length+' tools).');
})().catch(error=>{console.error(error);process.exitCode=1});
