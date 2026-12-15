import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { hashSync } from "bcryptjs";
const m = vi.hoisted(() => ({
  account: vi.fn(),
  actor: vi.fn(),
  getFile: vi.fn(),
  putFile: vi.fn(),
}));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/server/user-service", () => ({
  findUser: vi.fn(),
  findGoogleUser: vi.fn(),
  syncGoogleIdentity: vi.fn(),
  legacyAccount: m.account,
  legacyActor: m.actor,
}));
vi.mock("@/lib/server/storage", () => ({
  locked: async (fn: () => Promise<unknown>) => fn(),
  getFile: m.getFile,
  putFile: m.putFile,
}));
const password = "TEST_ONLY_MIGRATION_PASSWORD";
const hash = hashSync(password, 4);
async function authorize(input: Record<string, string>) {
  const { authOptions } = await import("@/lib/server/auth");
  const provider = authOptions.providers.find((p) => p.id === "credentials")!;
  const options = provider.options as {
    authorize: (input: unknown, req: unknown) => Promise<unknown>;
  };
  return options.authorize(input, {});
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  vi.stubEnv("LEGACY_CREDENTIALS_ENABLED", "true");
  m.account.mockResolvedValue({
    id: "fixture-id",
    name: "TEST ONLY Operator",
    email: "fixture@example.test",
    role: "PETUGAS",
    active: true,
    hash,
  });
  m.getFile.mockRejectedValue(
    Object.assign(new Error("fixture empty"), { code: "ENOENT" }),
  );
  m.putFile.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());
it("authenticates a valid explicitly enabled legacy account with the real password verifier", async () => {
  await expect(
    authorize({ email: "FIXTURE@example.test", password }),
  ).resolves.toMatchObject({
    id: "fixture-id",
    status: "ACTIVE",
    role: "PETUGAS",
    googleVerified: false,
  });
  expect(m.account).toHaveBeenCalledWith("fixture@example.test");
  expect(m.putFile).toHaveBeenCalledTimes(2);
});
it.each([
  { email: "", password: "" },
  { email: "invalid", password },
  { email: "fixture@example.test", password: "" },
])("rejects invalid or empty credentials before lookup: %j", async (input) => {
  await expect(authorize(input)).resolves.toBeNull();
  expect(m.account).not.toHaveBeenCalled();
});
it("rejects incorrect passwords without granting a session", async () => {
  await expect(
    authorize({
      email: "fixture@example.test",
      password: "TEST_ONLY_WRONG_PASSWORD",
    }),
  ).resolves.toBeNull();
});
it.each([
  { active: false, role: "PETUGAS" },
  { active: true, role: "SUPER_ADMIN" },
])(
  "does not allow disabled accounts or legacy Super Admin privilege: %j",
  async (flags) => {
    m.account.mockResolvedValue({
      id: "fixture-id",
      name: "TEST ONLY",
      email: "fixture@example.test",
      hash,
      ...flags,
    });
    await expect(
      authorize({ email: "fixture@example.test", password }),
    ).resolves.toBeNull();
  },
);
it("fails closed if user lookup is unavailable", async () => {
  m.account.mockRejectedValue(new Error("fixture service unavailable"));
  await expect(
    authorize({ email: "fixture@example.test", password }),
  ).rejects.toThrow("fixture service unavailable");
});
