import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { PDFDocument, PDFPage } from "pdf-lib";

const target = new URL("../src/lib/opportunity-report-pdf.ts", import.meta.url);
const source = readFileSync(target, "utf8");
let activeSource = source;
let serial = 0;
registerHooks({ load(url, context, next) {
  if (url.startsWith(target.href)) return { format: "module", source: stripTypeScriptTypes(activeSource), shortCircuit: true };
  return next(url, context);
} });
const trace = new Map();
for (const method of ["drawText", "drawRectangle", "drawLine"]) {
  const original = PDFPage.prototype[method];
  PDFPage.prototype[method] = function (...args) {
    if (!trace.has(this)) trace.set(this, []);
    trace.get(this).push({ method, args });
    return original.apply(this, args);
  };
}
const summary = "The public evidence suggests a clear direct-booking opportunity. Guest trust, service clarity and reliable enquiry paths should be validated before choosing the next commercial step.";
const fixture = () => ({
  report: { generatedAt: "2026-12-01T00:00:00Z", executiveSummary: summary },
  prospect: { businessName: "Currumbin Valley Hideaway", websiteUrl: "https://example.invalid", industry: "Short-Stay Accommodation", location: "Currumbin Valley" },
  audit: { auditedAt: "2026-12-01T00:00:00Z", businessHealth: 55, aiVisibility: 40, seoScore: 60, websiteHealth: 65, findings: {
    items: [{ title: "Analytics tracking not identified", observed: "The disposable fixture has no verified analytics signal.", category: "analytics", severity: "medium" }],
    businessModel: { subtype: "Short-stay accommodation", offering: "Guest accommodation", audiences: ["Guests"], successIndicators: ["Guest enquiries"], isLocationBased: true },
    assessment: { sourceCoveragePercent: 80, evidenceCoveragePercent: 70, confidence: "moderate" },
  } },
});
async function render(data = fixture(), variant = source) {
  activeSource = variant; trace.clear();
  const { buildOpportunityReportPdfFromSnapshot } = await import(`${target.href}?case=${serial++}`);
  const bytes = await buildOpportunityReportPdfFromSnapshot(data);
  const pages = [...trace.values()];
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 7);
  assert.equal(pages.length, 7);
  return pages;
}
function executiveSafe(pages) {
  const ops = pages[1];
  const summaryText = ops.filter(o => o.method === "drawText" && o.args[1].size === 12.5);
  const cardTops = ops.filter(o => o.method === "drawRectangle" && o.args[0].height === 125).map(o => o.args[0].y + 125);
  assert.ok(summaryText.length && cardTops.length === 3);
  assert.ok(Math.min(...summaryText.map(o => o.args[1].y)) - Math.max(...cardTops) >= 12, "summary must finish above all cards");
  const heading = ops.find(o => o.method === "drawText" && o.args[0] === "THREE EVIDENCE-BACKED INSIGHTS");
  assert.ok(heading.args[1].y > Math.max(...cardTops));
  const panel = ops.find(o => o.method === "drawRectangle" && o.args[0].height === 105);
  assert.ok(panel.args[0].y >= 70, "thesis must clear footer");
}
function methodSafe(pages) {
  const ops = pages[6];
  const columnText = ops.filter(o => o.method === "drawText" && o.args[1].size === 6.8 && o.args[1].y <= 343);
  const divider = ops.find(o => o.method === "drawLine" && o.args[0].thickness === 0.5 && o.args[0].start.x === 64);
  assert.ok(columnText.length && divider);
  assert.ok(Math.min(...columnText.map(o => o.args[1].y)) - divider.args[0].start.y >= 8, "divider must clear the longest column");
  const ledger = ops.find(o => o.method === "drawText" && o.args[0] === "Evidence ledger");
  assert.ok(ledger.args[1].y < divider.args[0].start.y - 15);
  const panel = ops.find(o => o.method === "drawRectangle" && o.args[0].width > 500 && o.args[0].y <= 105.01 && Math.abs(o.args[0].y + o.args[0].height - 405) < 0.01);
  assert.ok(panel && panel.args[0].y >= 70, "panel must clear footer");
}
test("normal seven-page layout retains safe section flow", async () => { const p = await render(); executiveSafe(p); methodSafe(p); });
test("longer executive paragraph moves cards and following content", async () => { const f = fixture(); f.report.executiveSummary = Array(4).fill(summary).join(" "); executiveSafe(await render(f)); });
for (const title of ["No private analytics, CRM, call tracking, Google Business Profile or customer outcome data. Unavailable evidence is marked Not Assessed, never zero.", "Confirmed service scope, current first-party follow-up, analytics/GBP access and a short conversation with the principal could change the priority order."])
  test(`longer method column ${title.startsWith("No") ? 2 : 3} sets divider position`, async () => {
    const variant = source.replace(title, `${title} Further verification is needed before drawing conclusions.`);
    assert.notEqual(variant, source); methodSafe(await render(fixture(), variant));
  });
test("negative control reproduces fixed-card overlap", async () => {
  const variant = source.replace("const insightTop = Math.min(452, summaryEnd - 30);", "const insightTop = 452;");
  assert.notEqual(variant, source); const f = fixture(); f.report.executiveSummary = Array(4).fill(summary).join(" ");
  const p = await render(f, variant); assert.throws(() => executiveSafe(p), /summary must finish/);
});
test("negative control reproduces fixed method divider overlap", async () => {
  const variant = source.replace("const methodDividerY = methodBottom - 8;", "const methodDividerY = 319;");
  assert.notEqual(variant, source); const p = await render(fixture(), variant); assert.throws(() => methodSafe(p), /divider must clear/);
});
test("oversized paragraphs fail explicitly rather than silently clip", async () => {
  const f = fixture(); f.report.executiveSummary = Array(25).fill(summary).join(" ");
  await assert.rejects(render(f), /Executive assessment exceeds/);
});
