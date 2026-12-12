
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { getJobPhotoViewUrls } from "@/server/jobs/job-photo-service";

type RouteContext = {
  params: Promise<{
    jobId: string;
  }>;
};

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { jobId } = await params;

    const photos = await getJobPhotoViewUrls(jobId);

    return NextResponse.json(
      {
        photos,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid job ID." },
        { status: 400 },
      );
    }

    console.error("Job photo retrieval error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve job photos." },
      { status: 500 },
    );
  }
}
