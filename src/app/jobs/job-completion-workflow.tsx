"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { completeJobAction } from "./actions";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_PHOTOS = 3;

type UploadReservation = {
  reservationId: string;
  signedUrl: string;
};

type UploadItem = {
  id: string;
  file: File;
  status: "queued" | "uploading" | "confirming" | "uploaded" | "error";
  progress: number;
  reservation?: UploadReservation;
  error?: string;
};

type UploadUrlResponse = {
  reservationId: string;
  signedUrl: string;
};

type Props = {
  jobId: string;
  initialPhotoCount: number;
};

async function readError(response: Response) {
  const body: unknown = await response.json().catch(() => null);

  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }

  return "The request could not be completed.";
}

function uploadSignedFile(
  signedUrl: string,
  file: File,
  onProgress: (progress: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!publishableKey) {
      reject(new Error("Supabase photo upload is not configured."));
      return;
    }

    const request = new XMLHttpRequest();
    request.open("PUT", signedUrl);
    request.setRequestHeader(
      "apikey",
      publishableKey,
    );
    request.setRequestHeader(
      "authorization",
      `Bearer ${publishableKey}`,
    );
    request.setRequestHeader("content-type", file.type);
    request.setRequestHeader("cache-control", "max-age=3600");
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onerror = () =>
      reject(
        new Error("Storage upload failed. Check your connection and retry."),
      );
    request.onabort = () =>
      reject(new Error("Storage upload was cancelled."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }

      reject(
        new Error(
          "Storage rejected the photo upload. Retry or choose another file.",
        ),
      );
    };
    request.send(file);
  });
}

