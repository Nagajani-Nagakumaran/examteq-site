import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../js/services/site-config.mjs';
import { createResourceService } from '../js/services/resources.mjs';
import { setupResourceLibrary } from '../js/features/resources-ui.mjs';

const pdf = new Blob(['%PDF-test'], { type: 'application/pdf' });
function fixture() {
  const calls = []; let member = { status: 'verified', id: 'a' };
  let rows = [{user_id:'a',resource_group:'year-5-maths'}];
  let files = [{id:'1',name:'week-01.pdf'}]; let response = new Response(pdf); let session = { user:{id:'a'}, access_token:'test-token' };
  const client = { auth:{getSession:async()=>({data:{session},error:null})}, from(table) { assert.equal(table,'member_resource_groups'); return { select() { return { eq(k,v) { calls.push(['allocations',k,v]); return {data:rows,error:null}; } }; } }; }, storage:{from(bucket){assert.equal(bucket,'member-resources');return {list:async(...args)=>{calls.push(['list',...args]);return {data:files,error:null};}};}} };
  return { calls, service:createResourceService(client, async()=>member, ()=> 'nonce', async (...args)=>{calls.push(['download',...args]);return response;}), setSession:v=>session=v, setRows:r=>rows=r, setMember:m=>member=m,setFiles:f=>files=f,setResponse:r=>response=r };
}
test('resource listing requests only assigned known folders and filters unsafe or nested filenames',async()=>{
  const f=fixture(); f.setRows([{user_id:'a',resource_group:'year-5-maths'},{user_id:'b',resource_group:'year-5-english'},{user_id:'a',resource_group:'unknown'}]);
  f.setFiles([{id:'1',name:'week-01.pdf'},{id:'2',name:'../private.pdf'},{id:'3',name:'script.html'},{id:null,name:'folder.pdf'}]);
  assert.deepEqual(await f.service.list('a'),[{group:'year-5-maths',label:'Year 5 — Maths',files:['week-01.pdf']}]);
  assert.deepEqual(f.calls.map(c=>c[0]),['allocations','list']); assert.equal(f.calls[1][1],'year-5-maths');
});
test('unapproved and mismatched members never list or download; empty allocations give an empty list',async()=>{
  const f=fixture(); f.setMember({status:'not-approved'}); await assert.rejects(f.service.list('a')); await assert.rejects(f.service.download('a','year-5-maths','week-01.pdf')); assert.equal(f.calls.length,0);
  f.setMember({status:'verified',id:'b'}); await assert.rejects(f.service.list('a')); f.setMember({status:'verified',id:'a'}); f.setRows([]); assert.deepEqual(await f.service.list('a'),[]);
});
test('downloads recheck allocations and use authenticated API with cache controls',async()=>{
  const f=fixture(); assert.equal(await (await f.service.download('a','year-5-maths','week-01.pdf')).text(),await pdf.text());
  assert.deepEqual(f.calls.at(-1),['download',`${SUPABASE_URL}/storage/v1/object/authenticated/member-resources/year-5-maths/week-01.pdf?cacheNonce=nonce`,{method:'GET',cache:'no-store',redirect:'error',credentials:'omit',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer test-token'}}]);
  f.setRows([]); await assert.rejects(f.service.download('a','year-5-maths','week-01.pdf')); assert.equal(f.calls.filter(c=>c[0]==='download').length,1);
  await assert.rejects(f.service.download('a','year-5-maths','../week.pdf'));
});
test('download errors and non-PDF or empty responses fail closed',async()=>{
  const f=fixture(); for(const response of [new Response(null,{status:404}),new Response(new Blob(['html'],{type:'text/html'})),new Response(new Blob([],{type:'application/pdf'}))]) { f.setResponse(response); await assert.rejects(f.service.download('a','year-5-maths','week-01.pdf')); }
});
function dom(){const node=()=>({children:[],handlers:{},disabled:false,textContent:'',append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];},addEventListener(t,fn){this.handlers[t]=fn;},setAttribute(){},set innerHTML(v){throw Error('Unsafe HTML');}}); const nodes=new Map();return { getElementById(id){if(!nodes.has(id)) nodes.set(id,node());return nodes.get(id);},createElement:node};}
test('library clears previous account files and discards late lists after sign-out',async()=>{
  const d=dom(); let resolve; const service={list:()=>new Promise(r=>resolve=r)}; const ui=setupResourceLibrary(d,service); const loading=ui.load('a'); ui.clear(); resolve([{group:'year-5-maths',label:'Maths',files:['test.pdf']}]); await loading; assert.equal(d.getElementById('resourceList').children.length,0); assert.equal(d.getElementById('resourceRefresh').disabled,true);
});
test('library renders text safely and suppresses downloads that finish after logout',async()=>{
  const d=dom(); let resolve; let saves=0; const ui=setupResourceLibrary(d,{list:async()=>[{group:'year-5-maths',label:'Maths',files:['<test>.pdf']}],download:()=>new Promise(r=>resolve=r)},()=>saves++); await ui.load('a'); const row=d.getElementById('resourceList').children[0].children[1]; assert.equal(row.children[0].textContent,'<test>.pdf'); const p=row.children[1].handlers.click(); ui.clear(); resolve(pdf); await p; assert.equal(saves,0);
});

test('private download refuses a missing or switched session and encodes file names',async()=>{
  const f=fixture(); f.setSession(null); await assert.rejects(f.service.download('a','year-5-maths','week-01.pdf'));
  f.setSession({user:{id:'b'},access_token:'other'}); await assert.rejects(f.service.download('a','year-5-maths','week-01.pdf'));
  assert.equal(f.calls.filter(c=>c[0]==='download').length,0);
  f.setSession({user:{id:'a'},access_token:'test-token'}); await f.service.download('a','year-5-maths','Week 1 #?.pdf');
  assert.equal(f.calls.at(-1)[1],`${SUPABASE_URL}/storage/v1/object/authenticated/member-resources/year-5-maths/Week%201%20%23%3F.pdf?cacheNonce=nonce`);
});
