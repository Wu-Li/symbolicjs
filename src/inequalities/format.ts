import type {ExactRational} from '../core/exact-rational.js';

/** `value` rounded to `places` decimals (the digits are not certified). */
export function decimalText(value: ExactRational, places = 6): string {
  const scale = 10n ** BigInt(places);
  let scaled = (value.numerator * scale * 2n + (value.numerator < 0n ? -value.denominator : value.denominator)) / (2n * value.denominator);
  const negative = scaled < 0n;
  if (negative) scaled = -scaled;
  const text = scaled.toString().padStart(places + 1, '0');
  return `${negative ? '-' : ''}${text.slice(0, -places)}.${text.slice(-places)}`;
}
