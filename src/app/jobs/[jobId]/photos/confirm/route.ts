
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { confirmJobPhotoUpload } from "@/server/jobs/job-photo-service";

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

    const result = await confirmJobPhotoUpload({
      ...input,
      jobId,
    });

    return NextResponse.json(
      {
        message: "Photo uploaded and verified successfully.",
        photo: result,
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Invalid photo details.",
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

    console.error("Job photo confirmation error:", error);

    return NextResponse.json(
      { error: "Unable to verify and register the uploaded photo." },
      { status: 500 },
    );
  }
}
