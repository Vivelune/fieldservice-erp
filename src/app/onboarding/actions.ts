"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";

export type OnboardingState = {
  error: string;
};

function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);

  return `${base || "company"}-${randomUUID().slice(0, 8)}`;
}

export async function createCompanyAction(
  _previousState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    return {
      error: "Your session has expired. Please sign in again.",
    };
  }

  const name = String(formData.get("companyName") ?? "").trim();

  if (name.length < 2 || name.length > 100) {
    return {
      error: "Company name must be between 2 and 100 characters.",
    };
  }

  const tenantId = randomUUID();
  const membershipId = randomUUID();

  try {
    await prisma.$transaction(async (tx) => {
      // Create the company.
      await tx.tenant.create({
        data: {
          id: tenantId,
          name,
          slug: createSlug(name),
        },
      });

      // Establish RLS context before inserting the membership.
      await tx.$queryRaw`
        SELECT set_config(
          'app.current_tenant_id',
          ${tenantId},
          true
        )
      `;

      // Make the authenticated user the company owner.
      await tx.membership.create({
        data: {
          id: membershipId,
          tenantId,
          userId: session.user.id,
          role: "OWNER",
        },
      });

      const ownerMembership = await tx.membership.findUnique({
        where: {
          tenantId_userId: {
            tenantId,
            userId: session.user.id,
          },
        },
        select: {
          role: true,
        },
      });

      if (ownerMembership?.role !== "OWNER") {
        throw new Error("OWNER_MEMBERSHIP_VERIFICATION_FAILED");
      }
    });

    // Remember the active company.
    const cookieStore = await cookies();

    cookieStore.set("active_tenant_id", tenantId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  } catch (error) {
    console.error("Company onboarding failed:", error);

    return {
      error: "We couldn't create your company. Please try again.",
    };
  }

  redirect("/onboarding?created=1");
}