"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function InvoiceStatusRefresh({
  pending,
}: {
  pending: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!pending) {
      return;
    }

    const interval = window.setInterval(() => {
      router.refresh();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [pending, router]);

  return null;
}
