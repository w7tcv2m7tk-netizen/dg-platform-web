import { getBusinessContext, getContact, getInvoice, sessionHasFeature } from "@dg/platform-core";

import { InvoicePdfUnsupportedTextError, invoicePdfFilename, renderInvoicePdf } from "@/lib/invoice-pdf";
import { isNextResponse, requireFeature, requirePlatformAuth } from "@/lib/platform-api";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requirePlatformAuth(request);
  if (isNextResponse(session)) return session;
  const denied = requireFeature(session, "commerce.read");
  if (denied) return denied;

  const { id } = await params;
  const invoice = await getInvoice(session.organisationId, id);
  if (!invoice) {
    return Response.json({ error: { code: "invoice_not_found", message: "Invoice not found" } }, { status: 404 });
  }

  const canReadContacts = sessionHasFeature(session, "crm.contacts.read");
  const [business, contact] = await Promise.all([
    getBusinessContext({
      organisationId: session.organisationId,
      organisationName: session.organisationName,
      locale: "en-AU",
      currency: invoice.currency,
    }),
    canReadContacts && invoice.contactId
      ? getContact(session.organisationId, invoice.contactId)
      : null,
  ]);
  let bytes: Uint8Array;
  try {
    bytes = await renderInvoicePdf(invoice, business, contact);
  } catch (error) {
    if (!(error instanceof InvoicePdfUnsupportedTextError)) throw error;
    return Response.json(
      { error: { code: "invoice_pdf_unsupported_text", message: error.message } },
      { status: 422, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const disposition = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${invoicePdfFilename(invoice.invoiceNumber)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
