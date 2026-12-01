import type {HelpDocument} from "./documentation.js";

export const EqualityNodeDoc = {
  name: "EqualityNode", category: "Equations",
  description: "MathJS node holding the two sides of a symbolic equality. Construct it with new in JavaScript, or use parseEquation with =:= when that parser is installed. Compiling the node compares its sides. The example also uses parseEquation.",
  syntax: ["new EqualityNode(lhs, rhs)"],
  examples: ["parseEquation(\"x + 1 =:= 3\").compile().evaluate({x: 2})"],
  seealso: ["parseEquation", "equationSymbols"]
} satisfies HelpDocument;

export const symbolicDoc = {
  name: "symbolic", category: "Symbolic services",
  description: "Instance-local symbolic services for assumptions, predicates, equivalence, rewriting and verification. Access methods from JavaScript on math.symbolic.",
  syntax: ["symbolic"],
  examples: ["symbolic.definedness(parse(\"1/x\")).requirements"],
  seealso: ["refine", "equationSymbols"]
} satisfies HelpDocument;

export const refineDoc = {
  name: "refine", category: "Algebra",
  description: "Simplifies a real expression under assumptions. Returns a MathJS node in value and discloses required conditions. Strict mode applies only proved rewrites.",
  syntax: ["refine(expression)", "refine(expression, options)"],
  examples: ["refine(\"sqrt(x^2)\").value", "refine(\"sqrt(x^2)\", {assumptions: matrix([\"x > 0\"]).toArray()}).value"],
  seealso: ["simplify", "differentiate"]
} satisfies HelpDocument;

export const parseEquationDoc = {
  name: "parseEquation", category: "Equations",
  description: "Parses a string containing one top-level =:= into an EqualityNode. Each side is a MathJS expression. Ordinary = denotes assignment in the MathJS parser.",
  syntax: ["parseEquation(expression)"],
  examples: ["parseEquation(\"x + 1 =:= 3\")"],
  seealso: ["equationSymbols", "solveEquation"]
} satisfies HelpDocument;

export const equationSymbolsDoc = {
  name: "equationSymbols", category: "Equations",
  description: "Lists free symbols from both sides of an EqualityNode, in sorted order. Function names and installed names are excluded by the instance lookup. The example also uses parseEquation.",
  syntax: ["equationSymbols(equation)"],
  examples: ["equationSymbols(parseEquation(\"sin(x) =:= y + pi\"))"],
  seealso: ["parseEquation", "solveEquationForAll"]
} satisfies HelpDocument;

export const symbolicKernelDoc = {
  name: "symbolicKernel", category: "Symbolic services",
  description: "Instance-local JavaScript service used by equation solvers for substitution, conditions, normalization and verification. It is available as math.symbolicKernel.",
  syntax: ["symbolicKernel"],
  examples: ["symbolicKernel.substitute(parse(\"x + 1\"), \"x\", parse(\"2\"))"],
  seealso: ["symbolic", "solveEquation"]
} satisfies HelpDocument;

export const canonicalizeParametricFamiliesDoc = {
  name: "canonicalizeParametricFamilies", category: "Equations",
  description: "Normalizes integer parameter names and deduplicates equivalent families while preserving their conditions. Optional usedSymbols reserves names already in use.",
  syntax: ["canonicalizeParametricFamilies(families)", "canonicalizeParametricFamilies(families, usedSymbols)"],
  examples: ["family = {value: parse(\"k*pi\"), parameters: matrix([{name: \"k\", domain: \"integer\"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: \"proven\"}}", "canonicalizeParametricFamilies(matrix([family, family]).toArray())"],
  seealso: ["instantiateFamily", "materializeSolutions"]
} satisfies HelpDocument;

export const instantiateFamilyDoc = {
  name: "instantiateFamily", category: "Equations",
  description: "Substitutes one safe integer for each named parameter of a family and returns the specialized MathJS node. For bounded enumeration with condition checks, use materializeSolutions.",
  syntax: ["instantiateFamily(family, assignments)"],
  examples: ["family = {value: parse(\"k*pi\"), parameters: matrix([{name: \"k\", domain: \"integer\"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: \"proven\"}}", "instantiateFamily(family, {k: 2})"],
  seealso: ["canonicalizeParametricFamilies", "materializeSolutions"]
} satisfies HelpDocument;

