import {all, create} from 'mathjs';
import type {DifferentiateReason, DifferentiateResult, ExtensionEndpoint, RealSetEndpoint} from '../src/index.js';
import {
  EQUALITY_NODE_NAME,
  EQUALITY_OPERATOR,
  CIRCULAR_FUNCTIONS,
  CompoundTrigonometricEngine,
  NumericSolveEngine,
  allocateIntegerParameter,
  createCanonicalizeParametricFamilies,
  createInstantiateFamily,
  createMaterializeSolutions,
  createNumericSolve,
  createVerifyParametricFamily,
  createSearchScope,
  createEqualityNode,
  createEquationSymbols,
  createIsolateEquation,
  createPolynomialSolve,
  createParseEquation,
  createSolveEquation,
  createSolveEquationForAll,
  createTrigonometricSolve,
  createCompoundTrigonometricSolve,
  createSymbolicKernel,
  equationSymbols,
  importsymbolicjs,
  isEqualityNode,
  mergePartialSolveResults,
  normalizeRealInterval,
  splitEquation,
  symbolicjsFactories
} from '../src/index.js';
import type {
  EqualityNode,
  EqualityNodeConstructor,
  EqualityNodeJSON,
  CubicConstructionCertificate,
  EquivalenceCertificate,
  EquivalenceStageRecord,
  PolynomialConstructionCertificate,
  RootEnclosure,
  VerificationDefinednessPolicy,
  QuarticConstructionCertificate,
  ParametricSolutions,
  RealInterval,
  SolveResult,
  symbolicjsInstance
} from '../src/index.js';

const math: symbolicjsInstance = importsymbolicjs(create(all!));
const equation: EqualityNode = math.parseEquation('x =:= 1');
const constructor: EqualityNodeConstructor = math.EqualityNode;
const json: EqualityNodeJSON = equation.toJSON();
const result: SolveResult = math.solveEquation(equation, 'x');
const allResults: ReadonlyMap<string, SolveResult> = math.solveEquationForAll(equation);
const verification = math.symbolicKernel.verify(equation, 'x', math.parse('1'));
const interval: RealInterval = normalizeRealInterval({lower: -1, upper: 1});
const scope = createSearchScope('real', 'complete-in-interval', interval);
const symbolicNode = math.symbolic.nodes.symbol('x');
const symbolicOperation = math.symbolic.operation({limits: {steps: 1}});
const symbolicLimit = symbolicOperation.consume('steps');
const symbolicPredicate = math.symbolic.predicates.positive(symbolicNode);
const symbolicJudgment = math.symbolic.ask(symbolicPredicate);
const symbolicRequirement = math.symbolic.require(symbolicPredicate, {
  mode: 'conditional'
});
const structuralAnalysis = math.symbolic.structure.analyze(symbolicNode, {
  target: 'x'
});
const algebraAnalysis = math.symbolic.algebra.analyze(math.parse('x + y'), {
  symbols: ['x'], domain: 'real'
});
const affineView = math.symbolic.algebra.affine(math.parse('a*x + b'), {
  generator: 'x', domain: 'real', mode: 'conditional'
});
const polynomialView = math.symbolic.algebra.polynomial(math.parse('(x + y)^2'), {
  generators: ['x', 'y'], domain: 'real', mode: 'conditional'
});
const rationalView = math.symbolic.algebra.rational(math.parse('1/x'), {
  generators: ['x'], domain: 'real', mode: 'conditional'
});
const polynomialCanonical = math.symbolic.canonicalize(math.parse('x*x + 1'), {
  profile: 'polynomial', generators: ['x'], domain: 'real', mode: 'conditional'
});
const canonicalized = math.symbolic.canonicalize(symbolicNode, {
  profile: 'scalar',
  mode: 'conditional'
});

function resultKind(value: SolveResult): string {
  switch (value.kind) {
    case 'finite':
    case 'parametric':
    case 'identity':
    case 'contradiction':
    case 'partial':
    case 'unsupported':
    case 'limit':
      return value.kind;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

declare const parametric: ParametricSolutions;
declare const cubicCertificate: CubicConstructionCertificate;
declare const quarticCertificate: QuarticConstructionCertificate;
declare const polynomialCertificate: PolynomialConstructionCertificate;
declare const rootEnclosure: RootEnclosure;

void rootEnclosure.lower;
void EQUALITY_NODE_NAME;
void EQUALITY_OPERATOR;
void CIRCULAR_FUNCTIONS.sin;
void CompoundTrigonometricEngine;
void NumericSolveEngine;
void allocateIntegerParameter([]);
void createCanonicalizeParametricFamilies;
void createInstantiateFamily;
void createMaterializeSolutions;
void createNumericSolve;
void createVerifyParametricFamily;
void createEqualityNode;
void createEquationSymbols;
void createIsolateEquation;
void createPolynomialSolve;
void createParseEquation;
void createSolveEquation;
void createSolveEquationForAll;
void createTrigonometricSolve;
void createCompoundTrigonometricSolve;
void createSymbolicKernel;
void constructor;
void isEqualityNode(json);
void mergePartialSolveResults;
void equationSymbols(equation);
void result;
void allResults;
void verification;
void interval;
void scope;
void symbolicNode;
void symbolicLimit;
void symbolicJudgment;
void symbolicRequirement;
void structuralAnalysis;
void algebraAnalysis;
void affineView;
void polynomialView;
void rationalView;
void polynomialCanonical;
void canonicalized;
void resultKind(result);
void parametric;
void cubicCertificate;
void quarticCertificate;
void polynomialCertificate;
void math.canonicalizeParametricFamilies(parametric.families);
void math.instantiateFamily(parametric.families[0]!, {_k0: 0});
void math.materializeSolutions(parametric, {lower: -1, upper: 1});
void math.verifyParametricFamily(equation, 'x', parametric.families[0]!);
void math.numericSolve(equation, 'x', {
  numericFallback: true,
  interval: {lower: -1, upper: 1}
});
void splitEquation('x =:= 1');
void symbolicjsFactories;

const certificate: EquivalenceCertificate = {
  name: 'fixture-certificate',
  prove: () => null
};
const certified = math.symbolic.equivalent(math.parse('x'), math.parse('x'), {
  certificates: [certificate],
  diagnostics: true
});
const stageTrace: readonly EquivalenceStageRecord[] | undefined = certified.trace;
const definedness: VerificationDefinednessPolicy = 'legacy-solver';
void stageTrace;
void math.symbolic.verifySubstitution(math.parse('x'), math.parse('1'), 'x', math.parse('1'), {
  definedness,
  requirements: [symbolicPredicate]
});

// E3.2: the exhaustive reason switch (a new member is a type error here, as the CHANGELOG warns).
const reasonLabel = (reason: DifferentiateReason): string => {
  switch (reason) {
    case 'no-derivative-rule': case 'unsupported-node': case 'complex-domain':
    case 'rule-hypothesis-disproven': case 'unrepresentable-requirement': case 'non-open-hypothesis':
      return reason;
  }
};
const differentiated: DifferentiateResult = {kind: 'unsupported', reason: 'non-open-hypothesis'};
void reasonLabel;
void differentiated;

// E4.1b: an extension endpoint is assignable to the open RealSetEndpoint union.
declare const extension: ExtensionEndpoint;
const endpoint: RealSetEndpoint = extension;
void endpoint;
