"use server";

import { prisma } from "@/lib/prisma";
import { emitEvent } from "@/lib/notifications/outbox";
import { dispatchAfterResponse } from "@/lib/notifications/dispatch";
import { clientIp, consumeAll, RATE_LIMITS } from "@/lib/rate-limit";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import { contactSchema } from "@/lib/validation/interactions";

export async function submitContactMessage(input: unknown): Promise<ActionResult> {
  try {
    const { website, ...data } = contactSchema.parse(input);
    // Honeypot filled: pretend success so the bot learns nothing, store nothing.
    if (website) return ok();

    const ip = await clientIp();
    const limit = await consumeAll([
      [RATE_LIMITS.contactPerIp, ip],
      [RATE_LIMITS.contactPerIpDaily, ip],
    ]);
    if (!limit.allowed) return fail("rateLimited");

    // The message and its notification event in one transaction; the e-mail to the admins goes
    // out after the response and never fails the visitor's submission.
    const eventId = await prisma.$transaction(async (tx) => {
      const { id } = await tx.contactMessage.create({ data, select: { id: true } });
      return emitEvent(
        tx,
        "contact_message.received",
        { messageId: id },
        { targetType: "contact_message", targetId: id },
      );
    });
    dispatchAfterResponse([eventId]);
    return ok();
  } catch (error) {
    return toActionFailure(error, "submitContactMessage");
  }
}
