// Shared internal work plumbing for the inequalities modules (E4.1b/E4.2): a core `WorkCounter` seen as E2 polynomial work.
import {PolynomialWork, PolynomialWorkExceeded} from '../algebra/univariate.js';
import type {WorkCounter} from '../sets/endpoint.js';

/** Charges a core work counter as E2 polynomial work; exhaustion raises `PolynomialWorkExceeded` (converted at module boundaries). */
export class AdapterWork extends PolynomialWork {
  constructor(private readonly counter: WorkCounter) {
    super(Number.POSITIVE_INFINITY);
  }
  override charge(units: number): void {
    if (!this.counter.charge(units)) throw new PolynomialWorkExceeded();
  }
}

/** A counter over a `PolynomialWork`, for entry points that own their budget. */
export class Budget implements WorkCounter {
  readonly work: PolynomialWork;
  constructor(maximum: number) {
    this.work = new PolynomialWork(maximum);
  }
  charge(units: number): boolean {
    try { this.work.charge(units); return true; } catch (error) { if (error instanceof PolynomialWorkExceeded) return false; throw error; }
  }
}
