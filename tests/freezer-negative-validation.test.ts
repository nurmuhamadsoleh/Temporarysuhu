import { expect, it } from "vitest";
import { measurementSchema, FREEZER_INPUT_ERROR } from "@/lib/domain";
import { parseTemperatureText } from "@/lib/temperature-input";
const accepted = [0, -1, -18.5, -22, -66, -70, -0.01, -123.456];
const refs = Array.from({ length: 7 }, (_, i) => ({
  id: "default-freezer-" + (i + 1),
  number: i + 1,
}));
const body = {
  date: "2026-12-10",
  time: "07:00",
  signatureId: crypto.randomUUID(),
  deviceRefs: refs,
  values: refs.map(() => -18.5),
};
it.each([1, 2, 3, 4, 5, 6, 7])(
  "validates Freezer %i identically in text and server schemas",
  (number) => {
    for (const value of accepted) {
      expect(parseTemperatureText(String(value), "freezer")).toEqual({
        valid: true,
        value,
      });
      expect(
        parseTemperatureText(String(value).replace(".", ","), "freezer"),
      ).toEqual({ valid: true, value });
      const values = [...body.values];
      values[number - 1] = value;
      expect(
        measurementSchema("freezer").parse({ ...body, values }).values[
          number - 1
        ],
      ).toBe(value);
    }
    for (const value of [
      5,
      22,
      "abc",
      "-18.5",
      Infinity,
      -Infinity,
      NaN,
      undefined,
    ]) {
      const values: unknown[] = [...body.values];
      values[number - 1] = value;
      const result = measurementSchema("freezer").safeParse({
        ...body,
        values,
      });
      expect(result.success).toBe(false);
      if (!result.success)
        expect(result.error.issues).toContainEqual(
          expect.objectContaining({
            path: ["values", number - 1],
            message: FREEZER_INPUT_ERROR,
          }),
        );
    }
    for (const text of ["5", "22", "abc", "Infinity", "NaN", "-", "-15,"])
      expect(parseTemperatureText(text, "freezer")).toEqual({
        valid: false,
        message: FREEZER_INPUT_ERROR,
      });
    expect(parseTemperatureText("", "freezer")).toEqual({
      valid: true,
      value: null,
    });
    const values: (number | null)[] = [...body.values];
    values[number - 1] = null;
    expect(
      measurementSchema("freezer").parse({ ...body, values }).values[
        number - 1
      ],
    ).toBeNull();
  },
);
it("preserves Chiller input rules", () => {
  expect(parseTemperatureText("0", "chiller")).toEqual({
    valid: true,
    value: 0,
  });
  expect(parseTemperatureText("-70", "chiller").valid).toBe(false);
  expect(parseTemperatureText("14.1", "chiller").valid).toBe(false);
});

it("uses the exact requested error text", () => {
  expect(FREEZER_INPUT_ERROR).toBe(
    "Suhu freezer maksimal 0°C. Masukkan 0 atau angka negatif.",
  );
});

it("accepts finite negative decimal notation without introducing a magnitude bound", () => {
  for (const [text, value] of [
    ["-.5", -0.5],
    ["-0,005", -0.005],
    ["-1e21", -1e21],
    ["-5e-7", -5e-7],
  ] as const)
    expect(parseTemperatureText(text, "freezer")).toEqual({
      valid: true,
      value,
    });
  expect(parseTemperatureText("-1e309", "freezer").valid).toBe(false);
});
