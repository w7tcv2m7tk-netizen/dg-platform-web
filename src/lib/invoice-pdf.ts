import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";

import type { BusinessContext, CommerceBuyerDetails, CommerceLineItem } from "@dg/platform-core";

type InvoiceData = {
  invoiceNumber: string | null;
  createdAt: Date;
  status: string;
  dueAt: Date | null;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  notes: string | null;
  metadata: unknown;
  lineItems: unknown;
};

type InvoiceContact = {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export function invoicePdfFilename(number: string | null): string {
  const stem = number?.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 120);
  return `${stem && /[A-Za-z0-9]/.test(stem) ? stem : "invoice"}.pdf`;
}

export class InvoicePdfUnsupportedTextError extends Error {
  constructor() {
    super("Invoice contains characters outside the supported PDF font.");
  }
}

const fontDirectory = join(process.cwd(), "assets/fonts/invoice");

function wrap(text: string, font: PDFFont, size: number, width: number) {
  return text.split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.trim().split(/ +/)) {
      const joined = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(joined, size) <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, size) > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    return [...lines, line];
  });
}

export async function renderInvoicePdf(
  invoice: InvoiceData,
  business: BusinessContext,
  contact: InvoiceContact | null,
) {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await Promise.all([
    readFile(join(fontDirectory, "DejaVuSans.ttf")),
    readFile(join(fontDirectory, "DejaVuSans-Bold.ttf")),
  ]);
  const regular = await doc.embedFont(regularBytes, { subset: true });
  const bold = await doc.embedFont(boldBytes, { subset: true });
  const supported = new Map([
    [regular, new Set(regular.getCharacterSet())],
    [bold, new Set(bold.getCharacterSet())],
  ]);
  function printable(text: string, font: PDFFont) {
    const normalised = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, " ");
    for (const char of normalised) {
      if (char !== "\n" && !supported.get(font)?.has(char.codePointAt(0)!)) {
        throw new InvoicePdfUnsupportedTextError();
      }
    }
    return normalised;
  }
  const ink = rgb(0.08, 0.14, 0.21);
  const subdued = rgb(0.27, 0.35, 0.43);
  const rule = rgb(0.82, 0.87, 0.91);
  const margin = 42;
  const [width, height] = PageSizes.A4;
  const right = width - margin;
  const money = new Intl.NumberFormat("en-AU", { style: "currency", currency: invoice.currency });
  const amount = (cents: number) => money.format(cents / 100);
  const date = new Intl.DateTimeFormat("en-AU", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane",
  });
  const meta = (invoice.metadata ?? {}) as { buyer?: CommerceBuyerDetails; taxInclusive?: boolean };
  const items = invoice.lineItems as CommerceLineItem[];
  const { identity, profile } = business;
  const buyerName = meta.buyer?.name?.trim() || [contact?.firstName, contact?.lastName].filter(Boolean).join(" ");
  const buyerIdentified = Boolean(buyerName || meta.buyer?.abn?.trim());
  const title = (profile?.taxSettings?.gstRegistered ?? Boolean(identity.abn)) &&
    identity.abn && invoice.taxCents > 0 && (invoice.totalCents < 100_000 || buyerIdentified) ? "Tax Invoice" : "Invoice";
  const number = invoice.invoiceNumber ?? "Unnumbered";
  doc.setTitle(`${title} ${number}`);
  doc.setCreationDate(invoice.createdAt);
  doc.setModificationDate(invoice.createdAt);

  let page = doc.addPage(PageSizes.A4);
  let y = height - margin;
  function text(value: string, x: number, at: number, size = 10, font = regular, color = ink) {
    page.drawText(printable(value, font), { x, y: at, size, font, color });
  }
  function rightText(value: string, x: number, at: number, size = 10, font = regular) {
    text(value, x - font.widthOfTextAtSize(value, size), at, size, font);
  }
  function line() {
    page.drawLine({ start: { x: margin, y }, end: { x: right, y }, thickness: 0.7, color: rule });
  }
  function ensureSpace(points: number) {
    if (y - points >= 55) return false;
    page = doc.addPage(PageSizes.A4);
    y = height - margin;
    text(wrap(printable(`${title} ${number}`, bold), bold, 14, right - margin)[0], margin, y, 14, bold);
    y -= 28;
    return true;
  }
  function block(value: string, size = 10, font = regular, color = ink) {
    for (const row of wrap(printable(value, font), font, size, right - margin)) {
      ensureSpace(size + 4);
      text(row, margin, y, size, font, color);
      y -= size + 4;
    }
  }

  page.drawRectangle({ x: margin, y: height - 29, width: 42, height: 4, color: rgb(0.05, 0.36, 0.42) });
  y -= 16;
  block(title, 30, bold);
  block(number, 13, bold);
  y -= 8;
  block(`Issued ${date.format(invoice.createdAt)}${invoice.dueAt ? `    •    Due ${date.format(invoice.dueAt)}` : ""}`, 10, regular, subdued);
  if (["draft", "void", "paid"].includes(invoice.status)) {
    block(invoice.status[0].toUpperCase() + invoice.status.slice(1), 10, bold);
  }
  y -= 9;
  line();
  y -= 23;

  block("SUPPLIER", 9, bold, subdued);
  block(identity.businessName, 13, bold);
  if (identity.tradingName && identity.tradingName !== identity.businessName) block(`Trading as ${identity.tradingName}`);
  if (identity.abn) block(`ABN ${identity.abn}`);
  const address = profile?.address ?? profile?.locations?.[0];
  if (address) {
    const addressLines = [address.street, [address.city, address.state, address.postcode].filter(Boolean).join(" "), address.country];
    addressLines.filter(Boolean).forEach((value) => block(value!));
  }
  const supplierEmail = business.contact.businessEmail || business.contact.primaryEmail;
  if (supplierEmail) block(supplierEmail);
  y -= 9;
  block("BILL TO", 9, bold, subdued);
  block(buyerName || "Customer", 13, bold);
  for (const detail of [
    meta.buyer?.address,
    meta.buyer?.email || contact?.email,
    meta.buyer?.phone || contact?.phone,
    meta.buyer?.abn && `ABN ${meta.buyer.abn}`,
  ]) {
    if (detail) block(detail);
  }
  y -= 15;

  function tableHeading() {
    page.drawRectangle({ x: margin, y: y - 6, width: right - margin, height: 21, color: rgb(0.91, 0.95, 0.96) });
    text("Description", margin + 6, y, 9, bold);
    rightText("Qty", 306, y, 9, bold);
    rightText(meta.taxInclusive ? "Unit incl. GST" : "Unit excl. GST", 397, y, 9, bold);
    rightText("GST", 463, y, 9, bold);
    rightText("Amount", right - 6, y, 9, bold);
    y -= 21;
  }
  ensureSpace(55);
  tableHeading();
  for (const item of items) {
    const gross = Math.round(item.quantity * item.unitAmountCents);
    const rate = item.taxRateBps ?? 0;
    const gst = Math.round(gross * rate / (meta.taxInclusive ? 10000 + rate : 10000));
    const total = meta.taxInclusive ? gross : gross + gst;
    const rows = wrap(printable(item.description, regular), regular, 10, 226);
    for (const [index, row] of rows.entries()) {
      if (ensureSpace(20)) tableHeading();
      text(row, margin + 6, y);
      if (index === 0) {
        rightText(String(item.quantity), 306, y);
        rightText(amount(item.unitAmountCents), 397, y);
        rightText(amount(gst), 463, y);
        rightText(amount(total), right - 6, y);
      }
      y -= 14;
    }
    line();
    y -= 12;
  }
  y -= 7;
  ensureSpace(80);
  for (const [label, cents] of [
    ["Subtotal excl. GST", invoice.subtotalCents],
    ["GST", invoice.taxCents],
    [`Total incl. GST (${invoice.currency})`, invoice.totalCents],
  ] as const) {
    const isTotal = label.startsWith("Total");
    const font = isTotal ? bold : regular;
    const size = isTotal ? 12 : 10;
    text(label, 310, y, size, font);
    rightText(amount(cents), right - 6, y, size, font);
    y -= 20;
  }

  const bank = profile?.bankDetails;
  if (bank && !["void", "paid"].includes(invoice.status) && (bank.bsb || bank.accountNumber || bank.payId)) {
    ensureSpace(36);
    block("Payment details", 11, bold);
    for (const detail of [
      bank.bankName,
      bank.accountName && `Account name: ${bank.accountName}`,
      bank.bsb && `BSB: ${bank.bsb}`,
      bank.accountNumber && `Account number: ${bank.accountNumber}`,
      bank.payId && `PayID: ${bank.payId}`,
      bank.paymentReferenceHint || `Payment reference: ${number}`,
    ]) {
      if (detail) block(detail);
    }
    y -= 9;
  }
  if (invoice.notes) {
    ensureSpace(36);
    block("Notes", 11, bold);
    block(invoice.notes);
  }
  const pages = doc.getPages();
  pages.forEach((sheet, index) => {
    sheet.drawText(`${index + 1} / ${pages.length}`, {
      x: right - 28, y: 29, size: 9, font: regular, color: subdued,
    });
  });
  return doc.save();
}
