import type { Kind } from "./domain";
import { temperatureValueSchema, FREEZER_INPUT_ERROR } from "./domain";
export type TemperatureTextResult =
  { valid: true; value: number | null } | { valid: false; message: string };
/** Preserve the edit string. Incomplete '-'/'3,' is never a measurement. */
export function parseTemperatureText(
  text: string,
  kind: Kind,
): TemperatureTextResult {
  const raw = text.trim();
  if (raw === "") return { valid: true, value: null };
  const freezer = kind === "freezer";
  const numeric = freezer
    ? /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$/
    : /^-?\d+(?:[.,]\d)?$/;
  if (!numeric.test(raw))
    return {
      valid: false,
      message: freezer
        ? FREEZER_INPUT_ERROR
        : "Gunakan angka dengan maksimal satu desimal (koma atau titik).",
    };
  const result = temperatureValueSchema(kind).safeParse(
    Number(raw.replace(",", ".")),
  );
  if (!result.success)
    return {
      valid: false,
      message: freezer
        ? FREEZER_INPUT_ERROR
        : "Suhu Chiller harus -2°C sampai 14°C.",
    };
  return { valid: true, value: result.data };
}
