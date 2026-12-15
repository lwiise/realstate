import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { CMS_CACHE_TAG } from "@/lib/cms";
import {
  copyNextMediaBatch,
  getMediaMigrationStatus,
  listMediaMigrationFiles,
  listMediaSwapBackup,
  previewMediaSwap,
  swapMediaLinks,
  undoLastMediaSwap,
} from "@/lib/media-migration";
import { getMediaPublicOrigin, headR2Object, isR2Configured, putR2Object } from "@/lib/r2";
import { createSignedCmsAssetUpload } from "@/lib/storage";

// TEMPORARY: lets the person setting up R2 check the live configuration and run the media
// transfer without an admin login. It calls the same functions as the admin (signed upload,
// Médias > Transfert). Only a request carrying the right token gets an answer (everyone else
// gets a 404), and the route switches itself off after EXPIRES_AT. Remove it with the next
// deploy.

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

/** Pages read links from the CMS cache: refresh it so they show the new addresses. */
function refreshSite() {
  revalidateTag(CMS_CACHE_TAG, { expire: 0 });
  revalidatePath("/", "layout");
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
      confirm?: string;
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

    // Media transfer, run from outside the admin (same functions as Admin > Médias > Transfert).
    switch (payload.action) {
      case "migration-status":
        return NextResponse.json(await getMediaMigrationStatus());
      case "migration-files":
        return NextResponse.json(await listMediaMigrationFiles());
      case "migration-preview":
        return NextResponse.json(await previewMediaSwap());
      case "migration-backup":
        return NextResponse.json(await listMediaSwapBackup());
      case "migration-copy":
        return NextResponse.json(await copyNextMediaBatch());
      case "migration-swap": {
        if (payload.confirm !== "swap") return NextResponse.json({ error: "confirm missing" }, { status: 400 });
        const result = await swapMediaLinks();
        refreshSite();
        return NextResponse.json(result);
      }
      case "migration-undo": {
        if (payload.confirm !== "undo") return NextResponse.json({ error: "confirm missing" }, { status: 400 });
        const result = await undoLastMediaSwap();
        refreshSite();
        return NextResponse.json(result);
      }
    }

    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
