import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const socket = createServer();
await new Promise((r) => socket.listen(0, "127.0.0.1", r));
const port = socket.address().port;
await new Promise((r) => socket.close(r));
const base = process.env.AUTH_QA_BASE_URL || "http://127.0.0.1:" + port;
if (new URL(base).hostname !== "127.0.0.1")
  throw new Error("Local-only QA server required");
const secret = randomBytes(40).toString("hex");
const env = {
  ...process.env,
  __NEXT_PROCESSED_ENV: "true",
  NODE_ENV: "development",
  APP_ENV: "development",
  AUTH_URL: base,
  NEXTAUTH_URL: base,
  AUTH_SECRET: secret,
  AUTH_GOOGLE_ID: "123-fixture.apps.googleusercontent.com",
  AUTH_GOOGLE_SECRET: "TEST_ONLY_OAUTH_SECRET",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  LEGACY_CREDENTIALS_ENABLED: "false",
  GOOGLE_SPREADSHEET_ID: "",
  GOOGLE_PRIVATE_KEY: "",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "",
  GOOGLE_AUTH_MODE: "service-account",
  PRIVATE_STORAGE_PATH: "",
  STORAGE_PERSISTENCE_CONFIRMED: "false",
  SIGNATURE_STORAGE_PROVIDER: "local",
  AUTH_COORDINATION_MODE: "single-host",
  PDF_SIGNING_ENABLED: "false",
};
const child = process.env.AUTH_QA_BASE_URL
  ? null
  : spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "dev",
        "--turbopack",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
let logs = "";
child?.stdout.on("data", (b) => (logs += b));
child?.stderr.on("data", (b) => (logs += b));
const result = {
  at: new Date().toISOString(),
  mode: process.env.AUTH_QA_BASE_URL
    ? "existing local Next.js Turbopack server, read-only, clean normal profile and incognito; no credentials submitted or database writes"
    : "isolated local Next.js Turbopack server",
  cases: [],
};
let browser, persistent;
const hydration = (text) =>
  /hydration|hydrated|did not match|server rendered HTML|server-rendered HTML/i.test(
    text,
  );
