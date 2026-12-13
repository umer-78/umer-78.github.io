// The two stages of compiler-parser carried over to the browser:
//  1. scanner.l, rule for rule, choosing matches the way Flex does (longest
//     match, then the rule written first), counting lines with its newline rule;
//  2. parser.cpp's LL(1) predictive parser, function for function, logging the
//     same productions and the same errors in the same order, with the same
//     panic-mode recovery.
// Where no rule can start with the next token (a stray `}` or `)` left over
// after recovering from an error), both parsers skip that token and note it,
// instead of looping on it forever as the first version of parser.cpp did.

const lit = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'y');
export const RULES = [
  ...['int', 'float', 'for', 'loop', 'agar', 'magar'].map((k) => ({ re: lit(k), type: 'KEYWORD', src: `"${k}"` })),
  ...['==', '<=', '>=', '!=', '<>', '<', '>', '+', '-', '*', '/', '='].map((o) => ({ re: lit(o), type: 'OP', src: `"${o}"` })),
  ...[[';', 'SEMI'], [',', 'COMMA'], ['{', 'LBRACE'], ['}', 'RBRACE'], ['(', 'LPAREN'], [')', 'RPAREN']].map(([p, t]) => ({ re: lit(p), type: t, src: `"${p}"` })),
  { re: /[0-9]+(?:\.[0-9]+)?/y, type: 'NUMBER', src: '[0-9]+(\\.[0-9]+)?' },
  { re: /[a-zA-Z_][a-zA-Z0-9_]*/y, type: 'IDENTIFIER', src: '[a-zA-Z_][a-zA-Z0-9_]*' },
  { re: /[ \t]+/y, type: null, src: '[ \\t]+' },
  { re: /\r?\n/y, type: '\n', src: '\\r?\\n' },
  { re: /\/\/[^\n]*/y, type: null, src: '"//"[^\\n]*' },
  { re: /[^\n]/y, type: '!', src: '.' },
];

export function scan(source) {
  const src = String(source ?? '');
  const tokens = [], errors = [];
  let line = 1, pos = 0;
  while (pos < src.length) {
    let best = RULES[RULES.length - 1], len = 0;
    for (const rule of RULES) {
      rule.re.lastIndex = pos;
      const m = rule.re.exec(src);
      if (m && m[0].length > len) { best = rule; len = m[0].length; }
    }
    if (!len) len = 1;
    const lexeme = src.slice(pos, pos + len);
    if (best.type === '\n') line += 1;
    else if (best.type === '!') errors.push({ line, lexeme, start: pos, end: pos + len, text: `SCANNER ERROR - Line ${line}: Unknown symbol "${lexeme}"` });
    else if (best.type) tokens.push({ type: best.type, lexeme, line, start: pos, end: pos + len });
    pos += len;
  }
  return { tokens, errors };
}

/** The token file the scanner writes and the parser reads: TYPE LEXEME LINE. */
export const tokenFile = (tokens) => tokens.map((t) => `${t.type} ${t.lexeme} ${t.line}`).join('\n') + (tokens.length ? '\n' : '');

/**
 * Parses a token list. Returns the productions in the order they were applied,
 * the syntax errors, and a tree built alongside (one node per parse function,
 * a leaf per token consumed) for drawing.
 */
