import {MatrixLimit} from '../algebra/exact-field.js';
import type {PolynomialWork} from '../algebra/univariate.js';

/** Shared counters across nonlinear strategies within one solveSystem call. */
export class SystemSearch {
  branches = 0;
  candidates = 0;

  constructor(readonly work: PolynomialWork, private readonly maximumBranches: number, private readonly maximumCandidates: number) {}

  branch(): void {
    if (++this.branches > this.maximumBranches) throw new MatrixLimit('branches');
    this.work.charge(1);
  }

  candidate(): void {
    if (++this.candidates > this.maximumCandidates) throw new MatrixLimit('candidates');
    this.work.charge(1);
  }
}