export const materializeSolutionsDoc = {
  name: "materializeSolutions", category: "Equations",
  description: "Enumerates supported integer families in a finite real interval. The interval uses lower and upper, with optional lowerClosed and upperClosed. The solve result reports the scope and completeness.",
  syntax: ["materializeSolutions(result, interval)", "materializeSolutions(result, interval, scope, options)"],
  examples: ["family = {value: parse(\"k*pi\"), parameters: matrix([{name: \"k\", domain: \"integer\"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: \"proven\"}}", "result = {kind: \"parametric\", target: \"x\", domain: \"real\", completeness: \"complete\", families: matrix([family]).toArray()}", "materializeSolutions(result, {lower: -1, upper: 4}).kind"],
  seealso: ["instantiateFamily", "solveEquation"]
} satisfies HelpDocument;

export const verifyParametricFamilyDoc = {
  name: "verifyParametricFamily", category: "Equations",
  description: "Checks a family against the original equation at selected integer parameters. Sampling can find a counterexample or leave verification inconclusive. The example also uses parseEquation.",
  syntax: ["verifyParametricFamily(equation, variable, family)", "verifyParametricFamily(equation, variable, family, integers)"],
  examples: ["family = {value: parse(\"k*pi\"), parameters: matrix([{name: \"k\", domain: \"integer\"}]).toArray(), conditions: matrix([]).toArray(), exact: true, verification: {status: \"proven\"}}", "verifyParametricFamily(parseEquation(\"sin(x) =:= 0\"), \"x\", family).status"],
  seealso: ["instantiateFamily", "solveEquation"]
} satisfies HelpDocument;

export const solveEquationDoc = {
  name: "solveEquation", category: "Equations",
  description: "Solves an equation for one variable using installed strategies. Inspect kind for finite solutions, families, identities, contradictions, partial coverage or limits. Options include domain and assumptions. These examples use the polynomial strategy.",
  syntax: ["solveEquation(equation, variable)", "solveEquation(equation, variable, options)"],
  examples: ["solveEquation(\"x^2 =:= 4\", \"x\").kind", "solveEquation(\"x^2 =:= 4\", \"x\", {assumptions: matrix([\"x > 0\"]).toArray()}).solutions[1].value"],
  seealso: ["parseEquation", "solveEquationForAll", "polynomialSolve"]
} satisfies HelpDocument;

export const solveEquationForAllDoc = {
  name: "solveEquationForAll", category: "Equations",
  description: "Solves the same equation separately for each free variable. Returns a read-only map keyed by variable name. Use solveSystem for simultaneous equations. This example uses the isolation strategy.",
  syntax: ["solveEquationForAll(equation)", "solveEquationForAll(equation, options)"],
  examples: ["solveEquationForAll(\"x + y =:= 3\").get(\"x\").kind"],
  seealso: ["equationSymbols", "solveEquation", "solveSystem"]
} satisfies HelpDocument;

export const isolateEquationDoc = {
  name: "isolateEquation", category: "Equations",
  description: "Reverses supported operations along a single occurrence of the target, keeping branch conditions. The example also uses parseEquation.",
  syntax: ["isolateEquation(equation, variable)", "isolateEquation(equation, variable, options)"],
  examples: ["isolateEquation(parseEquation(\"x + 1 =:= 3\"), \"x\").kind"],
  seealso: ["parseEquation", "solveEquation"]
} satisfies HelpDocument;

export const polynomialSolveDoc = {
  name: "polynomialSolve", category: "Equations",
  description: "Solves supported polynomial equations in the target. Exact factorization preserves multiplicities and numeric searches report partial coverage. The example also uses parseEquation.",
  syntax: ["polynomialSolve(equation, variable)", "polynomialSolve(equation, variable, options)", "polynomialSolve(equation, variable, options, maximumDegree)"],
  examples: ["polynomialSolve(parseEquation(\"x^2 =:= 4\"), \"x\").kind"],
  seealso: ["parseEquation", "solveEquation"]
} satisfies HelpDocument;

