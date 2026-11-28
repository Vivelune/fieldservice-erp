"use server";

import { createHash } from "node:crypto";
import { headers, cookies } from "next/headers";

import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";

export type AcceptInvitationState = {
  error: string;
  success: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function acceptInvitationAction(
  _previousState: AcceptInvitationState,
  formData: FormData,
): Promise<AcceptInvitationState> {
  const tenantId = String(formData.get("tenantId") ?? "");
  const token = String(formData.get("token") ?? "");

  if (!UUID_REGEX.test(tenantId)) {
    return {
      error: "This invitation link is invalid.",
      success: "",
    };
  }

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return {
      error: "This invitation link is invalid.",
      success: "",
    };
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id || !session.user.email) {
    return {
      error:
        "Please sign in or create an account before accepting this invitation.",
      success: "",
    };
  }

  const userId = session.user.id;
  const userEmail = session.user.email.trim().toLowerCase();

  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  try {
    await prisma.$transaction(async (tx) => {
      // Establish tenant context for PostgreSQL RLS.
      await tx.$queryRaw`
        SELECT set_config(
          'app.current_tenant_id',
          ${tenantId},
          true
        )
      `;

      // Find the invitation inside the selected tenant.
      const invitation = await tx.invitation.findFirst({
        where: {
          tenantId,
          tokenHash,
          status: "PENDING",
        },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
        },
      });

      if (!invitation) {
        throw new Error("INVALID_INVITATION");
      }

      if (invitation.expiresAt <= new Date()) {
        throw new Error("INVITATION_EXPIRED");
      }

      if (
        invitation.email.trim().toLowerCase() !== userEmail
      ) {
        throw new Error("EMAIL_MISMATCH");
      }

      const existingMembership = await tx.membership.findFirst({
        where: {
          tenantId,
          userId,
        },
      });

      if (existingMembership) {
        throw new Error("ALREADY_MEMBER");
      }

      // Atomically mark the invitation as accepted.
      const updated = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          tenantId,
          tokenHash,
          status: "PENDING",
          expiresAt: {
            gt: new Date(),
          },
        },
        data: {
          status: "ACCEPTED",
          acceptedAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new Error("INVITATION_ALREADY_USED");
      }

      // Create the technician's company membership.
      await tx.membership.create({
        data: {
          tenantId,
          userId,
          role: invitation.role,
        },
      });
    });

    // Set the newly joined company as active.
    const cookieStore = await cookies();

    cookieStore.set("active_tenant_id", tenantId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return {
      error: "",
      success:
        "You have successfully joined the company as a technician.",
    };
  } catch (error) {
    console.error("Invitation acceptance failed:", error);

    const code = error instanceof Error ? error.message : "";

    const messages: Record<string, string> = {
      INVALID_INVITATION:
        "This invitation is invalid or has already been used.",

      INVITATION_EXPIRED:
        "This invitation has expired. Ask the company owner to send a new one.",

      EMAIL_MISMATCH:
        "You are signed in with a different email address. Sign in using the email address that received the invitation.",

      ALREADY_MEMBER:
        "You already belong to this company.",

      INVITATION_ALREADY_USED:
        "This invitation has already been accepted or has expired.",
    };

    return {
      error:
        messages[code] ??
        "We could not accept this invitation. Please try again.",
      success: "",
    };
  }
}