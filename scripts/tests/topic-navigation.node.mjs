// Run after a production build rooted at /, e.g.
// TOPIC_DIST=dist FEEDBACK_CHROMIUM=/path/to/chrome node --test scripts/tests/topic-navigation.node.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";

// Use one tab: reloading between readers hides regressions when React switches
// between the lazy reader and the directory after several history transitions.
test("topic readers return to the same directory repeatedly", { timeout: 60000 }, async t => {
  const dist = resolve(process.env.TOPIC_DIST ?? "dist");
  assert.ok(existsSync(resolve(dist, "index.html")), "Build the website first");
  const browser = await chromium.launch({ executablePath: process.env.FEEDBACK_CHROMIUM });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const origin = "https://topics.test";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const file = resolve(dist, relative);
    if (!file.startsWith(dist + sep) || !existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
  page.setDefaultTimeout(5000);
  await page.goto(origin + "/#/topics");
  const directory = page.locator(".topic-dir-hero");
  await directory.waitFor();
  const links = await page.locator('a[href^="#/topics/"]').evaluateAll(anchors =>
    [...new Set(anchors.map(a => a.hash).filter(hash => /^#\/topics\/[a-z0-9-]+$/.test(hash)))]);
  assert.ok(links.length >= 4, "Need several distinct topic readers to exercise history");
  for (const hash of links) {
    await page.locator(`a[href="${hash}"]`).first().click();
    await directory.waitFor({ state: "detached" });
    await page.locator(".topic-page h1").first().waitFor();
    await page.goBack();
    await directory.waitFor();
    assert.equal(new URL(page.url()).hash, "#/topics", hash);
  }
});
