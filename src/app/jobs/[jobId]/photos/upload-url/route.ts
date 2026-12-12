
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import {
  createJobPhotoUploadUrl,
  releaseJobPhotoUploadReservation,
} from "@/server/jobs/job-photo-service";

type RouteContext = {
  params: Promise<{
    jobId: string;
  }>;
};

export async function POST(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const { jobId } = await params;
    const body: unknown = await request.json();

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 },
      );
    }

    const input = body as Record<string, unknown>;

    const result = await createJobPhotoUploadUrl({
      ...input,
      jobId,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Invalid upload details.",
          details: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Invalid JSON request." },
        { status: 400 },
      );
    }

    console.error("Job photo upload URL error:", error);

    return NextResponse.json(
      { error: "Unable to create photo upload URL." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const { jobId } = await params;
    const reservationId = new URL(request.url).searchParams.get(
      "reservationId",
    );

    await releaseJobPhotoUploadReservation({
      jobId,
      reservationId,
    });

    return NextResponse.json({ released: true });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid upload reservation." },
        { status: 400 },
      );
    }

    console.error("Job photo reservation release error:", error);

    return NextResponse.json(
      { error: "Unable to release the photo upload reservation." },
      { status: 500 },
    );
  }
}
