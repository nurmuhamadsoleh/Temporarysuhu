import { build } from "esbuild";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { renderToString } = require("react-dom/server");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const jsx = `import React from 'react';import {AuthFrame} from './src/components/auth/AuthFrame';import {GoogleButton} from './src/components/auth/GoogleButton';import {LegacyLogin} from './src/components/auth/LegacyLogin';import {AccountActions} from './src/components/auth/AccountActions';import {Shell} from './src/components/layout/Shell';import {Toaster} from 'sonner';export function App({shell=false,configured=true}){return shell?<><Shell actor={{id:'fixture',name:'TEST ONLY Operator',email:'fixture@example.test',role:'PETUGAS'}}><h1>TEST ONLY workspace</h1></Shell><Toaster/></>:<AuthFrame><h2>TEST ONLY authentication interactions</h2><GoogleButton configured={configured}/><LegacyLogin/><AccountActions/></AuthFrame>}`;
const plugin = {
  name: "isolated-auth-fixture",
  setup(b) {
    b.onResolve({ filter: /^next-auth\/react$/ }, () => ({
      path: "auth",
      namespace: "fixture",
    }));
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({
      path: "navigation",
      namespace: "fixture",
    }));
    b.onResolve({ filter: /^next\/link$/ }, () => ({
      path: "link",
      namespace: "fixture",
    }));
    b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
      resolveDir: process.cwd(),
      contents:
        path === "auth"
          ? `export function signIn(provider,options){return globalThis.authFixture.request(provider,options?.callbackUrl)}export function signOut(options){return globalThis.authFixture.request('logout',options?.callbackUrl)}`
          : path === "navigation"
            ? `export const usePathname=()=>'/dashboard';export const useRouter=()=>({replace:url=>globalThis.authFixture.navigations.push(url),push:url=>globalThis.authFixture.navigations.push(url)});`
            : `import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}`,
    }));
  },
};
const options = {
  bundle: true,
  write: false,
  jsx: "automatic",
  plugins: [plugin],
  define: { "process.env.NODE_ENV": '"development"' },
};
const ssr = await build({
  ...options,
  stdin: { contents: jsx, resolveDir: process.cwd(), loader: "tsx" },
  platform: "node",
  format: "cjs",
  external: ["react", "react-dom", "react-dom/server"],
});
const ssrModule = { exports: {} };
new Function("require", "module", "exports", ssr.outputFiles[0].text)(
  require,
  ssrModule,
  ssrModule.exports,
);
const browserBundle = await build({
  ...options,
  stdin: {
    contents:
      jsx +
      `;import {hydrateRoot} from 'react-dom/client';globalThis.authFixture={calls:[],navigations:[],pending:[],request(provider,callbackUrl){this.calls.push({provider,callbackUrl});return new Promise((resolve,reject)=>this.pending.push({resolve,reject}))},resolve(value){this.pending.shift().resolve(value)},reject(){this.pending.shift().reject(new Error('TEST ONLY network failure'))}};hydrateRoot(document.getElementById('root'),<App shell={location.pathname==='/shell'} configured={location.pathname!=='/disabled'}/>);`,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  platform: "browser",
  format: "iife",
});
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(browserBundle.outputFiles[0].text);
    return;
  }
  const props = {
    shell: req.url === "/shell",
    configured: req.url !== "/disabled",
  };
  const markup = renderToString(
    require("react").createElement(ssrModule.exports.App, props),
  );
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><html lang="id"><head><meta charset="utf-8"></head><body><div id="root">' +
      markup +
      '</div><script defer src="/fixture.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
