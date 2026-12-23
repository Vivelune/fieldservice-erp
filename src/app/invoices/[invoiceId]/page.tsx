import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import { formatCents } from "@/server/money";
import { getInvoicePaymentHistory } from "@/server/payments/payment-history-service";
import { getInvoiceAction } from "../actions";
import IssueInvoiceButton from "./issue-invoice-button";
import RecordPaymentForm from "./record-payment-form";
import PawaPayCheckoutButton from "./pawapay-checkout-button";

export const instant = false;

type Props = {
  params: Promise<{ invoiceId: string }>;
};

function formatDate(value: string | Date | null) {
  if (!value) {
    return "Not issued";
  }

  const date = value instanceof Date ? value : new Date(value);

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default async function InvoiceDetailPage({ params }: Props) {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  const { invoiceId } = await params;
  const invoice = await getInvoiceAction(invoiceId);

  if (!invoice) {
    notFound();
  }

  const paymentHistory = await getInvoicePaymentHistory(invoiceId);
  const canRecordPayment =
    invoice.status !== "DRAFT" &&
    invoice.status !== "VOID" &&
    invoice.status !== "PAID";

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <Link
        href="/invoices"
        className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        Back to invoices
      </Link>

      <header className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Invoice</p>
            <h1 className="mt-1 text-2xl font-bold">
              {invoice.invoiceNumber}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {invoice.customer.name}
            </p>
          </div>
          <span className="rounded-full bg-secondary px-3 py-1.5 text-sm font-medium">
            {invoice.status}
          </span>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Invoice totals</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatCents(BigInt(invoice.subtotalCents), invoice.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  Tax ({invoice.taxRateBps / 100}%)
                </dt>
                <dd>{formatCents(BigInt(invoice.taxCents), invoice.currency)}</dd>
              </div>
              <div className="flex justify-between border-t pt-3 text-lg font-bold">
                <dt>Total</dt>
                <dd>{formatCents(BigInt(invoice.totalCents), invoice.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Amount paid</dt>
                <dd>
                  {formatCents(
                    paymentHistory.summary.successfulPaymentsCents,
                    invoice.currency,
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Outstanding balance</dt>
                <dd>
                  {formatCents(
                    paymentHistory.summary.outstandingBalanceCents,
                    invoice.currency,
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Line items</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th className="py-2">Description</th>
                    <th className="py-2">Quantity</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoice.lineItems.map((line) => {
                    const amount =
                      line.laborMinutes !== null &&
                      line.hourlyRateCents !== null
                        ? (
                            BigInt(line.laborMinutes) *
                            BigInt(line.hourlyRateCents) +
                            30n
                          ) / 60n
                        : BigInt(line.quantity) *
                          BigInt(line.unitPriceCents ?? "0");

                    return (
                      <tr key={line.id}>
                        <td className="py-3">{line.description}</td>
                        <td className="py-3">
                          {line.laborMinutes !== null
                            ? `${line.laborMinutes} minutes`
                            : line.quantity}
                        </td>
                        <td className="py-3 text-right">
                          {formatCents(amount, invoice.currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Payment history</h2>
            {paymentHistory.payments.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                No payments have been recorded.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2">Date</th>
                      <th className="py-2">Amount</th>
                      <th className="py-2">Provider</th>
                      <th className="py-2">Reference</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {paymentHistory.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="py-3">
                          {formatDate(payment.paidAt)}
                        </td>
                        <td className="py-3">
                          {formatCents(payment.amountCents, payment.currency)}
                        </td>
                        <td className="py-3">{payment.provider}</td>
                        <td className="py-3">
                          {payment.providerReference ?? "—"}
                        </td>
                        <td className="py-3">{payment.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Invoice details</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Issue date</dt>
                <dd>{formatDate(invoice.issuedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Customer</dt>
                <dd>{invoice.customer.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Job</dt>
                <dd>{invoice.job.title}</dd>
              </div>
            </dl>
          </section>

          {invoice.status === "DRAFT" && (
            <section className="rounded-xl border bg-card p-5">
              <IssueInvoiceButton invoiceId={invoice.id} />
            </section>
          )}

          {canRecordPayment && (
            <>
              <section className="rounded-xl border bg-card p-5">
                <RecordPaymentForm
                  invoiceId={invoice.id}
                  currency={invoice.currency}
                />
              </section>
              <section className="rounded-xl border bg-card p-5">
                <PawaPayCheckoutButton
                  invoiceId={invoice.id}
                  currency={invoice.currency}
                />
              </section>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
