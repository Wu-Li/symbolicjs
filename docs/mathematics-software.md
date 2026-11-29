# Mathematics software by branch and topic

**Reviewed 28 November 2026.** Start with the branch index, then read across a topic to see how much of it each tool covers. For example, SageMath, MATLAB and TensorLy all work with matrices or tensors. Their strengths separate when the task is an exact Smith normal form, a large sparse eigenproblem or a higher-order tensor decomposition.

The branches group research areas from the Mathematics Subject Classification (MSC2020) by the mathematical objects and software they share. The rows cover major topic families, from elementary arithmetic to research mathematics and applications. The index gives related two-digit MSC codes so readers can locate finer specialties. Tool selection draws on established general systems and specialist projects with documented implementations. [MSC2020 classification and scope](https://msc2020.org/)

## Reading the ratings

| Cell | Meaning for the topic named in that row |
|---|---|
| Empty | No identifiable, documented capability that directly helps with the topic in the stated tool configuration. |
| 1 | Minor utility. A relevant primitive, check or special case helps with one step. The user supplies most of the method. |
| 2 | Partial coverage. The tool handles a meaningful subset, with substantial gaps or manual setup for ordinary cases. |
| 3 | Substantial coverage. Several central methods work directly. Important classes of problems still need another tool or significant custom work. |
| 4 | Broad coverage. The tool supports most standard workflows and many advanced cases. Recognizable gaps remain. |
| 5 | Near-complete modeling of the stated topic. The tool represents and handles nearly every case within the row's scope, apart from exceptional or intractable problems. |

The scores are editorial judgments based on the linked project manuals. They measure breadth within a row. A 5 for exact rational arithmetic and a 5 for discrete Fourier transforms make claims about different tasks. A row that groups related methods can give partial credit for just one of them. General-purpose programmability alone earns a blank. Interpret blanks in light of the review date and the named packages.

A proof assistant gets credit for expressing definitions and checking user-guided proofs. A numerical library gets credit for approximations. A database gets credit for retrieval of known objects and invariants. The notes by each matrix identify the task and relevant extensions. A named solver interface receives credit for methods it exposes through a compatible installed backend. Mathematica denotes the Wolfram Language as provided with Mathematica.

**MathJS + SymbolicJS** means the full MathJS 15.2.0 instance with every SymbolicJS 0.6.1 install group at commit `6e1ddb5`. MathJS contributes matrices, complex numbers, fractions, statistics, derivatives, Fourier transforms and a nonstiff ODE integrator. SymbolicJS adds first-class scalar equations, selected exact and periodic solution families, verified polynomial roots and explicitly bounded numerical search. Its experimental symbolic service checks some identities under recorded assumptions. The score can come from either package. For example, numeric matrix solving in MathJS and single-target equation solving in SymbolicJS are distinct capabilities. [MathJS functions](https://mathjs.org/docs/reference/functions.html) · [SymbolicJS API](api.md) · [SymbolicJS conformance examples](conformance.md) · [Solver limits](performance.md)

## Branch index

The tool column lists the branch-specific comparisons. Every linked matrix also includes **MathJS + SymbolicJS**, even where all its cells are empty.

| Branch | Related MSC2020 codes | Major tools compared |
|---|---|---|
| [Arithmetic and elementary mathematics](#arithmetic-and-elementary-mathematics) | 00, 11, 97 | GeoGebra, Desmos, SymPy, Mathematica |
| [Mathematical logic and foundations](#mathematical-logic-and-foundations) | 03, 06 | Lean + mathlib, Rocq, Isabelle, Vampire, Z3 |
| [Discrete mathematics and combinatorics](#discrete-mathematics-and-combinatorics) | 05, 06 | SageMath, Mathematica, GAP, NetworkX, nauty/Traces |
| [Algebra](#algebra) | 08, 12, 13, 16, 17, 20 | SageMath, Magma, GAP, SymPy, Mathematica |
| [Linear and multilinear algebra](#linear-and-multilinear-algebra) | 15 | SageMath, LAPACK, NumPy + SciPy, MATLAB, TensorLy |
| [Number theory](#number-theory) | 11, 12 | PARI/GP, SageMath, Magma, LMFDB |
| [Category theory and homological algebra](#category-theory-and-homological-algebra) | 18, 19 | Lean + mathlib, GAP (CAP and homalg), Catlab.jl, Macaulay2 |
| [Geometry](#geometry) | 22, 51, 52, 53 | GeoGebra, SageMath, Maple, CGAL, polymake |
| [Algebraic geometry](#algebraic-geometry) | 14, 19 | Macaulay2, Singular, OSCAR, Magma, SageMath, HomotopyContinuation.jl |
| [Topology](#topology) | 19, 22, 54, 55, 57 | SageMath, Regina, SnapPy, GUDHI, Lean + mathlib |
| [Calculus, real analysis and measure theory](#calculus-real-analysis-and-measure-theory) | 26, 28, 40 | Mathematica, Maple, SymPy, Chebfun, Lean + mathlib |
| [Complex analysis and special functions](#complex-analysis-and-special-functions) | 30, 31, 32, 33 | Mathematica, Maple, FLINT (Arb/ACB), Chebfun, Lean + mathlib |
| [Functional analysis, harmonic analysis and approximation](#functional-analysis-harmonic-analysis-and-approximation) | 41, 42, 43, 44, 45, 46, 47 | Lean + mathlib, ApproxFun.jl, Chebfun, Mathematica, PyWavelets |
| [Differential equations and dynamical systems](#differential-equations-and-dynamical-systems) | 34, 35, 37, 39, 58 | Mathematica, Maple, MATLAB, Julia SciML + JuliaDynamics, FEniCSx |
| [Calculus of variations and inverse problems](#calculus-of-variations-and-inverse-problems) | 35, 49, 65 | SymPy, Mathematica, CasADi, dolfin-adjoint, SimPEG |
| [Probability and stochastic processes](#probability-and-stochastic-processes) | 60 | Mathematica, R + CRAN, SciPy, Lean + mathlib |
| [Statistics](#statistics) | 62 | R + CRAN, SciPy + statsmodels, SAS/STAT, Stata, Stan |
| [Statistical learning and mathematical data science](#statistical-learning-and-mathematical-data-science) | 62, 68 | scikit-learn, R + tidymodels, PyTorch, GPyTorch |
| [Numerical analysis and scientific computing](#numerical-analysis-and-scientific-computing) | 65 | SciPy, MATLAB, LAPACK, PETSc + SLEPc, FLINT (Arb) |
| [Optimization and operations research](#optimization-and-operations-research) | 49, 90 | JuMP, CVXPY, Gurobi, CPLEX Studio, OR-Tools |
| [Theoretical computer science](#theoretical-computer-science) | 03, 68 | Isabelle + AFP, automata-lib, Spot, Z3, PRISM |
| [Information theory, coding and cryptography](#information-theory-coding-and-cryptography) | 11, 68, 81, 94 | dit, SageMath, MATLAB + Communications Toolbox, EasyCrypt, Qiskit |
| [Signal processing, systems and control theory](#signal-processing-systems-and-control-theory) | 49, 93, 94 | MATLAB + Simulink, SciPy + python-control, GNU Octave, Mathematica |
| [Mathematical physics and engineering mathematics](#mathematical-physics-and-engineering-mathematics) | 70, 74, 76, 78, 80, 81, 82, 83 | Maple, MATLAB + Simulink, COMSOL, QuTiP, LAMMPS |
| [Game theory, social choice and mathematical economics](#game-theory-social-choice-and-mathematical-economics) | 91 | Gambit, SageMath, QuantEcon, Dynare, pref_voting |
| [Financial and actuarial mathematics](#financial-and-actuarial-mathematics) | 60, 62, 91 | QuantLib, R finance and actuarial packages, MATLAB finance toolboxes, Cvxportfolio |
| [Mathematical biology and ecology](#mathematical-biology-and-ecology) | 92 | R ecology packages, Catalyst.jl + SciML, COPASI, SLiM, msprime, Brian 2 |
| [Mathematical earth and space sciences](#mathematical-earth-and-space-sciences) | 85, 86 | Astropy, REBOUND, CAMB, PROJ, SimPEG, ObsPy, Dedalus |

## Arithmetic and elementary mathematics

A graph can locate an intersection to screen precision. An exact solver can return a radical or an entire periodic family. The distinction matters even for a familiar equation such as `sin(x) = 1/2`. The Desmos column includes its graphing calculator and geometry tool. [GeoGebra Calculator Suite](https://help.geogebra.org/hc/en-us/articles/8379325433629-Calculator-Suite) · [Desmos graphing guide](https://help.desmos.com/hc/en-us/articles/202529279-Desmos-Graphing-Calculator-User-Guide) · [Desmos geometry guide](https://help.desmos.com/hc/en-us/articles/25041924352909-Desmos-Geometry-Tool-User-Guide) · [SymPy solving guide](https://docs.sympy.org/latest/guides/solving/index.html)

| Topic | GeoGebra | Desmos | SymPy | Mathematica | MathJS + SymbolicJS |
|---|---|---|---|---|---|
| Integer and rational arithmetic, including exact fractions | 5 | 3 | 5 | 5 | 5 |
| Powers, radicals, logarithms and exact simplification | 4 | 2 | 4 | 4 | 3 |
| Ratios, percentages and proportions | 5 | 4 | 5 | 5 | 5 |
| Polynomial expansion, factoring and rational expressions | 4 | 1 | 4 | 4 | 3 |
| Linear and quadratic equations in one real unknown | 5 | 3 | 5 | 5 | 4 |
| Systems of elementary algebraic equations | 4 | 3 | 4 | 4 | 2 |
| Solving elementary inequalities and describing solution sets | 4 | 3 | 3 | 4 | 1 |
| Trigonometric identities and periodic equations | 4 | 2 | 3 | 4 | 3 |
| Graphs of functions, transformations and intersections | 5 | 5 | 3 | 5 | 1 |
| Straightedge-and-compass constructions and measurement | 5 | 4 | 2 | 4 | 1 |

MathJS supplies fraction arithmetic and numeric matrix solves. Scalar solving and conditional equivalence checks come from SymbolicJS. Its limited credit for inequalities is for checking a proposed value or a domain condition. For graphs, it can compute points and selected intersections.

## Mathematical logic and foundations

| Topic | Lean + mathlib | Rocq | Isabelle | Vampire | Z3 | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Propositional logic and Boolean satisfiability | 4 | 4 | 4 | 3 | 5 | 1 |
| First-order logic with equality and quantifiers | 4 | 4 | 4 | 4 | 3 | |
| Higher-order logic and interactive theorem proving | 4 | 4 | 4 | 2 | 1 | |
| Constructive logic and dependent type theory | 4 | 4 | 2 | | | |
| Proof theory, deductive calculi and metatheorems | 3 | 4 | 4 | 2 | 1 | |
| Model theory, structures and definability | 3 | 2 | 2 | 1 | 1 | |
| Finite sets, relations and Boolean algebras | 4 | 4 | 4 | 2 | 3 | 2 |
| Axiomatic set theory, ordinals and cardinals | 4 | 2 | 4 | | | |
| Descriptive set theory and standard Borel spaces | 2 | | 3 | | | |
| Computability, recursive functions and undecidability | 3 | 4 | 3 | | | |
| Decision procedures for arithmetic and bit-vector theories | 3 | 3 | 3 | 2 | 4 | |

In the proof-assistant columns, a rating measures the machinery available to **develop and check a proof**. For example, Isabelle/ZF has a formal development of forcing and the independence of the continuum hypothesis. Vampire searches for proofs from axioms. Z3 can find a satisfying interpretation for many formulas, which earns it limited credit for model theory. MathJS evaluates Boolean expressions and provides concrete finite-set operations. [Lean library overview](https://mathlib.org/mathlib-overview.html) · [Lean model theory](https://leanprover-community.github.io/mathlib4_docs/Mathlib/ModelTheory/Fraisse.html) · [Rocq manual](https://rocq-prover.org/doc/v9.3/refman/) · [Rocq first-order logic library](https://github.com/uds-psl/coq-library-fol) · [Rocq undecidability library](https://github.com/uds-psl/coq-library-undecidability) · [Isabelle proof archive](https://isa-afp.org/topics/) · [Isabelle/ZF forcing](https://isa-afp.org/entries/Independence_CH.html) · [Vampire](https://github.com/vprover/vampire) · [Z3 solver guide](https://theory.stanford.edu/~nikolaj/programmingz3.html) · [MathJS functions](https://mathjs.org/docs/reference/functions.html).

## Discrete mathematics and combinatorics

| Topic | SageMath | Mathematica | GAP | NetworkX | nauty/Traces | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Counting, permutations, partitions and combinations | 4 | 4 | 3 | | | 2 |
| Generating functions and enumeration by recurrence | 4 | 4 | 1 | | | 1 |
| Algebraic combinatorics, tableaux and symmetric functions | 4 | 2 | 3 | | | |
| Group actions, orbits and symmetry-reduced enumeration | 4 | 4 | 4 | 1 | 3 | |
| Finite posets, lattices and Möbius inversion | 4 | 2 | 2 | 2 | | |
| Matroids, minors and representability | 4 | 1 | 1 | 1 | | |
| Block designs, incidence structures and finite geometries | 4 | 2 | 4 | 1 | 2 | |
| Graph traversal, shortest paths and connectivity | 5 | 5 | 3 | 5 | | |
| Graph isomorphism, automorphisms and canonical labeling | 5 | 4 | 4 | 3 | 5 | |
| Matching, coloring, flows and cuts | 4 | 4 | 3 | 4 | 1 | |
| Spectral graph theory and graph polynomials | 4 | 4 | 3 | 3 | | 1 |
| Extremal and probabilistic combinatorics | 3 | 2 | 2 | 2 | 2 | |
| Combinatorics on words and finite sequences | 4 | 2 | 1 | | | |

For graph isomorphism, NetworkX can return a mapping between two graphs. Canonical labeling in nauty solves a different practical problem, assigning the same representative to every graph in an isomorphism class. GAP includes the GRAPE and DESIGN packages here. MathJS supplies counting functions and eigenvalues of a supplied adjacency matrix. Scalar polynomial roots can assist a hand-derived recurrence. [SageMath combinatorics](https://doc.sagemath.org/html/en/reference/combinat/index.html) · [SageMath matroids](https://doc.sagemath.org/html/en/reference/matroids/index.html) · [SageMath graphs](https://doc.sagemath.org/html/en/reference/graphs/index.html) · [Wolfram discrete mathematics](https://reference.wolfram.com/language/guide/DiscreteMathematics.html) · [GAP graphs](https://www.gap-system.org/capabilities/graphs) · [GAP DESIGN](https://gap-packages.github.io/design/) · [NetworkX algorithms](https://networkx.org/documentation/stable/reference/algorithms/index.html) · [nauty and Traces](https://pallini.di.uniroma1.it/) · [MathJS functions](https://mathjs.org/docs/reference/functions.html).

## Algebra

| Topic | SageMath | Magma | GAP | SymPy | Mathematica | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Elementary algebra, expression simplification and scalar equations | 4 | 3 | 2 | 4 | 4 | 3 |
| Exact univariate polynomial arithmetic and factorization over the rationals | 5 | 5 | 4 | 5 | 5 | 2 |
| Multivariate polynomial rings, ideals, elimination and Gröbner bases | 4 | 4 | 2 | 3 | 4 | 1 |
| Finite fields, extensions and polynomial arithmetic over them | 5 | 5 | 4 | 2 | 4 | 1 |
| Algebraic field extensions and Galois groups | 4 | 4 | 3 | 2 | 3 | |
| Finite permutation groups, subgroups and group actions | 4 | 5 | 5 | 3 | 4 | |
| Finitely presented groups, coset enumeration and word reduction | 3 | 4 | 4 | 3 | 1 | |
| Semigroups and monoids | 3 | 4 | 4 | 1 | 1 | |
| Rings, modules and homomorphisms over presented rings | 4 | 4 | 3 | 2 | 2 | |
| Associative algebras, quivers and their representations | 4 | 4 | 4 | 1 | 1 | |
| Finite-group representations and character tables | 4 | 4 | 4 | 1 | 2 | |
| Lie algebras, root systems and highest weights | 4 | 4 | 3 | 2 | 2 | |
| Invariant theory, polynomial invariants and symmetry | 3 | 4 | 3 | 2 | 2 | 1 |

The MathJS + SymbolicJS scalar-equation score reflects one target at a time, including symbolic polynomial solutions through degree four. MathJS contributes rationalization and simplification to polynomial work, and modular arithmetic for prime fields. Quiver computations in GAP include QPA. [SymbolicJS solver guide](algorithms.md) · [MathJS functions](https://mathjs.org/docs/reference/functions.html) · [SageMath reference](https://doc.sagemath.org/html/en/reference/index.html) · [Magma handbook](https://magma.maths.usyd.edu.au/magma/handbook/) · [GAP capabilities](https://www.gap-system.org/) · [QPA](https://gap-packages.github.io/qpa/) · [SymPy reference](https://docs.sympy.org/latest/reference/index.html) · [Wolfram polynomial systems](https://reference.wolfram.com/language/guide/PolynomialSystems.html) · [Wolfram group theory](https://reference.wolfram.com/language/guide/GroupTheory.html)

## Linear and multilinear algebra

The coefficient domain determines which tool to reach for. SageMath can compute a Smith form over the integers. LAPACK and SciPy address different questions about floating-point matrices, including least squares and spectral decompositions. The MATLAB column includes Symbolic Math Toolbox for exact computations. [SageMath matrices](https://doc.sagemath.org/html/en/reference/matrices/index.html) · [LAPACK Users’ Guide](https://netlib.org/lapack/lug/index.html) · [SciPy dense routines](https://docs.scipy.org/doc/scipy/reference/linalg.html) · [SciPy sparse routines](https://docs.scipy.org/doc/scipy/reference/sparse.linalg.html) · [MATLAB linear algebra](https://www.mathworks.com/help/matlab/linear-algebra.html) · [MATLAB symbolic Jordan form](https://www.mathworks.com/help/symbolic/sym.jordan.html) · [TensorLy decompositions](https://tensorly.org/stable/user_guide/tensor_decomposition.html)

| Topic | SageMath | LAPACK | NumPy + SciPy | MATLAB | TensorLy | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Vector spaces, bases, kernels and images | 5 | 3 | 4 | 4 | 1 | 2 |
| Exact elimination over rational and finite fields | 5 | | | 3 | | 1 |
| Numeric dense linear systems and least squares | 4 | 5 | 5 | 5 | 2 | 3 |
| Sparse linear systems and iterative methods | 3 | 1 | 4 | 4 | | 2 |
| Eigenvalues, invariant subspaces and generalized eigenproblems | 4 | 5 | 5 | 5 | 2 | 3 |
| Orthogonal factorizations, SVD and low-rank approximation | 4 | 5 | 5 | 5 | 4 | 2 |
| Matrix functions, exponentials and matrix equations | 3 | 2 | 4 | 4 | | 3 |
| Canonical forms over fields and integer rings | 5 | | | 3 | | |
| Bilinear, quadratic and sesquilinear forms | 4 | 2 | 3 | 3 | | 2 |
| Tensor products, contractions and changes of basis | 4 | | 3 | 4 | 4 | 2 |
| Higher-order tensor decompositions (CP, Tucker, tensor train) | | | 1 | 1 | 4 | |

LAPACK's structured banded and tridiagonal solvers account for its limited sparse score. MathJS provides LU, sparse LU, QR, a Schur decomposition, eigenpairs, Kronecker products and selected matrix functions. QR accounts for its credit on the SVD/low-rank row. NumPy supplies tensor contractions through `einsum`. [MathJS function reference](https://mathjs.org/docs/reference/functions.html) · [NumPy tensor contractions](https://numpy.org/doc/stable/reference/generated/numpy.einsum.html)

## Number theory

| Topic | PARI/GP | SageMath | Magma | LMFDB | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- |
| Divisibility, Bézout coefficients, congruences and modular inverses | 5 | 5 | 5 | | 3 |
| Primality, integer factorization and arithmetic functions | 4 | 4 | 4 | | 2 |
| Continued fractions, rational approximation and integer relations | 4 | 4 | 4 | | 1 |
| Additive problems, sums of squares and representations by quadratic forms | 3 | 4 | 4 | 1 | |
| Diophantine equations, including Pell, Thue and integral points | 3 | 3 | 4 | 1 | 1 |
| Number fields, ideals, class groups and units | 4 | 4 | 4 | 2 | |
| Local fields, p-adic arithmetic, precision and extensions | 4 | 4 | 4 | 2 | |
| Algebraic function fields, places and divisors | 1 | 4 | 4 | | |
| Elliptic curves, torsion, descent and rank bounds | 4 | 4 | 4 | 2 | |
| Higher-genus curves, Jacobians and rational points | 2 | 3 | 4 | 2 | |
| Modular and automorphic forms, Hecke operators and eigenvalues | 3 | 4 | 4 | 3 | |
| Analytic number theory, prime counts, zeta and L-functions | 4 | 4 | 3 | 2 | 1 |
| Class field theory and explicit abelian extensions | 4 | 3 | 4 | 2 | |
| Finding and cross-referencing tabulated arithmetic objects | 2 | 3 | 3 | 4 | |

LMFDB earns its highest score for searches such as tracing an elliptic curve to its modular form and L-function. Its arithmetic-topic scores reflect the invariants available for catalogued objects. The JavaScript pairing has integer arithmetic, primality tests and an extended Euclidean algorithm, which gives a particular solution to a solvable linear Diophantine equation. [PARI/GP catalogue](https://pari.math.u-bordeaux.fr/dochtml/ref-stable/) · [SageMath number theory](https://doc.sagemath.org/html/en/reference/index.html#number-theory) · [Magma handbook](https://magma.maths.usyd.edu.au/magma/handbook/) · [LMFDB collections](https://www.lmfdb.org/) · [MathJS functions](https://mathjs.org/docs/reference/functions.html) · [MathJS Riemann zeta function](https://mathjs.org/docs/reference/functions/zeta.html)

## Category theory and homological algebra

| Topic | Lean + mathlib | GAP (CAP and homalg) | Catlab.jl | Macaulay2 | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- |
| Categories, functors, natural transformations and equivalences | 4 | 4 | 4 | 1 | |
| Limits, colimits, universal properties and adjunctions | 4 | 4 | 3 | 2 | |
| Monoidal categories, tensor products and coherence | 4 | 4 | 4 | 2 | |
| Applied category theory, wiring diagrams and data migration | 1 | 2 | 4 | | |
| Sites, sheaves, topoi and categorical logic | 3 | 2 | 2 | 2 | |
| Abelian categories, kernels, cokernels and exactness | 4 | 4 | 1 | 4 | |
| Chain complexes, chain maps and homology | 4 | 4 | | 4 | |
| Free resolutions, syzygies and derived functors such as Ext and Tor | 3 | 4 | | 4 | |
| Derived and triangulated categories | 3 | 3 | | 2 | |
| Spectral sequences and filtrations of complexes | 3 | 3 | | 3 | |
| Higher category theory, bicategories and higher morphisms | 2 | 1 | 2 | | |

A Lean proof can quantify over all categories meeting stated hypotheses. GAP's CAP and homalg packages perform constructions in categories with implemented operations. Macaulay2 computes many of the corresponding invariants for explicit modules over polynomial rings and their quotients. [Mathematics in mathlib](https://mathlib.org/mathlib-overview.html) · [mathlib spectral sequences](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Algebra/Homology/SpectralSequence/Basic.html) · [GAP CAP manual](https://homalg-project.github.io/CAP_project/CAP/doc/chap0_mj.html) · [homalg](https://homalg-project.github.io/homalg_project/homalg/) · [Catlab.jl manual](https://algebraicjulia.github.io/Catlab.jl/stable/) · [Macaulay2 reference](https://macaulay2.com/doc/Macaulay2/share/doc/Macaulay2/Macaulay2Doc/html/index.html) · [Macaulay2 spectral sequences](https://macaulay2.com/doc/Macaulay2/share/doc/Macaulay2/SpectralSequences/html/index.html)

## Geometry

| Topic | GeoGebra | SageMath | Maple | CGAL | polymake | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Euclidean and analytic geometry, incidence, distances and conics | 4 | 3 | 4 | 4 | 2 | 2 |
| Synthetic geometry, dependent constructions and loci | 4 | 2 | 3 | 2 | | 1 |
| Affine and projective transformations, coordinates and incidence | 3 | 4 | 3 | 3 | 3 | 2 |
| Spherical and hyperbolic geometry, geodesics and models | 2 | 3 | 3 | 3 | | 1 |
| Convex and discrete geometry, hulls, cones, polytopes and face lattices | 2 | 4 | 3 | 4 | 5 | |
| Computational geometry, Voronoi diagrams and Delaunay triangulations | 3 | 3 | 3 | 4 | 3 | |
| Geometric modeling, polygon meshes and surface reconstruction | 1 | 1 | 2 | 4 | 1 | |
| Differential geometry of curves and surfaces, frames and curvature | 3 | 4 | 4 | 2 | | 1 |
| Smooth manifolds, charts, vector bundles and differential forms | | 4 | 4 | | | |
| Riemannian and pseudo-Riemannian metrics, connections and curvature | | 4 | 4 | | | |
| Symplectic and Poisson geometry, forms and brackets | | 3 | 3 | | | |
| Lie groups, smooth actions and invariant vector fields | | 2 | 3 | | | |

GeoGebra keeps a construction linked as points move. CGAL supplies algorithms for geometric data, including robust predicates and mesh processing. A smooth metric with coordinate changes belongs to a different workflow, supported by SageManifolds and Maple's DifferentialGeometry package. MathJS supplies point distances, line intersections, vector operations and derivatives along parametrized curves. [GeoGebra geometry commands](https://geogebra.github.io/docs/manual/en/commands/Geometry_Commands/) · [SageManifolds](https://doc.sagemath.org/html/en/reference/manifolds/index.html) · [Maple DifferentialGeometry](https://www.maplesoft.com/support/help/Maple/view.aspx?path=DifferentialGeometry) · [CGAL packages](https://doc.cgal.org/latest/Manual/packages.html) · [polymake applications](https://polymake.org/doku.php/documentation) · [MathJS geometry functions](https://mathjs.org/docs/reference/functions.html#geometry-functions) · [SageMath nilpotent Lie groups](https://doc.sagemath.org/html/en/reference/groups/sage/groups/lie_gps/nilpotent_lie_group.html) · [Maple group actions](https://www.maplesoft.com/support/help/maple/view.aspx?path=DifferentialGeometry/GroupActions)

## Algebraic geometry

| Topic | Macaulay2 | Singular | OSCAR | Magma | SageMath | HomotopyContinuation.jl | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Affine and projective varieties, defining ideals and morphisms | 4 | 4 | 4 | 4 | 4 | 2 | 1 |
| Scheme structure, nonreduced schemes and local rings | 4 | 3 | 4 | 3 | 3 | | |
| Decomposition, dimension, degree and Hilbert functions | 4 | 4 | 4 | 4 | 4 | 3 | |
| Singularities, local invariants, normalization and resolution | 4 | 4 | 3 | 4 | 3 | 1 | |
| Curves and surfaces, parametrization, genus and birational maps | 4 | 4 | 4 | 4 | 3 | 1 | |
| Sheaves, vector bundles and sheaf cohomology | 4 | 3 | 3 | 3 | 2 | | |
| Divisors, intersection theory and Chow rings | 4 | 3 | 4 | 3 | 3 | 2 | |
| Toric varieties, fans and torus-invariant divisors | 4 | 3 | 4 | 3 | 4 | | |
| Tropical varieties, initial ideals and polyhedral complexes | 3 | 4 | 4 | 2 | 2 | 1 | |
| Moduli and deformation theory of explicit algebraic families | 3 | 3 | 2 | 3 | 2 | 1 | |
| Arithmetic geometry, rational points and reduction of varieties | 2 | 2 | 3 | 4 | 4 | | |
| Algebraic K-theory, low K-groups and classes on flag varieties | 2 | | 2 | | | | |
| Numerical algebraic geometry, path tracking and witness sets | 4 | 3 | | | 3 | 4 | |

A Gröbner basis and a numerical witness set answer different questions about a polynomial system. The former supports exact ideal membership and elimination. The latter samples irreducible components, including those of positive dimension. MathJS + SymbolicJS can work with individual defining equations, including roots on the affine line. On the K-theory row, Macaulay2 computes classes on flag varieties and OSCAR handles explicit finite rings. [Macaulay2 package catalogue](https://macaulay2.com/doc/Macaulay2/share/doc/Macaulay2/Macaulay2Doc/html/_packages_spprovided_spwith_sp__Macaulay2.html) · [Singular libraries](https://www.singular.uni-kl.de/web/) · [OSCAR manual](https://docs.oscar-system.org/stable/) · [Magma algebraic geometry](https://magma.maths.usyd.edu.au/magma/handbook/part/15) · [SageMath schemes](https://doc.sagemath.org/html/en/reference/schemes/index.html) · [HomotopyContinuation.jl](https://www.juliahomotopycontinuation.org/HomotopyContinuation.jl/stable/) · [SageMath interface to PHCpack](https://doc.sagemath.org/html/en/reference/interfaces/sage/interfaces/phc.html) · [Macaulay2 flag variety K-theory](https://macaulay2.com/doc/Macaulay2/share/doc/Macaulay2/CotangentSchubert/html/index.html) · [OSCAR K₁ of a finite ring](https://docs.oscar-system.org/stable/NumberTheory/finiteringunits/)

## Topology

| Topic | SageMath | Regina | SnapPy | GUDHI | Lean + mathlib | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| General topology, continuity, compactness and separation axioms | 1 | | | | 4 | |
| Metric and uniform spaces, convergence and completion | 2 | | | 1 | 4 | 1 |
| Simplicial, cubical and cell complexes | 4 | 4 | 2 | 4 | 2 | |
| Algebraic topology, homology, Betti numbers and cohomology | 4 | 4 | 3 | 3 | 3 | |
| Fundamental groups and covering spaces | 3 | 3 | 4 | | 3 | |
| Higher homotopy groups, fibrations and simplicial models | 3 | 1 | | | 2 | |
| Knot and link diagrams, complements and invariants | 4 | 4 | 4 | | | |
| Geometric topology of hyperbolic 3-manifolds and Dehn surgery | 1 | 3 | 4 | | | |
| 3-manifold recognition, decomposition and normal surfaces | 1 | 4 | 2 | | | |
| 4-manifold triangulations and intersection forms | 1 | 3 | | | | |
| Topological groups and continuous group operations | 2 | | | | 3 | |
| Topological K-theory, vector bundles and the Chern character | 1 | | | | 1 | |
| Topological data analysis, filtrations and persistent homology | 3 | | | 4 | | |

Regina recognizes a triangulated 3-sphere and searches for normal surfaces. SnapPy works with hyperbolic structures on 3-manifolds and their fillings. GUDHI follows homology across a filtration. The JavaScript score for metric spaces covers evaluation of Euclidean distances and norms. SageMath's higher homotopy computations include its optional Kenzo interface. Lean's column measures support for formalizing definitions and proofs. [Regina capabilities](https://regina-normal.github.io/) · [SnapPy manual](https://snappy.computop.org/) · [GUDHI modules](https://gudhi.inria.fr/python/latest/) · [SageMath topology](https://doc.sagemath.org/html/en/reference/topology/index.html) · [SageMath–Kenzo interface](https://doc.sagemath.org/html/en/reference/interfaces/sage/interfaces/kenzo.html) · [Mathematics in mathlib](https://mathlib.org/mathlib-overview.html) · [SageMath characteristic classes](https://doc.sagemath.org/html/en/reference/manifolds/sage/manifolds/differentiable/characteristic_cohomology_class.html) · [mathlib vector bundles](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Topology/VectorBundle/Constructions.html)

## Calculus, real analysis and measure theory

For an integral, finding an antiderivative, approximating a definite value and proving integrability under hypotheses are three different tasks. Lean scores cover checked statements and proofs using mathlib, with the author supplying proof steps. [Mathematica calculus](https://reference.wolfram.com/language/guide/Calculus.html) · [Maple calculus](https://www.maplesoft.com/support/help/maple/view.aspx?path=MaplePortal%2FExplorationsInCalculus) · [SymPy calculus](https://docs.sympy.org/latest/modules/calculus/index.html) · [SymPy integrals](https://docs.sympy.org/latest/modules/integrals/integrals.html) · [Chebfun guide](https://www.chebfun.org/docs/guide/) · [Mathematics in mathlib](https://mathlib.org/mathlib-overview.html)

| Topic | Mathematica | Maple | SymPy | Chebfun | Lean + mathlib | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Limits, continuity and singularities of real functions | 4 | 4 | 3 | 2 | 4 | 1 |
| Symbolic differentiation and partial derivatives | 5 | 5 | 4 | | 3 | 3 |
| Gradients, Jacobians and vector calculus | 4 | 4 | 4 | 3 | 3 | 2 |
| Antiderivatives and symbolic definite integrals | 4 | 4 | 3 | | 2 | |
| Numerical definite integration and quadrature | 4 | 4 | 3 | 4 | | 1 |
| Sequences, infinite series, convergence and summability | 4 | 4 | 3 | 2 | 4 | 1 |
| Taylor and asymptotic expansions | 4 | 4 | 4 | 2 | 3 | 1 |
| Extrema, monotonicity and convexity of real functions | 4 | 4 | 3 | 3 | 3 | 2 |
| Sigma-algebras, measurable maps and abstract measures | 1 | | 1 | | 4 | |
| Lebesgue integration and convergence theorems | 2 | 1 | 1 | | 4 | |
| Multivariable integration and change of variables | 4 | 4 | 3 | 3 | 3 | |

MathJS differentiates a supported scalar expression with respect to a named variable. SymbolicJS can exclude poles in selected rational expressions and locate some stationary points after differentiation. Repeated derivatives give some Taylor coefficients. For a smooth integrand on a finite interval, the MathJS ODE solver can approximate its integral by advancing a state with derivative equal to the integrand. [MathJS ODE solver](https://mathjs.org/docs/reference/functions/solveODE.html)

## Complex analysis and special functions

FLINT's Arb/ACB routines enclose values in real or complex balls and can certify error bounds. Chebfun represents functions numerically along intervals or contours. These capabilities answer different questions from a symbolic residue calculation. [Mathematica complex functions](https://reference.wolfram.com/language/guide/FunctionsOfComplexVariables.html) · [Maple residues](https://www.maplesoft.com/support/help/Maple/view.aspx?path=residue) · [Maple series](https://www.maplesoft.com/support/help/maple/view.aspx?path=series) · [FLINT rigorous integration](https://flintlib.org/doc/acb_calc/integrate.html) · [FLINT special functions](https://flintlib.org/doc/algorithms/special-functions/index.html) · [Chebfun complex analysis](https://www.chebfun.org/docs/guide/guide05.html) · [Mathematics in mathlib](https://mathlib.org/mathlib-overview.html)

| Topic | Mathematica | Maple | FLINT (Arb/ACB) | Chebfun | Lean + mathlib | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Complex arithmetic and elementary functions on principal branches | 5 | 5 | 5 | 3 | 3 | 4 |
| Holomorphic functions, singularities and branch structure | 4 | 4 | 2 | 2 | 3 | 1 |
| Taylor and Laurent series, poles and residues | 4 | 4 | 3 | 2 | 3 | 1 |
| Contour integration and Cauchy formulas | 4 | 4 | 4 | 4 | 3 | |
| Locating and counting zeros in the complex plane | 4 | 4 | 3 | 3 | 2 | 2 |
| Conformal maps and plane potential problems | 3 | 3 | 1 | 3 | 2 | |
| Gamma, zeta, Bessel and hypergeometric functions | 5 | 5 | 4 | 2 | 2 | 2 |
| Elliptic functions, theta functions and modular forms | 4 | 4 | 4 | 1 | 2 | |
| Analytic continuation and monodromy | 3 | 3 | 2 | 1 | 2 | |
| Several complex variables and analytic spaces | 2 | 2 | 1 | | 2 | |

For complex zeros, MathJS accepts complex polynomial coefficients through degree three. SymbolicJS also handles numerical real-coefficient polynomials and conditional symbolic quadratics. Its special-function score includes gamma, erf and zeta on supported argument types. Check each function's input domain before using it on a complex argument. [MathJS function reference](https://mathjs.org/docs/reference/functions.html) · [SymbolicJS complex solver](api.md#complex-polynomial-roots) · [MathJS polynomial roots](https://mathjs.org/docs/reference/functions/polynomialRoot.html)

## Functional analysis, harmonic analysis and approximation

An FFT computes coefficients of finite sampled data. A theorem about the Fourier transform on a function space needs additional structure, such as a measure and a norm. The two rows below make that difference visible. [Mathlib library overview](https://mathlib.org/mathlib-overview.html) · [Mathlib Fourier transform](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Analysis/Fourier/FourierTransform.html) · [ApproxFun.jl](https://juliaapproximation.github.io/ApproxFun.jl/latest/) · [Chebfun guide](https://www.chebfun.org/docs/guide/) · [Mathematica integral transforms](https://reference.wolfram.com/language/guide/IntegralTransforms.html) · [PyWavelets](https://pywavelets.readthedocs.io/en/latest/)

| Topic | Lean + mathlib | ApproxFun.jl | Chebfun | Mathematica | PyWavelets | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Banach and Hilbert spaces, duality and completeness | 4 | 2 | 2 | 1 | | |
| Bounded operators, spectrum and spectral theory | 3 | 3 | 3 | 2 | | 1 |
| Orthogonal polynomials and function approximation | 3 | 4 | 4 | 4 | 1 | 1 |
| Interpolation, best approximation and uniform error | 2 | 3 | 4 | 4 | 1 | 1 |
| Fourier series, convolution and periodic functions | 3 | 4 | 4 | 4 | 1 | 2 |
| Discrete Fourier analysis and FFTs | 2 | 3 | 4 | 5 | | 4 |
| Continuous Fourier transforms and inversion | 3 | 3 | 3 | 4 | | 1 |
| Laplace, Mellin and other integral transforms | 2 | 1 | 2 | 4 | | |
| Wavelets, multiresolution and time–frequency analysis | 1 | | 1 | 4 | 4 | 1 |
| Generalized functions, distributions and weak derivatives | 3 | 2 | 1 | 4 | | |
| Fredholm and Volterra integral equations | 2 | 3 | 3 | 3 | | |
| Abstract harmonic analysis on groups | 3 | | | 2 | | |

For MathJS, a finite matrix spectrum is a special case of operator theory. Its FFT and inverse FFT supply the discrete-transform coverage. For polynomial interpolation, its linear solver can handle a supplied Vandermonde system. Sampling and windowing require choices by the user. [MathJS FFT](https://mathjs.org/docs/reference/functions/fft.html)

## Differential equations and dynamical systems

| Topic | Mathematica | Maple | MATLAB | Julia SciML + JuliaDynamics | FEniCSx | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Closed-form, implicit and series solutions of ODEs | 4 | 4 | 3 | 1 | | |
| Nonstiff initial-value ODEs | 4 | 4 | 4 | 4 | | 3 |
| Stiff systems and differential-algebraic equations | 4 | 4 | 4 | 4 | 1 | |
| Boundary-value problems and eigenvalue ODEs | 4 | 4 | 4 | 4 | 2 | |
| Delay and functional differential equations | 3 | 2 | 3 | 4 | | |
| Difference equations and discrete dynamical systems | 4 | 3 | 3 | 4 | | 1 |
| Stochastic differential and jump equations | 4 | 2 | 3 | 4 | | |
| Symbolic PDEs, symmetries and similarity reductions | 4 | 4 | 2 | 1 | | |
| Elliptic PDEs and variational boundary problems | 4 | 2 | 4 | 3 | 4 | |
| Parabolic PDEs and reaction–diffusion systems | 4 | 3 | 4 | 4 | 4 | 1 |
| Hyperbolic PDEs, waves and conservation laws | 3 | 2 | 3 | 4 | 3 | 1 |
| Equilibria, linearization and stability | 4 | 4 | 4 | 4 | 2 | 2 |
| Continuation, bifurcations and periodic orbits | 2 | 3 | 2 | 4 | 1 | 1 |
| Chaos, attractors, recurrence and Lyapunov exponents | 2 | 3 | 3 | 4 | | 1 |
| Ergodic theory of orbits, time averages and recurrence statistics | 2 | 1 | 2 | 3 | | 1 |
| Sensitivity, adjoints and parameter estimation | 4 | 2 | 4 | 4 | 2 | 1 |

The Julia column includes DifferentialEquations.jl, SciMLSensitivity.jl, DynamicalSystems.jl and BifurcationKit.jl. MATLAB includes relevant MathWorks toolboxes. FEniCSx assembles weak forms on meshes. In the JavaScript column, MathJS integrates a supplied right-hand side with adaptive RK23 or RK45. Its PDE contribution starts once the user has discretized space, and SymbolicJS can solve some scalar equilibrium equations. [Wolfram differential equations](https://reference.wolfram.com/language/guide/DifferentialEquations.html) · [Maple DEtools](https://www.maplesoft.com/support/help/Maple/view.aspx?path=DEtools) · [MATLAB ODE solvers](https://www.mathworks.com/help/matlab/ordinary-differential-equations.html) · [SciML solvers](https://docs.sciml.ai/DiffEqDocs/stable/) · [JuliaDynamics methods](https://juliadynamics.github.io/DynamicalSystems.jl/stable/contents/) · [BifurcationKit](https://bifurcationkit.github.io/BifurcationKitDocs.jl/stable/) · [FEniCSx examples](https://docs.fenicsproject.org/dolfinx/main/python/demos.html) · [MathJS ODE method and inputs](https://mathjs.org/docs/reference/functions/solveODE.html)

## Calculus of variations and inverse problems

Deriving a stationarity condition, finding a numerical minimizer and establishing that the minimizer exists are distinct tasks. For example, SymPy can derive the Euler–Lagrange equation of a supplied Lagrangian. With a discretized PDE model, dolfin-adjoint can instead differentiate the simulated objective with respect to its controls. Mathematica here includes its Variational Methods package. [SymPy Euler equations](https://docs.sympy.org/latest/modules/calculus/index.html) · [Mathematica Variational Methods](https://reference.wolfram.com/language/VariationalMethods/tutorial/VariationalMethods.html) · [CasADi optimal control and derivatives](https://web.casadi.org/docs/) · [dolfin-adjoint](https://www.dolfin-adjoint.org/en/latest/) · [SimPEG inversion examples](https://simpeg.xyz/user-tutorials/)

| Topic | SymPy | Mathematica | CasADi | dolfin-adjoint | SimPEG | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Functionals, first variations and Euler–Lagrange equations | 3 | 4 | 2 | 3 | 1 | 1 |
| Stationary paths, geodesics and boundary conditions | 2 | 3 | 3 | 2 | | 1 |
| Second variations and local optimality conditions | 2 | 3 | 3 | 3 | 2 | 1 |
| Discretization of constrained trajectory problems | | 2 | 4 | 2 | | |
| Adjoint sensitivities and gradients of simulated objectives | 1 | 2 | 4 | 4 | 4 | |
| Optimization with PDE constraints | | 2 | 2 | 4 | 4 | |
| Parameter identification from indirect measurements | 1 | 3 | 4 | 4 | 4 | 1 |
| Regularization and ill-posed linear or nonlinear inversion | | 3 | 2 | 3 | 4 | 1 |

MathJS can compute a scalar partial derivative needed in a first variation, integrate a small nonstiff initial-value system, or take a matrix pseudoinverse. Setting up a functional, an adjoint or a regularized inverse problem requires additional machinery.

## Probability and stochastic processes

| Topic | Mathematica | R + CRAN | SciPy | Lean + mathlib | MathJS + SymbolicJS |
|---|---|---|---|---|---|
| Finite sample spaces and discrete laws | 4 | 4 | 4 | 3 | 2 |
| Continuous and multivariate distributions | 4 | 4 | 4 | 2 | 1 |
| Independence, conditioning and conditional expectation | 4 | 2 | 2 | 4 | 1 |
| Moments, characteristic functions and distribution transforms | 4 | 3 | 3 | 3 | 1 |
| Probability measures, random variables and kernels | 2 | 1 | 1 | 4 | |
| Modes of convergence, laws of large numbers and central limit theorems | 2 | 1 | 1 | 3 | |
| Martingales, filtrations and stopping times | 1 | | | 3 | |
| Measure-preserving transformations and ergodic theorems | 1 | | | 3 | |
| Finite-state Markov chains and stationary laws | 4 | 4 | 2 | 2 | 2 |
| Renewal, branching and queueing processes | 4 | 3 | 1 | | |
| Poisson processes and spatial point processes | 3 | 4 | 1 | 1 | |
| Brownian motion, diffusions and stochastic calculus | 4 | 4 | 1 | 2 | |
| Simulation, Monte Carlo and variance reduction | 4 | 4 | 4 | | 2 |
| Dependence models, copulas and extreme values | 4 | 4 | 3 | | |

R includes CRAN packages such as markovchain, yuima, queueing and spatstat. Lean’s scores reflect theorems users can state and prove. The JavaScript pair can count combinations, draw weighted samples and propagate a finite probability vector through a transition matrix. [Wolfram random processes](https://reference.wolfram.com/language/guide/RandomProcesses.html) · [CRAN distributions](https://cran.r-project.org/web/views/Distributions.html) · [R Markov chains](https://cran.r-project.org/web/packages/markovchain/index.html) · [R queues](https://cran.r-project.org/web/packages/queueing/index.html) · [R stochastic differential equations](https://cran.r-project.org/web/packages/yuima/index.html) · [R spatial point processes](https://cran.r-project.org/web/packages/spatstat/index.html) · [SciPy statistics and sampling](https://docs.scipy.org/doc/scipy/reference/stats.html) · [mathlib martingales](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Probability/Martingale/Basic.html) · [mathlib central limit theorem](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Probability/CentralLimitTheorem.html) · [mathlib recurrence theorems](https://leanprover-community.github.io/mathlib4_docs/Mathlib/Dynamics/Ergodic/Conservative.html)

## Statistics

| Topic | R + CRAN | SciPy + statsmodels | SAS/STAT | Stata | Stan | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Descriptive statistics, quantiles and correlation | 5 | 5 | 4 | 5 | 2 | 3 |
| Likelihood, point estimation and confidence intervals | 4 | 4 | 4 | 4 | 3 | 1 |
| Hypothesis testing and multiple comparisons | 4 | 4 | 4 | 4 | 1 | |
| Linear models, generalized linear models and ANOVA | 4 | 4 | 4 | 4 | 4 | 1 |
| Mixed-effects, longitudinal and panel models | 4 | 3 | 4 | 4 | 4 | |
| Bayesian modeling and posterior computation | 4 | 2 | 3 | 4 | 4 | |
| Multivariate analysis, PCA and factor models | 4 | 3 | 4 | 4 | 3 | 1 |
| Nonparametric inference, smoothing and density estimation | 4 | 4 | 4 | 4 | 2 | |
| Experimental design, randomization and power | 4 | 3 | 4 | 4 | 2 | 1 |
| Survey sampling and design-based inference | 4 | 1 | 4 | 4 | 1 | |
| Time series, state-space models and forecasting | 4 | 4 | 2 | 4 | 3 | |
| Survival analysis, censoring and event histories | 4 | 3 | 4 | 4 | 3 | |
| Bootstrap, permutation methods and cross-validation | 4 | 4 | 3 | 4 | 2 | 1 |
| Missing data, imputation and measurement error | 4 | 3 | 4 | 4 | 4 | |
| Causal inference and treatment effects | 4 | 3 | 4 | 4 | 2 | |
| Spatial and spatiotemporal statistics | 4 | 2 | 4 | 3 | 3 | |
| Robust estimation, outliers and influence diagnostics | 4 | 4 | 4 | 4 | 3 | 1 |

The SAS column covers SAS/STAT procedures. Stan users specify a probability model and can derive predictions, contrasts and decisions from posterior draws. In the JavaScript column, the descriptive score comes from implemented summary functions. Regression and PCA draw on matrix routines, while resampling draws on the random sampler. [CRAN statistical task views](https://cran.r-project.org/web/views/) · [SciPy statistical functions](https://docs.scipy.org/doc/scipy/reference/stats.html) · [statsmodels user guide](https://www.statsmodels.org/stable/user-guide.html) · [SAS/STAT procedures](https://www.sas.com/en_us/software/stat.html) · [Stata features](https://www.stata.com/features/overview/) · [Stan model families and inference](https://mc-stan.org/docs/stan-users-guide/) · [MathJS functions](https://mathjs.org/docs/reference/functions.html)

## Statistical learning and mathematical data science

The scikit-learn column covers its published estimators and model-selection routines. The tidymodels column includes the supported model engines called through parsnip. PyTorch provides differentiable tensor computations and trainable layers. PyTorch includes Stable-Baselines3 on the reinforcement learning row. GPyTorch specializes in inference with Gaussian processes. [scikit-learn user guide](https://scikit-learn.org/stable/user_guide.html) · [tidymodels packages](https://www.tidymodels.org/packages/) · [PyTorch neural network modules](https://docs.pytorch.org/docs/stable/nn.html) · [PyTorch automatic differentiation](https://docs.pytorch.org/docs/stable/notes/autograd) · [GPyTorch documentation](https://docs.gpytorch.ai/en/stable/index.html) · [Stable-Baselines3 algorithms](https://stable-baselines3.readthedocs.io/en/master/guide/algos.html)

| Topic | scikit-learn | R + tidymodels | PyTorch | GPyTorch | MathJS + SymbolicJS |
|---|---|---|---|---|---|
| Linear and regularized prediction | 4 | 4 | 3 | 2 | 2 |
| Classification, decision boundaries and empirical risk | 4 | 4 | 4 | 3 | 1 |
| Decision trees, bagging and boosting | 4 | 4 | | | |
| Kernel methods and support vector machines | 4 | 4 | 2 | 3 | |
| Gaussian process regression and uncertainty | 3 | 3 | 2 | 4 | |
| Clustering and mixture models | 4 | 3 | 2 | | |
| Dimension reduction and manifold learning | 4 | 3 | 3 | 2 | 1 |
| Neural networks, backpropagation and representation learning | 2 | 3 | 4 | 2 | 1 |
| Resampling, cross-validation and hyperparameter selection | 4 | 4 | 1 | 1 | |
| Probability calibration and prediction intervals | 4 | 3 | 2 | 3 | |
| Sequential decision making and reinforcement learning | | | 4 | | |

For a small least-squares predictor, MathJS supplies a pseudoinverse and matrix products. For a neural network, it can evaluate a supplied layer or differentiate a supported scalar activation. Training a network requires the user to supply the learning procedure.

## Numerical analysis and scientific computing

| Topic | SciPy | MATLAB | LAPACK | PETSc + SLEPc | FLINT (Arb) | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Dense linear systems and matrix factorizations | 5 | 5 | 5 | 3 | 3 | 3 |
| Sparse systems, Krylov solvers and preconditioning | 4 | 4 | 1 | 4 | | 2 |
| Eigenproblems, singular values and matrix functions | 4 | 4 | 4 | 4 | 3 | 2 |
| Least squares, conditioning and error estimates | 4 | 4 | 4 | 4 | 3 | 2 |
| Scalar root finding | 4 | 4 | 1 | 2 | 3 | 3 |
| Systems of nonlinear equations | 4 | 4 | | 4 | 1 | 1 |
| Polynomial and spline interpolation, approximation and fitting | 4 | 4 | 1 | 1 | 2 | 1 |
| Definite integrals and adaptive quadrature | 4 | 4 | | 2 | 3 | 1 |
| Finite differences and numerical derivatives | 4 | 3 | | 3 | 2 | 2 |
| Fast Fourier, sine and cosine transforms | 4 | 4 | | 3 | 3 | 2 |
| Initial-value time integration and stiff solvers | 4 | 4 | | 4 | | 2 |
| Spatial discretization, grids and finite elements | 2 | 4 | | 4 | | 1 |
| Arbitrary precision and verified numerical enclosures | | 2 | | 1 | 4 | 1 |
| Parallel and distributed numerical linear algebra | 2 | 4 | 2 | 4 | 1 | |

PETSc supplies distributed matrices, preconditioners, nonlinear solvers and time steppers. SLEPc adds large-scale spectral methods. FLINT’s Arb modules compute with real or complex balls that enclose the answer. MATLAB includes its Optimization, Curve Fitting, PDE, Symbolic Math and Parallel Computing toolboxes. MathJS offers configurable decimal precision. A definite integral can be approximated as the final state of a scalar initial-value problem. [SciPy API](https://docs.scipy.org/doc/scipy/reference/) · [MATLAB mathematics](https://www.mathworks.com/help/matlab/mathematics.html) · [MathWorks toolboxes](https://www.mathworks.com/products.html) · [LAPACK user guide](https://netlib.org/lapack/lug/lapack_lug.html) · [PETSc capabilities](https://petsc.org/release/overview/) · [SLEPc user manual](https://slepc.upv.es/release/documentation/manual/index.html) · [FLINT modules](https://flintlib.org/doc/) · [Arb ball arithmetic](https://flintlib.org/doc/arb/index.html)

## Optimization and operations research

| Topic | JuMP | CVXPY | Gurobi | CPLEX Studio | OR-Tools | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Finite-dimensional linear programming | 5 | 5 | 5 | 5 | 5 | |
| Convex quadratic programming and least squares | 4 | 4 | 4 | 4 | 3 | 2 |
| Second-order cone programming | 4 | 4 | 4 | 4 | 2 | |
| Semidefinite programming | 4 | 4 | | | | |
| Smooth nonlinear optimization | 4 | 3 | 3 | 2 | 1 | 1 |
| Nonsmooth convex and disciplined geometric programming | 3 | 4 | 2 | 1 | | |
| Global nonconvex and mixed-integer nonlinear optimization | 3 | 2 | 4 | 2 | 2 | 1 |
| Mixed-integer linear programming | 4 | 4 | 4 | 4 | 4 | |
| Constraint programming and finite-domain search | 3 | 1 | 2 | 4 | 4 | |
| Network flows, matching and assignment | 4 | 3 | 4 | 4 | 4 | |
| Vehicle routing and scheduling | 3 | 2 | 4 | 4 | 4 | |
| Stochastic, robust and multistage optimization | 4 | 3 | 2 | 2 | 1 | |
| Multiobjective optimization and trade-off curves | 4 | 3 | 4 | 4 | 2 | |
| Duality, sensitivity analysis and infeasibility diagnosis | 4 | 4 | 4 | 4 | 2 | |

JuMP and CVXPY depend on a compatible solver for the model class. JuMP here includes the SDDP.jl extension for multistage stochastic programs. CPLEX Studio includes CP Optimizer. OR-Tools MathOpt supports second-order cones with a compatible backend, and its SCIP interface can handle nonconvex mixed-integer quadratic models. A pseudoinverse handles unconstrained least squares in MathJS, and SymbolicJS can find stationary points of some scalar objectives after differentiation. [JuMP solver capabilities](https://jump.dev/JuMP.jl/stable/installation/) · [SDDP.jl](https://sddp.dev/) · [CVXPY solver matrix](https://www.cvxpy.org/tutorial/solvers/index.html) · [CVXPY nonlinear models](https://www.cvxpy.org/tutorial/dnlp/index.html) · [Gurobi model classes](https://docs.gurobi.com/projects/optimizer/en/current/concepts/modeling.html) · [CPLEX Studio](https://www.ibm.com/products/ilog-cplex-optimization-studio) · [OR-Tools](https://developers.google.com/optimization) · [MathOpt model types](https://developers.google.com/optimization/math_opt) · [MathOpt backends](https://or-tools.github.io/docs/pdoc/ortools/math_opt/python/parameters.html)

## Theoretical computer science

| Topic | Isabelle + AFP | automata-lib | Spot | Z3 | PRISM | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Regular languages and finite-word automata | 4 | 4 | 2 | 2 | | |
| Context-free languages and pushdown automata | 3 | 3 | | | | |
| Turing machines, computability and reductions | 3 | 2 | | | | |
| Computational complexity, classes and completeness | 3 | | | | | |
| Algorithms, data structures and correctness proofs | 4 | | | 2 | | |
| Running-time analysis and asymptotic bounds | 3 | | | 1 | 1 | 1 |
| Formal semantics, types and program logics | 4 | | | 2 | | |
| Boolean circuits, satisfiability and SMT | 3 | | 1 | 4 | | 1 |
| Temporal logic, infinite words and reactive synthesis | 3 | | 4 | 1 | 2 | |
| Concurrency, distributed algorithms and model checking | 4 | | 3 | 2 | 4 | |
| Randomized algorithms and probabilistic verification | 3 | | | | 4 | |

Isabelle's Archive of Formal Proofs (AFP) includes a proof of Cook–Levin and verified algorithms with complexity bounds. The automata-lib package constructs and simulates machines. Spot manipulates temporal formulas and automata on infinite words. PRISM evaluates quantitative properties such as the probability of reaching a state or the expected number of steps. The combined JavaScript stack can help evaluate cost formulas and Boolean circuits by hand. [Isabelle AFP topic catalogue](https://isa-afp.org/topics/) · [Cook–Levin formalization](https://isa-afp.org/entries/Cook_Levin.html) · [automata-lib manual](https://caleb531.github.io/automata/) · [Spot](https://spot.lre.epita.fr/) · [Z3 solver guide](https://theory.stanford.edu/~nikolaj/programmingz3.html) · [PRISM models and properties](https://www.prismmodelchecker.org/about/).

## Information theory, coding and cryptography

| Topic | dit | SageMath | MATLAB + Communications Toolbox | EasyCrypt | Qiskit | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- |
| Discrete entropy, mutual information and divergence | 5 | 1 | 2 | | 2 | 2 |
| Multivariate information and partial information decomposition | 4 | | | | | |
| Discrete channel models, capacity and coding bounds | 4 | 2 | 3 | | | |
| Source coding and lossless compression | 2 | 2 | 4 | | | |
| Rate-distortion theory and lossy coding | 4 | | 2 | | | |
| Algebraic codes over finite fields and decoding | | 4 | 4 | | | 1 |
| Iterative decoding and simulated error rates | | 2 | 4 | | | |
| Information-theoretic secrecy and key agreement | 3 | | | 2 | | |
| Boolean functions, S-boxes and symmetric ciphers | | 4 | | 3 | | 1 |
| Public-key constructions over finite fields and elliptic curves | | 4 | | 3 | | 1 |
| Lattice-based cryptographic constructions | | 3 | | 2 | | |
| Computational security definitions and game-based proofs | | | | 4 | | |
| Quantum states, channels, entropy and entanglement | | | | | 4 | 1 |

The MATLAB column includes Communications Toolbox. SageMath provides algebraic code families, decoders, code bounds and cryptographic constructions. EasyCrypt supports interactive proofs about probabilistic games. Qiskit's quantum information module has density matrices, channels and entropy measures. MathJS has a discrete Kullback–Leibler divergence function. Its lower scores reflect finite-field examples using modular arithmetic, bit operations and small quantum examples using complex matrices. [dit manual](https://dit.readthedocs.io/en/latest/) · [dit rate-distortion algorithms](https://dit.readthedocs.io/en/latest/channels/rate_distortion.html) · [SageMath coding theory](https://doc.sagemath.org/html/en/reference/coding/index.html) · [SageMath cryptography](https://doc.sagemath.org/html/en/reference/cryptography/index.html) · [Communications Toolbox](https://www.mathworks.com/help/comm/) · [EasyCrypt](https://www.easycrypt.info/) · [Qiskit quantum information](https://quantum.cloud.ibm.com/docs/en/api/qiskit/quantum_info) · [MathJS divergence](https://mathjs.org/docs/reference/functions/kldivergence.html).

## Signal processing, systems and control theory

| Topic | MATLAB + Simulink | SciPy + python-control | GNU Octave | Mathematica | MathJS + SymbolicJS |
|---|---|---|---|---|---|
| Sampling, reconstruction and multirate conversion | 4 | 4 | 4 | 3 | 1 |
| Discrete Fourier transforms of finite arrays | 5 | 5 | 5 | 5 | 4 |
| Spectral density, windowing and time–frequency analysis | 4 | 4 | 3 | 4 | 1 |
| Convolution, correlation and impulse responses | 4 | 4 | 4 | 4 | 2 |
| Analog and digital filter design and frequency response | 4 | 4 | 4 | 4 | 2 |
| Continuous- and discrete-time transfer functions | 4 | 4 | 4 | 4 | 2 |
| State-space models, realizations and model reduction | 4 | 4 | 4 | 4 | 1 |
| Controllability, observability and pole placement | 4 | 4 | 4 | 4 | 1 |
| Feedback interconnections, loop shaping and PID tuning | 4 | 3 | 3 | 4 | 1 |
| Stability, gain and phase margins, and Lyapunov equations | 4 | 4 | 4 | 4 | 2 |
| Observers, Kalman filtering and state estimation | 4 | 4 | 4 | 4 | 1 |
| System identification from measured input and output | 4 | 2 | 3 | 3 | 1 |
| Linear-quadratic optimal control and Riccati equations | 4 | 4 | 4 | 4 | |
| Constrained optimal control and model predictive control | 4 | 3 | 1 | 4 | |
| Robust control under uncertainty and H-infinity synthesis | 4 | 3 | 3 | 2 | |
| Nonlinear state-space simulation and feedback design | 4 | 3 | 2 | 4 | 1 |

MATLAB includes the Signal Processing, DSP System, Control System, Robust Control, System Identification and Model Predictive Control toolboxes. GNU Octave includes its signal and control packages. Selected python-control synthesis and reduction routines use Slycot. [MathWorks signal processing](https://www.mathworks.com/help/signal/) · [MathWorks control systems](https://www.mathworks.com/help/control/) · [MathWorks predictive control](https://www.mathworks.com/help/mpc/) · [SciPy signal processing](https://docs.scipy.org/doc/scipy/reference/signal.html) · [python-control](https://python-control.readthedocs.io/en/stable/) · [Octave signal package](https://gnu-octave.github.io/octave-signal/) · [Octave control package](https://gnu-octave.github.io/pkg-control/) · [Wolfram signal processing](https://reference.wolfram.com/language/guide/SignalProcessing.html) · [Wolfram state-space design](https://reference.wolfram.com/language/guide/DesignUsingStateSpaceModels.html)

MathJS can transform sampled data, convert specified poles and zeros to transfer-function coefficients, evaluate the resulting digital filter on a frequency grid, and solve a continuous-time Lyapunov equation. These operations account for its higher scores on transforms, filter response and stability. [MathJS FFT](https://mathjs.org/docs/reference/functions/fft.html) · [pole–zero conversion](https://mathjs.org/docs/reference/functions/zpk2tf.html) · [filter frequency response](https://mathjs.org/docs/reference/functions/freqz.html) · [Lyapunov solver](https://mathjs.org/docs/reference/functions/lyap.html)

## Mathematical physics and engineering mathematics

| Topic | Maple | MATLAB + Simulink | COMSOL | QuTiP | LAMMPS | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Classical mechanics, constraints and multibody dynamics | 4 | 4 | 4 | | 3 | 2 |
| Hamiltonian and Lagrangian formulations | 4 | 3 | 2 | 1 | 2 | 1 |
| Elasticity, structural mechanics and vibrations | 3 | 4 | 4 | | 2 | 1 |
| Fluid mechanics and transport | 2 | 3 | 4 | | 3 | 1 |
| Thermodynamics, heat and mass transfer | 3 | 4 | 4 | 1 | 3 | 1 |
| Electromagnetism, wave propagation and optics | 3 | 4 | 4 | 2 | 1 | 1 |
| Quantum states, operators and time evolution | 4 | 2 | 2 | 4 | 1 | 1 |
| Open quantum systems and dissipation | 2 | 1 | 1 | 4 | | |
| Relativity, spacetime metrics and curvature | 4 | 1 | | | | |
| Classical and quantum field theory | 3 | 1 | 2 | 2 | | |
| Statistical mechanics, ensembles and molecular dynamics | 2 | 2 | 1 | 2 | 4 | 1 |
| Signal processing, transforms and filters | 3 | 4 | 2 | 1 | 1 | 2 |
| Feedback, state-space systems and control design | 3 | 4 | 2 | 2 | 1 | 2 |
| Coupled continuum models and inverse problems | 2 | 4 | 4 | | 2 | 1 |

The COMSOL scores include the relevant physics modules. The MATLAB column includes Simscape, Control System, Signal Processing and PDE toolboxes. QuTiP handles quantum objects and their evolution, with qutip-qtrl for optimal control. LAMMPS simulates particle ensembles. MathJS supplies units, Fourier transforms, matrix exponentials and a continuous Lyapunov equation solver, each useful for specific parts of physical models. [Maple Physics](https://www.maplesoft.com/products/maple/features/physics.aspx) · [Maple DynamicSystems](https://www.maplesoft.com/support/help/maple/view.aspx?path=DynamicSystems) · [MathWorks products](https://www.mathworks.com/products.html) · [Control System Toolbox](https://www.mathworks.com/help/control/) · [COMSOL modules](https://www.comsol.com/products) · [QuTiP guide](https://qutip.readthedocs.io/en/stable/guide/guide.html) · [QuTiP optimal control](https://github.com/qutip/qutip-qtrl) · [LAMMPS methods](https://docs.lammps.org/Intro_features.html) · [MathJS functions](https://mathjs.org/docs/reference/functions.html)

## Game theory, social choice and mathematical economics

A finite strategic game, a cooperative game specified by coalition values and an economy with forward-looking agents call for different representations. Gambit computes finite-game equilibria, SageMath implements coalition methods, and Dynare solves dynamic economic models. QuantEcon includes its library and executable lecture models. [Gambit documentation](https://gambitproject.readthedocs.io/en/stable/) · [SageMath game theory](https://doc.sagemath.org/html/en/reference/game_theory/index.html) · [QuantEcon routines](https://quanteconpy.readthedocs.io/en/latest/) · [QuantEcon dynamic programming](https://dp.quantecon.org/) · [Dynare model file](https://www.dynare.org/manual/the-model-file.html) · [Preferential Voting Tools](https://pref-voting.readthedocs.io/en/stable/) · [QuantEcon exchange equilibrium](https://python.quantecon.org/ge_arrow.html) · [Gambit Bayesian games](https://gambitproject.readthedocs.io/en/stable/formats.bagg.html)

| Topic | Gambit | SageMath | QuantEcon | Dynare | pref_voting | MathJS + SymbolicJS |
|---|---|---|---|---|---|---|
| Finite strategic games, best responses and Nash equilibria | 4 | 4 | 4 | | | 1 |
| Extensive-form games, information sets and backward induction | 4 | 1 | 2 | | | |
| Equilibrium refinements and quantal response | 4 | 1 | 2 | | | |
| Cooperative games, the core and Shapley values | | 4 | | | | |
| Stable matching and assignment | | 3 | | | | |
| Voting rules, majority relations and social choice axioms | | 1 | | | 4 | |
| Markov decision processes, Bellman equations and policy iteration | | 1 | 4 | 2 | | 1 |
| Dynamic and stochastic games, Markov-perfect equilibria | 1 | 1 | 3 | 2 | | |
| Dynamic macroeconomic equilibrium and policy experiments | | | 3 | 4 | | 1 |
| Estimation and identification of structural economic models | | | 2 | 4 | | |
| Competitive equilibrium, exchange and state-contingent prices | | 1 | 3 | 3 | | 1 |
| Auctions, incomplete information and Bayesian games | 3 | 1 | 2 | | | |

A small matrix of payoffs can be evaluated for specified mixed strategies in MathJS. Its scalar solver can also find the steady state of a one-equation economic model.

## Financial and actuarial mathematics

QuantLib builds instruments, yield curves, models and pricing engines that share financial conventions. For insurance, the R column includes actuar, lifecontingencies and ChainLadder. It also includes the finance packages in the CRAN task view. The MATLAB column includes Financial, Financial Instruments and Risk Management toolboxes. [QuantLib documentation](https://www.quantlib.org/docs.shtml) · [CRAN empirical finance](https://cran.r-project.org/web/views/Finance.html) · [CRAN actuarial science](https://cran.r-project.org/web/views/ActuarialScience.html) · [Cvxportfolio manual](https://www.cvxportfolio.com/en/stable/) · [MATLAB Financial Toolbox](https://www.mathworks.com/help/finance/) · [Financial Instruments Toolbox](https://www.mathworks.com/help/fininst/) · [Risk Management Toolbox](https://www.mathworks.com/help/risk/)

| Topic | QuantLib | R finance and actuarial packages | MATLAB finance toolboxes | Cvxportfolio | MathJS + SymbolicJS |
|---|---|---|---|---|---|
| Discounting, cash flows, yields and duration | 5 | 4 | 4 | 1 | 2 |
| Term-structure construction and interest-rate models | 4 | 4 | 4 | | 1 |
| Arbitrage pricing, option models and sensitivities | 4 | 4 | 4 | | 1 |
| Monte Carlo, lattice and PDE pricing engines | 4 | 3 | 4 | | |
| Portfolio choice, constraints and transaction costs | 1 | 4 | 4 | 4 | 1 |
| Credit risk, survival curves and default modeling | 4 | 3 | 4 | | |
| Tail risk, loss distributions and risk measures | 2 | 4 | 4 | 2 | 1 |
| Survival tables, life contingencies and annuities | 1 | 4 | 2 | | 1 |
| Aggregate claims, ruin probabilities and reinsurance | | 4 | 2 | | |
| Reserving, loss development triangles and credibility | | 4 | 2 | | |

For cash flows, MathJS supplies the arithmetic and SymbolicJS can seek a yield over a bounded interval. Day counts, business calendars and instrument conventions come with the finance specialists. On the risk row the JS stack can return an empirical quantile of a supplied sample.

## Mathematical biology and ecology

| Topic | R ecology packages | Catalyst.jl + SciML | COPASI | SLiM | msprime | Brian 2 | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Population growth, species interactions and equilibria | 4 | 4 | 3 | 3 | | | 2 |
| Age- and stage-structured demography, projection matrices | 4 | 2 | 1 | 3 | | | 2 |
| Compartment models in mathematical epidemiology | 4 | 4 | 3 | | | | 2 |
| Community diversity, dissimilarity and ordination | 4 | | | | | | 1 |
| Forward population genetics, selection and genetic drift | | | | 4 | 1 | | 1 |
| Coalescent models, ancestry and demographic histories | | | | 2 | 4 | | |
| Comparative phylogenetics and ancestral trait reconstruction | 4 | | | | | | |
| Deterministic and stochastic biological reaction networks | 2 | 4 | 4 | | | | 1 |
| Parameter sensitivity and stability in biological ODE models | 3 | 4 | 4 | | | | 1 |
| Spatial ecological dynamics, diffusion and pattern formation | 3 | 3 | | 3 | | | 1 |
| Mathematical neuroscience and spiking network dynamics | 2 | 2 | | | | 4 | 1 |

The R column covers deSolve for time evolution, FME for sensitivity analysis, popbio for population projection matrices, vegan for community ecology and phytools for trait models on trees. SLiM follows individuals forward in time. msprime models ancestry backward in time, so it scores higher for coalescent questions. MathJS can integrate a supplied nonstiff ODE system and compute eigenvalues of a supplied projection matrix. [deSolve](https://cran.r-project.org/web/packages/deSolve/index.html) · [FME](https://cran.r-project.org/web/packages/FME/index.html) · [popbio](https://cran.r-project.org/web/packages/popbio/index.html) · [vegan](https://cran.r-project.org/web/packages/vegan/index.html) · [phytools](https://cran.r-project.org/web/packages/phytools/index.html) · [Catalyst.jl](https://docs.sciml.ai/Catalyst/stable/) · [COPASI analysis tasks](https://copasi.org/Support/User_Manual/Tasks/) · [SLiM](https://messerlab.org/slim/) · [msprime](https://tskit.dev/msprime/docs/stable/intro.html) · [Brian 2](https://brian2.readthedocs.io/en/stable/) · [MathJS ODE solvers](https://mathjs.org/docs/reference/functions/solveODE.html).

## Mathematical earth and space sciences

| Topic | Astropy | REBOUND | CAMB | PROJ | SimPEG | ObsPy | Dedalus | MathJS + SymbolicJS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Astrometry, sky coordinates, reference frames and time scales | 4 | 1 | | | | | | 1 |
| Celestial mechanics, orbital elements and gravitational N-body systems | 2 | 4 | | | | | | 1 |
| Orbital stability, resonances and chaotic motion | | 4 | | | | | | |
| Astronomical time series, light curves and periodicity | 4 | 1 | | | | | | 1 |
| Cosmological expansion, distances and lookback times | 4 | | 4 | | | | | 1 |
| Cosmological perturbations and radiation or matter power spectra | | | 4 | | | | | |
| Geodesy, terrestrial reference systems and map projections | 2 | | | 5 | | 2 | | 1 |
| Seismic waveforms, ray paths and travel times | | | | | 2 | 4 | 2 | 1 |
| Gravity, magnetic and electrical field inversion | | | | | 4 | | | |
| Geophysical fluid dynamics, rotating flows and convection | | | | | | | 4 | |
| Astrophysical fluid dynamics, stellar convection and magnetic fields | | | | | | | 4 | |

Astropy supplies reference frames, time standards, ephemerides and cosmological models. REBOUND integrates interacting bodies and offers chaos indicators. CAMB computes cosmological transfer functions and power spectra. On Earth, PROJ transforms coordinates, SimPEG infers physical properties from observations, ObsPy processes seismograms, and Dedalus solves the governing PDEs of fluid models. MathJS earns limited credit for small prescribed orbits, vector rotations and Fourier analysis of uniformly sampled signals. [Astropy](https://docs.astropy.org/en/stable/) · [REBOUND](https://rebound.hanno-rein.de/) · [REBOUND chaos indicators](https://rebound.hanno-rein.de/chaos/) · [CAMB](https://camb.readthedocs.io/en/latest/) · [PROJ](https://proj.org/en/stable/) · [SimPEG](https://simpeg.xyz/user-tutorials/) · [ObsPy travel times and ray paths](https://docs.obspy.org/packages/obspy.taup.html) · [Dedalus](https://dedalus-project.readthedocs.io/en/latest/).
