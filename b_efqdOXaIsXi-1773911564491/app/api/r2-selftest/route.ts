import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getMediaPublicOrigin, headR2Object, isR2Configured, putR2Object } from "@/lib/r2";
import { createSignedCmsAssetUpload } from "@/lib/storage";

// TEMPORARY: lets the person setting up R2 check the live configuration without an admin
// login. It runs the same signed-upload path the admin uses, and writes nothing to the
// database. Only a request carrying the right token gets an answer (everyone else gets a
// 404), and the route switches itself off after EXPIRES_AT. Remove it with the next deploy.

const TOKEN_SHA256 = "507ff2da3938efff138cd7bfa2e2dea8604e3052b6c1d4c6ea606234eb32c220";
const EXPIRES_AT = Date.parse("2026-12-22T00:00:00Z");
const SERVER_CHECK_KEY = "selftest/server-check.txt";

export const dynamic = "force-dynamic";

function notFound() {
  return new NextResponse("Not Found", { status: 404 });
}

function isAuthorized(request: Request) {
  if (Date.now() > EXPIRES_AT) return false;
  const token = request.headers.get("x-selftest-token") ?? "";
  if (!token) return false;
  const given = createHash("sha256").update(token).digest();
  return timingSafeEqual(given, Buffer.from(TOKEN_SHA256, "hex"));
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Which settings are present (names only, never values), and whether the keys work. */
export async function GET(request: Request) {
  if (!isAuthorized(request)) return notFound();

  const settings = Object.fromEntries(
    ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "MEDIA_PUBLIC_URL"].map(
      (name) => [name, Boolean((process.env[name] ?? "").trim())]
    )
  );
  const accountId = (process.env.R2_ACCOUNT_ID ?? "").trim();

  let keysWork: boolean | string = false;
  if (isR2Configured()) {
    try {
      // A HEAD on a key that may not exist: 404 means the keys are accepted.
      await headR2Object("selftest/does-not-exist");
      keysWork = true;
    } catch (error) {
      keysWork = errorMessage(error);
    }
  }

  return NextResponse.json({
    settings,
    accountIdLooksRight: /^[0-9a-f]{32}$/.test(accountId),
    bucket: (process.env.R2_BUCKET ?? "").trim(),
    mediaOrigin: getMediaPublicOrigin(),
    r2Configured: isR2Configured(),
    keysWork,
  });
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) return notFound();

  try {
    const payload = (await request.json()) as {
      action?: string;
      filename?: string;
      contentType?: string;
    };

    // Server-side write (the path the media transfer uses): one tiny file, always the same
    // name, so repeating the check never adds files.
    if (payload.action === "server-write") {
      const body = new TextEncoder().encode(`r2 self-test ${new Date().toISOString()}\n`);
      await putR2Object(SERVER_CHECK_KEY, body.buffer as ArrayBuffer, "text/plain");
      const size = await headR2Object(SERVER_CHECK_KEY);
      return NextResponse.json({ key: SERVER_CHECK_KEY, written: body.byteLength, size });
    }

    // Browser-style upload: the same signed link the admin's upload button gets.
    if (payload.action === "prepare") {
      const filename = (payload.filename ?? "").trim();
      const contentType = (payload.contentType ?? "").trim();
      if (!/^(image|video)\//.test(contentType) || !filename) {
        return NextResponse.json({ error: "image or video only" }, { status: 400 });
      }
      const prepared = await createSignedCmsAssetUpload({ originalName: filename, contentType });
      return NextResponse.json(prepared);
    }

    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
