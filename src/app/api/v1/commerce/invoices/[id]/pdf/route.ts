import { getBusinessContext, getContact, getInvoice, sessionHasFeature } from "@dg/platform-core";

import { invoicePdfFilename, renderInvoicePdf } from "@/lib/invoice-pdf";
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
  const bytes = await renderInvoicePdf(invoice, business, contact);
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
