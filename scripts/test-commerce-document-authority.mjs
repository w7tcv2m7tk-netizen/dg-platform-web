import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const quoteDetail = fs.readFileSync(
  "src/app/(shell)/apps/commerce/quotes/[id]/page.tsx",
  "utf8",
);
const invoiceDetail = fs.readFileSync(
  "src/app/(shell)/apps/commerce/invoices/[id]/page.tsx",
  "utf8",
);
const payments = fs.readFileSync(
  "src/app/(shell)/apps/commerce/payments/page.tsx",
  "utf8",
);
const reports = [
  "src/app/(shell)/apps/commerce/reports/profit-loss/page.tsx",
  "src/app/(shell)/apps/commerce/reports/gst/page.tsx",
  "src/app/(shell)/apps/commerce/reports/cash-flow/page.tsx",
  "src/app/(shell)/apps/commerce/reports/balance-sheet/page.tsx",
].map((file) => ({ file, source: fs.readFileSync(file, "utf8") }));

const quoteApi = fs.readFileSync(
  "src/app/api/v1/commerce/quotes/[id]/route.ts",
  "utf8",
);
const invoiceApi = fs.readFileSync(
  "src/app/api/v1/commerce/invoices/[id]/route.ts",
  "utf8",
);
const invoicePdfApi = fs.readFileSync(
  "src/app/api/v1/commerce/invoices/[id]/pdf/route.ts",
  "utf8",
);
const reportsApi = fs.readFileSync(
  "src/app/api/v1/commerce/reports/route.ts",
  "utf8",
);
const evaluate = fs.readFileSync(
  "packages/platform-core/src/access/evaluate.ts",
  "utf8",
);

function pageBody(source) {
  const start = source.indexOf("export default async function");
  assert.ok(start >= 0, "page must export a default async function");
  return source.slice(start);
}

