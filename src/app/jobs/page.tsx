
import Link from "next/link";
import { redirect } from "next/navigation";
export const instant = false;

import { getSessionContext } from "@/lib/auth/session-context";
import { listJobs } from "@/server/jobs/job-list-service";
import { listJobFormOptions } from "@/server/jobs/job-service";

import JobForm from "./job-form";
import JobStatusControl from "./job-status-control";

type JobsPageProps = {
  searchParams: Promise<{
    status?: string;
    technicianId?: string;
  }>;
};

const statuses = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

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

export default async function JobsPage({
  searchParams,
}: JobsPageProps) {
  const context = await getSessionContext();

  if (!context) {
    redirect("/sign-in");
  }

  const params = await searchParams;

  const filters = {
    status: params.status || undefined,
    technicianId:
      context.role === "OWNER"
        ? params.technicianId || undefined
        : undefined,
  };

  const [jobs, options] = await Promise.all([
    listJobs(filters),
    context.role === "OWNER"
      ? listJobFormOptions()
      : Promise.resolve(null),
  ]);

  return (
    <main className="space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Jobs
        </h1>

        <p className="mt-1 text-sm text-muted-foreground">
          View and manage your company&apos;s service jobs.
        </p>
      </div>

      {context.role === "OWNER" && options && (
        <section className="rounded-xl border p-5">
          <h2 className="mb-4 text-lg font-semibold">
            Create a new job
          </h2>

          <JobForm
            customers={options.customers}
            technicians={options.technicians}
          />
        </section>
      )}

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">
            Jobs directory
          </h2>

          <p className="text-sm text-muted-foreground">
            {context.role === "TECHNICIAN"
              ? "Showing jobs assigned to you."
              : "Search your company's jobs by status or technician."}
          </p>
        </div>

        <form
          method="GET"
          className="flex flex-wrap items-end gap-3 rounded-xl border p-4"
        >
          <div className="min-w-48 space-y-1">
            <label
              htmlFor="status"
              className="text-sm font-medium"
            >
              Job status
            </label>

            <select
              id="status"
              name="status"
              defaultValue={params.status ?? ""}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">All statuses</option>

              {statuses.map((status) => (
                <option
                  key={status.value}
                  value={status.value}
                >
                  {status.label}
                </option>
              ))}
            </select>
          </div>

          {context.role === "OWNER" && options && (
            <div className="min-w-48 space-y-1">
              <label
                htmlFor="technicianId"
                className="text-sm font-medium"
              >
                Technician
              </label>

              <select
                id="technicianId"
                name="technicianId"
                defaultValue={params.technicianId ?? ""}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">All technicians</option>

                {options.technicians.map((technician) => (
                  <option
                    key={technician.id}
                    value={technician.id}
                  >
                    {technician.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="submit"
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Apply filters
          </button>

          <Link
            href="/jobs"
            className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium"
          >
            Clear filters
          </Link>
        </form>

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  Job
                </th>

                <th className="px-4 py-3 font-semibold">
                  Customer
                </th>

                <th className="px-4 py-3 font-semibold">
                  Technician
                </th>

                <th className="px-4 py-3 font-semibold">
                  Priority
                </th>

                <th className="px-4 py-3 font-semibold">
                  Status
                </th>

                <th className="px-4 py-3 font-semibold">
                  Scheduled
                </th>

                <th className="px-4 py-3 font-semibold">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y">
              {jobs.map((job) => (
                <tr
                  key={job.id}
                  className="hover:bg-muted/30"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/jobs/${job.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {job.title}
                    </Link>

                    <div className="mt-1 max-w-xs truncate text-xs text-muted-foreground">
                      {job.description}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    {job.customer.name}
                  </td>

                  <td className="px-4 py-3">
                    {job.assignedTo?.user.name ||
                      job.assignedTo?.user.email ||
                      "Unassigned"}
                  </td>

                  <td className="px-4 py-3">
                    {formatLabel(job.priority)}
                  </td>

                  <td className="px-4 py-3">
                    {formatLabel(job.status)}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3">
                    {formatDate(job.scheduledAt)}
                  </td>

                  <td className="px-4 py-3">
                    <JobStatusControl
                      jobId={job.id}
                      status={job.status}
                    />
                  </td>
                </tr>
              ))}

              {jobs.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    No jobs found for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="text-sm text-muted-foreground">
          {jobs.length}{" "}
          {jobs.length === 1 ? "job" : "jobs"} found
        </p>
      </section>
    </main>
  );
}