export default function JobCompletionWorkflow({
  jobId,
  initialPhotoCount,
}: Props) {
  const router = useRouter();
  const [photoCount, setPhotoCount] = useState(initialPhotoCount);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [completionNotes, setCompletionNotes] = useState("");
  const [message, setMessage] = useState("");
  const [isCompleting, setIsCompleting] = useState(false);

  const pendingCount = items.filter(
    (item) => item.status !== "uploaded",
  ).length;
  const canAddCount = Math.max(0, MAX_PHOTOS - photoCount - pendingCount);
  const isUploading = items.some(
    (item) =>
      item.status === "uploading" || item.status === "confirming",
  );

  function updateItem(id: string, updates: Partial<UploadItem>) {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, ...updates } : item,
      ),
    );
  }

  async function releaseReservation(reservation: UploadReservation) {
    const response = await fetch(
      `/jobs/${jobId}/photos/upload-url?reservationId=${encodeURIComponent(reservation.reservationId)}`,
      { method: "DELETE" },
    );

    if (!response.ok) {
      throw new Error(await readError(response));
    }
  }

  async function confirmReservation(reservation: UploadReservation) {
    const response = await fetch(`/jobs/${jobId}/photos/confirm`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        reservationId: reservation.reservationId,
      }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }
  }

  async function createReservation(file: File): Promise<UploadUrlResponse> {
    const response = await fetch(`/jobs/${jobId}/photos/upload-url`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type,
        sizeBytes: file.size,
      }),
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const result: unknown = await response.json();

    if (
      typeof result !== "object" ||
      result === null ||
      !("reservationId" in result) ||
      typeof result.reservationId !== "string" ||
      !("signedUrl" in result) ||
      typeof result.signedUrl !== "string"
    ) {
      throw new Error("The server returned an invalid upload reservation.");
    }

    return {
      reservationId: result.reservationId,
      signedUrl: result.signedUrl,
    };
  }

  async function uploadItem(item: UploadItem) {
    setMessage("");
    updateItem(item.id, {
      status: "uploading",
      progress: 0,
      error: undefined,
    });

    let reservation = item.reservation;

    try {
      if (reservation) {
        try {
          await confirmReservation(reservation);
          updateItem(item.id, {
            status: "uploaded",
            progress: 100,
            error: undefined,
          });
          setPhotoCount((count) => count + 1);
          setMessage(`${item.file.name} is saved and verified.`);
          router.refresh();
          return;
        } catch {
          await releaseReservation(reservation);
          reservation = undefined;
        }
      }

      reservation = await createReservation(item.file);
      updateItem(item.id, { reservation });

      await uploadSignedFile(
        reservation.signedUrl,
        item.file,
        (progress) => updateItem(item.id, { progress }),
      );

      updateItem(item.id, { status: "confirming", progress: 100 });
      await confirmReservation(reservation);
      updateItem(item.id, {
        status: "uploaded",
        progress: 100,
        error: undefined,
      });
      setPhotoCount((count) => count + 1);
      setMessage(`${item.file.name} is saved and verified.`);
      router.refresh();
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "The photo upload failed.";
      let finalMessage = errorMessage;

      if (reservation) {
        try {
          await releaseReservation(reservation);
        } catch {
          finalMessage = `${errorMessage} Its upload reservation could not be released; retry cleanup before uploading again.`;
        }
      }

      updateItem(item.id, {
        status: "error",
        error: finalMessage,
      });
      setMessage(finalMessage);
      router.refresh();
    }
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList) return;

    const selected = Array.from(fileList);

    if (selected.length > canAddCount) {
      setMessage(`Only ${canAddCount} more photo(s) can be selected.`);
      return;
    }

    const invalidFile = selected.find(
      (file) =>
        !ALLOWED_TYPES.has(file.type) ||
        file.size <= 0 ||
        file.size > MAX_FILE_BYTES,
    );

    if (invalidFile) {
      setMessage(
        `${invalidFile.name} must be a JPEG, PNG or WebP image no larger than 5 MB.`,
      );
      return;
    }

    setItems((current) => [
      ...current,
      ...selected.map((file) => ({
        id: crypto.randomUUID(),
        file,
        status: "queued" as const,
        progress: 0,
      })),
    ]);
    setMessage("");
  }

  async function removeItem(item: UploadItem) {
    if (item.reservation) {
      try {
        await releaseReservation(item.reservation);
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "The upload reservation could not be released.",
        );
        return;
      }
    }

    setItems((current) => current.filter(({ id }) => id !== item.id));
    setMessage(`${item.file.name} was removed from the upload queue.`);
  }

  async function handleCompletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCompleting(true);
    setMessage("");

    try {
      const result = await completeJobAction({
        jobId,
        completionNotes,
      });

      setMessage(result.message);

      if (result.success) {
        router.refresh();
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to complete this job.",
      );
    } finally {
      setIsCompleting(false);
    }
  }

  return (
    <section
      id="complete-job"
      className="scroll-mt-24 space-y-6 rounded-xl border bg-card p-5"
    >
      <div>
        <h2 className="text-lg font-semibold">Complete this job</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add at least one verified photo and completion notes. Up to three
          photos are allowed per job.
        </p>
        <p className="mt-2 text-sm font-medium">
          {photoCount} of {MAX_PHOTOS} photos saved
        </p>
      </div>

      <div className="space-y-3">
        <label
          htmlFor="job-photos"
          className="block text-sm font-medium"
        >
          Add job photos
        </label>
        <input
          id="job-photos"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={canAddCount === 0 || isUploading || isCompleting}
          onChange={(event) => {
            addFiles(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
          className="block w-full cursor-pointer rounded-lg border border-input bg-background px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium disabled:cursor-not-allowed disabled:opacity-50"
        />
        <p className="text-xs text-muted-foreground">
          JPEG, PNG or WebP. Maximum file size: 5 MB.
        </p>

        {items.length > 0 && (
          <ul className="space-y-3">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-lg border p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium">
                      {item.file.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {(item.file.size / 1024 / 1024).toFixed(2)} MB
                      {" · "}
                      {item.status === "uploaded"
                        ? "Saved and verified"
                        : item.status === "confirming"
                          ? "Verifying photo"
                          : item.status === "uploading"
                            ? `${item.progress}% uploaded`
                            : item.status === "error"
                              ? item.error
                              : "Ready to upload"}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    {(item.status === "queued" ||
                      item.status === "error") && (
                      <>
                        <button
                          type="button"
                          onClick={() => void uploadItem(item)}
                          disabled={isUploading || isCompleting}
                          className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                        >
                          {item.status === "error" ? "Retry" : "Upload"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeItem(item)}
                          disabled={isUploading || isCompleting}
                          className="rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {(item.status === "uploading" ||
                  item.status === "confirming") && (
                  <progress
                    className="mt-3 h-2 w-full accent-primary"
                    max={100}
                    value={item.progress}
                    aria-label={`Upload progress for ${item.file.name}`}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={handleCompletion} className="space-y-3">
        <label
          htmlFor="completion-notes"
          className="block text-sm font-medium"
        >
          Completion notes
        </label>
        <textarea
          id="completion-notes"
          value={completionNotes}
          onChange={(event) => setCompletionNotes(event.target.value)}
          minLength={5}
          maxLength={5000}
          required
          rows={5}
          placeholder="Describe the work completed and any follow-up needed."
          disabled={isCompleting || isUploading}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
        />
        <p className="text-xs text-muted-foreground">
          Enter at least 5 characters and no more than 5,000.
        </p>

        {message && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-lg bg-muted p-3 text-sm"
          >
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={
            isCompleting ||
            isUploading ||
            photoCount < 1 ||
            completionNotes.trim().length < 5
          }
          className="w-full rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isCompleting ? "Completing job..." : "Complete job"}
        </button>
      </form>
    </section>
  );
}
