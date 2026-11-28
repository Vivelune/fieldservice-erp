"use server";

import { createHash, randomBytes } from "node:crypto";

import { withAuthenticatedTenant } from "@/lib/auth/with-authenticated-tenant";
import { requirePermission } from "@/lib/auth/permissions";

export type InvitationState = {
  error: string;
  invitationUrl: string;
};

export async function createInvitationAction(
  _previousState: InvitationState,
  formData: FormData,
): Promise<InvitationState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 255
  ) {
    return {
      error: "Please enter a valid email address.",
      invitationUrl: "",
    };
  }

  try {
    const result = await withAuthenticatedTenant(
      async (tx, context) => {
        requirePermission(
          context.role,
          "INVITE_USER",
          "Only company owners can invite technicians.",
        );

        const existingMembership = await tx.membership.findFirst({
          where: {
            tenantId: context.tenantId,
            user: { email },
          },
        });

        if (existingMembership) {
          throw new Error("This person already belongs to your company.");
        }

        const inviter = await tx.membership.findFirst({
          where: {
            tenantId: context.tenantId,
            userId: context.userId,
          },
          select: { id: true },
        });

        if (!inviter) {
          throw new Error("Your company membership could not be verified.");
        }

        const rawToken = randomBytes(32).toString("hex");

        const tokenHash = createHash("sha256")
          .update(rawToken)
          .digest("hex");

        const expiresAt = new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000,
        );

        await tx.invitation.upsert({
          where: {
            tenantId_email: {
              tenantId: context.tenantId,
              email,
            },
          },
          create: {
            tenantId: context.tenantId,
            invitedByMembershipId: inviter.id,
            email,
            role: "TECHNICIAN",
            status: "PENDING",
            tokenHash,
            expiresAt,
          },
          update: {
            invitedByMembershipId: inviter.id,
            role: "TECHNICIAN",
            status: "PENDING",
            tokenHash,
            expiresAt,
            acceptedAt: null,
          },
        });

        const baseUrl = process.env.BETTER_AUTH_URL;

        if (!baseUrl) {
          throw new Error("Application URL is not configured.");
        }

        return {
          invitationUrl:
            `${baseUrl.replace(/\/$/, "")}/invite/${context.tenantId}/${rawToken}`,
        };
      },
    );

    return {
      error: "",
      invitationUrl: result.invitationUrl,
    };
  } catch (error) {
    console.error("Technician invitation failed:", error);

    const message = error instanceof Error ? error.message : "";

    const knownErrors = [
      "Only company owners can invite technicians.",
      "This person already belongs to your company.",
      "Your company membership could not be verified.",
      "Application URL is not configured.",
    ];

    return {
      error: knownErrors.includes(message)
        ? message
        : "Unable to create the invitation. Please try again.",
      invitationUrl: "",
    };
  }
}