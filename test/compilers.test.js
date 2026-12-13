import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scan as scanUHL } from '../lexical-analyzer-flex/uhl.js';
import { SAMPLE as UHL } from '../lexical-analyzer-flex/samples.js';
import { scan, parse } from '../compiler-parser/cparse.js';
import { SAMPLE as C, ERRORS } from '../compiler-parser/samples.js';

test('the UHL scanner finds what the Flex build finds on the sample: 146 tokens, 5 errors', () => {
  const r = scanUHL(UHL);
  assert.equal(r.tokens.length, 146);
  assert.deepEqual(r.errors.map((e) => [e.line, e.msg]), [[75, 'Invalid Identifier'], [78, 'Invalid Identifier'], [81, 'Invalid Hex Number'], [84, 'Invalid Octal Number'], [87, 'Unterminated String']]);
});

test('longest match, then the earlier rule', () => {
  const t = scanUHL('print$ printx int intx MxI MIx ##> <<=').events.map((e) => (e.error ? `!${e.lexeme}` : `${e.type}:${e.lexeme}`));
  assert.deepEqual(t, ['KEYWORD:print$', '!printx', 'KEYWORD:int', '!intx', 'IDENTIFIER:MxI', '!MIx', 'OPERATOR:##>', 'OPERATOR:<<=']);
});

test('the parser takes the sample without an error, and recovers from mistakes', () => {
  const ok = parse(scan(C).tokens);
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.productions[0], 'Function -> Type identifier ( ArgList ) CompoundStmt');
  const bad = parse(scan(ERRORS).tokens);
  assert.ok(bad.errors.length >= 3);
  assert.ok(bad.productions.length > 20, 'the parse went on after the first error');
});

test('a stray } outside any block is skipped with a note, never looped on', () => {
  const r = parse(scan('} } ) ;').tokens);
  assert.ok(r.skipped.length >= 2);
  assert.ok(r.messages.some((m) => m.startsWith('PARSER NOTE')));
});
