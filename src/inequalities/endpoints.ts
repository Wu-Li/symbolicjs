import {withHelp} from '../help/documentation.js';
import {realSetEndpointsDoc} from '../help/catalog.js';
// E4.1b: the one factory that owns `math.realSetEndpoints`, the per-instance map of non-core RealSet endpoint kinds
// (E4.1c adds its kind here). `RealSet.fromJSON(json, math)` reads it with own-property checks.
import {customFactory} from '../custom-factory.js';
import {algebraicRoot, reviveAlgebraic} from './algebraic-endpoint.js';
import {reviveConstant, transcendentalConstant} from './constant-endpoint.js';

export const createRealSetEndpoints = /* @__PURE__ */ withHelp(customFactory('realSetEndpoints', [], () => {
  const algebraic = Object.freeze({create: algebraicRoot, reviver: reviveAlgebraic});
  const map = Object.create(null) as Record<string, unknown>;
  map.algebraic = algebraic;
  map.constant = Object.freeze({create: transcendentalConstant, reviver: reviveConstant});
  return Object.freeze(map);
}), realSetEndpointsDoc);
