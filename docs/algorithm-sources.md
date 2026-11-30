# Algorithm sources and provenance

This register records mathematical references and any external implementation
expression adapted while building SymbolicJS.

Baseline:

- SymbolicJS: `0.1.0` at `cfa54e196e070a80060ab0821c87a04400e3d9ba`
- MathJS: `15.2.0`
- Node.js compatibility target: `>=22`

## Source register

| Capability | Reference | Use | Implementation status | License action |
|---|---|---|---|---|
| Cubic roots | Classical depressed-cubic/Cardano and trigonometric identities | Mathematical derivation | Independently implemented with MathJS nodes | None |
| Quartic roots | Classical biquadratic and Ferrari constructions | Mathematical derivation | Independently implemented with MathJS nodes | None |
| Simultaneous polynomial roots | Oliver Aberth, “Iteration methods for finding all zeros of a polynomial simultaneously,” *Mathematics of Computation* 27 (1973), 339–344, [doi:10.1090/S0025-5718-1973-0329236-7](https://doi.org/10.1090/S0025-5718-1973-0329236-7) | Algorithm description | Independently implemented; no implementation source copied or translated | None |
| Pi | John Machin's formula `pi = 16 atan(1/5) - 4 atan(1/239)` (1706), alternating series with the first-omitted-term remainder | Mathematical derivation | Independently implemented in exact BigInt interval arithmetic with outward rounding | None |
| exp, log enclosures | Taylor series of `exp` (remainder `e^ξ x^(N+1)/(N+1)!`, `e^ξ < 2` for `|x| ≤ 1/2`), `log r = k log 2 + 2 atanh((m-1)/(m+1))` with `m ∈ [1/√2, √2]`, the `atanh` tail bound `|x|^(2N+1)/((2N+1)(1-x²))` | Mathematical derivation | Independently implemented as above | None |
| Transcendence of `pi`, `exp(r)`, `log(r)` | Lindemann (1882, `pi`), Hermite–Lindemann (`exp(r)` and `log(r)` for nonzero rational / positive rational `r ≠ 1`), Gelfond–Schneider (`e^pi` transcendental, so `pi ≠ log s` for rational `s`) | Theorems used for strictness of enclosures and for the equality discipline | None (cited results) | None |
| Adaptive definite quadrature | Robert Piessens, Elise de Doncker-Kapenga, Christoph W. Überhuber and David K. Kahaner, [*QUADPACK: A Subroutine Package for Automatic Integration*](https://doi.org/10.1007/978-3-642-61786-7) | Standard quadrature constants, embedded-pair error rescaling and largest-error bisection | Independently implemented with symbolic preflight, ordinary convergence checks and deterministic budgets | None |
| Bounded real roots | Bisection and local residual minimization | Standard numerical methods | Independently implemented with explicit budgets | None |

No third-party implementation expression is currently copied or translated, so a
`THIRD_PARTY_NOTICES.md` file is not required for the current source tree.

## Rules

1. Production source must use MathJS nodes from the configured instance.
2. A mathematical formula implemented independently is documented as a reference,
   not represented as copied code.
3. Any translated implementation must change its status above before it is
   committed.
4. Nested third-party provenance must be resolved before translation.
5. Tests derived from an external result remain non-authoritative until verified by
   substitution, domain checks, and independent invariants.
