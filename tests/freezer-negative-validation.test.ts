import { expect, it } from "vitest";
import { measurementSchema, FREEZER_NEGATIVE_ERROR } from "@/lib/domain";
import { parseTemperatureText } from "@/lib/temperature-input";
const accepted = [-1, -18.5, -22, -66, -70, -0.01, -123.456];
const refs = Array.from({ length: 6 }, (_, i) => ({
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
it.each([1, 2, 3, 4, 5, 6])(
  "validates Freezer %i identically in text and server schemas",
  (number) => {
    for (const value of accepted) {
      expect(parseTemperatureText(String(value), "freezer", number)).toEqual({
        valid: true,
        value,
      });
      expect(
        parseTemperatureText(
          String(value).replace(".", ","),
          "freezer",
          number,
        ),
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
      0,
      -0,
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
            message: FREEZER_NEGATIVE_ERROR,
          }),
        );
    }
    for (const text of [
      "0",
      "-0",
      "5",
      "22",
      "abc",
      "Infinity",
      "NaN",
      "-",
      "-15,",
    ])
      expect(parseTemperatureText(text, "freezer", number)).toEqual({
        valid: false,
        message: FREEZER_NEGATIVE_ERROR,
      });
    expect(parseTemperatureText("", "freezer", number)).toEqual({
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
it("uses device number rather than array position and preserves Chiller and Freezer 7 rules", () => {
  for (const value of [-70, -1, -0.01, 0]) {
    expect(parseTemperatureText(String(value), "freezer", 7).valid).toBe(false);
    expect(
      measurementSchema("freezer").safeParse({
        ...body,
        deviceRefs: [{ id: "seventh-device", number: 7 }],
        values: [value],
      }).success,
    ).toBe(false);
  }
  expect(
    measurementSchema("freezer").parse({
      ...body,
      deviceRefs: [{ id: "sixth-device", number: 6 }],
      values: [-70],
    }).values,
  ).toEqual([-70]);
  expect(parseTemperatureText("-18.5", "freezer", 7)).toEqual({
    valid: true,
    value: -18.5,
  });
  expect(parseTemperatureText("0", "chiller", 1)).toEqual({
    valid: true,
    value: 0,
  });
  expect(parseTemperatureText("-70", "chiller", 1).valid).toBe(false);
  expect(parseTemperatureText("14.1", "chiller", 1).valid).toBe(false);
});

it("uses the exact requested error text", () => {
  expect(FREEZER_NEGATIVE_ERROR).toBe(
    "Suhu freezer harus berupa angka di bawah 0 \u00b0C.",
  );
});

it("accepts finite negative decimal notation without introducing a magnitude bound", () => {
  for (const [text, value] of [
    ["-.5", -0.5],
    ["-0,005", -0.005],
    ["-1e21", -1e21],
    ["-5e-7", -5e-7],
  ] as const)
    expect(parseTemperatureText(text, "freezer", 6)).toEqual({
      valid: true,
      value,
    });
  expect(parseTemperatureText("-1e309", "freezer", 6).valid).toBe(false);
  expect(parseTemperatureText("-1e21", "freezer", 7).valid).toBe(false);
});
