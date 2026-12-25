// Arithmetic for the assistant, so a difference, share or total it states is always
// worked out here and never guessed by the model. Numbers and + - * / % ( ) only:
// a small parser, not eval, so nothing else can run.

export function calculate(expression: string): number {
  const src = expression.replace(/[₹,\s]/g, '').replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!src || src.length > 300) throw new Error('Empty or too long.');
  const tokens = src.match(/\d+(?:\.\d+)?|[-+*/%()]/g) ?? [];
  if (tokens.join('') !== src) throw new Error('Use only numbers and + - * / % ( ).');
  let i = 0;
  const factor = (): number => {
    const tok = tokens[i++];
    if (tok === '-') return -factor();
    if (tok === '+') return factor();
    if (tok === '(') {
      const v = sum();
      if (tokens[i++] !== ')') throw new Error('Unbalanced brackets.');
      return v;
    }
    if (tok === undefined || !/^\d/.test(tok)) throw new Error('Expected a number.');
    return Number(tok);
  };
  const product = (): number => {
    let v = factor();
    while (tokens[i] === '*' || tokens[i] === '/' || tokens[i] === '%') {
      const op = tokens[i++];
      const w = factor();
      if (op !== '*' && w === 0) throw new Error('Division by zero.');
      v = op === '*' ? v * w : op === '/' ? v / w : v % w;
    }
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const v = sum();
  if (i !== tokens.length || !Number.isFinite(v)) throw new Error('Could not read the sum.');
  return Math.round(v * 100) / 100;
}
