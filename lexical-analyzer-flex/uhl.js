// The UHL scanner (scanner.l) carried over rule for rule, with Flex's own way of
// choosing a match: at each point every rule is tried, the longest match wins,
// and a tie goes to the rule written first. Lines are counted the same way
// (the newline rule), so token and error lines agree with the C program's.

const KEYWORDS = ['agar', 'warna', 'jabtak', 'khatam', 'wapis', 'print$', '@loop', 'go#back', 'int', 'float', 'char', 'true', 'false', 'shumar', 'khali'];
const OPERATORS = ['##>', '<<=', '==', '!=', '+', '-', '*', '/', '=', '<', '>'];
const PUNCT = [[';', 'SEMICOLON'], ['{', 'LBRACE'], ['}', 'RBRACE'], ['(', 'LPAREN'], [')', 'RPAREN'], [',', 'COMMA']];
const lit = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\#@]/g, '\\$&'), 'y');

// Flex's `.` is any byte but a newline; JavaScript's `.` also stops at \r and
// line separators, so [^\n] stands in for it.
export const RULES = [
  ...KEYWORDS.map((k) => ({ re: lit(k), kind: 'token', type: 'KEYWORD', src: `"${k}"` })),
  { re: /M[a-zA-Z0-9_]*I/y, kind: 'token', type: 'IDENTIFIER', src: 'M[a-zA-Z0-9_]*I' },
  { re: /0[xX][0-9a-fA-F]*[g-zG-Z][a-zA-Z0-9]*/y, kind: 'error', msg: 'Invalid Hex Number', src: '0[xX][0-9a-fA-F]*[g-zG-Z][a-zA-Z0-9]*' },
  { re: /0[xX][0-9a-fA-F]+/y, kind: 'token', type: 'HEX_NUMBER', src: '0[xX][0-9a-fA-F]+' },
  { re: /0[oO][0-9]*[89][a-zA-Z0-9]*/y, kind: 'error', msg: 'Invalid Octal Number', src: '0[oO][0-9]*[89][a-zA-Z0-9]*' },
  { re: /0[oO][0-7]+/y, kind: 'token', type: 'OCT_NUMBER', src: '0[oO][0-7]+' },
  { re: /[0-9]+/y, kind: 'token', type: 'DECIMAL_NUMBER', src: '[0-9]+' },
  { re: /M"(?:[^"\\\n]|\\[^\n])*"/y, kind: 'token', type: 'STRING', src: 'M\\"([^\\"\\\\\\n]|\\\\.)*\\"' },
  { re: /M"(?:[^"\\\n]|\\[^\n])*/y, kind: 'error', msg: 'Unterminated String', src: 'M\\"([^\\"\\\\\\n]|\\\\.)*' },
  { re: /'(?:[^'\\]|\\[^\n])'/y, kind: 'token', type: 'CHAR_LITERAL', src: "\\'([^\\'\\\\]|\\\\.)\\'" },
  ...OPERATORS.map((o) => ({ re: lit(o), kind: 'token', type: 'OPERATOR', src: `"${o}"` })),
  ...PUNCT.map(([p, t]) => ({ re: lit(p), kind: 'token', type: t, src: `"${p}"` })),
  { re: /[ \t]+/y, kind: 'skip', src: '[ \\t]+' },
  { re: /\r?\n/y, kind: 'newline', src: '\\r?\\n' },
  { re: /\/\/[^\n]*/y, kind: 'skip', src: '"//"[^\\n]*' },
  { re: /[a-zA-Z_][a-zA-Z0-9_]*/y, kind: 'error', msg: 'Invalid Identifier', src: '[a-zA-Z_][a-zA-Z0-9_]*' },
  { re: /[^\n]/y, kind: 'error', msg: 'Unknown Symbol', src: '.' },
];

/**
 * Scans UHL source. Returns every token and every lexical error, each with its
 * line and its place in the source (start, end), in the order Flex reports them.
 */
export function scan(source) {
  const src = String(source ?? '');
  const tokens = [], errors = [], events = [];
  let line = 1, pos = 0;
  while (pos < src.length) {
    let best = null, bestLen = 0;
    for (let r = 0; r < RULES.length; r++) {
      const rule = RULES[r];
      rule.re.lastIndex = pos;
      const m = rule.re.exec(src);
      if (m && m[0].length > bestLen) { best = rule; bestLen = m[0].length; }
    }
    if (!best) { bestLen = 1; best = RULES[RULES.length - 1]; } // a lone newline-free byte never fails to match; kept for safety
    const lexeme = src.slice(pos, pos + bestLen);
    const at = { line, start: pos, end: pos + bestLen, lexeme };
    if (best.kind === 'token') { const t = { ...at, type: best.type }; tokens.push(t); events.push(t); }
    else if (best.kind === 'error') { const e = { ...at, msg: best.msg, error: true }; errors.push(e); events.push(e); }
    else if (best.kind === 'newline') line += 1;
    pos += bestLen;
  }
  return { tokens, errors, events, lines: line };
}

/** tokens.txt and errors.txt exactly as the C program writes them (without its author line). */
export function tokenFile(tokens) {
  return ['=== TOKEN OUTPUT ===', '', ...tokens.map((t) => `Line ${t.line}: ${t.type.padEnd(25)} -> ${t.lexeme}`)].join('\n') + '\n';
}
export function errorFile(errors) {
  return ['=== ERROR OUTPUT ===', '', ...errors.map((e) => `Line ${e.line}: ERROR -> ${e.msg} "${e.lexeme}"`)].join('\n') + '\n';
}

export const TOKEN_TYPES = ['KEYWORD', 'IDENTIFIER', 'HEX_NUMBER', 'OCT_NUMBER', 'DECIMAL_NUMBER', 'STRING', 'CHAR_LITERAL', 'OPERATOR', 'SEMICOLON', 'LBRACE', 'RBRACE', 'LPAREN', 'RPAREN', 'COMMA'];
