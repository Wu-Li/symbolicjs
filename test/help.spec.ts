import {readFileSync} from 'node:fs';
import {all, create, type MathJsInstance} from 'mathjs';
import {describe, expect, it} from 'vitest';
import * as api from '../src/index.js';

const {
  importsymbolicjs, importDependencies, parseEquationDependencies, algebraDependencies,
  symbolicjsFactories
} = api;

type HelpRecord = {
  mathjs: string;
  name: string;
  category: string;
  description: string;
  syntax: string[];
  examples: string[];
  seealso: string[];
};

describe('SymbolicJS function help', () => {
  const math = importsymbolicjs(create(all!));
  const reference = readFileSync(new URL('../docs/function-reference.md', import.meta.url), 'utf8');

  it.each(symbolicjsFactories.map((factory) => (factory as unknown as {fn: string}).fn))('documents and runs examples for %s', (name) => {
    const help = math.help(name);
    const doc = help.toJSON() as unknown as HelpRecord;
    expect(doc).toMatchObject({
      mathjs: 'Help', name, category: expect.any(String), description: expect.any(String),
      syntax: expect.arrayContaining([expect.any(String)]),
      examples: expect.arrayContaining([expect.any(String)]),
      seealso: expect.arrayContaining([expect.any(String)])
    });
    expect(reference).toContain('### ' + name + '\n');
    const parser = math.parser();
    for (const example of doc.examples) {
      expect(() => parser.evaluate(example), example).not.toThrow();
      expect(reference).toContain(example);
    }
    const rendered = help.toString();
    expect(rendered).toContain('Name: ' + name);
    expect(rendered).toContain('Examples:');
    expect(rendered).not.toMatch(/(?:Type|Reference|Range|Syntax|Eval)Error:/);
    expect(JSON.parse(JSON.stringify(help), math.reviver).toJSON()).toEqual(doc);
  });

  it('covers every callable package export in the JavaScript reference', () => {
    for (const [name, value] of Object.entries(api)) {
      if (typeof value === 'function') expect(reference).toContain('### ' + name + '\n');
    }
  });

  it('preserves exact, conditional and incomplete results in documented examples', () => {
    const evaluate = (name: string) => {
      const parser = math.parser();
      const doc = math.help(name).toJSON() as unknown as HelpRecord;
      return doc.examples.map((example) => parser.evaluate(example));
    };
    expect(evaluate('equationSymbols')).toEqual([['x', 'y']]);
    expect(evaluate('solveEquation').map(String)).toEqual(['finite', '2']);
    expect(evaluate('numericSolve')).toEqual(['partial']);
    expect(evaluate('definiteIntegral').map(String)).toEqual(['1 / 3', 'divergent']);
    expect(evaluate('nullspace').map(String)).toEqual(['[[-2, 1]]']);
    expect(evaluate('solveInequality').map(String)).toEqual(['(-2, 1]']);
    expect(evaluate('quadrature')[0]).toBeCloseTo(0.746824132812427, 12);
  });

  it('returns a native Help by current reference, name or expression, with independent records', () => {
    const help = math.help(math.parseEquation);
    const doc = help.toJSON() as unknown as HelpRecord;
    expect(doc.name).toBe('parseEquation');
    expect((math.evaluate('help("parseEquation")') as typeof help).toJSON()).toEqual(doc);
    expect(math.help(math.EqualityNode).toJSON()).toMatchObject({name: 'EqualityNode'});
    doc.examples.length = 0;
    expect(math.help('parseEquation').toJSON()).toMatchObject({examples: ['parseEquation("x + 1 =:= 3")']});
  });

  it('delegates native lookup and preserves errors for missing entries and wrong arity', () => {
    const plain = create(all!);
    expect(math.help('sin').toJSON()).toEqual((plain.help as typeof math.help)('sin').toJSON());
    const missing = plain.help as unknown as (name?: string) => unknown;
    const installed = math.help as (name?: string) => unknown;
    expect(() => missing()).toThrow();
    expect(() => installed()).toThrow();
    expect(() => installed('not-a-function')).toThrow(/not-a-function/);
    expect(() => math.help(function parseEquation() {})).toThrow();
  });

  it('keeps installation local, incremental, idempotent, and tied to the installed factory name', () => {
    const isolated = create(all!);
    const selective = importDependencies(create(all!), parseEquationDependencies);
    const lookup = selective.help;
    expect(() => selective.help('rank')).toThrow();
    expect(() => (isolated.help as typeof selective.help)('parseEquation')).toThrow();
    importDependencies(selective, parseEquationDependencies, algebraDependencies);
    expect(selective.help).toBe(lookup);
    expect(selective.help('rank').toJSON()).toMatchObject({name: 'rank'});
    const former = selective.parseEquation;
    selective.import({parseEquation: selective.rank}, {override: true});
    expect(() => selective.help(former)).toThrow();
    expect(() => selective.help('parseEquation')).toThrow();
    expect(selective.help(selective.rank).toJSON()).toMatchObject({name: 'rank'});
    expect(math.help('parseEquation').toJSON()).toMatchObject({name: 'parseEquation'});
  });

  it('attaches help after a direct factory import and delegates to a host lookup with its receiver', () => {
    const raw = create(all!);
    raw.import(parseEquationDependencies);
    const fallback = function (this: MathJsInstance, name: unknown) {
      expect(this).toBe(raw);
      return name;
    };
    raw.import({help: fallback}, {override: true});
    const installed = importDependencies(raw, parseEquationDependencies);
    expect(installed.help('parseEquation').toJSON()).toMatchObject({name: 'parseEquation'});
    expect(installed.help('from-host')).toBe('from-host');
  });

  it('installs operations even on a build without native help', () => {
    const {createHelp: _help, createHelpClass: _Help, ...withoutHelp} = all!;
    const selected = importDependencies(create(withoutHelp), parseEquationDependencies);
    expect(selected.help).toBeUndefined();
    expect(selected.parseEquation('x =:= 1').toString()).toBe('x =:= 1');
  });
});
