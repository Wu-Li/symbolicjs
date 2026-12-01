# SymbolicJS function reference

Use `math.help('functionName')` in JavaScript or `help("functionName")` in a MathJS parser. Each page below follows the MathJS help layout with syntax, examples and related functions. Run the lines of a multi-line example in order in the same parser. The examples assume the full SymbolicJS install and the standard MathJS configuration. See the [API guide](api.md) for selective installs, result variants and operation limits.

Unless specified otherwise, an expression is a MathJS node or source string, and a variable is a symbol name supplied as a string. For vector operations, pass an ordered array of symbol names. Inside the parser, `matrix(["x", "y"]).toArray()` creates a JavaScript array independent of the MathJS matrix configuration. The descriptions indicate how to read each result. Check the result kind and conditions before using an answer in another calculation.

## Equations

### EqualityNode

MathJS node holding the two sides of a symbolic equality. Construct it with new in JavaScript, or use parseEquation with =:= when that parser is installed. Compiling the node compares its sides. The example also uses parseEquation.

**Syntax**

```text
new EqualityNode(lhs, rhs)
```

**Parameters**

| Name | Description |
| --- | --- |
| `lhs` | Left MathJS node. |
| `rhs` | Right MathJS node. |

**Returns** · `EqualityNode`

**Examples**

```text
parseEquation("x + 1 =:= 3").compile().evaluate({x: 2})  # true
```

**See also**

