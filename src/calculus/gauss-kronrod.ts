/** The positive abscissae and weights of the QUADPACK G7–K15 panel, followed by the center. */
const xgk = [
  0.9914553711208126, 0.9491079123427585, 0.8648644233597691, 0.7415311855993945,
  0.5860872354676911, 0.4058451513773972, 0.20778495500789847, 0
];
const wgk = [
  0.022935322010529225, 0.06309209262997855, 0.10479001032225018, 0.14065325971552592,
  0.1690047266392679, 0.1903505780647854, 0.2044329400752989, 0.20948214108472783
];
const wg = [0.1294849661688697, 0.27970539148927667, 0.38183005050511894, 0.4179591836734694];

type Chart = {readonly lo: number; readonly hi: number; readonly evaluate: (point: number) => number};
type Panel = Chart & {readonly value: number; readonly error: number};
export interface NumericTolerance {readonly absolute: number; readonly relative: number}
export interface NumericIntegral {
  readonly kind: 'approximate';
  readonly method: 'gauss-kronrod-15';
  readonly value: number;
  readonly errorEstimate: number;
  readonly errorKind: 'heuristic';
  readonly tolerance: NumericTolerance;
  readonly converged: boolean;
  readonly evaluations: number;
  readonly subdivisions: number;
}

export class NumericEvaluationFailure extends Error {}

function panel(chart: Chart, sample: (evaluate: Chart['evaluate'], x: number) => number): Panel | undefined {
  const {lo, hi, evaluate} = chart;
  const center = lo / 2 + hi / 2;
  const half = hi / 2 - lo / 2;
  if (!(lo < center && center < hi) || !(half > 0)) return;
  const points = xgk.slice(0, -1).map((x) => [center - half * x, center + half * x] as const);
  if (points.some(([a, b]) => !(lo < a && a < b && b < hi))) return;
  const middle = sample(evaluate, center);
  let gauss = wg[3]! * middle;
  let kronrod = wgk[7]! * middle;
  let absolute = wgk[7]! * Math.abs(middle);
  const values = points.map(([lo, hi], i) => {
    const a = sample(evaluate, lo);
    const b = sample(evaluate, hi);
    const sum = a + b;
    if (i % 2) gauss += wg[(i - 1) / 2]! * sum;
    kronrod += wgk[i]! * sum;
    absolute += wgk[i]! * (Math.abs(a) + Math.abs(b));
    return [a, b] as const;
  });
  const mean = kronrod / 2;
  const asc = half * values.reduce((acc, [a, b], i) =>
    acc + wgk[i]! * (Math.abs(a - mean) + Math.abs(b - mean)), wgk[7]! * Math.abs(middle - mean));
  const value = kronrod * half;
  let error = Math.abs((kronrod - gauss) * half);
  if (asc > 0 && error > 0) error = asc * Math.min(1, (200 * error / asc) ** 1.5);
  error = Math.max(error, 50 * Number.EPSILON * absolute * half);
  if (!Number.isFinite(value) || !Number.isFinite(error)) throw new NumericEvaluationFailure();
  return {...chart, value, error};
}

const sum = (panels: readonly Panel[], field: 'value' | 'error'): number => {
  let total = 0;
  let correction = 0;
  for (const part of panels) {
    const adjusted = part[field] - correction;
    const next = total + adjusted;
    correction = next - total - adjusted;
    total = next;
  }
  return total;
};

export function gaussKronrod(charts: readonly Chart[], reversed: boolean, tolerance: NumericTolerance,
  maximumEvaluations: number, maximumSubdivisions: number
): NumericIntegral | {readonly kind: 'limit'; readonly limit: 'function-evaluations'} | undefined {
  if (charts.length * 15 > maximumEvaluations) return Object.freeze({kind: 'limit', limit: 'function-evaluations'});
  let evaluations = 0;
  let subdivisions = 0;
  const sample = (evaluate: Chart['evaluate'], x: number) => {
    evaluations++;
    const value = evaluate(x);
    if (!Number.isFinite(value)) throw new NumericEvaluationFailure();
    return value;
  };
  const panels: Panel[] = [];
  for (const chart of charts) {
    const current = panel(chart, sample);
    if (!current) return;
    panels.push(current);
  }
  for (;;) {
    const value = sum(panels, 'value');
    const errorEstimate = sum(panels, 'error');
    if (!Number.isFinite(value) || !Number.isFinite(errorEstimate)) throw new NumericEvaluationFailure();
    const converged = errorEstimate <= Math.max(tolerance.absolute, tolerance.relative * Math.abs(value));
    const result = () => Object.freeze({
      kind: 'approximate' as const, method: 'gauss-kronrod-15' as const, value: reversed ? -value : value,
      errorEstimate, errorKind: 'heuristic' as const, tolerance, converged, evaluations, subdivisions
    });
    if (converged || evaluations + 30 > maximumEvaluations || subdivisions >= maximumSubdivisions) return result();
    let worst = 0;
    for (let i = 1; i < panels.length; i++) if (panels[i]!.error > panels[worst]!.error) worst = i;
    const parent = panels[worst]!;
    const middle = parent.lo / 2 + parent.hi / 2;
    subdivisions++;
    const a = panel({...parent, hi: middle}, sample);
    const b = a && panel({...parent, lo: middle}, sample);
    if (!a || !b) return result();
    panels.splice(worst, 1, a, b);
  }
}