test("commerce document pages require commerce.read before loading tenant data", () => {
  for (const [label, source] of [
    ["quote detail", quoteDetail],
    ["invoice detail", invoiceDetail],
    ["payments", payments],
    ...reports.map((r) => [r.file, r.source]),
  ]) {
    const body = pageBody(source);
    assert.match(
      body,
      /getAuthorisedPlatformPageSession\("commerce\.read"\)/,
      `${label} must require commerce.read`,
    );
    const authAt = body.indexOf('getAuthorisedPlatformPageSession("commerce.read")');
    const loadAt = body.search(
      /getQuote\(|getInvoice\(|listOrganisationPaymentRequests\(|getProfitAndLossReport\(|getGstReport\(|getCashFlowReport\(|getBalanceSheetReport\(/,
    );
    assert.ok(loadAt >= 0, `${label} must load commerce data`);
    assert.ok(authAt < loadAt, `${label} must resolve authority before loading commerce data`);
    assert.doesNotMatch(
      source,
      /resolveActivePlatformSession/,
      `${label} must not treat a signed-in session as commerce authorisation`,
    );
  }
});

test("quote and invoice mutations stay behind commerce.manage", () => {
  for (const [label, source] of [
    ["quote detail", quoteDetail],
    ["invoice detail", invoiceDetail],
  ]) {
    assert.match(
      source,
      /sessionHasFeature\(session, "commerce\.manage"\)/,
      `${label} must independently check commerce.manage`,
    );
    assert.match(
      source,
      /canManage \? \(/,
      `${label} must hide send/accept/void actions without manage authority`,
    );
  }

  assert.match(quoteApi, /requireFeature\(session, "commerce\.manage"\)/);
  assert.match(invoiceApi, /requireFeature\(session, "commerce\.manage"\)/);
});

test("CRM contact hydration on commerce documents requires crm.contacts.read", () => {
  for (const [label, source] of [
    ["quote detail", quoteDetail],
    ["invoice PDF", invoicePdfApi],
  ]) {
    assert.match(
      source,
      /sessionHasFeature\(session, "crm\.contacts\.read"\)/,
      `${label} must check CRM contact authority independently`,
    );
    assert.match(
      source,
      /canReadContacts && \w+\.contactId/,
      `${label} must not load a related contact without CRM authority`,
    );
  }
});

test("commerce APIs keep the same feature IDs as the pages", () => {
  assert.match(quoteApi, /requireFeature\(session, "commerce\.read"\)/);
  assert.match(invoiceApi, /requireFeature\(session, "commerce\.read"\)/);
  assert.match(reportsApi, /requireFeature\(session, "commerce\.read"\)/);
  const reportsHandler = reportsApi.slice(reportsApi.indexOf("export async function GET"));
  assert.ok(
    reportsHandler.indexOf('requireFeature(session, "commerce.read")') <
      reportsHandler.indexOf("getProfitAndLossReport("),
    "reports API must require commerce.read before running a report",
  );
});

test("commerce.read and commerce.manage map to the commerce module", () => {
  assert.match(evaluate, /commerce:\s*"commerce"/);
  assert.match(evaluate, /tail === "read" \|\| tail === "view"/);
  assert.match(evaluate, /tail === "manage" \|\| tail === "admin"/);
});

test("invoice PDF is read-only and uses the session organisation", () => {
  assert.match(invoicePdfApi, /requireFeature\(session, "commerce\.read"\)/);
  assert.match(invoicePdfApi, /getInvoice\(session\.organisationId, id\)/);
  assert.match(invoicePdfApi, /getContact\(session\.organisationId, invoice\.contactId\)/);
  assert.doesNotMatch(invoicePdfApi, /export async function (POST|PATCH|PUT|DELETE)/);
  assert.match(invoiceDetail, /title="Invoice PDF preview"/);
  assert.match(invoiceDetail, /\?download=1/);
});

test("standard invoice PDFs are deterministic A4 and long invoices paginate", async () => {
  const { InvoicePdfUnsupportedTextError, renderInvoicePdf, invoicePdfFilename } = await import("../src/lib/invoice-pdf.ts");
  const { PDFDocument, PageSizes } = await import("pdf-lib");
  const line = { description: "Conseil européen – Te Reo Māori — l’été", quantity: 2, unitAmountCents: 150000, taxRateBps: 1000 };
  const invoice = {
    invoiceNumber: "SYN-2026-0001",
    status: "sent",
    createdAt: new Date("2026-12-08T01:00:00.000Z"),
    dueAt: new Date("2026-12-22T01:00:00.000Z"),
    currency: "AUD",
    subtotalCents: 300000,
    taxCents: 30000,
    totalCents: 330000,
    notes: "Currency glyphs: € £ ¥ ₹. Address: 4 Rue de l’Église, Pōneke.",
    metadata: { buyer: { name: "Sébastien Léger" } },
    lineItems: [line],
  };
  const business = {
    identity: { businessName: "Aëtherra", abn: "12 345 678 901" },
    contact: { businessEmail: "supplier@example.test" },
    profile: {
      taxSettings: { gstRegistered: true },
      bankDetails: { accountName: "Synthetic Account", bsb: "000-000", accountNumber: "00000000" },
    },
  };

  const preview = await renderInvoicePdf(invoice, business, null);
  const download = await renderInvoicePdf(invoice, business, null);
  assert.deepEqual(preview, download);
  assert.ok(download.length < 80_000, "a standard invoice should remain compact");
  await assert.rejects(
    renderInvoicePdf({ ...invoice, notes: "Unsupported 漢" }, business, null),
    InvoicePdfUnsupportedTextError,
  );
  if (process.env.DG_SYNTHETIC_INVOICE_PDF) {
    fs.writeFileSync(process.env.DG_SYNTHETIC_INVOICE_PDF, download, { flag: "wx" });
  }
  const standard = await PDFDocument.load(download);
  assert.equal(standard.getPageCount(), 1);
  assert.deepEqual(Object.values(standard.getPage(0).getSize()), PageSizes.A4);
  assert.equal(invoicePdfFilename(invoice.invoiceNumber), "SYN-2026-0001.pdf");
  assert.equal(invoicePdfFilename('bad/number"'), "bad-number-.pdf");
  const long = await PDFDocument.load(await renderInvoicePdf({
    ...invoice, lineItems: Array.from({ length: 48 }, () => line),
  }, business, null));
  assert.ok(long.getPageCount() > 1);
});
