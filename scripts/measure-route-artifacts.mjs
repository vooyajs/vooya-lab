import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export async function compareRoutes({ web, out, mode }) {
  const consumer = createRequire(join(web, "package.json"));
  const { chromium, expect } = consumer("@playwright/test");
  const vite = await import(consumer.resolve("vite"));
  const base = "/lab/";
  const server = await vite.preview({ configFile: false, root: web, base, build: { outDir: out },
    preview: { host: "127.0.0.1", port: 0, headers: {
      "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp",
    } } });
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    const requests = [], network = [], paths = new Set();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const pathname = new URL(request.url()).pathname;
      paths.add(pathname);
      if (pathname.endsWith(".wasm")) requests.push(pathname);
    });
    page.on("response", response => {
      if (new URL(response.url()).pathname.endsWith(".wasm")) network.push(response);
    });
    const workflowRoute = "/cases/state/workflow-replay";
    const bevyRoute = "/cases/simulation/bevy-world-inspector";
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    await page.goto(origin + base + "#" + workflowRoute);
    const workflow = page.getByRole("region", { name: "Interactive approval workflow replay" });
    await expect(workflow.getByRole("heading", { name: "Draft" })).toBeVisible();
    await workflow.getByRole("button", { name: "ADVANCE →" }).click();
    await expect(workflow.getByRole("heading", { name: "Review" })).toBeVisible();
    assert.equal(requests.length, 1);
    const first = requests[0];
    const initialPaths = new Set(paths);
    await page.evaluate(route => { window.__sameDocument = true; location.hash = route; }, bevyRoute);
    const bevy = page.getByRole("region", { name: "Interactive Bevy ECS world inspector" });
    await expect(bevy.getByText("24/48", { exact: true })).toBeVisible();
    await bevy.getByRole("button", { name: "+ SPAWN" }).click();
    await expect(bevy.getByText("25/48", { exact: true })).toBeVisible();
    let presenterWasm;
    if (mode === "isolated") {
      const manifest = JSON.parse(readFileSync(join(out, "vooya-artifacts.json"), "utf8"));
      const asset = id => manifest.artifacts.find(unit => unit.id === id);
      const workflowArtifact = asset("workflow"), bevyArtifact = asset("bevy");
      presenterWasm = base + asset("rspack").wasm[0];
      assert.deepEqual(requests, [base + workflowArtifact.wasm[0], base + bevyArtifact.wasm[0]]);
      assert.ok(workflowArtifact.chunks.length > 0);
      for (const chunk of workflowArtifact.chunks) assert.ok(initialPaths.has(base + chunk));
      assert.ok(bevyArtifact.chunks.length > 0);
      for (const chunk of bevyArtifact.chunks) {
        assert.ok(!initialPaths.has(base + chunk), "initial route fetched the Bevy JS chunk");
        assert.ok(paths.has(base + chunk), "Bevy route did not request its own JS chunk");
      }
    } else assert.deepEqual(requests, [first]);
    await page.evaluate(route => { location.hash = route; }, workflowRoute);
    await expect(workflow.getByRole("heading", { name: "Draft" })).toBeVisible();
    await page.evaluate(route => { location.hash = route; }, bevyRoute);
    await expect(bevy.getByText("24/48", { exact: true })).toBeVisible();
    assert.equal(await page.evaluate(() => window.__sameDocument), true);
    assert.equal(requests.length, mode === "isolated" ? 2 : 1);
    assert.deepEqual(errors, []);
    const assets = await Promise.all(requests.map(async path => {
      assert.ok(path.startsWith(base));
      const buffer = readFileSync(join(out, path.slice(base.length)));
      const response = network.find(entry => new URL(entry.url()).pathname === path);
      assert.equal(response.status(), 200);
      const { responseBodySize } = await response.request().sizes();
      assert.ok(responseBodySize > 0);
      return { path, browserResponseBytes: responseBodySize, bytes: buffer.length, gzip: gzipSync(buffer).length };
    }));
    if (presenterWasm) {
      await page.evaluate(() => { location.hash = "/experiments/browser-compiler"; });
      await page.getByRole("button", { name: "Mount precompiled presenter" }).click();
      const preview = page.frameLocator('iframe[title="Vooya artifact preview"]');
      await expect(preview.getByText("Vooya Rust summary")).toBeVisible();
      assert.ok(requests.includes(presenterWasm), "the preview must reuse the Rspack artifact");
      assert.deepEqual(errors, []);
    }
    return { mode, browser: browser.version(), assets };
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}
