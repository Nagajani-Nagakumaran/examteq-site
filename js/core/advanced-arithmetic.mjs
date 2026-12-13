// Arithmetic generation is independent of the browser and assessment state.
// Inject a random source for reproducible tests; production uses Math.random.
const MCQ_CHOICES = 5;

export function createArithmeticGenerator(random = Math.random) {
  const randInt = (min, max) => Math.floor(random()*(max-min+1))+min;

  const shuffle = arr => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(random()*(i+1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  function makeDivisionPair(){
    const a = randInt(2, 12);
    const b = randInt(2, 12);
    return [a*b, a]; // dividend, divisor → quotient = b
  }

  function makeExpression(){
    const pick = randInt(1, 7);
    let expr = '';
    let val  = 0;

    const a = randInt(6, 99), b = randInt(2, 25), c = randInt(2, 25), d = randInt(2, 25);

    switch(pick){
      case 1: expr = `(${a} + ${b}) × ${c}`; val = (a + b) * c; break;
      case 2: expr = `${a} + ${b} × ${c}`;   val = a + (b * c); break;
      case 3:{
        const [, divisor] = makeDivisionPair();
        let A = a, left = A - b;
        if (left % divisor !== 0){
          const rem = ((left % divisor) + divisor) % divisor;
          let newA = A - rem;
          if (newA - b <= 0) newA += divisor;
          A = newA; left = A - b;
        }
        expr = `(${A} − ${b}) ÷ ${divisor}`;
        val  = left / divisor;
        break;
      }
      case 4: expr = `${a} × (${b} + ${c})`; val = a * (b + c); break;
      case 5: expr = `${a} − ${b} + ${c} × ${d}`; val = a - b + (c * d); break;
      case 6:{
        const c2 = Math.max(c, d), d2 = Math.min(c, d);
        expr = `(${a} + ${b}) × (${c2} − ${d2})`;
        val  = (a + b) * (c2 - d2);
        break;
      }
      case 7:{
        const [dividend, divisor] = makeDivisionPair();
        const z = randInt(2, 50);
        expr = `(${dividend} ÷ ${divisor}) + ${z}`;
        val  = (dividend / divisor) + z;
        break;
      }
    }
    return { expr: expr.replace(/\*/g,'×').replace(/\//g,'÷'), val };
  }

  // Build four distinct distractors and shuffle them with the correct answer.
  function buildOptions(correct){
    const set = new Set([correct]);
    const offsets = [1,2,3,4,5,6,7,8,9,10,12,15,20,25];
    // Keep options nonnegative for nonnegative answers, but allow plausible
    // negative distractors when an expression has a negative result.
    const candidate = offset => correct < 0 ? correct + offset : Math.max(0, correct + offset);
    const randomSign = () => random() < 0.5 ? -1 : 1;

    set.add(candidate(randomSign() * randInt(1,3)));
    set.add(candidate(randomSign() * randInt(4,10)));
    if (correct > 0){
      set.add(correct * [2,3,4][randInt(0,2)]);
    }

    // Sample a finite set without replacement. Positive offsets guarantee
    // enough distinct candidates for every generated integer answer.
    const candidates = [...new Set(offsets.flatMap(offset => [
      candidate(-offset), candidate(offset)
    ]))].filter(value => !set.has(value));
    shuffle(candidates);
    for (const value of candidates){
      if (set.size === MCQ_CHOICES) break;
      set.add(value);
    }
    return shuffle([...set]);
  }

  function generatePaper(n, mode){
    const unique = new Set();
    const questions = [];
    while (questions.length < n){
      const {expr, val} = makeExpression();
      const key = `${expr}=${val}`;
      if (unique.has(key)) continue;
      unique.add(key);

      const q = { expr, val };
      if (mode === 'mcq'){
        q.options = buildOptions(val);
      }
      questions.push(q);
    }
    return questions;
  }

  return { makeExpression, buildOptions, generatePaper };
}
