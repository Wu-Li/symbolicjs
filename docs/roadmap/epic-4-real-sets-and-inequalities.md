# Epic 4: real solution sets, inequalities and extrema

**Survey rows:**
- "Solving elementary inequalities and describing solution sets" (1 → 4)
- "Extrema, monotonicity and convexity of real functions" (2 → 4)

**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.11.0. **Depends on:**
- E1: sign facts and monotonicity facets;
- E2: factorization and real-root isolation;
- E3: derivatives.

## Goal

1. Exact real solution sets as a first-class value.
2. Domains of expressions.
3. Polynomial, rational and monotone-function inequalities in one variable.
4. Critical points, monotonicity and convexity intervals of real functions.

## Non-goals

- Inequalities in several variables (semialgebraic sets).
- Parameters in endpoints whose order is unknown under the supplied assumptions return `unsupported`.
- Trigonometric inequalities.
- Global optimisation.

## Public API (fixed in this plan)

`RealSet` belongs to `core`. `solveInequality` and `domainOf` belong to `inequalities`. Critical points, monotonicity and convexity belong to `analysis`, which consumes E3 differentiation.

| Name | Returns |
|---|---|
| `RealSet` (immutable class) | a union of disjoint intervals and isolated points; finite endpoints have exact representations, and infinite endpoints are open. Methods: `union`, `intersect`, `difference`, `complement`, `equals`, `isSubsetOf`, `contains(value)`, `isEmpty`, `toString()` (`(-Infinity, 2) ∪ [3, 5]`), `toTex`, `toJSON` and `RealSet.fromJSON` (E4.1a) A certified isolating representation identifies an exact algebraic endpoint |
| `solveInequality(inequality, target, options?)` | `InequalityResult`; comparisons, chains and supported Boolean compositions as specified below |
| `domainOf(expression, variable, options?)` | `SetResult` |
| `criticalPoints(expression, variable, options?)` | `CriticalPointsResult` |
| `monotonicity(expression, variable, options?)` | `IntervalsResult` with `increasing` and `decreasing` |
| `convexity(expression, variable, options?)` | `IntervalsResult` with `convex` and `concave` |

`InequalityResult` distinguishes a complete `set`, a `partial` result (certified `inside` and conservative `undecided` regions), `unsupported` and `limit`. The binding result shape is given below.

- It is a separate union from `SolveResult`.
- The options are those of solving: `conditions`, `assumptions`, `limits`,
  `diagnostics`.
- `interval` intersects the result.

The names are free in MathJS 15.2. A collision test covers them.

## Chapters

### E4.1 `RealSet`

- First implement rational and infinite endpoint comparison and set normalization in `src/sets/real-set.ts`. Then implement the algebraic comparator and a separate certified comparator for supported transcendental constants using directed rounding and bounded precision escalation (E4.1b and E4.1c, in `symbolicjs/inequalities`, decision 6). Normalize using proven ordering and equality; bounded comparison outcomes propagate through internal set operations.
- Round-trip exact endpoint identities, including their defining polynomial and isolating bracket, through `RealSet.fromJSON(json, math)`.
- Tests: algebraic laws (De Morgan, idempotence, absorption) by property tests over
  rational endpoints; printing.

#### E4.1a `RealSet` over rational and infinite endpoints (revised after review 8; second pass pending)

Split (README follow-up 3): **E4.1a** the immutable `RealSet` with exact rational and infinite endpoints, the internal
comparator-parametrised set algebra, printing and JSON (this plan, `symbolicjs/core`); **E4.1b** the algebraic endpoint
kind and comparator (binding decision 1), which lives in `inequalities`, not in `src/sets/`; **E4.1c** the certified
comparator for transcendental constants (also `inequalities`). Epic-start fold: the binding *Review decisions* govern; the
E4.1 bullet and the "Public API" table are brought in line with this section.

**Claim (principles 1, 3, 4, 5).** A `RealSet` denotes exactly one subset of ℝ: the union of its pieces, each an interval
or a point with exact endpoints. Set operations are the set-theoretic ones on that denotation, with no tolerance and no
floating point. **Instance invariant:** every endpoint in a `RealSet` has a certified order against every other endpoint
of the same set (this is what the decision-1 `RangeError` enforces). For rational and infinite endpoints, equal
denotations have one normal form, so structural equality is set equality; for later endpoint kinds `equals` is defined
through the comparator, never through `toJSON`.

