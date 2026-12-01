// E4.2: the result unions of real-set operations (binding decision 5, with the dated amendment of E4.2).
import type {ExpressionLimitKind} from '../core/expression-result.js';
import type {Condition} from '../solve-types.js';
import type {RealSet} from '../sets/real-set.js';

export type SetUnsupportedReason =
  | 'parametric-endpoints'
  | 'not-univariate'
  | 'unsupported-function'
  | 'trigonometric'
  | 'undecided-order'
  | 'complex-domain'
  | 'unsupported-node';

export interface SetStep {
  readonly rule: string;
  readonly obligation: string;
  readonly detail: string;
}

export type SetResult =
  | {
    readonly kind: 'set';
    readonly target: string;
    readonly value: RealSet;
    readonly conditions: readonly Condition[];
    readonly assumed?: readonly Condition[];
    readonly steps?: readonly SetStep[];
  }
  | {
    readonly kind: 'partial';
    readonly target: string;
    readonly inside: RealSet;
    readonly undecided: RealSet;
    readonly reason: 'undecided-order';
  }
  | {readonly kind: 'unsupported'; readonly reason: SetUnsupportedReason; readonly detail?: string}
  | {readonly kind: 'limit'; readonly limit: ExpressionLimitKind};