[parseEquation](#parseequation), [equationSymbols](#equationsymbols)

### parseEquation

Parses a string containing one top-level =:= into an EqualityNode. Each side is a MathJS expression. Ordinary = denotes assignment in the MathJS parser.

**Syntax**

```text
parseEquation(expression)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | A string with exactly one top-level `=:=`. |

**Returns** · `EqualityNode`

**Examples**

```text
parseEquation("x + 1 =:= 3")  # x + 1 =:= 3
```

**See also**

[equationSymbols](#equationsymbols), [solveEquation](#solveequation)

### equationSymbols

Lists free symbols from both sides of an EqualityNode, in sorted order. Function names and installed names are excluded by the instance lookup. The example also uses parseEquation.

**Syntax**

```text
equationSymbols(equation)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |

**Returns** · `readonly string[]`

**Examples**

```text
equationSymbols(parseEquation("sin(x) =:= y + pi"))  # x,y
```

**See also**

[parseEquation](#parseequation), [solveEquationForAll](#solveequationforall)

### canonicalizeParametricFamilies

Normalizes integer parameter names and deduplicates equivalent families while preserving their conditions. Optional usedSymbols reserves names already in use.

**Syntax**

```text
canonicalizeParametricFamilies(families)
canonicalizeParametricFamilies(families, usedSymbols)
```

**Parameters**

| Name | Description |
| --- | --- |
| `families` | Array of `ParametricFamily` records. |
| `usedSymbols` | Optional names reserved during renaming. |

**Returns** · `readonly ParametricFamily[]`

**Examples**

```text
family = {value: parse("k*pi"), parameters: matrix([{name: "k", domain: "integer"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: "proven"}}
canonicalizeParametricFamilies(matrix([family, family]).toArray())
```

**See also**

[instantiateFamily](#instantiatefamily), [materializeSolutions](#materializesolutions)

### instantiateFamily

Substitutes one safe integer for each named parameter of a family and returns the specialized MathJS node. For bounded enumeration with condition checks, use materializeSolutions.

**Syntax**

```text
instantiateFamily(family, assignments)
```

**Parameters**

| Name | Description |
| --- | --- |
| `family` | A `ParametricFamily` record. |
| `assignments` | Record mapping parameter names to safe integers. |

**Returns** · `MathNode`

**Examples**

```text
family = {value: parse("k*pi"), parameters: matrix([{name: "k", domain: "integer"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: "proven"}}
instantiateFamily(family, {k: 2})  # 2 * pi
```

**See also**

[canonicalizeParametricFamilies](#canonicalizeparametricfamilies), [materializeSolutions](#materializesolutions)

### materializeSolutions

Enumerates supported integer families in a finite real interval. The interval uses lower and upper, with optional lowerClosed and upperClosed. The solve result reports the scope and completeness.

**Syntax**

```text
materializeSolutions(result, interval)
materializeSolutions(result, interval, scope, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `result` | A parametric or partial solve result containing families. |
| `interval` | Finite real interval with `lower`, `upper`, and optional endpoint inclusion flags. |
| `scope` | Optional values for free symbols when checking the enumerated solutions. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
family = {value: parse("k*pi"), parameters: matrix([{name: "k", domain: "integer"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: "proven"}}
result = {kind: "parametric", target: "x", domain: "real", completeness: "complete", families: matrix([family]).toArray()}
materializeSolutions(result, {lower: -1, upper: 4}).kind  # "finite"
```

**See also**

[instantiateFamily](#instantiatefamily), [solveEquation](#solveequation)

### verifyParametricFamily

Checks a family against the original equation at selected integer parameters. Sampling can find a counterexample or leave verification inconclusive. The example also uses parseEquation.

**Syntax**

```text
verifyParametricFamily(equation, variable, family)
verifyParametricFamily(equation, variable, family, integers)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `family` | A `ParametricFamily` record. |
| `integers` | Array of sample integers. Defaults to `[-2, -1, 0, 1, 2]`. |

**Returns** · `VerificationResult`

**Examples**

```text
family = {value: parse("k*pi"), parameters: matrix([{name: "k", domain: "integer"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: "proven"}}
verifyParametricFamily(parseEquation("sin(x) =:= 0"), "x", family).status  # "inconclusive"
```

**See also**

[instantiateFamily](#instantiatefamily), [solveEquation](#solveequation)

### solveEquation

Solves an equation for one variable using installed strategies. Inspect kind for finite solutions, families, identities, contradictions, partial coverage or limits. Options include domain and assumptions. These examples use the polynomial strategy.

**Syntax**

```text
solveEquation(equation, variable)
solveEquation(equation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode` or an equation string with a top-level `=:=`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
solveEquation("x^2 =:= 4", "x").kind  # "finite"
solveEquation("x^2 =:= 4", "x", {assumptions: matrix(["x > 0"]).toArray()}).solutions[1].value  # 2
```

**See also**

[parseEquation](#parseequation), [solveEquationForAll](#solveequationforall), [polynomialSolve](#polynomialsolve)

### solveEquationForAll

Solves the same equation separately for each free variable. Returns a read-only map keyed by variable name. Use solveSystem for simultaneous equations. This example uses the isolation strategy.

**Syntax**

```text
solveEquationForAll(equation)
solveEquationForAll(equation, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode` or an equation string with a top-level `=:=`. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `ReadonlyMap<string, SolveResult>`

**Examples**

```text
solveEquationForAll("x + y =:= 3").get("x").kind  # "finite"
```

**See also**

[equationSymbols](#equationsymbols), [solveEquation](#solveequation), [solveSystem](#solvesystem)

### isolateEquation

Reverses supported operations along a single occurrence of the target, keeping branch conditions. The example also uses parseEquation.

**Syntax**

```text
isolateEquation(equation, variable)
isolateEquation(equation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
isolateEquation(parseEquation("x + 1 =:= 3"), "x").kind  # "finite"
```

**See also**

[parseEquation](#parseequation), [solveEquation](#solveequation)

### polynomialSolve

Solves supported polynomial equations in the target. Exact factorization preserves multiplicities and numeric searches report partial coverage. The example also uses parseEquation.

**Syntax**

```text
polynomialSolve(equation, variable)
polynomialSolve(equation, variable, options)
polynomialSolve(equation, variable, options, maximumDegree)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |
| `maximumDegree` | Optional polynomial degree bound. |

**Returns** · `SolveResult`

**Examples**

```text
polynomialSolve(parseEquation("x^2 =:= 4"), "x").kind  # "finite"
```

**See also**

[parseEquation](#parseequation), [solveEquation](#solveequation)

### trigonometricSolve

Solves supported isolated trigonometric equations as integer-parameter families. The example also uses parseEquation.

**Syntax**

```text
trigonometricSolve(equation, variable)
trigonometricSolve(equation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
trigonometricSolve(parseEquation("sin(x) =:= 0"), "x").kind  # "parametric"
```

**See also**

[parseEquation](#parseequation), [solveEquation](#solveequation)

### compoundTrigonometricSolve

Rewrites supported compound trigonometric equations into forms the installed algebraic and trigonometric strategies can solve. The example also uses parseEquation.

**Syntax**

```text
compoundTrigonometricSolve(equation, variable)
compoundTrigonometricSolve(equation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
compoundTrigonometricSolve(parseEquation("sin(x)^2 + sin(x) =:= 0"), "x").kind  # "parametric"
```

**See also**

[parseEquation](#parseequation), [solveEquation](#solveequation)

### numericSolve

Searches a finite real interval for approximate roots. Results report partial coverage, including when no root is found. The example also uses parseEquation.

**Syntax**

```text
numericSolve(equation, variable)
numericSolve(equation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`. |
| `variable` | Target symbol name. |
| `options` | Optional `SolveOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SolveResult`

**Examples**

```text
numericSolve(parseEquation("x^3 =:= 2"), "x", {numericFallback: true, interval: {lower: 0, upper: 2}}).kind  # "partial"
```

**See also**

[parseEquation](#parseequation), [solveEquation](#solveequation)

### solveSystem

Solves supported real systems. Supported results include verified finite solutions and continuous families. Conditions and partial coverage remain explicit.

**Syntax**

```text
solveSystem(equations, variables)
solveSystem(equations, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equations` | Array of equality nodes or equation strings. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `SystemOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SystemResult`

**Examples**

```text
solveSystem(matrix(["x+y =:= 3", "x-y =:= 1"]).toArray(), matrix(["x", "y"]).toArray()).kind  # "finite"
```

**See also**

[solveEquation](#solveequation), [solveRecurrence](#solverecurrence), [rref](#rref)

### solveRecurrence

Finds exact closed forms for supported linear constant-coefficient recurrences on integer indices. Initial data can fix the free coefficients.

**Syntax**

```text
solveRecurrence(equation, sequence, index)
solveRecurrence(equation, sequence, index, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode` or an equation string with a top-level `=:=`. |
| `sequence` | Function name identifying the sequence. |
| `index` | Symbol name identifying the integer index. |
| `options` | Optional `RecurrenceOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `RecurrenceResult`

**Examples**

```text
solveRecurrence("a(n+1) =:= 2*a(n)", "a", "n", {initial: {"0": 3}}).value  # 3 * 2 ^ n
```

**See also**

[solveSystem](#solvesystem), [solveEquation](#solveequation)

## Symbolic services

### symbolic

Instance-local symbolic services for assumptions, predicates, equivalence, rewriting and verification. Access methods from JavaScript on math.symbolic.

**Syntax**

```text
symbolic
```

**Returns** · `SymbolicContext`

**Examples**

```text
symbolic.definedness(parse("1/x")).requirements
```

**See also**

[refine](#refine), [equationSymbols](#equationsymbols)

### symbolicKernel

Instance-local JavaScript service used by equation solvers for substitution, conditions, normalization and verification. It is available as math.symbolicKernel.

**Syntax**

```text
symbolicKernel
```

**Returns** · `SymbolicKernel`

**Examples**

```text
symbolicKernel.substitute(parse("x + 1"), "x", parse("2"))  # 2 + 1
```

**See also**

[symbolic](#symbolic), [solveEquation](#solveequation)

## Algebra

### refine

Simplifies a real expression under assumptions. Returns a MathJS node in value and discloses required conditions. Strict mode applies only proved rewrites.

**Syntax**

```text
refine(expression)
refine(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `RefineOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `RefineResult`

**Examples**

```text
refine("sqrt(x^2)").value  # abs(x)
refine("sqrt(x^2)", {assumptions: matrix(["x > 0"]).toArray()}).value  # x
```

**See also**

`simplify`, [differentiate](#differentiate)

### expand

Expands a supported polynomial with exact rational coefficients. A successful result contains the exact node in value.

**Syntax**

```text
expand(expression)
expand(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `AlgebraOperationOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AlgebraOperationResult`

**Examples**

```text
expand("(x+1)^3").value  # 1 + 3 * x ^ 2 + 3 * x + x ^ 3
```

**See also**

[factor](#factor), [cancel](#cancel), [together](#together), [apart](#apart)

### factor

Factors a supported expression over the rationals. A successful result contains the exact node in value.

**Syntax**

```text
factor(expression)
factor(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `AlgebraOperationOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AlgebraOperationResult`

**Examples**

```text
factor("x^2 - 1").value  # (x - 1) * (x + 1)
```

**See also**

[expand](#expand), [cancel](#cancel), [together](#together), [apart](#apart)

### cancel

Cancels common polynomial factors while retaining the original denominator conditions. A successful result contains the exact node in value.

**Syntax**

```text
cancel(expression)
cancel(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `AlgebraOperationOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AlgebraOperationResult`

**Examples**

```text
cancel("(x^2-1)/(x-1)").value  # x + 1
```

**See also**

[expand](#expand), [factor](#factor), [together](#together), [apart](#apart)

### together

Combines supported rational terms over a common denominator and retains the original domain conditions. A successful result contains the exact node in value.

**Syntax**

```text
together(expression)
together(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `AlgebraOperationOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AlgebraOperationResult`

**Examples**

```text
together("1/x + 1/(x+1)").value  # (2 * x + 1) / (x ^ 2 + x)
```

**See also**

[expand](#expand), [factor](#factor), [cancel](#cancel), [apart](#apart)

### apart

Decomposes a supported univariate rational expression into its polynomial part and partial fractions over the rationals. A successful result contains the exact node in value.

**Syntax**

```text
apart(expression)
apart(expression, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `options` | Optional `AlgebraOperationOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AlgebraOperationResult`

**Examples**

```text
apart("1/(x^2-1)").value  # (1 / 2) / (x - 1) + (-1 / 2) / (x + 1)
```

**See also**

[expand](#expand), [factor](#factor), [cancel](#cancel), [together](#together)

## Linear algebra

### determinant

Computes the exact determinant of a square matrix. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.

**Syntax**

```text
determinant(matrix)
determinant(matrix, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `matrix` | A MathJS Matrix or ArrayNode, or a rectangular nested JavaScript array. |
| `options` | Optional `MatrixOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `MatrixResult`

**Examples**

```text
determinant([1, 2; 3, 4]).value  # -2
```

**See also**

[inverse](#inverse), [rref](#rref), [rank](#rank), [nullspace](#nullspace)

### inverse

Computes the exact inverse of a square matrix on the supported nonsingular branch. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.

**Syntax**

```text
inverse(matrix)
inverse(matrix, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `matrix` | A MathJS Matrix or ArrayNode, or a rectangular nested JavaScript array. |
| `options` | Optional `MatrixOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `MatrixResult`

**Examples**

```text
inverse([1, 2; 3, 4]).value  # [[-2, 1], [3 / 2, -1 / 2]]
```

**See also**

[determinant](#determinant), [rref](#rref), [rank](#rank), [nullspace](#nullspace)

### nullspace

Returns a basis for the nullspace, with basis vectors as rows. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.

**Syntax**

```text
nullspace(matrix)
nullspace(matrix, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `matrix` | A MathJS Matrix or ArrayNode, or a rectangular nested JavaScript array. |
| `options` | Optional `MatrixOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `MatrixResult`

**Examples**

```text
nullspace([1, 2; 2, 4]).value  # [[-2, 1]]
```

**See also**

[determinant](#determinant), [inverse](#inverse), [rref](#rref), [rank](#rank)

### rank

Returns the exact rank in value when pivot decisions are complete. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.

**Syntax**

```text
rank(matrix)
rank(matrix, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `matrix` | A MathJS Matrix or ArrayNode, or a rectangular nested JavaScript array. |
| `options` | Optional `MatrixOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `RankResult`

**Examples**

```text
rank([1, 2; 2, 4]).value  # 1
```

**See also**

[determinant](#determinant), [inverse](#inverse), [rref](#rref), [nullspace](#nullspace)

### rref

Computes exact reduced row echelon form and reports pivot columns. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.

**Syntax**

```text
rref(matrix)
rref(matrix, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `matrix` | A MathJS Matrix or ArrayNode, or a rectangular nested JavaScript array. |
| `options` | Optional `MatrixOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `RrefResult`

**Examples**

```text
rref([1, 2; 2, 4]).value  # [[1, 2], [0, 0]]
```

**See also**

[determinant](#determinant), [inverse](#inverse), [rank](#rank), [nullspace](#nullspace)

## Calculus

### differentiate

Differentiates a real expression with respect to one variable or an ordered list of variables. The result contains a node and the conditions under which the derivative holds.

**Syntax**

```text
differentiate(expression, variable)
differentiate(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | A variable name, or an array for ordered mixed partials. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
differentiate("sin(x)", "x").value  # cos(x)
differentiate("x^2*y", matrix(["x", "y"]).toArray()).value  # 2 * x
```

**See also**

`derivative`, [implicitDerivative](#implicitderivative), [gradient](#gradient)

### implicitDerivative

Computes the derivative of a dependent variable defined by an equation. The result discloses where division by the dependent partial derivative is justified.

**Syntax**

```text
implicitDerivative(equation, dependent, independent)
implicitDerivative(equation, dependent, independent, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `equation` | An `EqualityNode`, an equation string with a top-level `=:=`, or a MathJS node or expression string interpreted as a residual equal to zero. |
| `dependent` | Dependent symbol name. |
| `independent` | Independent symbol name. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
implicitDerivative("x^2+y^2 =:= 1", "y", "x").value  # -(2 * x / (2 * y))
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### gradient

Returns the vector of first partial derivatives. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
gradient(expression, variables)
gradient(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
gradient("x^2+y^2", matrix(["x", "y"]).toArray()).value  # [2 * x, 2 * y]
```

**See also**

[differentiate](#differentiate), [jacobian](#jacobian)

### hessian

Returns the matrix of ordered second partial derivatives. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
hessian(expression, variables)
hessian(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
hessian("x^2+x*y", matrix(["x", "y"]).toArray()).value  # [[2, 1], [1, 0]]
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### jacobian

Returns one row of first partial derivatives for each field component. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
jacobian(expression, variables)
jacobian(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | A vector of scalar expressions. Supply an array, ArrayNode, one-dimensional DenseMatrix, or array expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
jacobian(matrix(["x*y", "x+y"]), matrix(["x", "y"]).toArray()).value  # [[y, x], [1, 1]]
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### divergence

Sums the partial derivative of each field component with respect to its corresponding variable. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
divergence(expression, variables)
divergence(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | A vector of scalar expressions. Supply an array, ArrayNode, one-dimensional DenseMatrix, or array expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
divergence(matrix(["x^2", "y^2"]), matrix(["x", "y"]).toArray()).value  # 2 * x + 2 * y
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### curl

Returns the curl of a field with three components and three variables. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
curl(expression, variables)
curl(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | A vector of scalar expressions. Supply an array, ArrayNode, one-dimensional DenseMatrix, or array expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
curl(matrix(["-y", "x", "0"]), matrix(["x", "y", "z"]).toArray()).value  # [0, 0, 2]
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### laplacian

Sums the second partial derivatives of a scalar expression. Variables determine the order; a successful result stores the node in value.

**Syntax**

```text
laplacian(expression, variables)
laplacian(expression, variables, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variables` | Ordered array of symbol names. |
| `options` | Optional `DifferentiateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DifferentiateResult`

**Examples**

```text
laplacian("x^2+y^2", matrix(["x", "y"]).toArray()).value  # 4
```

**See also**

[differentiate](#differentiate), [gradient](#gradient)

### series

Returns a certified truncated local expansion with exact exponent pairs and remainder order. Supports selected Taylor, Laurent, Puiseux and logarithmic germs, including reciprocal coordinates at infinity.

**Syntax**

```text
series(expression, variable, point, order)
series(expression, variable, point, order, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `point` | Number, MathJS node, or string giving the approach point. |
| `order` | Positive integer giving the exclusive truncation order. |
| `options` | Optional `SeriesOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SeriesResult`

**Examples**

```text
series("exp(x)", "x", 0, 4).value  # 1 + x + x ^ 2 / 2 + x ^ 3 / 6
series("1/(x-1)", "x", Infinity, 3).value  # 1 / x + (1 / x) ^ 2
```

**See also**

[limit](#limit), [singularities](#singularities)

### limit

Computes a certified one-sided or domain-relative two-sided real limit. Results distinguish exact values, signed infinities, proved nonexistence, unsupported cases and exhausted work.

**Syntax**

```text
limit(expression, variable, point)
limit(expression, variable, point, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `point` | Number, MathJS node, or string giving the approach point. |
| `options` | Optional `LimitOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `LimitValueResult`

**Examples**

```text
limit("sin(x)/x", "x", 0).value  # 1
limit("1/x", "x", 0, {direction: "right"}).sign  # 1
```

**See also**

[series](#series), [singularities](#singularities)

### integrate

Proposes a real symbolic antiderivative and reports its derivative verification and conditions. The integration constant may differ between connected components.

**Syntax**

```text
integrate(expression, variable)
integrate(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `IntegrateOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `AntiderivativeResult`

**Examples**

```text
integrate("x^3", "x").value  # x ^ 4 / 4
integrate("2*x*cos(x^2)", "x").verification.status  # "proven"
```

**See also**

[differentiate](#differentiate), [definiteIntegral](#definiteintegral), [quadrature](#quadrature)

### definiteIntegral

Computes supported proper and improper real integrals using verified primitives and independent inward limits. Returns an exact expression, proved divergence, or a typed failure. Enable numericFallback to request quadrature when applicable.

**Syntax**

```text
definiteIntegral(expression, variable, lower, upper)
definiteIntegral(expression, variable, lower, upper, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `lower` | Lower endpoint as a number, MathJS node, or expression string. |
| `upper` | Upper endpoint as a number, MathJS node, or expression string. |
| `options` | Optional `DefiniteIntegralOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `DefiniteIntegralResult`

**Examples**

```text
definiteIntegral("x^2", "x", 0, 1).value  # 1 / 3
definiteIntegral("1/x", "x", -1, 1).kind  # "divergent"
```

**See also**

[integrate](#integrate), [quadrature](#quadrature), [limit](#limit)

### quadrature

Estimates a real definite integral using adaptive Gauss–Kronrod quadrature. The result includes a heuristic error estimate, tolerance and convergence flag. Improper pieces require an independent convergence proof.

**Syntax**

```text
quadrature(expression, variable, lower, upper)
quadrature(expression, variable, lower, upper, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `lower` | Lower endpoint as a number, MathJS node, or expression string. |
| `upper` | Upper endpoint as a number, MathJS node, or expression string. |
| `options` | Optional `QuadratureOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `QuadratureResult`

**Examples**

```text
quadrature("exp(-x^2)", "x", 0, 1).value  # 0.746824132812427
```

**See also**

[definiteIntegral](#definiteintegral), [integrate](#integrate)

## Sets

### realSetEndpoints

Instance-local registry for algebraic and certified constant endpoints. JavaScript callers pass the configured MathJS instance to RealSet.fromJSON to revive those endpoints.

**Syntax**

```text
realSetEndpoints
```

**Returns** · `endpoint registry`

**Examples**

```text
typeOf(realSetEndpoints)  # "Object"
```

**See also**

[domainOf](#domainof), [solveInequality](#solveinequality)

## Real analysis

### domainOf

Finds the real inputs for which an expression has a defined finite real value. A set result carries an exact RealSet and any parameter conditions. Unsupported guards give a reason.

**Syntax**

```text
domainOf(expression, variable)
domainOf(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `DomainOfOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SetResult`

**Examples**

```text
domainOf("sqrt(4-x^2)", "x").value  # [-2, 2]
```

**See also**

[solveInequality](#solveinequality), [singularities](#singularities)

### solveInequality

Solves supported real comparisons, chains and Boolean combinations. A set result preserves exclusions such as holes caused by an original denominator.

**Syntax**

```text
solveInequality(relation, variable)
solveInequality(relation, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `relation` | MathJS comparison node or relation string. |
| `variable` | Target symbol name. |
| `options` | Optional `InequalityOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `InequalityResult`

**Examples**

```text
solveInequality("(x-1)/(x+2) <= 0", "x").value  # (-2, 1]
```

**See also**

[domainOf](#domainof), [solveEquation](#solveequation)

### criticalPoints

Reports certified stationary points and included boundaries, classifications and any unresolved regions.

**Syntax**

```text
criticalPoints(expression, variable)
criticalPoints(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `AnalysisOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `CriticalPointsResult`

**Examples**

```text
criticalPoints("x^3-3*x", "x").kind  # "points"
```

**See also**

[domainOf](#domainof), [differentiate](#differentiate)

### monotonicity

Reports certified increasing, decreasing and constant intervals from derivative signs.

**Syntax**

```text
monotonicity(expression, variable)
monotonicity(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `AnalysisOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `MonotonicityResult`

**Examples**

```text
monotonicity("x^3", "x").kind  # "intervals"
```

**See also**

[domainOf](#domainof), [differentiate](#differentiate)

### convexity

Reports certified convexity and concavity intervals from second derivative signs.

**Syntax**

```text
convexity(expression, variable)
convexity(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `AnalysisOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `ConvexityResult`

**Examples**

```text
convexity("x^2", "x").kind  # "intervals"
```

**See also**

[domainOf](#domainof), [differentiate](#differentiate)

### singularities

Classifies certified real boundaries and isolated singularities. A partial result can contain certified points alongside unresolved domain or classification evidence.

**Syntax**

```text
singularities(expression, variable)
singularities(expression, variable, options)
```

**Parameters**

| Name | Description |
| --- | --- |
| `expression` | MathJS node or expression string. |
| `variable` | Target symbol name. |
| `options` | Optional `SingularitiesOptions`. See the [API guide](api.md) for supported settings. |

**Returns** · `SingularitiesResult`

**Examples**

```text
singularities("1/(x-1)^2", "x").kind  # "points"
```

**See also**

[domainOf](#domainof), [limit](#limit)

## JavaScript exports

The examples in this section use the installed instance `math`. Import JavaScript helpers from `symbolicjs` or from the subpaths in the [installation guide](api.md#install-groups).

### importsymbolicjs

**Syntax** · `importsymbolicjs(math)`

Installs every SymbolicJS group on a MathJS instance and returns that instance. The instance must supply the standard MathJS factories. The installer refuses to shadow foreign values that use SymbolicJS names.

```js
import {all, create} from 'mathjs'
import {importsymbolicjs} from 'symbolicjs'

const math = importsymbolicjs(create(all))
math.help('parseEquation').toString()
```

### importDependencies

**Syntax** · `importDependencies(math, ...collections)`

Installs one or more named dependency collections on the supplied instance and returns it. Reuse the same instance to add groups later. The installer registers help for the requested factories and updates the equation dispatcher when new solving strategies become available.

```js
import {all, create} from 'mathjs'
import {importDependencies, parseEquationDependencies} from 'symbolicjs/core'

const math = importDependencies(create(all), parseEquationDependencies)
math.help('parseEquation').toString()
```

### splitEquation

**Syntax** · `splitEquation(source)`

Splits a string into trimmed `lhs` and `rhs` strings around exactly one top-level `=:=`. Grouping and quoted text can contain the token. A missing side, extra top-level separator, or unbalanced grouping throws a `SyntaxError`.

```js
splitEquation(' f("=:=") =:= x + 1 ') // { lhs: 'f("=:=")', rhs: 'x + 1' }
```

See also [parseEquation](#parseequation).

### isEqualityNode

**Syntax** · `isEqualityNode(value)`

Checks the EqualityNode type marker on an unknown value and narrows the TypeScript type when it succeeds.

```js
isEqualityNode(math.parseEquation('x =:= 1')) // true
isEqualityNode(math.parse('x == 1')) // false
```

See also [EqualityNode](#equalitynode).

### nodeSymbols

**Syntax** · `nodeSymbols(node)`

Returns the free symbol names in a MathJS node. A function identifier in call position and a locally bound name are excluded.

```js
nodeSymbols(math.parse('sin(x) + y')) // ['x', 'y']
```

### allocateIntegerParameter

**Syntax** · `allocateIntegerParameter(usedSymbols, startIndex = 0)`

Returns a frozen `{name, domain: 'integer'}` record for the first unused `_kN` at or above the starting index. Supply an iterable of reserved names and a nonnegative safe integer index.

```js
allocateIntegerParameter(new Set(['_k0', '_k1'])) // {name: '_k2', domain: 'integer'}
```

See also [canonicalizeParametricFamilies](#canonicalizeparametricfamilies).

### normalizeRealInterval

**Syntax** · `normalizeRealInterval(interval)`

Validates finite real bounds and returns a normalized interval with explicit closed-end flags. A point interval must include both ends.

```js
normalizeRealInterval({lower: 0, upper: 1})
// {lower: 0, upper: 1, lowerClosed: true, upperClosed: true}
```

### createSearchScope

**Syntax** · `createSearchScope(domain, completeness, interval?)`

Builds a frozen search scope for the real or complex domain. Use `complete-in-interval` with a finite real interval to distinguish interval coverage from global coverage. A heuristic search uses `partial`.

```js
createSearchScope('real', 'partial', {lower: 0, upper: 2})
```

### mergePartialSolveResults

**Syntax** · `mergePartialSolveResults(equation, target, results, identity?)`

Combines the known finite solutions, families, and disclosed assumptions and exclusions from one or more partial results. The result remains partial. Pass an optional node-to-key function for deduplication, which otherwise uses the printed node.

```js
const equation = math.parseEquation('x^3 =:= 2')
const result = math.numericSolve(equation, 'x', {numericFallback: true, interval: {lower: 0, upper: 2}})
if (result.kind === 'partial') mergePartialSolveResults(equation, 'x', [result])
```

### algebraicRoot

**Syntax** · `algebraicRoot(coefficients, selector, options?)`

Returns an exact real endpoint. Supply integer coefficients in ascending power order and select either a zero-based distinct real root index or a rational bracket containing one root. Rational roots return rational endpoints. Use `maxWork` to bound construction.

```js
const positiveRoot = algebraicRoot([-2, 0, 1], {index: 1})
RealSet.interval(0, positiveRoot).contains('7/5') // true
```

### transcendentalConstant

**Syntax** · `transcendentalConstant(name, argument?, options?)`

Creates an exact endpoint for `pi`, `e`, `exp(r)`, or `log(r)`. The last two take a bounded rational argument. `log` requires a positive argument. Use `maxWork` to bound construction.

```js
RealSet.interval(0, transcendentalConstant('pi')).contains(3) // true
```

See also [endpoint limits and representation](api.md#transcendental-constants).

### EndpointBudgetError

Signals that constructing or reviving an extended endpoint exhausted its work budget. Catch it with `error instanceof EndpointBudgetError`. Its `code` is `'budget'`.

### RealSetComparisonError

Signals that an exact set comparison was undecided within the available work. The error reports `code`, `endpoints`, and `workUsed`. A larger budget can help when the endpoints have distinct values that need tighter enclosures.

### RealSet

An immutable union of exact intervals and points. Create sets with the static methods below. Finite interval bounds are closed by default and infinite bounds are open. See [accepted endpoint types and JSON](api.md#real-sets-realset).

| Syntax | Return value |
| --- | --- |
| `RealSet.empty()` | The empty set |
| `RealSet.all()` | The entire real line |
| `RealSet.point(x)` | The singleton at a finite endpoint |
| `RealSet.interval(lo, hi, options?)` | One interval with optional `loClosed`, `hiClosed`, and `maxWork` |
| `RealSet.from(pieces, options?)` | The normalized union of interval records |
| `RealSet.fromJSON(json, math?, options?)` | The revived set. Supply `math` with the inequalities group for extended endpoints |
| `set.pieces` | The read-only normalized interval records |
| `set.isEmpty()` | Whether there are no pieces |
| `set.contains(x, options?)` | Whether the finite value belongs to the set |
| `set.union(other, options?)` | Values in either set |
| `set.intersect(other, options?)` | Values in both sets |
| `set.difference(other, options?)` | Values in the receiver that are outside `other` |
| `set.complement()` | The complement in the real line |
| `set.equals(other, options?)` | Whether the sets contain the same values |
| `set.isSubsetOf(other, options?)` | Whether every value in the receiver belongs to `other` |
| `set.toString()` | Interval notation |
| `set.toTex()` | LaTeX interval notation |
| `set.toJSON()` | A versioned JSON record with exact endpoint data |

```js
const left = RealSet.interval(0, 2, {hiClosed: false})
const right = RealSet.interval(1, 3)
left.intersect(right).toString() // '[1, 2)'
left.difference(right).contains('1/2') // true
RealSet.fromJSON(left.toJSON()).equals(left) // true
```

### ReadonlyResultMap

**Syntax** · `new ReadonlyResultMap(entries)`

Copies iterable key/value pairs into a read-only map. `get(key)` returns the value or `undefined`. `has(key)` tests key presence. `size` gives the number of keys. `keys()`, `values()`, `entries()`, iteration, and `forEach(callback, thisArg?)` use insertion order. The map does not freeze the values supplied by the caller.

```js
const results = new ReadonlyResultMap([['x', 2]])
results.get('x') // 2
Array.from(results) // [['x', 2]]
```

See also [solveEquationForAll](#solveequationforall).

### rewriteRule

**Syntax** · `rewriteRule(definition)`

Validates and freezes a rewrite rule definition. Supply a stable `id`, a description, a pattern, and a replacement builder. A rule can declare a predicate, requirements that it introduces, and its expected cost direction. Apply a rule through a [strategy](#strategy).

### pattern

Constructs immutable pattern values for `math.symbolic.match`.

| Syntax | Pattern |
| --- | --- |
| `pattern.literal(node)` | A fixed MathJS node |
| `pattern.capture(name, guard?)` | A named match with an optional guard |
| `pattern.same(name)` | The value bound to an earlier capture |
| `pattern.operator(op, args, options?)` | An operator with child patterns, optionally associative or commutative |
| `pattern.function(name, args)` | A named function call with argument patterns |
| `pattern.alternative(...patterns)` | A choice among patterns |
| `pattern.optional(value)` | An optional child |
| `pattern.rest(name)` | A named capture for remaining children |

```js
const addition = pattern.operator('+', [pattern.capture('term'), pattern.literal(math.parse('0'))])
math.symbolic.match(math.parse('x + 0'), addition)
```

### strategy

Builds rewrite strategies for `math.symbolic.rewriteExpression`.

| Syntax | Behavior |
| --- | --- |
| `strategy.rule(rule)` | Try one rule |
| `strategy.topDown(s)` | Walk parents before descendants |
| `strategy.bottomUp(s)` | Walk descendants before parents |
| `strategy.choice(...ss)` | Try alternatives in order |
| `strategy.sequence(...ss)` | Apply strategies in order |
| `strategy.repeat(s)` | Repeat within the operation limits |
| `strategy.bestOf(...ss)` | Compare candidates under the rewrite cost model |
| `strategy.bestFirst(...ss)` | Search candidates in cost order |
| `strategy.branch(...ss)` | Explore alternatives from a common input |

```js
const rules = createFoundationalRewriteRules(math.symbolic.nodes)
const pass = strategy.bottomUp(strategy.choice(...rules.map(strategy.rule)))
math.symbolic.rewriteExpression(math.parse('x + 0'), pass).node.toString() // 'x'
```

### createFoundationalRewriteRules

**Syntax** · `createFoundationalRewriteRules(nodes)`

Returns the foundational rewrite rule pack for simple arithmetic identities. Supply the instance's `math.symbolic.nodes` builder. See the [strategy example](#strategy).

### createCompoundTrigRewriteRules

**Syntax** · `createCompoundTrigRewriteRules(nodes)`

Returns the rewrite rule pack for supported compound trigonometric forms. Supply `math.symbolic.nodes` and apply through the bounded rewrite service. See [compoundTrigonometricSolve](#compoundtrigonometricsolve).

### SymbolicKernel

**Syntax** · `new SymbolicKernel(dependencies)`

A JavaScript service used by solver strategies. The installed service is `math.symbolicKernel`. Its `symbolic` property exposes the underlying symbolic context.

| Syntax | Return value |
| --- | --- |
| `kernel.substitute(node, target, replacement)` | A node with the named symbol replaced |
| `kernel.simplify(node)` | The solver-facing simplified expression |
| `kernel.condition(kind, expression)` | A solver condition record |
| `kernel.conditionsForDefinedness(node)` | Required definedness conditions under the solver policy |
| `kernel.assumptionSet(input)` | The normalized assumptions from solve options, or `undefined` |
| `kernel.normalizeConditions(conditions, given?)` | Normalized conditions and consistency information |
| `kernel.canonicalKey(node)` | A key for structural deduplication |
| `kernel.verify(equation, target, candidate, conditions?, tolerance?, assumptions?)` | Verification status under the solver definedness policy |

```js
const equation = math.parseEquation('x + 1 =:= 3')
math.symbolicKernel.verify(equation, 'x', math.parse('2')).status // 'proven'
```

### SymbolicContext

The experimental service at `math.symbolic` works on MathJS nodes. Its optional settings include assumptions, domain and operation limits. See the [symbolic service guide](api.md#experimental-mathsymbolic) for proof guarantees and evidence.

| Syntax | Return value |
| --- | --- |
| `symbolic.assumptions(entries?)` | An assumption set from an iterable of assumptions |
| `symbolic.operation(options?)` | A fresh operation context with its own work counters |
| `symbolic.ask(predicate, options?)` | A judgment of proven, disproven, or unknown |
| `symbolic.require(predicate, options?)` | A decision on whether a predicate can be required in the current mode |
| `symbolic.match(node, pattern, options?)` | Match bindings, mismatch, or a work limit |
| `symbolic.rewriteExpression(node, strategy, options?)` | Rewrite value, requirements, and optional trace |
| `symbolic.equivalent(left, right, options?)` | Equivalence status and supporting evidence |
| `symbolic.verifySubstitution(left, right, target, candidate, options?)` | Verification status and evidence for substituting a node |
| `symbolic.canonicalize(node, options?)` | Canonical form and diagnostics for the selected profile |
| `symbolic.definedness(node, options?)` | Definedness obligations |
| `symbolic.with(options?)` | A context using different defaults |

```js
const left = math.parse('0.1 + 0.2')
const right = math.parse('0.3')
math.symbolic.equivalent(left, right).truth // 'proven'
```

### EqualityNode methods

Create a node with `new math.EqualityNode(lhs, rhs)` using two MathJS nodes, or parse a string using [parseEquation](#parseequation). The node provides standard MathJS node methods. Its child paths are `lhs` and `rhs`. Evaluation compares their values with MathJS equality.

| Syntax | Return value |
| --- | --- |
| `node.forEach(callback)` | Calls `callback(child, path, node)` on each side |
| `node.map(callback)` | A new equality using the mapped children |
| `node.clone()` | A shallow copy |
| `node.toString(options?)` | Text using the `=:=` separator |
| `node.toTex(options?)` | LaTeX using an equals sign |
| `node.toHTML(options?)` | HTML with the equation operator marked up |
| `node.toJSON()` | A tagged MathJS JSON record |
| `math.EqualityNode.fromJSON(json)` | An equality from a record whose children are MathJS nodes |

```js
const equation = new math.EqualityNode(math.parse('x + 1'), math.parse('3'))
equation.compile().evaluate({x: 2}) // true
JSON.parse(JSON.stringify(equation), math.reviver).toString() // 'x + 1 =:= 3'
```

## Direct solver engines

The engine constructors take the dependency objects required by their factories. For instance setup, use the corresponding dependency collection and call the installed strategy. Engine methods and installed strategies use an `EqualityNode` and a string target. See [solving one target](api.md#solving-one-target) for supported options and result meanings.

### IsolationEngine

**Syntax** · `new IsolationEngine(dependencies).solve(equation, target, options?)`

Reverses supported operations along the path to the target and retains the branch conditions. Its installed counterpart is [isolateEquation](#isolateequation).

### PolynomialEngine

**Syntax** · `new PolynomialEngine(dependencies).solve(equation, target, options?, maximumDegree?)`

Solves supported real or complex polynomial equations, subject to optional degree and work limits. `debugPolynomial(node, target)` returns a textual polynomial diagnostic or `null` when conversion fails. See [polynomialSolve](#polynomialsolve).

### TrigonometricEngine

**Syntax** · `new TrigonometricEngine(dependencies).solve(equation, target, options?)`

Solves supported real circular equations and can return integer-parameter families. See [trigonometricSolve](#trigonometricsolve).

### CompoundTrigonometricEngine

**Syntax** · `new CompoundTrigonometricEngine(dependencies).solve(equation, target, options?)`

Uses bounded rewrites and strategy dependencies for supported compound trigonometric equations. See [compoundTrigonometricSolve](#compoundtrigonometricsolve).

### NumericSolveEngine

**Syntax** · `new NumericSolveEngine(dependencies).solve(equation, target, options?)`

Searches for approximate real roots over an explicit finite interval. Successful searches report partial coverage. See [numericSolve](#numericsolve).

### ParametricEngine

**Syntax** · `new ParametricEngine(dependencies)`

Uses a symbolic kernel to manipulate and check integer-parameter solutions. The methods have the same arguments and results as their installed counterparts.

| Method | Installed counterpart |
| --- | --- |
| `canonicalizeFamilies(families, usedSymbols?)` | [canonicalizeParametricFamilies](#canonicalizeparametricfamilies) |
| `instantiateFamily(family, assignments)` | [instantiateFamily](#instantiatefamily) |
| `verifyFamilySamples(equation, target, family, integers?)` | [verifyParametricFamily](#verifyparametricfamily) |
| `materializeSolutions(result, interval, scope?, options?)` | [materializeSolutions](#materializesolutions) |

## Factory exports

Each `create*` entry below is a MathJS factory for the named operation or service. Pass the factory through its dependency collection to let MathJS resolve dependencies and attach metadata. A raw factory can also be invoked as `factory(dependencies)` in JavaScript with the exact dependencies its MathJS declaration requires. It returns the operation, class or service named in the linked reference.

```js
import {all, create} from 'mathjs'
import {createEqualityNode, createParseEquation, importDependencies} from 'symbolicjs/core'

const math = importDependencies(create(all), {createEqualityNode, createParseEquation})
math.parseEquation('x =:= 1').compile().evaluate({x: 1}) // true
```

### createCanonicalizeParametricFamilies

Creates [canonicalizeParametricFamilies](#canonicalizeparametricfamilies). MathJS resolves `ConstantNode`, `SymbolNode`, `symbolicKernel`.

### createCompoundTrigonometricSolve

Creates [compoundTrigonometricSolve](#compoundtrigonometricsolve). MathJS resolves `ConstantNode`, `EqualityNode`, `FunctionNode`, `OperatorNode`, `SymbolNode`, `canonicalizeParametricFamilies`, `polynomialSolve`, `symbolicKernel`, `trigonometricSolve`.

### createEqualityNode

Creates [EqualityNode](#equalitynode). MathJS resolves `Node`, `equal`.

### createEquationSymbols

Creates [equationSymbols](#equationsymbols). MathJS resolves `mathWithTransform`.

### createInstantiateFamily

Creates [instantiateFamily](#instantiatefamily). MathJS resolves `ConstantNode`, `SymbolNode`, `symbolicKernel`.

### createIsolateEquation

Creates [isolateEquation](#isolateequation). MathJS resolves `ConstantNode`, `FunctionNode`, `OperatorNode`, `SymbolNode`, `symbolicKernel`.

### createMaterializeSolutions

Creates [materializeSolutions](#materializesolutions). MathJS resolves `ConstantNode`, `SymbolNode`, `symbolicKernel`.

### createNumericSolve

Creates [numericSolve](#numericsolve). MathJS resolves `ConstantNode`, `OperatorNode`, `symbolicKernel`.

### createParseEquation

Creates [parseEquation](#parseequation). MathJS resolves `EqualityNode`, `parse`.

### createPolynomialSolve

Creates [polynomialSolve](#polynomialsolve). MathJS resolves `ConstantNode`, `EqualityNode`, `FunctionNode`, `OperatorNode`, `SymbolNode`, `complex`, `simplify`, `symbolicKernel`.

### createRefine

Creates [refine](#refine). MathJS resolves `symbolic`.

### createSolveEquation

Creates [solveEquation](#solveequation). MathJS resolves `?compoundTrigonometricSolve`, `?isolateEquation`, `?numericSolve`, `?polynomialSolve`, `?trigonometricSolve`, `equationSymbols`, `parseEquation`, `symbolicKernel`.

### createSolveEquationForAll

Creates [solveEquationForAll](#solveequationforall). MathJS resolves `equationSymbols`, `parseEquation`, `solveEquation`.

### createSymbolicKernel

Creates [symbolicKernel](#symbolickernel). MathJS resolves `simplifyCore`, `symbolic`.

### createTrigonometricSolve

Creates [trigonometricSolve](#trigonometricsolve). MathJS resolves `ConstantNode`, `EqualityNode`, `FunctionNode`, `OperatorNode`, `SymbolNode`, `canonicalizeParametricFamilies`, `symbolicKernel`.

### createVerifyParametricFamily

Creates [verifyParametricFamily](#verifyparametricfamily). MathJS resolves `ConstantNode`, `SymbolNode`, `symbolicKernel`.

## Standalone dispatch and symbol discovery

The package also exports three JavaScript functions with the same names as installed functions. Import them when you already have the dependency object or need instance-independent symbol discovery.

| Import | Syntax | Difference from the installed form |
| --- | --- | --- |
| `solveEquation` | `solveEquation(dependencies, equation, target, options?)` | Uses the supplied parser and available strategies from the dependency object |
| `solveEquationForAll` | `solveEquationForAll(dependencies, equation, options?)` | Uses the supplied parser, symbol discovery and single-target solver |
| `equationSymbols` | `equationSymbols(equation)` | Uses core free-symbol discovery without inspecting an instance's configured namespace |

```js
import {equationSymbols, solveEquationForAll} from 'symbolicjs'

const equation = math.parseEquation('x + y =:= 3')
equationSymbols(equation) // ['x', 'y']
solveEquationForAll({
  parseEquation: math.parseEquation,
  equationSymbols,
  solveEquation: math.solveEquation
}, equation).get('x').kind // 'finite'
```

## Symbolic service building blocks

Use these JavaScript methods through the experimental `math.symbolic` service. The examples use `const symbolic = math.symbolic`.

### Node builders

| Syntax | Return value |
| --- | --- |
| `symbolic.nodes.constant(value)` | A MathJS constant node |
| `symbolic.nodes.symbol(name)` | A symbol node with the supplied nonempty name |
| `symbolic.nodes.operator(op, functionName, args, implicit?)` | An operator node with MathJS node operands |
| `symbolic.nodes.parenthesis(node)` | A parenthesized node for presentation |
| `symbolic.nodes.call(name, args)` | A named function call with MathJS node arguments |
| `symbolic.nodes.equality(lhs, rhs)` | A symbolic equality between the supplied nodes |
| `symbolic.nodes.parse(source)` | The instance's parsed MathJS expression |

```js
const x = symbolic.nodes.symbol('x')
const square = symbolic.nodes.operator('^', 'pow', [x, symbolic.nodes.constant(2)])
square.toString() // 'x ^ 2'
```

### Predicates and assumptions

`symbolic.predicates.domain(node, domain)` describes membership in a symbolic domain. The shortcuts `integer(node)`, `rational(node)`, `real(node)` and `complex(node)` use the corresponding named domains.

`symbolic.predicates.property(property, node)` describes a property of an expression. Use the shortcuts `zero(node)`, `nonzero(node)`, `positive(node)`, `nonnegative(node)`, `negative(node)`, `nonpositive(node)`, `finite(node)`, `defined(node)`, `even(node)`, `odd(node)`, `scalar(node)` and `commutative(node)` for those properties.

An assumption set obtained through `symbolic.assumptions()` provides `entries()` to read the assertions, `ask(predicate)` to query them, and `with(predicate, truth?)` and `withAll(entries)` to create augmented sets. An assertion defaults to `'proven'`.

```js
const positive = symbolic.predicates.positive(math.parse('x'))
const assumptions = symbolic.assumptions().with(positive)
assumptions.ask(positive).truth // 'proven'
```

### Function and operator registry

| Syntax | Return value |
| --- | --- |
| `symbolic.registry.getFunction(name)` | Registered function semantics or `undefined` |
| `symbolic.registry.getOperator(name)` | Registered operator semantics or `undefined` |
| `symbolic.registry.functionNames()` | The registered function names |
| `symbolic.registry.operatorNames()` | The registered operator names |
| `symbolic.registry.withFunction(definition)` | A new registry containing the supplied function semantics |
| `symbolic.registry.withOperator(definition)` | A new registry containing the supplied operator semantics |

```js
symbolic.registry.getFunction('sin').name // 'sin'
```

### Structure and cost

| Syntax | Return value |
| --- | --- |
| `symbolic.structure.key(node, options?, operation?)` | A structural identity key |
| `symbolic.structure.fingerprint(node, options?, operation?)` | A compact fingerprint of the key |
| `symbolic.structure.equals(left, right, options?, operation?)` | Whether the structural keys agree |
| `symbolic.structure.compare(left, right, options?, operation?)` | A signed comparison in structural order |
| `symbolic.structure.sort(nodes, options?)` | A sorted copy |
| `symbolic.structure.cost(node, options?, operation?)` | Expression cost and metrics |
| `symbolic.structure.analyze(node, options?, operation?)` | Structural analysis including cost |
| `symbolic.structure.compareCost(left, right, options?, operation?)` | A signed comparison using the cost model |

```js
const node = math.parse('x + 1')
symbolic.structure.equals(node, node.clone()) // true
```

### Algebra views

| Syntax | Return value |
| --- | --- |
| `symbolic.algebra.freeSymbols(node)` | Configured free symbol names |
| `symbolic.algebra.dependsOn(node, symbols, atoms?)` | Whether any selected generator occurs |
| `symbolic.algebra.occurrenceCount(node, symbols, atoms?)` | The number of selected occurrences |
| `symbolic.algebra.evaluate(node, options?)` | Safe evaluation evidence |
| `symbolic.algebra.analyze(node, options?)` | Expression analysis or a work limit |
| `symbolic.algebra.sum(node, options?)` | A bounded sum view of the terms |
| `symbolic.algebra.product(node, options?)` | A bounded product view of the factors |
| `symbolic.algebra.power(node, options?)` | A bounded power view of the base and exponent |
| `symbolic.algebra.affine(node, {generator, ...options})` | A view with the generator coefficient and constant |
| `symbolic.algebra.linear(node, {basis, ...options})` | A view with coefficients in the supplied ordered basis |
| `symbolic.algebra.polynomial(node, {generators, ...options})` | A sparse polynomial view in the supplied generators |
| `symbolic.algebra.rational(node, {generators, ...options})` | Numerator and denominator polynomial views |

Successful view results expose a `view` with `rebuild()` and a list of requirements. A linear form provides `coefficientOf(generator)`. A polynomial view provides `degree(generator?)` and `coefficient(exponents)`. Use the order of `generators` when supplying exponent vectors.

```js
const result = symbolic.algebra.polynomial(math.parse('x^2 + 3*x + 2'), {generators: ['x']})
if (result.kind === 'view') result.view.coefficient([1]).toString() // '3'
```

### Operation contexts and bounded engines

`symbolic.operation(options?)` creates a context for lower-level symbolic calls. The context exposes `check(limit, used)`, `consume(limit, amount?)`, `usage(limit)` and `usageSnapshot()` for operation budgets, `memoize(node, key, create)` for per-context computation reuse, and `trace(step)` and `traceSnapshot()` for diagnostics. `with(options)` creates a context with revised options.

| Syntax | Return value |
| --- | --- |
| `symbolic.matcher.match(node, pattern, operation)` | Match result |
| `symbolic.rewrite.transform(node, strategy, operation, options?)` | Node, requirements and optional trace |
| `symbolic.rewrite.search(node, operation, {rules, terminal, ...options})` | Terminal states, stuck states, and a limit or early stop when applicable |
| `symbolic.canonicalization.canonicalize(node, operation, options?)` | Canonicalized expression and evidence |
| `symbolic.equivalence.equivalent(left, right, operation, options?)` | Proof, disproof, or an undecided result |
| `symbolic.verification.verifySubstitution(left, right, target, candidate, operation, options?)` | Verification evidence |

```js
const operation = symbolic.operation({limits: {steps: 1}})
operation.consume('steps') // null
operation.usage('steps') // 1
```
