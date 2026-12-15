import type { Kind } from "./domain";
import {
  temperatureValueSchema,
  normalize,
  isNegativeFreezerField,
  FREEZER_NEGATIVE_ERROR,
} from "./domain";
export type TemperatureTextResult =
  { valid: true; value: number | null } | { valid: false; message: string };
/** Preserve the edit string. Incomplete '-'/'3,' is never a measurement. */
export function parseTemperatureText(
  text: string,
  kind: Kind,
  deviceNumber = 1,
): TemperatureTextResult {
  const raw = text.trim();
  if (raw === "") return { valid: true, value: null };
  const negativeOnly = isNegativeFreezerField(kind, deviceNumber);
  const numeric = negativeOnly
    ? /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$/
    : /^-?\d+(?:[.,]\d)?$/;
  if (!numeric.test(raw))
    return {
      valid: false,
      message: negativeOnly
        ? FREEZER_NEGATIVE_ERROR
        : "Gunakan angka dengan maksimal satu desimal (koma atau titik).",
    };
  const value = Number(raw.replace(",", "."));
  if (!temperatureValueSchema(kind, deviceNumber).safeParse(value).success)
    return {
      valid: false,
      message: negativeOnly
        ? FREEZER_NEGATIVE_ERROR
        : kind === "chiller"
          ? "Suhu Chiller harus -2°C sampai 14°C."
          : "Suhu Freezer harus -22°C sampai -6°C.",
    };
  return { valid: true, value: negativeOnly ? value : normalize(value) };
}