**Endpoints and the deferred seam (review 8 R1 and review 9; principles 4, 6).** `Endpoint = {kind: 'infinity', sign: -1 | 1} |
{kind: 'rational', value: ExactRational}`; the exported `RealSetEndpoint` type is documented as an **open union** (`kind` will
gain members in E4.1b and E4.1c; the CHANGELOG says so). In E4.1a every pair of endpoints has a decided order, the
internal algebra (`src/sets/operations.ts`, not exported from any entry) takes the comparator as a parameter defaulting to
the total rational/infinite comparison, and **all operations are total**. **Scope narrowing (review 9, recorded):** the
extension-endpoint contract (`compareTo`/`enclosure`/`toString`/`toTex`/`toJSON`), the enclosure-first dispatcher rules,
the budgeted comparator, the per-`math` reviver mechanism (`inequalities` contributing a factory such as
`math.realSetEndpoints`; the architect's R1-A), the `inside`/`undecided` partial construction (cluster closure, R1-C) and
the public `RangeError` on undecided comparisons are **E4.1b's** and are specified and reviewed there against real
algebraic endpoints. Reason: README release mechanics: nothing on `roadmap` is published until the maintainer merges, and
Epic 4 lands as one 0.11.0, so E4.1a makes no compatibility promise across the E4.1 chapters and E4.1b may extend its
internals; designing the seam before its first user is the speculative part. The E4.1a `toJSON` is a function of the denoted
set (rationals and infinities only; for the later kinds E4.1b states the canonical forms, and E4.1c's `toJSON` is a function
of the representation because equality of transcendental constants cannot be proven by enclosures).

**Normal form.** A piece is `{lo, loClosed, hi, hiClosed}`; a point is the closed degenerate piece `[a, a]`; infinite
endpoints are open. Pieces are non-empty, sorted, pairwise disjoint and **non-adjacent**. Bounds compare by value and then
by closedness: as a lower bound closed precedes open at the same value, as an upper bound open precedes closed; pieces that
overlap, or touch at a shared value where at least one side is closed, are merged (`[1,2) ∪ [2,3]` is `[1,3]`;
`(1,2) ∪ (2,3)` stays two pieces; `(1,2) ∪ {2} ∪ (2,3)` is `(1,3)`).

**Inputs (R2, R7; principles 4, 5).** One parser: `src/core/exact-rational.ts` gains exported `normalizeRational`,
`compareRationals` and `parseRational` (reusing its `fromValue`/`fromDecimal`; the duplicates in `real-roots.ts` are
replaced), and `ExactRational` becomes a public type export. An endpoint input is: a **JS number read as the shortest
decimal it prints as** (so `0.1` is 1/10, as in every other symbolicjs operation: `solveInequality('x > 0.1')` and
`RealSet.interval(0.1, Infinity, {loClosed: false})` denote the same set; a caller who wants the binary value passes an
`ExactRational`), a bigint, a BigNumber or Fraction through the same reader, an `ExactRational` (copied: later mutation of
the caller's object never changes the set), or a string with the grammar `[+-]?(digits)(.digits)?([eE][+-]?digits)?` or an
integer fraction `'p/q'` (whitespace trimmed; `'.5'` and `'5.'` accepted, `'Infinity'` and `'-Infinity'` for the infinite
ends). `-0` is 0. A value above the reader's 4096-bit bound (including an exponent beyond it, `'1e5000'`) is a `RangeError` with its own message, and a zero mantissa is zero whatever the exponent (`'0e5000'` is 0): `parseRational` keeps malformed, bound and zero apart. Wrong types
(booleans, objects that are none of the above, `NaN`) are a `TypeError`; a finite-only position given `±Infinity` is
a `RangeError`; a malformed string is a `RangeError` ("not an exact rational"). A closed infinite end, `lo > hi`, or `lo =
hi` unless both closed is a `RangeError`. `RealSet.from(pieces)` takes `{lo, hi, loClosed?, hiClosed?}` with closedness
defaulting to closed at finite ends, sorts and normalises, and **drops nothing silently**: an empty piece is a `RangeError`
(the generator for tests avoids them). The constructor is guarded by a module-private token, so `new RealSet(bogus)` is a
`TypeError` and normalisation cannot be bypassed.

**API (immutable, frozen; not a MathJS type, decision 8).** `RealSet.empty()`, `RealSet.all()`, `RealSet.point(x)`,
`RealSet.interval(lo, hi, {loClosed?, hiClosed?})`, `RealSet.from(pieces)`, `RealSet.fromJSON(json, math?)`; instance
`union`, `intersect`, `difference` (decision 8's "common domain minus the complete equality set"), `complement`, `equals`
(semantic equality through the comparator), `isSubsetOf` (checks the containment claims of a partial result), `isEmpty`,
`contains(x)` (same inputs; `NaN` is a `TypeError`, `±Infinity` a `RangeError`: no point of ℝ is infinite), `pieces`, `toString`, `toTex`, `toJSON`. `toString()` is
`(-Infinity, 2) ∪ [3, 5]`, a point `{2}`, `∅`, the whole line `(-Infinity, Infinity)`, rationals as `3`, `1/3`, `-1/3`;
`toTex()` uses `\cup`, `\infty`, `\{2\}`, `\varnothing`, `\frac{1}{3}`.

**JSON (R4; principle 2).** `{kind: 'real-set', version: 1, pieces: [{lo, loClosed, hi, hiClosed}]}`, endpoints
`{kind: 'infinity', sign}` or `{kind: 'rational', numerator, denominator}` as strings under the grammar `^-?(0|[1-9]\d*)$`
and `^[1-9]\d*$` (a zero denominator is a `RangeError`; `''`, `' 1'`, `'0x10'` are rejected); booleans are strict; **extra keys
are rejected** (`TypeError`); the document is validated and normalised through the constructor path (`TypeError` for shape,
`RangeError` for an invalid piece). Round trip `fromJSON(JSON.parse(JSON.stringify(s)))` equals `s`.

**Packaging (R5, R8; principle 8).** `src/sets/endpoint.ts`, `src/sets/operations.ts`, `src/sets/real-set.ts` (no static
initialisers and no top-level effects, so the main-entry one-helper case stays within 5 KB), `RealSet` and the types
`RealSetPiece`, `RealSetEndpoint`, `RealSetJSON`, `RealSetInput`, `ExactRational` exported from `symbolicjs/core` and the
main entry; `public-api.json`; `module-map.json`; `docs/api.md` "Real sets"; CHANGELOG. `scripts/verify-bundle.mjs` gains a
**`core RealSet`** case (imports `RealSet` from `entries/core.js` and runs `union`, `toString` and `fromJSON` so it is not
tree-shaken) excluding every `algebra/*` module, `BASE_MODULES`, the solvers and the calculus modules, with its own recorded
budget; the existing `core` row is unchanged.

**Acceptance (independent oracles).**
1. **Exhaustive membership oracle (principles 1, 5):** for random raw piece lists over small rational endpoints (duplicates,
   overlaps, touching, degenerate closed `[a,a]` pieces), the oracle for binary operations is built from the union of both
   operands' raw endpoints: membership is constant on every open cell between consecutive endpoints, so checking each
   endpoint, each midpoint of consecutive endpoints and one point beyond each end is a **complete decision** and is claimed
   as one. `contains` on the normalised set must agree with the direct definition on the raw list, and `union` is `or`,
   `intersect` is `and`, `difference` is `and not`, `complement` is `not`, `isSubsetOf` and `equals` agree with the oracle.
2. **Canonicity:** two random raw lists are oracle-equal exactly when their `toJSON()` outputs are equal and exactly when
   `equals` holds. An independent **normal-form validator** (sorted, non-empty, disjoint, non-adjacent, infinities open)
   runs on every output.
3. Algebraic laws on normal forms: commutativity, associativity, distributivity, idempotence, absorption, De Morgan, double
   complement, `A ∪ ¬A = ℝ`, `A ∩ ¬A = ∅`, `A \ B = A ∩ ¬B`, subset reflexive and antisymmetric.
4. Boundary cases: closedness ties (`[1,3) ∪ [1,3]`, `(1,3) ∪ {1}`, `(1,3] ∪ {3}`, `[1,2] ∪ (2,3]`, `(1,2) ∪ (2,3)` kept
   apart, `(1,2) ∪ {2} ∪ (2,3)` merged), complements of a point, ∅ and ℝ, infinity edges (`point(Infinity)`,
   `interval(Infinity, Infinity)`, a lower end of +∞, an upper end of −∞ are errors), `-0`.
5. **Float-exposing and form cases:** `2^53` against `2^53 + 1` as bigints; `1/3` against `33333333333333333/10^17`; `2/4`
   against `1/2`; `0.5`, `'1/2'`, `'0.5'` and `{numerator: 1n, denominator: 2n}` give equal sets; `0.1` is 1/10 (the cross-interface
   point with the solver's decimal reading); an `ExactRational` mutated after construction leaves the set unchanged; the
   4096-bit bound is a `RangeError` (`'1e5000'`) while `'0e5000'` is 0; every error case above, including `new RealSet(bogus)`.
6. **Parametrised comparator (E4.1a scope):** the internal operations run with a counting rational comparator and give the same results as the default one (the parametrisation is real, not decorative); the undecided branch, the partial construction and their acceptance are E4.1b's.
7. Printing (hand-written expected strings, including fractions, negatives, points, ∅, the whole line, in `toString` and
   `toTex`), JSON round trip and strict rejection of malformed documents (extra keys, bad grammar, unknown kind and
   version), immutability (frozen set, pieces and endpoints; operands never mutated). A 2,000-piece smoke run is not an
   acceptance criterion for performance (correctness and timing stay separate).
8. Targeted: `test/real-set.spec.ts`, `test/exact-rational.spec.ts` (if present) and the real-roots tests (the shared parser),
   `test/migration-baseline.spec.ts`, `test/public-api.types.ts` through `npm run typecheck`, `npm run build`,
   `npm run test:bundle`, `npm run test:pack`, then the full gate.

#### E4.1b Algebraic endpoints and undecided comparisons (revised after reviews 10 and 11)

Scope: the algebraic endpoint kind (binding decision 1, amended below), the extension-endpoint seam in `core`, the
undecided-comparison machinery and the first piece of `symbolicjs/inequalities`. E4.1c (transcendental constants) plugs into
the same seam. **R1 mapping (reviews 8 to 10):** R1-A reviver location is *Install group and revivers*; R1-B dispatcher
contract is *Seam in core*; R1-C partial construction is *Set algebra under undecided comparisons* (**deviation:** the
under/over construction replaces the cluster closure; its cost is stated there); R1-D type openness is *Seam in core*
(branding) and the open `RealSetEndpointJSON`; R1-E canonicity is *Algebraic endpoint*; R1-F decision-1 amendment is the
dated amendment appended to decision 1.

**Seam in `core` (principles 2, 3, 4, 6, 8).**
- *Extension endpoints.* An extension endpoint is an immutable object created through core's `defineExtensionEndpoint(spec)`,
  which registers it in a module-private `WeakSet` (the brand); `endpointFromInput` accepts only branded instances, so a
  JSON-shaped `{kind: 'algebraic', ...}` given to `RealSet.interval` is a `TypeError`. The spec supplies `kind`,
  `enclosure()` (stored, total and pure: an **open** rational interval `(lo, hi)` containing the value **strictly**, width
  fixed at construction), `enclose(width, work)` (a pure, deterministic open rational interval of width ≤ `width` containing
  the value strictly, or `null` when `work` is exhausted; never memoised in a way that changes later answers),
  `sameValue(other)` (`true`/`false` for same-kind canonical forms, `undefined` otherwise), `toString()`, `toTex()` and
  `toJSON()`. Core does **not** import `algebra`: the budget is a core `WorkCounter` interface `{charge(units: number):
  boolean}` (false when exhausted, never throws); the extension converts its own budget exhaustion (E2's
  `PolynomialWorkExceeded`) into `null`. The dispatcher never catches exceptions blanket-style, and checks that results are
  `-1 | 0 | 1 | 'undecided'`.
- *Dispatcher* `compareEndpoints(a, b, work?)` returns `-1 | 0 | 1 | 'undecided'`: rationals and infinities exactly; for a pair
  with an extension the arguments are first put in **canonical order** (kind rank, then the `toJSON` key), so the sequence of
  calls, the work charged and the answer are identical for `(a, b)` and `(b, a)` and the result is exactly antisymmetric by
  construction (answer for the reverse order is the negation). Steps: (1) `a.sameValue(b) === true` gives `0`; (2) compare the
  stored open enclosures, and if one's `hi ≤` the other's `lo` the order is decided (valid because each value is strictly
  inside its open interval, so a shared dyadic endpoint decides; a rational is the degenerate interval `[r, r]` and
  `r ≤ lo` or `hi ≤ r` decides); (3) otherwise refine with `enclose(width, work)` in rounds on the schedule `w₀ = ½·(widest extension enclosure width)`,
  `w_{k+1} = w_k²` (the width squares, so the cost stays linear in the digits), until decided, an `enclose` returns `null`, or
  the denominators exceed the 4096-bit bound, which gives `'undecided'`. **The dispatcher itself charges at least one unit
  per round** (termination does not rely on the extension charging honestly), a missing `work` means the **default** budget
  (never unlimited), and every `enclose` result is checked to be a rational open interval with `lo < hi` and width ≤ the
  requested one (else `'undecided'`). An infinity against an extension is decided first at no cost. **Canonical order:** core
  kinds before extension kinds, then the `kind` string, then the canonical `toJSON` string; equal kind and equal canonical
  string is `0`. `sameValue` is called only between two extension operands of the **same kind**. A rational inside the interval is refined away because the root is
  irrational (this terminates; the livelock of closed-bracket refinement for a dyadic `r` cannot occur), while two cross-kind
  values that are equal but not provably so never separate and end `'undecided'` at the budget. Different kinds need no
  per-kind `compareTo`: every comparison is by enclosures, equality only by `sameValue`.
- *Work.* One `WorkCounter` per operation call, in the extension's deterministic units; the public default is 10,000 units.

**Set algebra under undecided comparisons (principle 1; answer to R1-C).**
- *Total algebra and determinism.* Binary operations are deterministic **merges of the two normal forms** (never
  `Array.prototype.sort` over the concatenation), with symmetric tie handling, so the sequence of endpoint pairs compared is
  invariant under swapping the operands and `A ∪ B` and `B ∪ A` get the same status and the same set under a budget.
  Raw input to `from` is sorted by a repo-written merge sort (under a tight budget whether `from` throws can depend on the input
  order; the value on success cannot, recorded); `fromJSON` validates that the document is already in normal form by comparing
  consecutive endpoints (which `toJSON` guarantees) instead of sorting. Single-operand operations (`complement`, `isEmpty`,
  `toString`, `toTex`, `toJSON`) perform **no comparisons** (the instance invariant orders the endpoints). `equals` uses a
  separate `equalEndpoints` (structural for rationals, `sameValue` for extension kinds), so it is total for canonical kinds. `equalEndpoints` returns `false` only for the same canonical kind or for kinds whose value
  sets are disjoint (rational against algebraic: degree ≥ 2 means irrational); otherwise it falls back to the comparator and may be
  undecided (an obligation on E4.1c, whose constants may be algebraic).
- *Fallback on an undecided comparison.* The internal operation runs the exact merge with a comparator that raises an internal
  signal at the first `'undecided'`; with none it returns the exact set. On the signal it computes the pair algebra: every
  operand `A` is replaced by `(under(A), over(A))` with `under ⊆ A ⊆ over`, built by moving **each extension endpoint to the
  bound of its stored enclosure** (`enclosure()`, total and cheap; rationals and infinities unchanged): `under` moves a lower
  bound to the enclosure's upper end and an upper bound to its lower end and makes the bound **closed**; `over` moves
  outward and makes the bound **open** (either closedness is sound because the value is strictly inside the open enclosure;
  this convention makes `undecided` exactly a union of the open enclosures and decides the rational enclosure ends). An
  extension point `[a, a]` drops out of `under` (empty after the internal normaliser, which drops empty pieces and merges
  overlapping ones; the public `from` raises on empty pieces) and becomes the open `(lo, hi)` in `over`. `union`, `intersect`, `complement` (`(¬over, ¬under)`) and
  `difference` (`(a_under \ b_over, a_over \ b_under)`) act on pairs by the E4.1a total algebra on rational endpoints; the
  pair algebra is the internal primitive and **accepts partial operands** (so decision 8's and/or composition in E4.3 and
  E4.4 acts on it directly). The result is `{kind: 'partial', inside: under, undecided: over \ under}`, both `RealSet`s with
  rational endpoints only (the instance invariant holds), disjoint, with `inside ⊆ truth ⊆ inside ∪ undecided`; an empty
  `undecided` returns the exact set. Internal predicates `contains`, `isSubsetOf` and `equals` return `true | false |
  'undecided'`. **Cost of the deviation from the cluster closure:** a partial result loses every algebraic endpoint of the
  operands, each becoming a band of the stored enclosure's width (≤ 10⁻⁷ for algebraic endpoints); tightness is not claimed.

**Budget units (review 11).** One unit is one E2 `PolynomialWork` unit (weighted coefficient operations). Defaults: **100,000**
for comparisons and set operations, **5,000,000** (E2's default) for `algebraicRoot` and for `fromJSON` reviver validation.
`{maxWork}` covers *all* work of that call: factoring, irreducibility checks, isolation, the bracket and comparisons; the error
type follows the phase that ran out (construction, validation and revival: `EndpointBudgetError`; a comparison inside a set
operation: `RealSetComparisonError`). The algebraic extension wraps the core `WorkCounter` in an adapter that throws
`PolynomialWorkExceeded` internally and converts it to `null` at its boundary. Calibration check: the epic's
computational-acceptance fixtures decide under the defaults.

**Public behaviour and budgets.** The class methods `union`, `intersect`, `difference`, `complement` and the predicates
`contains`, `equals`, `isSubsetOf` keep their `RealSet`/`boolean` signatures and take an optional `{maxWork?: number}` last
argument (as do `from`, `interval` and `fromJSON`, so a set built or revived with a large budget can be revived again); the
mutable counter is never public. On an undecided comparison they throw `RealSetComparisonError extends RangeError` with
`name`, `code: 'undecided-comparison'`, the two endpoints as strings and the work used. A construction-budget failure is the
named `EndpointBudgetError extends RangeError` (`code: 'budget'`); internal callers use variants that return `limit`.

**Algebraic endpoint (`symbolicjs/inequalities`; decision 1 amended).** `AlgebraicEndpoint` is `{kind: 'algebraic',
coefficients: bigint[] (ascending), index}`: a **primitive irreducible integer polynomial of degree ≥ 2 with positive leading
coefficient** and the 0-based index of the root among its distinct real roots in increasing order. Constructor
`algebraicRoot(coefficients, selector, options?)`: `coefficients` is an ascending list of integer `bigint`, `number` or
decimal strings; `selector` is **exactly one of** `{index: k}` (the k-th distinct real root of the input polynomial) or
`{isolating: [lo, hi]}` (rational closed interval holding exactly one distinct real root of the input, with `f(lo) = 0` or
`f(hi) = 0` handled explicitly; zero or two or more roots is a `RangeError`, never a selection); it returns a
`RealSetEndpoint` (a rational when the root is rational). It factors the input over ℚ with the budgeted `factorRational`,
picks the irreducible factor `g` that vanishes at the selected root (distinct irreducibles share no root, so exactly one),
obtains the index by `isolateRealRoots(g)` (ascending) and matching the interval that holds the selected root, and computes
the stored bracket as `refineRootInterval(g, isolateRealRoots(g)[index], 10⁻⁷)` at construction under the construction
budget, **a function of the canonical form only** (never a refinement of the caller's isolating interval), so equal endpoints
from different descriptions, and a revived endpoint, have identical `enclosure()` and therefore identical work and partial
bands (so `enclosure()` is total). Running out of budget is an `EndpointBudgetError`, never a non-canonical form. Two descriptions of one root
(`x² − 2` and `(x² − 2)(x − 5)`) give the same endpoint. `sameValue` is structural (same coefficients and index).
`enclose(width, work)` bisects the stored interval's root by the certified sign. `toString()` is
`root(x^2 - 2, 1)≈1.414214` (polynomial, 0-based index, bracket midpoint; the digits are **not certified** and labelled so in
the docs), `toTex()` analogous, `toJSON()` is `{kind: 'algebraic', coefficients: ['-2','0','1'], index: 1}` (bigints as
decimal strings; the bracket is derived, not stored).

**Install group and revivers (answer to R1-A).** New group `symbolicjs/inequalities` (`inequalitiesDependencies`, subpath
`./inequalities`, in `all`, depending on `algebra` and later `solve`), whose **one** factory `createRealSetEndpoints` owns the
frozen, null-prototype map `math.realSetEndpoints = {algebraic: {create, reviver}}` (E4.1c extends this factory).
`algebraicRoot` and `AlgebraicEndpoint`, `RealSetComparisonError`, `EndpointBudgetError` and `inequalitiesDependencies` are
public exports. `RealSet.fromJSON(json, math, options?)` reads the map with **own-property checks** only when the document
contains a non-core endpoint kind (`'__proto__'` as a kind is an unknown kind); an unknown kind, or a known kind with no
reviver on that `math`, is a `TypeError` naming it. `RealSetEndpointJSON` is an open type; `version: 1` stays (additive kinds).
The reviver validates untrusted input **before** any heavy work: coefficients as decimal-integer strings with a degree bound
(256) and a 4096-bit bound (as the exact-rational reader), then primitive, positive leading coefficient, degree ≥ 2, `index` a
safe non-negative integer, then irreducibility (budgeted) and `index <` the number of real roots (`RangeError`).
`realSetEndpoints` goes through the collision test and `public-api.json`.

**Export status.** `defineExtensionEndpoint` is internal (not in `public-api.json`); the dispatcher tests, the bundle stub and the
type check use the internal path.

**Packaging.** `src/sets/extension.ts` (brand, `WorkCounter`, dispatcher), `src/inequalities/algebraic-endpoint.ts`,
`src/dependencies/inequalities.ts`, `src/entries/inequalities.ts`, `package.json` export, `all`, `public-api.json`,
`module-map.json`, `docs/api.md` (Real sets: algebraic endpoints, budgets, errors), CHANGELOG. `scripts/verify-bundle.mjs`: the
`core RealSet` row now excludes `algebra/real-roots.js`, `algebra/univariate.js`, `algebra/squarefree.js` and
`algebra/root-count.js` and exercises the dispatcher with a core-branded stub and the reviver lookup; a new `inequalities` row
excludes the solvers and the calculus modules, with its own budget.

**Decision 1 amendment (dated 2026-11-29, E4.1b).** The exact algebraic endpoint is the pair (primitive irreducible integer
polynomial of degree ≥ 2 with positive leading coefficient, 0-based index among its distinct real roots), not
(square-free polynomial, isolating interval); the printed bracket is derived from it. The public set operations and
predicates throw `RealSetComparisonError` on a comparison the budget cannot decide (extending decision 1's constructor
`RangeError`); internal operations never throw and return `partial`.

**Acceptance (independent oracles).**
1. The epic's computational acceptance: `-sqrt(2)` and `+sqrt(2)` from `x^2 - 2` are unequal and ordered; the positive root from
   `x^2 - 2`, `(x^2 - 2)*(x - 5)` and `2*x^2 - 4` are equal endpoints and equal sets; one root of a reducible `f` selects the
   right irreducible factor through `isolating`; an `isolating` interval holding two roots, or none, is a `RangeError`.
2. Order against **exact references**: squares and Vieta (`(7/5)^2 < 2 < (99/70)^2`; golden-ratio conjugates; `cbrt(2)` against
   `5/4`); the **exact midpoint of the stored bracket** compared at a small budget is decided (the dyadic livelock regression);
   two brackets sharing a dyadic endpoint are decided; a seeded random family of integer polynomials against an independent
   BigNumber Newton with a certified bound.
3. **Forced budgets (sweep):** concrete close roots `x^2 - 2` and `10^24*x^2 - (2*10^24 + 1)` (a test asserts irreducibility)
   compared at budgets from 0 up to the sufficient value: every outcome is `'undecided'` or the correct order, never a throw
   or `0`, and once decided it stays decided at every larger budget; public operations throw `RealSetComparisonError`.
4. **Partial construction against independent truth:** stub extension endpoints with hidden exact rational values and wide
   enclosures (`'undecided'` below a set budget), including a stub whose value equals another operand's rational enclosure end, and one equal to a rational inside its enclosure: for random operand pairs and each of `union`, `intersect`,
   `difference`, `complement`, the complete cell oracle (every endpoint of truth, `inside` and `undecided`, plus a rational
   strictly inside each cell between consecutive endpoints, and every extension endpoint itself) shows `inside ⊆ truth ⊆
   inside ∪ undecided`, the two disjoint, rational endpoints only, normal-form validated, and the **tightness invariant**
   `undecided ⊆ ⋃ enclosures of the operands' extension endpoints`; a chain a~b, b~c undecided, a<c decided is covered.
5. Determinism and operand order: for `union`, `intersect` and `equals` on the forced-budget fixtures, `(A, B)` and `(B, A)`
   give the same status and the same denoted set and charge the same work; for `difference` and `isSubsetOf` determinism is
   checked by repeated runs and `A \ B` against `A ∩ ¬B` under the pair algebra; single-operand operations run at budget 0 without
   comparing. A soundness oracle covers the three-valued internal `contains`, `isSubsetOf` and `equals`: `true` or `false` only
   when the hidden truth agrees.
6. Dispatcher: a spy shows `enclose` is never called for a strictly disjoint stored-enclosure pair; exact antisymmetry; two
   different stub kinds compare through enclosures; a JSON-shaped endpoint passed to `RealSet.interval` is a `TypeError`; a
   stub is assignable to `RealSetEndpoint` (`test/public-api.types.ts`).
7. Canonical form, JSON and revivers: equal sets built from different descriptions, orders and refinement states have equal
   JSON; the reviver rejects non-primitive, non-irreducible, negative-leading, degree-one, out-of-range, oversized and
   malformed documents, an unknown kind (including `'__proto__'`), an unknown version and a `math` without
   `realSetEndpoints`; a set built with a large `maxWork` revives with the same `maxWork`.
8. **Mutation checks by hand once:** overlapping enclosures treated as equal; a `partial` that drops `undecided`; a bound moved
   the wrong way (`under` moved outward); the enclosure-first rule skipped; a closed-interval stop rule in the rational
   refinement. The bracket's identity across the three descriptions of acceptance 1 and after a JSON round trip is asserted
   (`enclosure()` is identical).
9. Targeted: `test/real-set.spec.ts`, the new `test/real-set-algebraic.spec.ts`, `test/real-roots*.spec.ts`,
   `test/factory-groups.spec.ts`, `test/migration-baseline.spec.ts`, `test/public-api.types.ts` through `npm run typecheck`,
   `npm run build`, `npm run test:bundle`, `npm run test:pack`, then the full gate.

#### E4.1c Certified transcendental constants (revised after review 12)

Scope: a third endpoint kind, `'constant'`, for `pi`, `exp(r)` (so `e = exp(1)`) and `log(r)` for rational `r`, with certified
rational enclosures by exact integer interval arithmetic. It plugs into the E4.1b seam unchanged and is registered in the same
`createRealSetEndpoints` factory (`math.realSetEndpoints.constant`), in `src/inequalities/constant-endpoint.ts`. Review 12
(2026-11-29, on `e016f93`) returned **revise**; the text below folds items 1 to 12. Items 1, 2 and 5 adopt the architect's option
(a) (directed rounding per operation) literally and add a retry-or-null width check; they were implemented without a second pass
because the zero-guard harness of acceptance 7 tests them empirically and independently of this text (recorded here).

**Claim (principles 1, 4, 5).** A constant endpoint denotes one real number; order against any endpoint is decided only by disjoint
certified open enclosures; `sameValue` is `true` only for an identical canonical form. `toJSON` is a function of the representation
(review 9 R1-E); canonicity acceptance covers rationals and algebraic endpoints only.

**Canonical forms and `sameValue` (item 3).** `pi`; `exp(r)`, `r` a reduced nonzero rational with `|r| ≤ 1024`; `log(r)`, `r` a reduced
positive rational other than 1 (numerator and denominator ≤ 1024 bits). `exp(0)` and `log(1)` collapse to the rationals 1 and 0.
`sameValue(a, b)`: `true` for identical forms; `false` for the same name with distinct arguments (exp and log are injective) and for
`pi` against `log(s)` (e^π is transcendental by Gelfond–Schneider, so π ≠ log s for rational s); **`undefined`** for `pi` against `exp(r)`
(whether ln π is rational is open) and `exp(r)` against `log(s)` (open without Schanuel), so equality there falls to the
comparator. Against rational and algebraic endpoints the dispatcher's comparator is used (option (a) of item 10, recorded: `equals`
terminates by value, because `pi`, `exp(r)` (r ≠ 0) and `log(r)` (r ≠ 1) are transcendental by Lindemann–Weierstrass and
Hermite–Lindemann, but can throw `RealSetComparisonError` at the budget). "Terminates by value" is a theorem only against rational and
algebraic endpoints; for `pi`/`exp` and `exp`/`log` pairs it rests on the values actually differing and ends `'undecided'` otherwise.
Not representable (typed `RangeError` naming the supported names): `log` of an algebraic number, `q·log r`, sums, `atan`, `sqrt(r)·pi`;
a consumer (E4.4) must return `unsupported`, never an approximation. An extra argument to `'pi'` or `'e'` is a `TypeError`.

**Enclosure arithmetic (items 1, 2; principles 1, 5, 8).** Working numbers are intervals `[lo, hi]` of `BigInt` scaled by `2^p`, and
**every operation rounds outward**: addition is exact; multiplication or division by a rational constant `n/d` uses `floor` for the new
`lo` and `ceil` for the new `hi` (sign-aware); interval multiplication (the `exp` squarings) takes the four products and floors the
minimum, ceils the maximum, and is correct for intervals that contain zero. Containment of the true value therefore holds **by
construction** for every `p`, with no guard-bit accounting; precision only affects width.
- `atan(1/n)`: terms `t_{j+1} = t_j / n²`, contribution `t_j/(2j+1)` with alternating signs, truncated when `t_j.hi < 1` (one unit),
  remainder bounded by the first omitted term `ceil(t_{N+1}.hi/(2N+3))`, added as `±` (sound for a strictly decreasing alternating
  series). `pi = 16·atan(1/5) − 4·atan(1/239)` (Machin).
- `exp(x)`, `|x| ≤ 1/2`: `t_{j+1} = t_j·x/(j+1)`, remainder `2·|t_{N+1}|` bound (Taylor: `e^ξ < 2`, `|x| ≤ 1/2`). General `r`: the smallest
  `k ≥ 0` with `2|r| ≤ 2^k`, `exp(r) = exp(r/2^k)^(2^k)` by `k` interval squarings (interval squaring floors the low product and ceils the
  high one).
- `log(r)`: unique integer `k` with `2^(2k−1) ≤ r² ≤ 2^(2k+1)` (so `m = r/2^k ∈ [1/√2, √2]`; `k` is unique because `√2` is irrational; tested
  exactly by integer powers), `x = (m−1)/(m+1)` with `|x| ≤ 3 − 2√2 < 1/5`, `log r = k·log 2 + 2·atanh(x)`, `log 2 = 2·atanh(1/3)`,
  `atanh(x) = Σ x^(2j+1)/(2j+1)` truncated when the term's `hi < 1` unit, remainder `≤ |t_{N+1}|/(2N+3)·(1/(1−x²))` bounded with `25/24` for
  `|x| ≤ 1/5` and `9/8` for `1/3`.
- **Working precision** `p ≥ ⌈log₂(1/w)⌉ + magnitude bits (exp(r), r > 0: ⌈1.4427·r⌉) + k (squarings) + ⌈log₂ |k_log|⌉ + 16`, the multiplier
  `16` (Machin) and `|k|+2` (log) being covered by the `⌈log₂⌉` and constant terms. **After computing, `hi − lo ≤ w` is checked exactly**; on
  failure retry with `p += 32` (deterministic, charged) up to the cap, then `null`. The dispatcher is never handed an over-wide interval.
- **Strictness:** the closed bound `[lo, hi]` contains the value and, because the value is transcendental and the ends are dyadic
  rationals, strictly (the ends are returned as the open interval). Tiny values (`exp(−1000)`) may have `lo = 0`: sound, strict and ordered
  correctly against the rational 0.
- **Reach and the 4096-bit cap:** `normalizeRational` bounds the ends to 4096 bits, so an enclosure needs `magnitude bits + p ≤ 4096`
  (reachable width about `2^−(4096 − guard − magnitude bits)`); beyond it `enclose` returns `null` (`'undecided'`), never throws. The
  dispatcher's own cap is on the width's denominator, not on the ends.
- **Work (item 4):** `L` units for an add, shift or division of an `L`-limb (64-bit) number by a word-size integer; `L·M` units for an
  `L×M` multiplication or division; charged **before** each operation; the first `false` stops and `enclose` returns `null`. No cache across
  calls (each call recomputes from the canonical form, so work is identical fresh or reused). Calibration is measured and recorded (`pi`
  at 4096 bits is above the 100,000 comparison default; the acceptance fixtures decide under the defaults).
- `enclosure()` is the stored 10⁻⁷ enclosure computed at construction (a function of the canonical form), under the construction budget.

**API (items 7, 9, 11).** `transcendentalConstant('pi' | 'exp' | 'log' | 'e', argument?, {maxWork?})` (`'e'` is `exp(1)` and serialises
identically), `argument` read by the shared exact reader, returning a `RealSetEndpoint`. The shared construction-budget error is renamed
**`EndpointBudgetError`** (`code: 'budget'`, no alias; unreleased, so free) everywhere (E4.1b text included). Printing `pi`, `exp(1/2)`,
`log(2)` with `≈` digits (not certified); `toJSON` has the fixed key order `kind`, `name`, then `argument: {numerator, denominator}` (decimal
strings), which the dispatcher's canonical key and same-key `0` shortcut compare. The reviver checks the exact key set per name (`pi` has no
`argument`), names by strict equality against a fixed list (`'__proto__'` is unknown), the grammar `-?(0|[1-9]\d*)` and a positive denominator,
the bit and `exp` bounds before any heavy work, **rejects** a non-reduced argument (`RangeError`), and rejects `exp(0)`, `log(1)` and
`log(r ≤ 0)` (a reviver must not return a core endpoint).

**Revival budget fix (item 8, an E4.1b defect).** `RealSet.fromJSON` passes its `WorkCounter` to every reviver and each reviver charges it
(the algebraic reviver through its `PolynomialWork` adapter), so `{maxWork}` covers the whole call; test: a multi-endpoint document against a
total budget.

**Acceptance (independent oracles).**
1. **Zero-guard harness (items 1, 5):** an internal `seriesEnclosure(name, argument, precisionBits, terms)` that applies the outward rounding with **no guard bits and
   a fixed term count**, swept over `p` in 8..64 and `N` in 1..6 for every series (`atan(1/5)`, `atan(1/239)`, `atanh(1/3)`, `exp(x)`, the `k`
   squarings, `k·log 2` with large `|k|`): the oracle value (a separate `create(all, {number: 'BigNumber', precision: 130})` instance, treated as the interval
   `v ± 10^−110`) must lie strictly inside `(lo, hi)` (an overlap is inconclusive, not a pass). Dropping a remainder, flipping its side, using `lo²` for
   the high end, or not scaling by `|k|` fails for some `(p, N)`.
2. **Public `enclose` against the oracle:** a seeded family of arguments (`1/2`, `2`, `10`, `1/1000`, `123456/789`, `-3/2`, `7/3`, `log(1 + 10^−30)`, `log(2^k)` with
   `x = 0`, `log(140/99)` and `log(99/70)` on both sides of `√2`, `exp(±1000)`): value strictly inside, width ≤ requested from 10⁻⁷ to 10⁻⁶⁰ and
   width ≥ w/2^g (a wasted-precision check, `g` stated), widths near the 4096-bit reach return `null`, never throw.
3. **Order against exact references:** `69/100 < log 2 < 7/10`, `pi` between `31415926/10^7` and `31415927/10^7`, `exp(1)` between `2718281/10^6`
   and `2718282/10^6`, `pi` against `22/7` and `355/113`, `log(2)` against `sqrt(2)`, `exp(1)` against `log(15)`, in both argument orders under the defaults.
4. **Equality discipline and close pairs:** `sameValue` unit tests (`pi`/`exp` and `exp`/`log` are `undefined`, `pi`/`log` is `false`, same name distinct argument
   `false`, identical `true`); `'e'` and `exp(1)` have identical JSON; `exp(0)` and `log(1)` are the rationals; close pairs ordered with enough work and `'undecided'`
   with little, never `0`: `pi` against `exp(11447298858494/10^13)` (about 10⁻¹³ apart, same kind), a close `exp`/`log` pair, `log(1 + 10^−30)` against
   `log(1 + 2·10^−30)` (`equalEndpoints` is `false` with no comparison, the order decided at round 3), `pi` against `3141592653589793/10^15`; `equals` between sets
   differing only in `log(2)` against a very close algebraic endpoint (terminates by value, may throw `RealSetComparisonError` at a tiny budget).
5. Budget sweep (monotone, never a throw or `0`), public operations throw `RealSetComparisonError`, construction and revival respect `maxWork` including the
   multi-endpoint revival total.
6. Sets: `RealSet.interval(log(2), pi)`, unions and complements with algebraic endpoints, the stub cell-oracle machinery with real constants (values known to 100 digits),
   operand-swap determinism, JSON round trip through `fromJSON(json, math)`; reviver hardening (extra keys, unknown name, argument grammar, signs, non-reduced, bounds,
   `'__proto__'`).
7. **Mutation checks by hand once** (against the zero-guard harness and the public paths): an inward final rounding step, a dropped remainder, `sameValue` that treats
   `log(2)` and `log(3)` as the same, and `sameValue` returning `false` across `pi`/`exp`.
8. Packaging: `transcendentalConstant`, `ConstantEndpoint`, `ConstantName` in `src/entries/inequalities.ts` and `public-api.json`, `module-map.json`, `docs/api.md`, CHANGELOG,
   `docs/algorithm-sources.md` (Machin, the three remainder bounds, Lindemann, Hermite–Lindemann, Gelfond–Schneider), `math.realSetEndpoints.constant` asserted in
   `test/factory-groups.spec.ts` (no new `math.*` name), `test:pack` importing `transcendentalConstant`; the `core RealSet` bundle row also excludes
   `inequalities/constant-endpoint.js`, and the `inequalities` row is re-baselined against the stated expected delta (about +10 KB) with 10% headroom; `test:benchmark` run
   (series cost is performance-sensitive).
9. Targeted: `test/real-set-constants.spec.ts`, `test/real-set-algebraic.spec.ts`, `test/real-set.spec.ts`, `test/factory-groups.spec.ts`, `test/migration-baseline.spec.ts`,
   `test/public-api.types.ts` through `npm run typecheck`, `npm run build`, `npm run test:bundle`, `npm run test:pack`, `npm run test:benchmark`, then the full gate.

### E4.2 `domainOf`

- Extract the target-dependent domain obligations from `src/core/definedness.ts`. Implement a shared primitive that solves supported polynomial sign/zero constraints using E2's root isolation. Its inputs are polynomials and it does not call `domainOf` or public `solveInequality`. E4.2 intersects the primitive’s results for all supported obligations on the original expression. E4.3 reuses the primitive on the normalized rational form and the already-extracted obligations. Additional function-domain rules may only reduce to a strictly simpler supported obligation.
- Unknown functions give `unsupported`.
- Tests: `1/(x-1)`, `sqrt(4 - x^2)`, `log(x^2 - 1)` and `asin(x/2)`.

### E4.3 Polynomial and rational inequalities

The method is a sign chart:

1. Capture definedness of both original operands before normalization. Carry every exclusion from the original denominators through `together`.
2. Use the shared polynomial primitive to isolate **all** real zeros and poles and certify their ordering. Include cancelled holes, even-multiplicity roots, and interval boundaries. A cell receives one exact sign only after root counts and continuity certify constant sign throughout it.
3. Classify each boundary point by its original domain and comparison, then assemble the set. An unresolved order or gap yields a conservative incomplete outcome. Sample agreement cannot establish the partition.

- Parameters: allowed only when every root is parameter-free, or the root order is
  proven under the assumptions. Otherwise the result is `unsupported` with reason
  `parametric-endpoints`.
- Cross-check the partition against exact rational evaluations in its open cells and independently classify isolated endpoints. Test the solved regions against known sets.
- Tests:
  - `x^2 - 1 > 0`;
  - `(x-1)/(x+2) <= 0`;
  - `x^5 - x > 0` with exact roots, and a degree-five factor whose real root needs an isolating interval;
  - a strict inequality with a double root;
  - checks against brute-force rational sampling.

### E4.4 Inequalities through monotone functions

- An isolation-style rule pack for inequalities that tracks direction:
  - adding and subtracting keep the direction;
  - multiplying or dividing by an expression of known sign keeps or flips it
    (otherwise the inequality is split by sign, within a branch budget);
  - an increasing function (E1.2 facet) applies its inverse, intersected with the
    function's domain;
  - a decreasing function flips the direction;
  - `abs(u) < c` becomes `-c < u < c`, and `abs(u) > c` becomes `u < -c ∪ u > c`;
  - an even power with a known-sign side uses `abs`.
- Falls back to E4.3 when the result is polynomial or rational.
- Tests: `exp(x) > 2`, `log(x - 1) <= 0`, `sqrt(x) < 3`, `abs(2x - 1) >= 3`,
  `1/x > 2`.

### E4.5 Critical points and classification

- Isolate derivative zeros on the original domain. Include domain boundaries and points where the derivative rule has no conclusion as candidates, with their origins recorded. Failure of a sufficient differentiability condition leaves the derivative at that point undecided.
- Classification:
  1. the second-derivative test at a proven interior stationary point when its hypotheses hold and the sign is decided;
  2. otherwise the sign change of `f'` from the E4.3 sign chart of `f'`;
  3. otherwise `unknown`.
- Return the point origin and classification specified below. Require separate evidence for an extremum or for `neither`. Inconclusive candidates remain `unknown`.
- A parametric derivative zero set (for example trigonometric) gives `partial` with
  the families recorded.
- Tests: `x^3 - 3x`, `abs(x)` (non-differentiable minimum), `x^4` (higher-order
  test), and `x*exp(-x)`.

### E4.6 Monotonicity and convexity intervals

- `monotonicity` is the sign chart of `f'` on the domain; `convexity` is the sign
  chart of `f''`.
- Return the maximal intervals specified below. Retain distinct adjacent intervals when the property fails at their shared boundary.
- Works when `f'` or `f''` reduces to E4.3 or E4.4 forms; otherwise `unsupported`.
- Tests: polynomials, `exp(-x^2)`, `log(x)` and `1/x`.

## Verification and release

- Full gate per chapter.
- Epic close:
  - CHANGELOG `0.11.0`;
  - `docs/api.md` "Real sets and inequalities";
  - `docs/algorithms.md` (sign charts, direction tracking);
  - conformance fixtures;
  - bundle budgets.

## Computational acceptance

Apply [principles 1, 3, 4, 5 and 8](../computational-principles.md). Compare equivalent factorizations and Boolean operand orders across successful and unresolved results. Isolate `-sqrt(2)` and `+sqrt(2)` from the same polynomial; ensure they compare unequal. Represent the positive root using two polynomials sharing that factor and prove equality for the matching root. Force a small refinement budget for close distinct roots and verify there is no false equality or complete partition.

## Risks

- **Exact root ordering** across endpoint representations. Refine certified enclosures within budget. Return `partial` only when the known and undecided regions have sound enclosures; otherwise return `limit` on exhaustion.
- **`RealSet` endpoint equality for radicals** (`sqrt(2)` against `2/sqrt(2)`). Use
  E1.5 normalization, then exact difference sign.
- **Silent loss of solutions when a sign split is skipped.** Every unhandled sign
  case is `unsupported`, never dropped.

### Review record

| Date | Revision | Reviewer | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | E4.1a draft (working tree on `827ba3d`), review 8 | symbolicjs `architect`, Claude Code | revise (R1–R10; R1 needs a second pass) | folded in the revised E4.1a; the number reading follows the library convention (shortest decimal), no exception recorded |
| 2026-11-29 | E4.1b draft (working tree on `165990f`), review 10 | symbolicjs `architect`, Claude Code | revise (items 1–8; items 1 to 3 need a second pass) | folded in the revised E4.1b; deviation from R1-C's cluster closure recorded with its cost |
| 2026-11-29 | E4.1c draft (working tree on `e016f93`), review 12 | symbolicjs `architect`, Claude Code | revise (items 1–12; items 1, 2, 5 asked for a second pass) | folded; items 1, 2, 5 adopt option (a) literally and are verified by the zero-guard harness instead of a second pass (recorded) |
| 2026-11-29 | E4.1b revised, review 11 (second pass, items 1 to 3) | symbolicjs `architect`, Claude Code | proceed with folds (items 1–8, no further pass) | folded: closedness convention (under closed, over open), dispatcher rounds and termination, canonical bracket, budget units and phases, acceptance fixes, raw-input order, `equalEndpoints` across kinds, internal `defineExtensionEndpoint` |
| 2026-11-29 | E4.1a second pass, review 9 | symbolicjs `architect`, Claude Code | revise (R1-A to R1-F, R2 fixes) | R2 fixes, R1-E and the line-33 table fold adopted; **R1-A to R1-D deferred to E4.1b by scope narrowing** (no publication before 0.11.0), recorded here for the maintainer; the narrowed plan is implemented without a third pass because it removes the contested surface and adds none |

## Review decisions (binding)

1. **Exact algebraic endpoints and one comparator.**
   - A root of an irreducible factor with no radical form is exact: the pair
     (square-free integer polynomial, isolating rational interval) from E2.7. It is
     marked exact, printed with a bracket approximation, and never makes a result
     `partial`. It is internal data, not RootOf.
   - The `RealSet` comparator covers every endpoint kind:
     - rationals: exact comparison;
     - algebraic numbers: disjoint certified intervals prove order. For overlapping intervals, equality requires an isolated root of the polynomial gcd certified to be the represented root in both intervals. A shared polynomial factor alone proves nothing about which roots were selected. Refine or count roots until equality or strict order is certified, subject to the budget;
     - transcendental closed constants (`log(2)`): a certified interval enclosure
       with bounded precision escalation.
   - A bounded undecided comparison permits `partial` with disjoint `inside: RealSet` and `undecided: RealSet` covering all possible solutions between them. If sound regions cannot be represented, return `limit`.
   - The public `RealSet` constructor may throw a `RangeError` on incomparable
     endpoints. Internal operations and the `interval` intersection never throw.
2. **Monotonicity and convexity return maximal intervals** (`readonly Interval[]`
   for `increasing`, `decreasing`, `convex` and `concave`), not one union.
   - Merge across an isolated zero of f′ where f is continuous: x³ is increasing on
     ℝ.
   - Endpoints are closed where f is defined and continuous.
   - Never merge across a pole or a discontinuity.
3. **E4.4 soundness:**
   - **Range clamping:** an E1 range facet (infimum and supremum, and whether each
     is attained) splits on where c lies relative to the range. `sqrt(x) > -1` is
     [0, ∞) and `atan(x) < 2` is ℝ. A symbolic c returns `unsupported`.
   - **Strict monotonicity:** `'increasing'` means strict on the domain. Inverses
     come from the isolation rule pack, the single owner.
   - **Multiplying by an expression:** keep or flip the direction only for a
     strictly positive or strictly negative multiplier. A sign split includes the
     zero case, evaluated separately.
   - **Even powers:** `u^2 < c` is empty when c < 0, and `abs(u) < sqrt(c)` when
     c ≥ 0. `u^2 > c` is the whole domain when c < 0.
   - **Domain:** every chain intersects with `domainOf` of the original inequality
     (both sides).
4. **E4.3:**
   - Intersect with the **original** domain. Internal `together` and `solveEquation` calls
     run in canonical `'all'` mode, so `(x-1)/(x-1) > 0` excludes 1.
   - Roots are ordered with the comparator from decision 1.
   - Every order and sign decision involving parameters must be proven under the
     assumptions; otherwise `unsupported`. `a*x > 0` needs the sign of `a`.
   - Generic mode moves only zero-set exclusions to `assumed`.
5. **Result shapes:**

   ```ts
   {kind: 'set', target, value: RealSet, conditions, assumed?, steps?}
     | {kind: 'partial', target, inside, undecided, reason}
     | unsupported
     | limit
   ```

   - The `unsupported` reasons are `parametric-endpoints`, `not-univariate`,
     `unsupported-function`, `trigonometric` and `undecided-order`.
   - `CriticalPointsResult` is defined in full (points, conditions, `assumed`;
     `partial` with families; `unsupported`; `limit`).
   - Each point carries `origin: 'stationary' | 'derivative-unestablished' | 'boundary'`.
     E3 conditions are sufficient, not necessary, so a condition boundary is not
     labelled non-differentiable.
   - Classification is `minimum | maximum | neither | unknown`. Inflection belongs to
     `convexity`.
6. **Placement:**
   - The `RealSet` class (rational and infinite comparison, with a pluggable
     comparator) goes in `symbolicjs/core`.
   - `solveInequality`, `domainOf`, and the algebraic and transcendental
     comparators go in a new group, `symbolicjs/inequalities` (depends on `solve`
     and `algebra`), registered by injection.
   - `criticalPoints`, `monotonicity` and `convexity` live in `analysis`, as specified by the roadmap install-group graph.
7. **Parameters:** endpoints whose order the assumptions do not decide give
   `unsupported` in E4. There are no ad-hoc conditional sets.
8. **Input and JSON:**
   - On the common defined domain, chained `a < x < b` is an intersection. Evaluate `!=` as the original common domain minus the complete equality set. In particular, `1/x != 0` excludes 0, and `(x-1)/(x-1) != 1` is empty. An incomplete equality search cannot produce a complete complement.
   - For supported `and`/`or` compose certified truth, falsity and undecided regions on the declared predicate domain. In a conjunction a known false decides the result; in a disjunction a known true decides it. Otherwise propagate unresolved operands. Return `limit` or `unsupported` when a sound partial set cannot be represented. Preserve the declared common domain (undefined operands are not false); exercise both operand orders, including overlapping unresolved regions.
   - `RealSet` is a plain immutable class with `toJSON` and
     `RealSet.fromJSON(json, math)`. It is not registered as a MathJS type.
9. **Verification:**
   - Exact rational evaluation at sample points is a runtime check for polynomial
     and rational inequalities.
   - For transcendental inequalities, sampling is a test oracle only.

**Amendment to decision 1 (2026-11-29, E4.1b):** the exact algebraic endpoint is the pair (primitive irreducible integer
polynomial of degree ≥ 2 with positive leading coefficient, 0-based index among its distinct real roots); the isolating
bracket is derived and printed, not part of the identity. The public set operations and predicates throw
`RealSetComparisonError` on a comparison the budget cannot decide; internal operations never throw and return `partial`.

**Optional:** a general continuity sign chart (complete zero set, plus domain and
discontinuity points, then one certified sign per piece), for `f(x) > g(x)` with the
target on both sides.