await mkdir("docs/auth-hydration", { recursive: true });
await mkdir("output/auth-hydration", { recursive: true });
try {
  let ready = false;
  for (let n = 0; n < 180; n++) {
    try {
      const r = await fetch(base + "/api/health", {
        signal: AbortSignal.timeout(3000),
      });
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {}
    if (child && child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, "isolated Turbopack server readiness");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  persistent = await chromium.launchPersistentContext(
    "output/auth-hydration/clean-chrome-profile",
    {
      channel: "chrome",
      headless: true,
      viewport: { width: 1280, height: 900 },
    },
  );
  for (const [mode, context] of [
    ["normal-clean-profile", persistent],
    [
      "incognito-clean",
      await browser.newContext({ viewport: { width: 390, height: 844 } }),
    ],
  ]) {
    await context.route("**/favicon.ico", (route) =>
      route.fulfill({ status: 204 }),
    );
    context.setDefaultNavigationTimeout(90000);
    const page = await context.newPage();
    const errors = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    for (const route of ["/login", "/register", "/login"]) {
      const response = await page.goto(base + route, {
        waitUntil: "load",
        timeout: 90000,
      });
      assert.equal(response.status(), 200);
      const html = await response.text();
      assert.equal(
        /bis_skin_checked|bis_register|__processed_/.test(html),
        false,
      );
      await page
        .getByRole("button", {
          name:
            route === "/register"
              ? "Daftar dengan Google"
              : "Masuk dengan Google",
          exact: true,
        })
        .waitFor();
      await page.reload({ waitUntil: "load", timeout: 90000 });
      await page.waitForFunction(
        () =>
          typeof document.querySelector("button.google-auth-button")
            ?.onclick === "function",
      );
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.equal(
        errors.filter(hydration).length,
        0,
        "clean hydration " + mode + " " + route,
      );
      assert.equal(
        await page.locator("body[bis_register], [bis_skin_checked]").count(),
        0,
      );
    }
    for (const route of ["/dashboard"]) {
      const response = await context.request.get(base + route, {
        maxRedirects: 0,
        timeout: 90000,
      });
      assert.equal(response.status(), 307);
      assert.equal(
        new URL(response.headers().location, base).pathname,
        "/login",
      );
    }
    const providers = await (
      await context.request.get(base + "/api/auth/providers")
    ).json();
    assert.ok(providers.google);
    const googleOnly = providers.credentials === undefined;
    assert.equal(
      new URL(providers.google.callbackUrl).pathname,
      "/api/auth/callback/google",
    );
    const session = await (
      await context.request.get(base + "/api/auth/session")
    ).json();
    assert.deepEqual(session, {});
    assert.equal(
      errors.length,
      0,
      "clean browser console: " + errors.map((e) => e.slice(0, 90)).join(";"),
    );
    await page.screenshot({
      path: "output/auth-hydration/" + mode + ".png",
      fullPage: true,
    });
    result.cases.push({
      mode,
      loginRegisterReload: true,
      noHydrationErrors: true,
      noInjectedAttributes: true,
      noConsoleOrPageErrors: true,
      guestProtectedRoutes: 1,
      sessionEmpty: true,
      googleProviderOnly: googleOnly,
    });
    if (context !== persistent) await context.close();
  }
  const injected = await browser.newContext();
  await injected.route("**/favicon.ico", (route) =>
    route.fulfill({ status: 204 }),
  );
  await injected.addInitScript(() => {
    const mark = () => {
      if (document.body) {
        document.body.setAttribute("__processed_TEST_ONLY", "true");
        document.body.setAttribute(
          "bis_register",
          "TEST_ONLY_EXTERNAL_MUTATION",
        );
      }
      document
        .querySelectorAll(
          ".login-page,.login-story,.brand,.login-form,.login-devices",
        )
        .forEach((n) => n.setAttribute("bis_skin_checked", "1"));
    };
    new MutationObserver(mark).observe(document, {
      childList: true,
      subtree: true,
    });
    mark();
  });
  const page = await injected.newPage();
  let warningCount = 0;
  page.on("console", (m) => {
    if (hydration(m.text())) warningCount++;
  });
  page.on("pageerror", (e) => {
    if (hydration(e.message)) warningCount++;
  });
  const response = await page.goto(base + "/login", {
    waitUntil: "load",
    timeout: 90000,
  });
  const html = await response.text();
  assert.equal(/bis_register|bis_skin_checked|__processed_/.test(html), false);
  assert.ok((await page.locator("[bis_skin_checked]").count()) > 0);
  await page.waitForFunction(() => document.body.hasAttribute("bis_register"));
  assert.ok(
    warningCount > 0,
    "external attributes reproduced a hydration warning",
  );
  result.cases.push({
    mode: "simulated-external-DOM-injection",
    serverHtmlHasInjectedAttributes: false,
    browserDomHasInjectedAttributes: true,
    hydrationWarningReproduced: true,
    warningCount,
    attributesNotRemoved: true,
  });
  await injected.close();
  result.passed = true;
} catch (error) {
  result.passed = false;
  result.failure = { name: error.name, message: error.message };
  result.runtimeSignals = {
    authConfigInvalid: logs.includes("AUTH_CONFIG_INVALID"),
    startupFailed: logs.includes("startup_failed"),
  };
} finally {
  if (persistent) await persistent.close();
  if (browser) await browser.close();
  if (child && child.exitCode === null) {
    if (process.platform === "win32")
      await new Promise((r) => {
        const stop = spawn(
          "taskkill",
          ["/PID", String(child.pid), "/T", "/F"],
          { windowsHide: true, stdio: "ignore" },
        );
        stop.on("exit", r);
      });
    else child.kill();
  }
}
await writeFile(
  "tmp/auth-next-server.log",
  logs
    .replaceAll(secret, "[REDACTED_FIXTURE_SECRET]")
    .replaceAll(env.AUTH_GOOGLE_SECRET, "[REDACTED_FIXTURE_OAUTH_SECRET]"),
);
result.fixtureSecretLeaked = logs.includes(secret);
await writeFile(
  "docs/auth-hydration/turbopack-browser-results.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
if (!result.passed || result.fixtureSecretLeaked) process.exitCode = 1;