export const trigonometricSolveDoc = {
  name: "trigonometricSolve", category: "Equations",
  description: "Solves supported isolated trigonometric equations as integer-parameter families. The example also uses parseEquation.",
  syntax: ["trigonometricSolve(equation, variable)", "trigonometricSolve(equation, variable, options)"],
  examples: ["trigonometricSolve(parseEquation(\"sin(x) =:= 0\"), \"x\").kind"],
  seealso: ["parseEquation", "solveEquation"]
} satisfies HelpDocument;

export const compoundTrigonometricSolveDoc = {
  name: "compoundTrigonometricSolve", category: "Equations",
  description: "Rewrites supported compound trigonometric equations into forms the installed algebraic and trigonometric strategies can solve. The example also uses parseEquation.",
  syntax: ["compoundTrigonometricSolve(equation, variable)", "compoundTrigonometricSolve(equation, variable, options)"],
  examples: ["compoundTrigonometricSolve(parseEquation(\"sin(x)^2 + sin(x) =:= 0\"), \"x\").kind"],
  seealso: ["parseEquation", "solveEquation"]
} satisfies HelpDocument;

export const numericSolveDoc = {
  name: "numericSolve", category: "Equations",
  description: "Searches a finite real interval for approximate roots. Results report partial coverage, including when no root is found. The example also uses parseEquation.",
  syntax: ["numericSolve(equation, variable)", "numericSolve(equation, variable, options)"],
  examples: ["numericSolve(parseEquation(\"x^3 =:= 2\"), \"x\", {numericFallback: true, interval: {lower: 0, upper: 2}}).kind"],
  seealso: ["parseEquation", "solveEquation"]
} satisfies HelpDocument;

export const expandDoc = {
  name: "expand", category: "Algebra",
  description: "Expands a supported polynomial with exact rational coefficients. A successful result contains the exact node in value.",
  syntax: ["expand(expression)", "expand(expression, options)"],
  examples: ["expand(\"(x+1)^3\").value"],
  seealso: ["factor", "cancel", "together", "apart"]
} satisfies HelpDocument;

export const factorDoc = {
  name: "factor", category: "Algebra",
  description: "Factors a supported expression over the rationals. A successful result contains the exact node in value.",
  syntax: ["factor(expression)", "factor(expression, options)"],
  examples: ["factor(\"x^2 - 1\").value"],
  seealso: ["expand", "cancel", "together", "apart"]
} satisfies HelpDocument;

export const cancelDoc = {
  name: "cancel", category: "Algebra",
  description: "Cancels common polynomial factors while retaining the original denominator conditions. A successful result contains the exact node in value.",
  syntax: ["cancel(expression)", "cancel(expression, options)"],
  examples: ["cancel(\"(x^2-1)/(x-1)\").value"],
  seealso: ["expand", "factor", "together", "apart"]
} satisfies HelpDocument;

export const togetherDoc = {
  name: "together", category: "Algebra",
  description: "Combines supported rational terms over a common denominator and retains the original domain conditions. A successful result contains the exact node in value.",
  syntax: ["together(expression)", "together(expression, options)"],
  examples: ["together(\"1/x + 1/(x+1)\").value"],
  seealso: ["expand", "factor", "cancel", "apart"]
} satisfies HelpDocument;

export const apartDoc = {
  name: "apart", category: "Algebra",
  description: "Decomposes a supported univariate rational expression into its polynomial part and partial fractions over the rationals. A successful result contains the exact node in value.",
  syntax: ["apart(expression)", "apart(expression, options)"],
  examples: ["apart(\"1/(x^2-1)\").value"],
  seealso: ["expand", "factor", "cancel", "together"]
} satisfies HelpDocument;

export const determinantDoc = {
  name: "determinant", category: "Linear algebra",
  description: "Computes the exact determinant of a square matrix. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.",
  syntax: ["determinant(matrix)", "determinant(matrix, options)"],
  examples: ["determinant([1, 2; 3, 4]).value"],
  seealso: ["inverse", "rref", "rank", "nullspace"]
} satisfies HelpDocument;

