// Build with VITE_BASE_PATH=/, then run node --test scripts/tests/topic-recovery.node.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";

const origin = "https://topics.test";
const dist = resolve(process.env.TOPIC_DIST ?? "dist");
const pinned = "/topics/aclgraph?view=analysis-source&version=698b8cfa862a627cdd3795746e94972cf5b1f6f5b26904656920186f4ec8e03b";

async function reader(t) {
  const browser = await chromium.launch({ executablePath: process.env.FEEDBACK_CHROMIUM });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const file = resolve(dist, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1)));
    if (url.origin !== origin || !file.startsWith(dist + sep) || !existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
  return page;
}

test("a failed lazy reader does not trap history, sibling routes or pinned versions", async t => {
  const page = await reader(t);
  const go = path => page.evaluate(path => { location.hash = path; }, path);
  const retry = page.getByRole("button", { name: "重新加载网页" });
  await page.route("**/assets/AclGraphTopic-*.js", route => route.fulfill({ status: 404 }));
  await page.goto(origin + "/#/topics/kv-reuse");
  const title = page.locator(".topic-page h1").first();
  await title.waitFor();
  const original = await title.innerText();
  await go("/topics/aclgraph");
  await retry.waitFor();
  await page.goBack();
  await title.waitFor();
  assert.equal(await title.innerText(), original);
  await go("/topics/kv-quantization");
  await page.waitForFunction(old => {
    const h = document.querySelector(".topic-page h1");
    return h && h.innerText !== old;
  }, original);
  await go("/topics/aclgraph");
  await retry.waitFor();
  await go(pinned);
  await page.getByRole("heading", { name: "专题剖析 · 固定版本原文" }).waitFor();
  assert.ok(await page.locator(".acl-problem-section").first().evaluate(el => parseFloat(getComputedStyle(el).scrollMarginTop) > 0));
  assert.equal(await page.evaluate(() => performance.getEntriesByType("navigation").length), 1);
});

for (const sheet of ["KvReuseTopic", "topics"]) {
  test("a failed " + sheet + " stylesheet cannot silently render an unstyled reader", async t => {
    const page = await reader(t);
    const css = "**/assets/" + sheet + "-*.css";
    await page.route(css, route => route.fulfill({ status: 404 }), { times: 1 });
    // Let the speculative import fail before the catalog allows React.lazy to mount.
    const failed = page.waitForResponse(r => r.status() === 404 && r.url().endsWith(".css"));
    await page.route("**/word-reports/topics.json", async route => {
      await failed;
      await route.fallback();
    }, { times: 1 });
    await page.goto(origin + "/#/topics/kv-reuse");
    await page.getByRole("button", { name: "重新加载网页" }).click();
    await page.locator(".kv-trace-cells").first().waitFor({ state: "attached" });
    for (const selector of [".kv-trace-cells", ".kv-layer-map"]) {
      assert.equal(await page.locator(selector).first().evaluate(el => getComputedStyle(el).display), "grid");
    }
  });
}
