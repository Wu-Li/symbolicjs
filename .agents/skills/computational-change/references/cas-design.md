# Designing a symbolic computation

Choose the example closest to the operation. Write down the original input, the claimed result and a hypothesis whose failure would change that result. Use the project's own return types for conditions and unresolved work. [Public conformance cases](../../../../docs/conformance.md)

## Simplification and predicates

For the principal real square root, `sqrt(u^2)` equals `abs(u)`. Replacing it with `u` also requires `u ≥ 0`. Try `u = -2`, then a real symbol of unknown sign, then a nonnegative symbol. In strict mode use a rule justified by the known facts. In conditional mode carry any extra guard on the result. For a complex symbol even the rewrite to `abs(u)` fails at `u = i`. For a new predicate handler, trace its subqueries so it cannot justify its conclusion by asking for the same fact again. [SymPy assumptions](https://docs.sympy.org/latest/guides/assumptions.html) · [SymPy custom function handlers](https://docs.sympy.org/latest/guides/custom-functions.html)

## Equation solving

Track which steps preserve solutions in both directions. Squaring `sqrt(x + 2) = x` produces candidates 2 and −1. Substitution in the original equation rejects −1. To claim the real solution set is exactly {2}, also show that every solution had to satisfy the quadratic and that both quadratic roots were examined. Dividing by a symbolic expression has the opposite risk: the zero case can disappear before candidate verification. Account for that case or expose the outstanding condition or incomplete branch. [SymPy solution sets and domain checks](https://docs.sympy.org/latest/modules/solvers/solveset.html#sympy.solvers.solveset.domain_check)

## Polynomial arithmetic

Name the generators and coefficient ring before choosing the algorithm. Dividing a polynomial by its leading coefficient 2 is valid over the rationals. Over the integers, `2*x + 1` cannot be made monic that way while retaining integer coefficients. Specify when promotion is allowed. For polynomial division, independently check `f = q*g + r` in the claimed domain and the promised degree bound on a nonzero remainder. Reconstruction alone also accepts the useless answer `q = 0, r = f` when the divisor's degree is at most that of `f`. [SymPy polynomial domains and exact quotients](https://docs.sympy.org/latest/modules/polys/domainsintro.html)

## Numerical evidence

Identify what was measured and what was bounded. A computed midpoint of zero can arise from rounding or underflow. A rigorous enclosure wholly above zero proves positivity. An enclosure spanning both signs leaves the sign undecided unless another argument settles it. If refinement reaches the work budget, preserve that uncertainty in the caller's result. Test a one-sided enclosure, one that straddles zero and exact zero. [FLINT's ball predicates](https://flintlib.org/doc/arb/predicates.html)

## Comparing with another CAS

When a reference computation informs an expected answer, record the tool and version, operation, original input, domain, assumptions and relevant options. For example, MathJS's default simplification of `x/x` loses the hole at zero. Its real context preserves it. Check zero against the original expression and confirm the identity on its defined domain. For an imported fixture, use an independent check of the value, conditions and any claimed coverage before treating it as conformance evidence. [MathJS simplification contexts](https://mathjs.org/docs/reference/functions/simplify.html) · [Project provenance rules](../../../../docs/algorithm-sources.md)
