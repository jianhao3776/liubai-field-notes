import assert from "node:assert/strict";
import test from "node:test";

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);

function render(pathname) {
  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the finished blog home", async () => {
  const response = await render("/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /留白/);
  assert.match(html, /保留思考的慢/);
  assert.match(html, /注意力不是资源/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/);
});

test("renders a fallback article without a database binding", async () => {
  const response = await render("/writing/attention-is-a-design-material");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /注意力不是资源，而是设计材料/);
  assert.match(html, /从“看见”到“理解”/);
});

test("serves a valid RSS feed", async () => {
  const response = await render("/feed.xml");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/rss\+xml/);
  const xml = await response.text();
  assert.match(xml, /<rss version="2.0">/);
  assert.match(xml, /<item>/);
});
