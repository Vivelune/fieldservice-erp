
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { transitionJob } from "@/server/jobs/job-transitions";

describe("transitionJob", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00.000Z"));
  });

  it("allows SCHEDULED to IN_PROGRESS", () => {
    const result = transitionJob(
      { status: "SCHEDULED" },
      "IN_PROGRESS",
    );

    expect(result.status).toBe("IN_PROGRESS");
    expect(result.startedAt).toEqual(
      new Date("2026-11-30T12:00:00.000Z"),
    );
  });

  it("allows SCHEDULED to CANCELLED", () => {
    const result = transitionJob(
      { status: "SCHEDULED" },
      "CANCELLED",
    );

    expect(result.status).toBe("CANCELLED");
    expect(result.cancelledAt).toEqual(
      new Date("2026-11-30T12:00:00.000Z"),
    );
  });

  it("allows IN_PROGRESS to COMPLETED", () => {
    const result = transitionJob(
      { status: "IN_PROGRESS" },
      "COMPLETED",
    );

    expect(result.status).toBe("COMPLETED");
    expect(result.completedAt).toEqual(
      new Date("2026-11-30T12:00:00.000Z"),
    );
  });

  it("allows IN_PROGRESS to CANCELLED", () => {
    const result = transitionJob(
      { status: "IN_PROGRESS" },
      "CANCELLED",
    );

    expect(result.status).toBe("CANCELLED");
    expect(result.cancelledAt).toEqual(
      new Date("2026-11-30T12:00:00.000Z"),
    );
  });

  it("rejects SCHEDULED to COMPLETED", () => {
    expect(() =>
      transitionJob(
        { status: "SCHEDULED" },
        "COMPLETED",
      ),
    ).toThrow("Invalid job transition");
  });

  it("rejects COMPLETED to IN_PROGRESS", () => {
    expect(() =>
      transitionJob(
        { status: "COMPLETED" },
        "IN_PROGRESS",
      ),
    ).toThrow("Invalid job transition");
  });

  it("rejects CANCELLED to COMPLETED", () => {
    expect(() =>
      transitionJob(
        { status: "CANCELLED" },
        "COMPLETED",
      ),
    ).toThrow("Invalid job transition");
  });

  it("rejects COMPLETED to CANCELLED", () => {
    expect(() =>
      transitionJob(
        { status: "COMPLETED" },
        "CANCELLED",
      ),
    ).toThrow("Invalid job transition");
  });
});