export const inverseDoc = {
  name: "inverse", category: "Linear algebra",
  description: "Computes the exact inverse of a square matrix on the supported nonsingular branch. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.",
  syntax: ["inverse(matrix)", "inverse(matrix, options)"],
  examples: ["inverse([1, 2; 3, 4]).value"],
  seealso: ["determinant", "rref", "rank", "nullspace"]
} satisfies HelpDocument;

export const rrefDoc = {
  name: "rref", category: "Linear algebra",
  description: "Computes exact reduced row echelon form and reports pivot columns. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.",
  syntax: ["rref(matrix)", "rref(matrix, options)"],
  examples: ["rref([1, 2; 2, 4]).value"],
  seealso: ["determinant", "inverse", "rank", "nullspace"]
} satisfies HelpDocument;

export const rankDoc = {
  name: "rank", category: "Linear algebra",
  description: "Returns the exact rank in value when pivot decisions are complete. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.",
  syntax: ["rank(matrix)", "rank(matrix, options)"],
  examples: ["rank([1, 2; 2, 4]).value"],
  seealso: ["determinant", "inverse", "rref", "nullspace"]
} satisfies HelpDocument;

export const nullspaceDoc = {
  name: "nullspace", category: "Linear algebra",
  description: "Returns a basis for the nullspace, with basis vectors as rows. Entries may be rationals or supported rational functions. Read conditions and any unresolved pivots before using the result.",
  syntax: ["nullspace(matrix)", "nullspace(matrix, options)"],
  examples: ["nullspace([1, 2; 2, 4]).value"],
  seealso: ["determinant", "inverse", "rref", "rank"]
} satisfies HelpDocument;

