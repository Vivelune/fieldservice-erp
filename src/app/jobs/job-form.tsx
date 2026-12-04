
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { jobSchema } from "@/lib/validations/job";

import { createJobAction } from "./actions";

type CustomerOption = {
  id: string;
  name: string;
};

type TechnicianOption = {
  id: string;
  name: string;
  email: string;
};

type Props = {
  customers: CustomerOption[];
  technicians: TechnicianOption[];
};

export default function JobForm({
  customers,
  technicians,
}: Props) {
  const router = useRouter();

  const [customerId, setCustomerId] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [priority, setPriority] = useState("NORMAL");

  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string[]>
  >({});

  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setFieldErrors({});

    const validation = jobSchema.safeParse({
      customerId,
      assignedToId,
      title,
      description,
      scheduledAt,
      priority,
    });

    if (!validation.success) {
      const errors: Record<string, string[]> = {};

      for (const issue of validation.error.issues) {
        const field = String(issue.path[0] ?? "form");
        errors[field] ??= [];
        errors[field].push(issue.message);
      }

      setMessage("Please correct the highlighted information.");
      setFieldErrors(errors);
      return;
    }

    startTransition(async () => {
      const result = await createJobAction({
        customerId,
        assignedToId,
        title,
        description,
        scheduledAt: scheduledAt
          ? new Date(scheduledAt).toISOString()
          : "",
        priority,
      });

      if (!result.success) {
        setMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setMessage(result.message);
      setCustomerId("");
      setAssignedToId("");
      setTitle("");
      setDescription("");
      setScheduledAt("");
      setPriority("NORMAL");

      router.refresh();
    });
  }

  function errorFor(field: string) {
    return fieldErrors[field]?.[0];
  }

  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="mb-6">
        <h2 className="text-lg font-semibold">Create new job</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter the service details and assign the work.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="customerId" className="text-sm font-medium">
              Customer *
            </label>

            <select
              id="customerId"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
              required
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Select a customer</option>

              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>

            {errorFor("customerId") && (
              <p className="text-xs text-red-600">
                {errorFor("customerId")}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="assignedToId" className="text-sm font-medium">
              Assign technician
            </label>

            <select
              id="assignedToId"
              value={assignedToId}
              onChange={(event) => setAssignedToId(event.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Unassigned</option>

              {technicians.map((technician) => (
                <option key={technician.id} value={technician.id}>
                  {technician.name} ({technician.email})
                </option>
              ))}
            </select>

            {errorFor("assignedToId") && (
              <p className="text-xs text-red-600">
                {errorFor("assignedToId")}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="title" className="text-sm font-medium">
            Job title *
          </label>

          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Example: Air conditioner installation"
            maxLength={200}
            required
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
          />

          {errorFor("title") && (
            <p className="text-xs text-red-600">{errorFor("title")}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="description" className="text-sm font-medium">
            Job description *
          </label>

          <textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe the work that needs to be completed..."
            maxLength={10000}
            required
            rows={5}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
          />

          {errorFor("description") && (
            <p className="text-xs text-red-600">
              {errorFor("description")}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="scheduledAt" className="text-sm font-medium">
              Scheduled date and time
            </label>

            <input
              id="scheduledAt"
              type="datetime-local"
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />

            {errorFor("scheduledAt") && (
              <p className="text-xs text-red-600">
                {errorFor("scheduledAt")}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="priority" className="text-sm font-medium">
              Job priority *
            </label>

            <select
              id="priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              required
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>
        </div>

        {message && (
          <p
            role="status"
            className={`rounded-lg p-3 text-sm ${
              message.includes("successfully")
                ? "bg-green-50 text-green-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending || customers.length === 0}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {isPending ? "Creating job..." : "Create job"}
        </button>

        {customers.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Register a customer before creating a job.
          </p>
        )}
      </form>
    </section>
  );
}