await mkdir("docs/auth-hydration", { recursive: true });
await mkdir("output/auth-hydration", { recursive: true });
const results = {
  at: new Date().toISOString(),
  mode: "real component SSR/hydration with isolated auth transport mocks; no real account or Sheets writes",
  cases: [],
};
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(base);
  await page.waitForFunction(() => !!window.authFixture);
  assert.equal(errors.length, 0, errors.join("\n"));
  const google = page.locator("button.google-auth-button");
  const legacy = page.locator("form button");
  await legacy.click();
  assert.equal(await page.evaluate(() => authFixture.calls.length), 0);
  await page.locator("input[name=email]").fill("fixture@example.test");
  await page.locator("input[name=password]").fill("TEST ONLY PASSWORD");
  const submit = async () =>
    page.locator("form").evaluate((f) => {
      for (let i = 0; i < 3; i++)
        f.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
  const previous = () => page.evaluate(() => authFixture.calls.length);
  for (const response of [
    undefined,
    { ok: false, error: "CredentialsSignin" },
    { ok: false },
  ]) {
    const count = await previous();
    await submit();
    assert.equal(await previous(), count + 1);
    assert.equal(await legacy.isDisabled(), true);
    await page.evaluate((value) => authFixture.resolve(value), response);
    await page
      .getByRole("alert")
      .filter({ hasText: "Akun tidak dapat masuk" })
      .waitFor();
    assert.equal(await page.evaluate(() => authFixture.navigations.length), 0);
  }
  await submit();
  await page.evaluate(() => authFixture.reject());
  await page
    .getByRole("alert")
    .filter({ hasText: "Layanan login belum tersedia" })
    .waitFor();
  await submit();
  await page.evaluate(() =>
    authFixture.resolve({ ok: true, error: null, status: 200 }),
  );
  await page.waitForFunction(
    () => authFixture.navigations[0] === "/auth/continue",
  );
  const validCount = await previous();
  await submit();
  assert.equal(await previous(), validCount);
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await page.waitForFunction(
    () => !document.querySelector("button[aria-busy=true]"),
  );
  const beforeGoogle = await previous();
  await google.evaluate((button) => {
    button.click();
    button.click();
    button.click();
  });
  assert.equal(await previous(), beforeGoogle + 1);
  assert.equal(await google.isDisabled(), true);
  await page.evaluate(() => authFixture.reject());
  await page
    .getByRole("alert")
    .filter({ hasText: "Autentikasi belum tersedia" })
    .waitFor();
  await google.click();
  const inflightCount = await previous();
  await google.evaluate((b) => b.click());
  assert.equal(await previous(), inflightCount);
  await page.evaluate(() => authFixture.resolve());
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await google.waitFor();
  assert.equal(await google.isDisabled(), false);
  const logout = page.getByRole("button", {
    name: "Kembali ke Login",
    exact: true,
  });
  const beforeLogout = await previous();
  await logout.evaluate((b) => {
    b.click();
    b.click();
    b.click();
  });
  assert.equal(await previous(), beforeLogout + 1);
  await page.evaluate(() => authFixture.reject());
  await page
    .getByRole("alert")
    .filter({ hasText: "Logout belum berhasil" })
    .waitFor();
  assert.equal(await logout.isDisabled(), false);
  await logout.click();
  await page.evaluate(() => authFixture.resolve());
  assert.equal(await logout.isDisabled(), true);
  results.cases.push({
    name: "auth-components",
    ssrHydrationClean: true,
    emptyCredentialsBlocked: true,
    invalidCredentialsDenied: true,
    undefinedResultNotSuccess: true,
    validCredentialsRedirect: true,
    duplicateRequestsBlocked: true,
    networkFailuresHandled: true,
    logoutRetry: true,
    bfcacheRestore: true,
  });
  await page.goto(base + "/disabled");
  assert.equal(
    await page
      .getByRole("button", { name: "Masuk dengan Google", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(await previous(), 0);
  await page.goto(base + "/shell");
  const shellLogout = page.getByRole("button", { name: "Keluar", exact: true });
  await shellLogout.waitFor();
  await shellLogout.evaluate((b) => {
    b.click();
    b.click();
  });
  assert.equal(await previous(), 1);
  await page.evaluate(() => authFixture.reject());
  await page
    .getByText("Logout belum berhasil. Silakan coba kembali.", { exact: true })
    .waitFor();
  assert.equal(await shellLogout.isDisabled(), false);
  assert.equal(errors.length, 0, errors.join("\n"));
  results.cases.push({
    name: "workspace-logout",
    networkErrorShown: true,
    duplicateRequestsBlocked: true,
    noUnhandledRejections: true,
  });
  await context.close();
  const injected = await browser.newContext();
  await injected.addInitScript(() => {
    const mark = () => {
      document.body?.setAttribute("__processed_TEST_ONLY", "true");
      document.body?.setAttribute(
        "bis_register",
        "TEST_ONLY_EXTERNAL_MUTATION",
      );
      document
        .querySelectorAll(".login-page,.login-story,.brand,.login-form")
        .forEach((el) => el.setAttribute("bis_skin_checked", "1"));
    };
    new MutationObserver(mark).observe(document, {
      childList: true,
      subtree: true,
    });
    mark();
  });
  const injectedPage = await injected.newPage();
  let injectedWarnings = 0;
  injectedPage.on("console", (m) => {
    if (/hydrat|did not match/i.test(m.text())) injectedWarnings++;
  });
  const injectedResponse = await injectedPage.goto(base);
  const original = await injectedResponse.text();
  assert.equal(
    /bis_skin_checked|bis_register|__processed_/.test(original),
    false,
  );
  await injectedPage.waitForFunction(() => !!window.authFixture);
  await injectedPage.locator("button.google-auth-button").click();
  assert.equal(await injectedPage.evaluate(() => authFixture.calls.length), 1);
  assert.ok(injectedWarnings > 0, "external attributes cause the warning");
  assert.ok((await injectedPage.locator("[bis_skin_checked]").count()) > 0);
  results.cases.push({
    name: "injected-DOM",
    warningReproduced: true,
    loginActionStillWorks: true,
    noAttributeRemoval: true,
  });
  await injected.close();
  results.passed = true;
} catch (e) {
  results.passed = false;
  results.failure = { name: e.name, message: e.message };
} finally {
  if (browser) await browser.close();
  await new Promise((r) => server.close(r));
}
await writeFile(
  "docs/auth-hydration/component-browser-results.json",
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify(results, null, 2));
if (!results.passed) process.exitCode = 1;