export function parse(tokens) {
  let i = 0;
  const cur = () => tokens[i] || null;
  const productions = [], errors = [], skipped = [], messages = [];
  const root = { name: 'Program', children: [] };
  const stack = [root];
  const open = (name) => { const n = { name, children: [] }; stack[stack.length - 1].children.push(n); stack.push(n); return n; };
  const close = () => { stack.pop(); };
  const leaf = (t) => stack[stack.length - 1].children.push({ name: t.lexeme, token: t, children: [] });

  const is = (lex) => cur() !== null && cur().lexeme === lex;
  const isType = () => is('int') || is('float');
  const isCompare = () => ['==', '<', '>', '<=', '>=', '!=', '<>'].some(is);
  const isAddOp = () => is('+') || is('-');
  const isMulOp = () => is('*') || is('/');
  const isNumber = () => cur() !== null && cur().type === 'NUMBER';
  const isIdent = () => cur() !== null && cur().type === 'IDENTIFIER';
  const advance = () => { if (cur()) { leaf(cur()); i += 1; } };
  const log = (p) => { productions.push(p); const top = stack[stack.length - 1]; if (top !== root && !top.rule) top.rule = p; };
  const syntaxError = (expected) => {
    const ln = cur() ? cur().line : -1;
    const found = cur() ? cur().lexeme : 'EOF';
    const e = { line: ln, expected, found, at: i, text: `PARSER ERROR - Line ${ln}: Expected [${expected}], found "${found}"` };
    errors.push(e); messages.push(e.text);
  };
  const panic = (sync) => { while (cur()) { if (sync.includes(cur().lexeme) || sync.includes(cur().type)) return; i += 1; } };
  const skip = () => { const t = cur(); skipped.push(t); messages.push(`PARSER NOTE - Line ${t.line}: skipped "${t.lexeme}" (no rule starts with it)`); i += 1; };
  const match = (expected) => {
    if (!cur()) { syntaxError(expected); return false; }
    if (cur().lexeme === expected || cur().type === expected) { advance(); return true; }
    syntaxError(expected);
    panic([';', '}', ')']);
    return false;
  };

  function Type() { open('Type'); if (is('int')) { log('Type -> int'); advance(); } else if (is('float')) { log('Type -> float'); advance(); } else syntaxError('int or float'); close(); }
  function IdentList() {
    open('IdentList');
    if (!isIdent()) { syntaxError('identifier'); close(); return; }
    advance();
    if (is(',')) { log('IdentList -> identifier , IdentList'); advance(); IdentList(); } else log('IdentList -> identifier');
    close();
  }
  function Declaration() { open('Declaration'); log('Declaration -> Type IdentList ;'); Type(); IdentList(); match(';'); close(); }
  function Arg() { open('Arg'); log('Arg -> Type identifier'); Type(); match('IDENTIFIER'); close(); }
  function ArgList() { open('ArgList'); log('ArgList -> Arg'); Arg(); while (is(',')) { log('ArgList -> ArgList , Arg'); advance(); Arg(); } close(); }
  function Func() { open('Function'); log('Function -> Type identifier ( ArgList ) CompoundStmt'); Type(); match('IDENTIFIER'); match('('); if (!is(')')) ArgList(); match(')'); CompoundStmt(); close(); }
  function Factor() {
    open('Factor');
    if (is('(')) { log('Factor -> ( Expr )'); advance(); Expr(); match(')'); }
    else if (isIdent()) { log('Factor -> identifier'); advance(); }
    else if (isNumber()) { log('Factor -> number'); advance(); }
    else { syntaxError('identifier, number, or ('); panic([';', ')', '}']); }
    close();
  }
  function TermPrime() { if (isMulOp()) { open("Term'"); log(is('*') ? 'Term -> Term * Factor' : 'Term -> Term / Factor'); advance(); Factor(); TermPrime(); close(); } }
  function Term() { open('Term'); Factor(); TermPrime(); close(); }
  function MagPrime() { if (isAddOp()) { open("Mag'"); log(is('+') ? 'Mag -> Mag + Term' : 'Mag -> Mag - Term'); advance(); Term(); MagPrime(); close(); } }
  function Mag() { open('Mag'); log('Mag -> Term'); Term(); MagPrime(); close(); }
  function Compare() { open('Compare'); if (isCompare()) { log(`Compare -> ${cur().lexeme}`); advance(); } else syntaxError('comparison operator (== < > <= >= != <>)'); close(); }
  function RvaluePrime() { if (isCompare()) { open("Rvalue'"); log('Rvalue -> Rvalue Compare Mag'); Compare(); Mag(); RvaluePrime(); close(); } }
  function Rvalue() { open('Rvalue'); log('Rvalue -> Mag'); Mag(); RvaluePrime(); close(); }
  function Expr() {
    open('Expr');
    if (isIdent() && tokens[i + 1] && tokens[i + 1].lexeme === '=') { log('Expr -> identifier = Expr'); advance(); advance(); Expr(); }
    else { log('Expr -> Rvalue'); Rvalue(); }
    close();
  }
  function OptExpr() { open('OptExpr'); if (isIdent() || isNumber() || is('(')) { log('OptExpr -> Expr'); Expr(); } else log('OptExpr -> empty'); close(); }
  function ForStmt() { open('ForStmt'); log('ForStmt -> for ( Expr ; OptExpr ; OptExpr ) Stmt'); match('for'); match('('); Expr(); match(';'); OptExpr(); match(';'); OptExpr(); match(')'); Stmt(); close(); }
  function LoopStmt() { open('LoopStmt'); log('LoopStmt -> loop ( Expr ) Stmt'); match('loop'); match('('); Expr(); match(')'); Stmt(); close(); }
  function MagarPart() { open('MagarPart'); if (is('magar')) { log('MagarPart -> magar Stmt'); advance(); Stmt(); } else log('MagarPart -> empty'); close(); }
  function IfStmt() { open('IfStmt'); log('IfStmt -> agar ( Expr ) Stmt MagarPart'); match('agar'); match('('); Expr(); match(')'); Stmt(); MagarPart(); close(); }
  function CompoundStmt() { open('CompoundStmt'); log('CompoundStmt -> { StmtList }'); match('{'); StmtList(); match('}'); close(); }
  function StmtList() {
    // written as a loop where the C++ recurses (same productions, same order), so a long block cannot overflow the stack
    open('StmtList');
    for (;;) {
      if (!cur() || is('}')) { log('StmtList -> empty'); break; }
      log('StmtList -> Stmt StmtList');
      const before = i;
      Stmt();
      if (i === before && cur() && !is('}')) skip();
    }
    close();
  }
  function Stmt() {
    open('Stmt');
    if (!cur()) syntaxError('statement');
    else if (is('for')) { log('Stmt -> ForStmt'); ForStmt(); }
    else if (is('loop')) { log('Stmt -> LoopStmt'); LoopStmt(); }
    else if (is('agar')) { log('Stmt -> IfStmt'); IfStmt(); }
    else if (is('{')) { log('Stmt -> CompoundStmt'); CompoundStmt(); }
    else if (isType()) { log('Stmt -> Declaration'); Declaration(); }
    else if (is(';')) { log('Stmt -> ;'); advance(); }
    else if (isIdent() || isNumber() || is('(')) { log('Stmt -> Expr ;'); Expr(); match(';'); }
    else { syntaxError('statement'); panic([';', '}', ')']); if (cur() && is(';')) i += 1; }
    close();
  }

  while (cur()) {
    const before = i;
    if (isType()) {
      if (tokens[i + 1] && tokens[i + 2] && tokens[i + 2].lexeme === '(') Func(); else Declaration();
    } else Stmt();
    if (i === before && cur()) skip();
  }
  return { productions, errors, tree: root, skipped, messages };
}

/** parsetree.txt and the error file, as the two programs write them. */
export function parseTreeFile(productions, errorCount) {
  return '=== PARSE TREE PRODUCTIONS ===\n\n' + productions.map((p) => p + '\n').join('') +
    (errorCount === 0 ? '\n=== Parsing Completed Successfully. No Syntax Errors. ===\n' : `\n=== Parsing Completed with ${errorCount} Error(s). ===\n`);
}
export function errorsFile(scanErrors, messages) {
  return '=== ERROR OUTPUT ===\n\n' + scanErrors.map((e) => e.text + '\n').join('') + '\n=== PARSER ERRORS ===\n\n' + messages.map((m) => m + '\n').join('');
}
