import Link from "next/link";
import { redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import { listInvoiceableJobs } from "@/server/invoices/invoiceable-jobs-service";
import { getInvoicesAction } from "./actions";
import InvoiceStatusRefresh from "./invoice-status-refresh";
import { formatCents } from "@/server/money";
export const instant = false;

export default async function InvoicesPage() {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  const [jobs, invoiceResult] = await Promise.all([
    listInvoiceableJobs(),
    getInvoicesAction({ page: 1, pageSize: 50 }),
  ]);
  const invoices = invoiceResult.invoices;
  const hasPendingPdfs = invoices.some(
    (invoice) =>
      invoice.pdfStatus === "PENDING" ||
      invoice.pdfStatus === "GENERATING",
  );

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 p-6">
      <InvoiceStatusRefresh pending={hasPendingPdfs} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Invoice Management
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Create invoices from completed jobs that have not yet been invoiced.
          </p>
        </div>

        <Link
          href="/jobs"
          className="inline-flex items-center justify-center rounded-lg border px-4 py-2 text-sm font-medium transition hover:bg-muted"
        >
          View All Jobs
        </Link>
      </div>

      <section className="rounded-xl border bg-card">
        <div className="border-b p-5">
          <h2 className="font-semibold">Jobs Ready for Invoicing</h2>

          <p className="mt-1 text-sm text-muted-foreground">
            {jobs.length} completed {jobs.length === 1 ? "job" : "jobs"} awaiting invoices.
          </p>
        </div>

        {jobs.length === 0 ? (
          <div className="p-10 text-center">
            <h3 className="font-medium">No jobs awaiting invoices</h3>

            <p className="mt-2 text-sm text-muted-foreground">
              Completed jobs without invoices will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-medium">Job</th>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Technician</th>
                  <th className="px-5 py-3 font-medium">Completed</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-muted/30">
                    <td className="px-5 py-4">
                      <div className="font-medium">{job.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {job.id}
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      {job.customer.name}
                    </td>

                    <td className="px-5 py-4">
                      Not assigned
                    </td>

                    <td className="px-5 py-4">
                      {job.completedAt
                        ? new Date(job.completedAt).toLocaleDateString()
                        : "Not available"}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/invoices/new/${job.id}`}
                        className="inline-flex items-center rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-90"
                      >
                        Create Invoice
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b p-5">
          <h2 className="font-semibold">Recent invoices</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            PDF generation runs in the background. This list refreshes while
            a PDF is being generated.
          </p>
        </div>

        {invoices.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            Invoices you create will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-medium">Invoice</th>
                  <th className="px-5 py-3 font-medium">Customer</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                  <th className="px-5 py-3 text-right font-medium">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoices.map((invoice) => {
                  const pdfStatus = invoice.pdfStatus ?? "NOT_REQUESTED";

                  return (
                    <tr key={invoice.id}>
                      <td className="px-5 py-4">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {invoice.invoiceNumber}
                        </Link>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {invoice.job.title}
                        </div>
                      </td>
                      <td className="px-5 py-4">{invoice.customer.name}</td>
                      <td className="px-5 py-4">{invoice.status}</td>
                      <td className="px-5 py-4 text-right">
                        {formatCents(
                          BigInt(invoice.totalCents),
                          invoice.currency,
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {pdfStatus === "GENERATED" ? (
                          <Link
                            href={`/api/invoices/${invoice.id}/download`}
                            className="font-medium text-primary underline-offset-4 hover:underline"
                          >
                            Download PDF
                          </Link>
                        ) : pdfStatus === "PENDING" ||
                          pdfStatus === "GENERATING" ? (
                          <span className="text-muted-foreground">
                            Generating…
                          </span>
                        ) : pdfStatus === "FAILED" ? (
                          <span className="text-destructive">
                            Generation failed
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            Not generated
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}