import { NextResponse } from "next/server";
import {
  getViewerSession,
  toPublicSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";

/**
 * POST /api/session/contact
 * Store post-unlock email / Telegram opt-in (no PII beyond handle/email).
 * Body: { sessionId, email?, telegramHandle? }
 */
export async function POST(request: Request) {
  let body: {
    sessionId?: string;
    email?: string;
    contactEmail?: string;
    telegramHandle?: string;
    telegram?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }

  const existing = getViewerSession(sessionId);
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  const email = (body.contactEmail ?? body.email)?.trim().toLowerCase() || null;
  const telegram =
    (body.telegramHandle ?? body.telegram)?.trim().replace(/^@/, "") || null;

  if (!email && !telegram) {
    return NextResponse.json(
      { ok: false, error: "email_or_telegram_required" },
      { status: 400 },
    );
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { ok: false, error: "invalid_email" },
      { status: 400 },
    );
  }

  const session = updateViewerSession(sessionId, {
    contactEmail: email ?? existing.contactEmail,
    telegramHandle: telegram ?? existing.telegramHandle,
  });

  return NextResponse.json({
    ok: true,
    session: session ? toPublicSession(session) : null,
  });
}
