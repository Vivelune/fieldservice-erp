import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import { listInvoiceableJobs } from "@/server/invoices/invoiceable-jobs-service";

import InvoiceCreationForm from "./invoice-creation-form";
export const instant = false;

type InvoiceCreationPageProps = {
  params: Promise<{
    jobId: string;
  }>;
};

export default async function InvoiceCreationPage({
  params,
}: InvoiceCreationPageProps) {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  const { jobId } = await params;

  const jobs = await listInvoiceableJobs();

  const job = jobs.find((item) => item.id === jobId);

  if (!job) {
    notFound();
  }

  const elapsedMinutes =
    job.startedAt && job.completedAt
      ? Math.ceil(
          (job.completedAt.getTime() - job.startedAt.getTime()) /
            60_000,
        )
      : 60;
  const laborMinutes =
    elapsedMinutes > 0 && elapsedMinutes <= 525600
      ? elapsedMinutes
      : 60;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <Link
        href="/invoices"
        className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        Back to invoices
      </Link>

      <header className="rounded-xl border bg-card p-5 sm:p-6">
        <p className="text-sm text-muted-foreground">
          Create a new invoice
        </p>

        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          {job.title}
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Customer: {job.customer.name}
        </p>

        {job.completionNotes && (
          <div className="mt-4 border-t pt-4">
            <h2 className="text-sm font-semibold">
              Job completion notes
            </h2>

            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
              {job.completionNotes}
            </p>
          </div>
        )}
      </header>

      <InvoiceCreationForm
        jobId={job.id}
        jobTitle={job.title}
        customerName={job.customer.name}
        completionNotes={job.completionNotes}
        laborMinutes={laborMinutes}
      />
    </main>
  );
}