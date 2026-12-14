import test from 'node:test';
import assert from 'node:assert/strict';

// Small DOM doubles exercise the real event handlers; native activation and layout
// still need browser checks.
function element(interactive = false) {
  return {
    checked: false, disabled: false, value: '', textContent: '', children: [], handlers: {},
    closest: () => interactive ? {} : null,
    append(...children) { this.children.push(...children); },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    click() { if (!this.disabled) (this.handlers.click ?? this.onclick)?.(); },
  };
}

let instance = 0;
async function setup(search, run) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, element(['#card','#prev','#next','#shuffle','#restart'].includes(id)));
    return elements.get(id);
  };
  const tables = () => get('#tables').children.filter(child => child.type === 'checkbox');
  const groups = {op: ['#op-mul','#op-div','#op-mix'], order: ['#o-seq','#o-rand']};
  for (const [name, ids] of Object.entries(groups)) {
    for (const id of ids) {
      const input = element(true);
      input.value = name === 'op' ? id.slice(4) : id === '#o-seq' ? 'sequential' : 'random';
      let checked = false;
      Object.defineProperty(input,'checked',{get:()=>checked,set(value){
        checked = value;
        if (value) for (const other of ids) if (other !== id) elements.get(other).checked = false;
      }});
      elements.set(id,input);
    }
  }
  get('#op-mix').checked = true; get('#o-seq').checked = true;
  const document = {
    handlers: {}, addEventListener(name, handler) { this.handlers[name] = handler; },
    createElement: tag => element(tag === 'input'),
    querySelector(selector) {
      const match = /^input\[name="(op|order)"\]:checked$/.exec(selector);
      if (match) return groups[match[1]].map(get).find(input => input.checked);
      assert.match(selector, /^#[\w-]+$/, 'only supported selectors should be queried');
      return get(selector);
    },
    querySelectorAll(selector) {
      if (selector === '#tables input') return tables();
      if (selector === '#tables input:checked') return tables().filter(input=>input.checked);
      throw new Error(`Unexpected selector: ${selector}`);
    },
  };
  const values = {document, location: {search}};
  const old = Object.fromEntries(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value] of Object.entries(values)) Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  try {
    await import(`../flashcards.js?test=${++instance}`);
    const key = (key, target = element(), options = {}) => {
      const event = {key,target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...options};
      document.handlers.keydown(event); return event.defaultPrevented;
    };
    const swipe = (dx,dy,{cancel=false,multi=false,wrongId=false,cancelable=true}={}) => {
      const card=get('#card'); const origin={identifier:1,clientX:100,clientY:100};
      card.handlers.touchstart({touches:multi?[origin,{identifier:2}]:[origin]});
      if(cancel) card.handlers.touchcancel();
      const event={touches:[],changedTouches:[{identifier:wrongId?2:1,clientX:100+dx,clientY:100+dy}],cancelable,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
      card.handlers.touchend(event); return event.defaultPrevented;
    };
    await run({get,tables,key,swipe});
  } finally {
    for(const [key,descriptor] of Object.entries(old)) if(descriptor) Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  }
}

test('valid URL presets preserve supported operation, order and selected tables', async () => {
  await setup('?tables=7,7,12,0,13&op=div&order=sequential', ({get,tables}) => {
    assert.deepEqual(tables().filter(x=>x.checked).map(x=>x.value),['7','12']);
    assert.equal(get('#fc-text').textContent,'7 ÷ 7 = ?');
    assert.equal(get('#meta').textContent,'Card 1/24');
    assert.equal(get('#o-seq').checked,true);
  });
  await setup('?tables=7&op=mul&order=random', ({get}) => {
    assert.equal(get('#o-rand').checked,true);
    assert.match(get('#fc-text').textContent,/^7 × \d+ = \?$/);
  });
});

test('malformed URL presets safely fall back to the default deck', async () => {
  await setup('?tables=0,13,abc,1e1&op=%22%5D&order=%22%5D', ({get,tables}) => {
    assert.deepEqual(tables().filter(x=>x.checked).map(x=>x.value),['1','2','3']);
    assert.equal(get('#op-mix').checked,true); assert.equal(get('#o-seq').checked,true);
    assert.equal(get('#meta').textContent,'Card 1/72');
  });
});

test('flip, wraparound, shuffle and rebuild reset answer visibility', async () => {
  await setup('?tables=7&op=mul', ({get}) => {
    const card=get('#card'); card.click();
    assert.equal(get('#fc-text').textContent,'7 × 1 = 7');
    assert.match(get('#announcement').textContent,/Answer: 7 × 1 = 7/);
    get('#prev').click(); assert.equal(get('#meta').textContent,'Card 12/12');
    assert.equal(get('#fc-text').textContent,'7 × 12 = ?');
    get('#next').click(); assert.equal(get('#meta').textContent,'Card 1/12');
    card.click(); get('#shuffle').click(); assert.match(get('#fc-text').textContent,/\?$/);
    get('#restart').click(); assert.equal(get('#fc-text').textContent,'7 × 1 = ?');
  });
});

test('empty decks clear metadata and disable interactions until rebuilt', async () => {
  await setup('?tables=7&op=mul', ({get,key}) => {
    get('#card').click(); get('#none').click(); get('#restart').click();
    assert.equal(get('#meta').textContent,'Card 0/0'); assert.equal(get('#msg').textContent,'');
    for(const id of ['#card','#prev','#next','#shuffle']) assert.equal(get(id).disabled,true);
    assert.equal(key('ArrowRight'),false); assert.match(get('#fc-text').textContent,/No cards/);
    get('#evens').click(); get('#restart').click();
    assert.equal(get('#card').disabled,false); assert.equal(get('#meta').textContent,'Card 1/72');
  });
});

test('keyboard shortcuts preserve native controls and modified key events', async () => {
  await setup('?tables=7&op=mul', ({get,tables,key}) => {
    assert.equal(key(' ',tables()[0]),false);
    assert.equal(key('ArrowRight',get('#op-mul')),false);
    assert.equal(key(' ',get('#next')),false);
    assert.equal(key('ArrowRight',get('#card'),{ctrlKey:true}),false);
    assert.equal(key(' ',get('#card')),false); // browser performs native activation
    assert.equal(get('#meta').textContent,'Card 1/12');
    assert.equal(key('ArrowRight',get('#card')),true); assert.equal(get('#meta').textContent,'Card 2/12');
    assert.equal(key(' '),true); assert.equal(get('#msg').textContent,'Answer shown');
    assert.equal(key(' ',undefined,{repeat:true}),false);
  });
});

test('horizontal swipes navigate once and suppress synthetic clicks', async () => {
  await setup('?tables=7&op=mul', ({get,swipe}) => {
    assert.equal(swipe(-60,5),true); assert.equal(get('#meta').textContent,'Card 2/12');
    assert.equal(get('#fc-text').textContent,'7 × 2 = ?');
    assert.equal(swipe(60,5),true); assert.equal(get('#meta').textContent,'Card 1/12');
  });
});

test('short, vertical, multi-touch and cancelled gestures do not change cards', async () => {
  await setup('?tables=7&op=mul', ({get,swipe}) => {
    for (const [dx,dy,opts] of [[10,0,{}],[50,100,{}],[-60,0,{cancel:true}],[-60,0,{multi:true}],[-60,0,{wrongId:true}],[-60,0,{cancelable:false}]]) assert.equal(swipe(dx,dy,opts),false);
    assert.equal(get('#meta').textContent,'Card 1/12');
  });
});
