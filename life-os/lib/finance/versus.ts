import { formatMoney } from "@/lib/format";

/** Diferencia entre lo real y lo esperado, en palabras. */
export function versus(actual: number, expected: number) {
  const d = Math.round(actual - expected);
  return d === 0 ? "as expected" : `${formatMoney(Math.abs(d))} ${d > 0 ? "above" : "below"}`;
}
