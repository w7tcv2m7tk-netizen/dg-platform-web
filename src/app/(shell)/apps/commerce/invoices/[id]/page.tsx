import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoice, sessionHasFeature } from "@dg/platform-core";

import {
  MarkInvoicePaidButton,
  SendInvoiceButton,
  VoidInvoiceButton,
} from "@/components/commerce/CommerceDocumentActions";
import { getAuthorisedPlatformPageSession } from "@/lib/platform-page-feature";

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAuthorisedPlatformPageSession("commerce.read");
  if (!session) notFound();

  const canManage = sessionHasFeature(session, "commerce.manage");

  const invoice = await getInvoice(session.organisationId, id);
  if (!invoice) notFound();

  const pdfUrl = `/api/v1/commerce/invoices/${encodeURIComponent(invoice.id)}/pdf`;

  return (
    <>
      <header className="dg-page-header print:hidden">
        <Link
          href="/apps/commerce/invoices"
          className="text-sm text-blue-400 hover:underline"
        >
          ← Invoices
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">
              {invoice.invoiceNumber ?? "Invoice"}
            </h1>
            <p className="text-sm capitalize text-slate-400">
              {invoice.status.replace(/_/g, " ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${pdfUrl}?download=1`}
              className="rounded-full border border-slate-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Download PDF
            </a>
            {canManage ? (
              <>
                <SendInvoiceButton invoiceId={invoice.id} status={invoice.status} />
                <MarkInvoicePaidButton invoiceId={invoice.id} status={invoice.status} />
                <VoidInvoiceButton invoiceId={invoice.id} status={invoice.status} />
              </>
            ) : null}
          </div>
        </div>
      </header>
      <main className="flex-1 space-y-6 p-4 sm:p-8 print:p-0">
        <iframe
          src={pdfUrl}
          title="Invoice PDF preview"
          className="h-[75vh] min-h-[32rem] w-full rounded-lg border border-slate-700 bg-white"
        />
      </main>
    </>
  );
}