export const differentiateDoc = {
  name: "differentiate", category: "Calculus",
  description: "Differentiates a real expression with respect to one variable or an ordered list of variables. The result contains a node and the conditions under which the derivative holds.",
  syntax: ["differentiate(expression, variable)", "differentiate(expression, variables, options)"],
  examples: ["differentiate(\"sin(x)\", \"x\").value", "differentiate(\"x^2*y\", matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["derivative", "implicitDerivative", "gradient"]
} satisfies HelpDocument;

export const implicitDerivativeDoc = {
  name: "implicitDerivative", category: "Calculus",
  description: "Computes the derivative of a dependent variable defined by an equation. The result discloses where division by the dependent partial derivative is justified.",
  syntax: ["implicitDerivative(equation, dependent, independent)", "implicitDerivative(equation, dependent, independent, options)"],
  examples: ["implicitDerivative(\"x^2+y^2 =:= 1\", \"y\", \"x\").value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const gradientDoc = {
  name: "gradient", category: "Calculus",
  description: "Returns the vector of first partial derivatives. Variables determine the order; a successful result stores the node in value.",
  syntax: ["gradient(expression, variables)", "gradient(expression, variables, options)"],
  examples: ["gradient(\"x^2+y^2\", matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["differentiate", "jacobian"]
} satisfies HelpDocument;

export const jacobianDoc = {
  name: "jacobian", category: "Calculus",
  description: "Returns one row of first partial derivatives for each field component. Variables determine the order; a successful result stores the node in value.",
  syntax: ["jacobian(expression, variables)", "jacobian(expression, variables, options)"],
  examples: ["jacobian(matrix([\"x*y\", \"x+y\"]), matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const hessianDoc = {
  name: "hessian", category: "Calculus",
  description: "Returns the matrix of ordered second partial derivatives. Variables determine the order; a successful result stores the node in value.",
  syntax: ["hessian(expression, variables)", "hessian(expression, variables, options)"],
  examples: ["hessian(\"x^2+x*y\", matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const divergenceDoc = {
  name: "divergence", category: "Calculus",
  description: "Sums the partial derivative of each field component with respect to its corresponding variable. Variables determine the order; a successful result stores the node in value.",
  syntax: ["divergence(expression, variables)", "divergence(expression, variables, options)"],
  examples: ["divergence(matrix([\"x^2\", \"y^2\"]), matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const curlDoc = {
  name: "curl", category: "Calculus",
  description: "Returns the curl of a field with three components and three variables. Variables determine the order; a successful result stores the node in value.",
  syntax: ["curl(expression, variables)", "curl(expression, variables, options)"],
  examples: ["curl(matrix([\"-y\", \"x\", \"0\"]), matrix([\"x\", \"y\", \"z\"]).toArray()).value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const laplacianDoc = {
  name: "laplacian", category: "Calculus",
  description: "Sums the second partial derivatives of a scalar expression. Variables determine the order; a successful result stores the node in value.",
  syntax: ["laplacian(expression, variables)", "laplacian(expression, variables, options)"],
  examples: ["laplacian(\"x^2+y^2\", matrix([\"x\", \"y\"]).toArray()).value"],
  seealso: ["differentiate", "gradient"]
} satisfies HelpDocument;

export const realSetEndpointsDoc = {
  name: "realSetEndpoints", category: "Sets",
  description: "Instance-local registry for algebraic and certified constant endpoints. JavaScript callers pass the configured MathJS instance to RealSet.fromJSON to revive those endpoints.",
  syntax: ["realSetEndpoints"],
  examples: ["typeOf(realSetEndpoints)"],
  seealso: ["domainOf", "solveInequality"]
} satisfies HelpDocument;

export const domainOfDoc = {
  name: "domainOf", category: "Real analysis",
  description: "Finds the real inputs for which an expression has a defined finite real value. A set result carries an exact RealSet and any parameter conditions. Unsupported guards give a reason.",
  syntax: ["domainOf(expression, variable)", "domainOf(expression, variable, options)"],
  examples: ["domainOf(\"sqrt(4-x^2)\", \"x\").value"],
  seealso: ["solveInequality", "singularities"]
} satisfies HelpDocument;

export const solveInequalityDoc = {
  name: "solveInequality", category: "Real analysis",
  description: "Solves supported real comparisons, chains and Boolean combinations. A set result preserves exclusions such as holes caused by an original denominator.",
  syntax: ["solveInequality(relation, variable)", "solveInequality(relation, variable, options)"],
  examples: ["solveInequality(\"(x-1)/(x+2) <= 0\", \"x\").value"],
  seealso: ["domainOf", "solveEquation"]
} satisfies HelpDocument;

export const criticalPointsDoc = {
  name: "criticalPoints", category: "Real analysis",
  description: "Reports certified stationary points and included boundaries, classifications and any unresolved regions.",
  syntax: ["criticalPoints(expression, variable)", "criticalPoints(expression, variable, options)"],
  examples: ["criticalPoints(\"x^3-3*x\", \"x\").kind"],
  seealso: ["domainOf", "differentiate"]
} satisfies HelpDocument;

export const monotonicityDoc = {
  name: "monotonicity", category: "Real analysis",
  description: "Reports certified increasing, decreasing and constant intervals from derivative signs.",
  syntax: ["monotonicity(expression, variable)", "monotonicity(expression, variable, options)"],
  examples: ["monotonicity(\"x^3\", \"x\").kind"],
  seealso: ["domainOf", "differentiate"]
} satisfies HelpDocument;

export const convexityDoc = {
  name: "convexity", category: "Real analysis",
  description: "Reports certified convexity and concavity intervals from second derivative signs.",
  syntax: ["convexity(expression, variable)", "convexity(expression, variable, options)"],
  examples: ["convexity(\"x^2\", \"x\").kind"],
  seealso: ["domainOf", "differentiate"]
} satisfies HelpDocument;

export const seriesDoc = {
  name: "series", category: "Calculus",
  description: "Returns a certified truncated local expansion with exact exponent pairs and remainder order. Supports selected Taylor, Laurent, Puiseux and logarithmic germs, including reciprocal coordinates at infinity.",
  syntax: ["series(expression, variable, point, order)", "series(expression, variable, point, order, options)"],
  examples: ["series(\"exp(x)\", \"x\", 0, 4).value", "series(\"1/(x-1)\", \"x\", Infinity, 3).value"],
  seealso: ["limit", "singularities"]
} satisfies HelpDocument;

export const limitDoc = {
  name: "limit", category: "Calculus",
  description: "Computes a certified one-sided or domain-relative two-sided real limit. Results distinguish exact values, signed infinities, proved nonexistence, unsupported cases and exhausted work.",
  syntax: ["limit(expression, variable, point)", "limit(expression, variable, point, options)"],
  examples: ["limit(\"sin(x)/x\", \"x\", 0).value", "limit(\"1/x\", \"x\", 0, {direction: \"right\"}).sign"],
  seealso: ["series", "singularities"]
} satisfies HelpDocument;

export const singularitiesDoc = {
  name: "singularities", category: "Real analysis",
  description: "Classifies certified real boundaries and isolated singularities. A partial result can contain certified points alongside unresolved domain or classification evidence.",
  syntax: ["singularities(expression, variable)", "singularities(expression, variable, options)"],
  examples: ["singularities(\"1/(x-1)^2\", \"x\").kind"],
  seealso: ["domainOf", "limit"]
} satisfies HelpDocument;

export const integrateDoc = {
  name: "integrate", category: "Calculus",
  description: "Proposes a real symbolic antiderivative and reports its derivative verification and conditions. The integration constant may differ between connected components.",
  syntax: ["integrate(expression, variable)", "integrate(expression, variable, options)"],
  examples: ["integrate(\"x^3\", \"x\").value", "integrate(\"2*x*cos(x^2)\", \"x\").verification.status"],
  seealso: ["differentiate", "definiteIntegral", "quadrature"]
} satisfies HelpDocument;

export const definiteIntegralDoc = {
  name: "definiteIntegral", category: "Calculus",
  description: "Computes supported proper and improper real integrals using verified primitives and independent inward limits. Returns an exact expression, proved divergence, or a typed failure. Enable numericFallback to request quadrature when applicable.",
  syntax: ["definiteIntegral(expression, variable, lower, upper)", "definiteIntegral(expression, variable, lower, upper, options)"],
  examples: ["definiteIntegral(\"x^2\", \"x\", 0, 1).value", "definiteIntegral(\"1/x\", \"x\", -1, 1).kind"],
  seealso: ["integrate", "quadrature", "limit"]
} satisfies HelpDocument;

export const quadratureDoc = {
  name: "quadrature", category: "Calculus",
  description: "Estimates a real definite integral using adaptive Gauss–Kronrod quadrature. The result includes a heuristic error estimate, tolerance and convergence flag. Improper pieces require an independent convergence proof.",
  syntax: ["quadrature(expression, variable, lower, upper)", "quadrature(expression, variable, lower, upper, options)"],
  examples: ["quadrature(\"exp(-x^2)\", \"x\", 0, 1).value"],
  seealso: ["definiteIntegral", "integrate"]
} satisfies HelpDocument;

export const solveSystemDoc = {
  name: "solveSystem", category: "Equations",
  description: "Solves supported real systems. Supported results include verified finite solutions and continuous families. Conditions and partial coverage remain explicit.",
  syntax: ["solveSystem(equations, variables)", "solveSystem(equations, variables, options)"],
  examples: ["solveSystem(matrix([\"x+y =:= 3\", \"x-y =:= 1\"]).toArray(), matrix([\"x\", \"y\"]).toArray()).kind"],
  seealso: ["solveEquation", "solveRecurrence", "rref"]
} satisfies HelpDocument;

export const solveRecurrenceDoc = {
  name: "solveRecurrence", category: "Equations",
  description: "Finds exact closed forms for supported linear constant-coefficient recurrences on integer indices. Initial data can fix the free coefficients.",
  syntax: ["solveRecurrence(equation, sequence, index)", "solveRecurrence(equation, sequence, index, options)"],
  examples: ["solveRecurrence(\"a(n+1) =:= 2*a(n)\", \"a\", \"n\", {initial: {\"0\": 3}}).value"],
  seealso: ["solveSystem", "solveEquation"]
} satisfies HelpDocument;
