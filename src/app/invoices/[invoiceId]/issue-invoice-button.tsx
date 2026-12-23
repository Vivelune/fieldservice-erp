"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { issueInvoiceAction } from "../actions";

export default function IssueInvoiceButton({
  invoiceId,
}: {
  invoiceId: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function issue() {
    setMessage("");

    startTransition(async () => {
      try {
        await issueInvoiceAction(invoiceId);
        setMessage("Invoice issued successfully.");
        router.refresh();
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to issue invoice.",
        );
      }
    });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={issue}
        disabled={isPending}
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {isPending ? "Issuing..." : "Issue invoice"}
      </button>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
