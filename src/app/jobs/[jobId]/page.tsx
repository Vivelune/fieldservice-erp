import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getSessionContext } from "@/lib/auth/session-context";
import { getJobDetail } from "@/server/jobs/job-detail-service";
import { getJobPhotoViewUrls } from "@/server/jobs/job-photo-service";

import JobCompletionWorkflow from "../job-completion-workflow";
import JobStatusControl from "../job-status-control";

export const instant = false;

type JobDetailPageProps = {
  params: Promise<{
    jobId: string;
  }>;
};

function formatDate(date: Date | null) {
  if (!date) return "Not scheduled";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatLabel(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default async function JobDetailPage({
  params,
}: JobDetailPageProps) {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  const { jobId } = await params;
  const job = await getJobDetail(jobId);

  if (!job) {
    notFound();
  }

  const photos = await getJobPhotoViewUrls(job.id);
  const customerAddress = [
    job.customer.street,
    job.customer.city,
    job.customer.state,
    job.customer.zipCode,
    job.customer.country,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
      <Link
        href="/jobs"
        className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        Back to jobs
      </Link>

      <header className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-start sm:p-6">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {job.customer.name}
          </p>
          <h1 className="mt-1 break-words text-2xl font-bold tracking-tight">
            {job.title}
          </h1>
          <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
            {job.description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-secondary px-3 py-1.5 text-sm font-medium">
            {formatLabel(job.status)}
          </span>
          <JobStatusControl jobId={job.id} status={job.status} />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
        <div className="space-y-6">
          {job.status === "IN_PROGRESS" && (
            <JobCompletionWorkflow
              jobId={job.id}
              initialPhotoCount={photos.length}
            />
          )}

          {job.status === "COMPLETED" && (
            <section className="space-y-3 rounded-xl border bg-card p-5">
              <h2 className="text-lg font-semibold">Completion details</h2>
              <p className="whitespace-pre-wrap text-sm leading-6">
                {job.completionNotes || "No completion notes were recorded."}
              </p>
              <p className="text-xs text-muted-foreground">
                Completed {formatDate(job.completedAt)}
              </p>
            </section>
          )}

          <section className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Job photos</h2>
              <p className="text-sm text-muted-foreground">
                {photos.length} {photos.length === 1 ? "photo" : "photos"}
              </p>
            </div>

            {photos.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {photos.map((photo) => (
                  <figure
                    key={photo.id}
                    className="overflow-hidden rounded-lg border"
                  >
                    <a
                      href={photo.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open full-size photo: ${photo.fileName}`}
                      className="block bg-muted"
                    >
                      <Image
                        src={photo.url}
                        alt={photo.fileName}
                        width={640}
                        height={480}
                        unoptimized
                        className="h-56 w-full object-cover"
                      />
                    </a>
                    <figcaption className="space-y-1 p-3">
                      <p className="break-all text-sm font-medium">
                        {photo.fileName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Uploaded {formatDate(photo.uploadedAt)}
                      </p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                No photos have been uploaded for this job.
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="space-y-3 rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Job information</h2>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="mt-0.5 font-medium">
                  {formatLabel(job.status)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Priority</dt>
                <dd className="mt-0.5 font-medium">
                  {formatLabel(job.priority)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Scheduled</dt>
                <dd className="mt-0.5 font-medium">
                  {formatDate(job.scheduledAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Technician</dt>
                <dd className="mt-0.5 font-medium">
                  {job.assignedTo?.user.name ||
                    job.assignedTo?.user.email ||
                    "Unassigned"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-3 rounded-xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Customer</h2>
            <p className="font-medium">{job.customer.name}</p>
            {job.customer.phone && (
              <p className="text-sm">
                <a
                  href={`tel:${job.customer.phone}`}
                  className="underline underline-offset-4"
                >
                  {job.customer.phone}
                </a>
              </p>
            )}
            <p className="text-sm leading-6 text-muted-foreground">
              {customerAddress}
            </p>
          </section>

        </aside>
      </div>
    </main>
  );
}
