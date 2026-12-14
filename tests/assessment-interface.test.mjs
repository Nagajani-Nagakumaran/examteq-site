import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM and clock doubles for exercising event handlers without browser dependencies.
// Real rendering, downloads and keyboard focus are verified separately in a browser.
function element() {
  const classes = new Set();
  const handlers = {};
  return {
    value:'', textContent:'', disabled:false, style:{}, children:[], handlers,
    classList:{add:(...v)=>v.forEach(x=>classes.add(x)), remove:(...v)=>v.forEach(x=>classes.delete(x)), contains:v=>classes.has(v)},
    addEventListener:(event, fn)=>{handlers[event]=fn;},
    appendChild(child){this.children.push(child);}, append(...children){this.children.push(...children);},
    set innerHTML(value){this.html=value;this.children=[];}, get innerHTML(){return this.html;},
    scrollIntoView(){}, setAttribute(){}, focus(){},
  };
}
function installGlobals(values) {
  const previous = Object.fromEntries(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value] of Object.entries(values)) Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  return ()=>{for(const [key,descriptor] of Object.entries(previous)) {
    if(descriptor) Object.defineProperty(globalThis,key,descriptor); else delete globalThis[key];
  }};
}

test('advanced assessment retains its original mode, marks once and resets after expiry', async () => {
  const elements = new Map();
  const get = key=>{if(!elements.has(key)) elements.set(key,element());return elements.get(key);};
  const rows=()=>get('#qList').children;
  let now=100_000, tick=null;
  const restore=installGlobals({
    document:{querySelector:s=>s.endsWith(':checked')?null:get(s), querySelectorAll:selector=>selector==='li.q'?rows():selector==='input[data-i]'?rows().map(r=>r.answer):[],
      createElement(){const row=element();row.answer=element();row.feedback=element();row.querySelector=s=>s.startsWith('#ans-')?row.feedback:row.answer;row.querySelectorAll=()=>[row.answer];return row;}},
    setInterval:fn=>{tick=fn;return 1;}, clearInterval:()=>{tick=null;},
  });
  const originalNow=Date.now;Date.now=()=>now;
  try {
    get('#questionCount').value='10';get('#minutes').value='5';get('#mode').value='fill';get('#studentName').value='Test Student';
    await import('../advanced-arithmetic.js');
    get('#startBtn').handlers.click();
    assert.equal(get('#mode').disabled,true);
    assert.equal(get('#timer').textContent,'⏱ 05:00');
    now+=12_500;tick();assert.equal(get('#timer').textContent,'⏱ 04:48');
    rows().forEach((row,i)=>{row.answer.dataset={i};row.answer.value=row.innerHTML.match(/<b>(-?\d+)<\/b>/)[1];});
    get('#mode').value='mcq'; // even a programmatic change must not alter marking
    get('#submitBtn').handlers.click();
    assert.match(get('#scoreLine').textContent,/10 \/ 10/);
    assert.equal(get('#certName').textContent,'Test Student');
    assert.equal(get('#submitBtn').disabled,true);assert.equal(tick,null);
    rows()[0].answer.value='';get('#submitBtn').handlers.click();assert.match(get('#scoreLine').textContent,/10 \/ 10/);
    get('#restartBtn').handlers.click();assert.equal(rows().length,0);assert.equal(get('#mode').disabled,false);
    get('#mode').value='mcq';get('#startBtn').handlers.click();now+=301_000;tick();
    assert.match(get('#scoreLine').textContent,/0 \/ 10/);assert.equal(get('#timer').textContent,'⏱ 00:00');
    assert.equal(get('#certUnlock').classList.contains('hidden'),true);assert.equal(tick,null);
  } finally {Date.now=originalNow;restore();}
});

test('practice rejects duplicate answers and an empty restart without losing the active session', async () => {
  const elements=new Map();
  const get=key=>{if(!elements.has(key))elements.set(key,element());return elements.get(key);};
  const tables=()=>get('#tables').children.filter(x=>x.type==='checkbox');
  const card=()=>get('#card');
  const findAnswer=()=>card().children.flatMap(x=>x.children).find(x=>x.id==='ans')??null;
  const selections={op:'mul',mode:'fill',order:'sequential',goal:'10'};
  let now=100_000, interval=null, timeout=null;
  const restore=installGlobals({
    localStorage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}},
    document:{createElement:element,addEventListener(){},
      querySelector(selector){
        if(selector==='#ans')return findAnswer();
        const match=selector.match(/^input\[name="(\w+)"\](?::checked|\[value="([^"]+)"\])$/);
        if(match)return {value:match[2]??selections[match[1]],checked:true};
        return get(selector);
      },querySelectorAll(selector){
        if(selector==='#tables input')return tables();
        if(selector==='#tables input:checked')return tables().filter(x=>x.checked);
        return [];
      }},
    setInterval:fn=>{interval=fn;return 1;},clearInterval:()=>{interval=null;},
    setTimeout:(fn,delay)=>{if(delay>0)timeout=fn;return 2;},clearTimeout:()=>{timeout=null;},
  });
  const originalNow=Date.now;Date.now=()=>now;
  try {
    await import('../timestable.js');
    tables().forEach(x=>x.checked=x.value==='7');
    get('#start').handlers.click();
    findAnswer().value='7';get('#submit').handlers.click();
    get('#submit').handlers.click();assert.equal(get('#sa').textContent,1);assert.equal(get('#sc').textContent,1);
    assert.equal(findAnswer().disabled,true);
    tables().forEach(x=>x.checked=false);get('#start').handlers.click();
    assert.equal(get('#sa').textContent,1);assert.ok(timeout);
    for(let i=2;i<=10;i++){
      now+=1000;timeout();findAnswer().value=String(7*i);get('#submit').handlers.click();
    }
    assert.equal(interval,null);assert.equal(get('#tm').textContent,'9');
    now+=1000;timeout();assert.match(card().innerHTML,/10<\/b> \/ 10 \(100%\)/);
    assert.equal(get('#print').disabled,false);assert.equal(get('#bar').style.width,'100%');
    tables().forEach(x=>x.checked=x.value==='2');get('#start').handlers.click();
    assert.equal(get('#sa').textContent,0);assert.equal(get('#print').disabled,true);
    findAnswer().value='2';get('#submit').handlers.click();assert.equal(get('#sa').textContent,1);
  } finally {Date.now=originalNow;restore();}
});
