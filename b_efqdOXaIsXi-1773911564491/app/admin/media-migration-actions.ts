"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getCurrentAdminUser } from "@/lib/auth";
import { CMS_CACHE_TAG } from "@/lib/cms";
import {
  copyNextMediaBatch,
  getMediaMigrationStatus,
  swapMediaLinks,
  undoLastMediaSwap,
  type CopyBatchResult,
  type MediaMigrationStatus,
} from "@/lib/media-migration";

type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function asAdmin<T>(run: () => Promise<T>): Promise<ActionResult<T>> {
  if (!(await getCurrentAdminUser())) {
    return { ok: false, message: "Session expirée. Reconnectez-vous puis rouvrez cette page." };
  }
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    console.error("[media-migration]", error);
    return { ok: false, message: error instanceof Error ? error.message : "L'opération a échoué." };
  }
}

/** Pages read links from the CMS cache: refresh it so they show the new addresses. */
function refreshSite() {
  updateTag(CMS_CACHE_TAG);
  revalidatePath("/", "layout");
}

export async function mediaMigrationStatusAction(): Promise<ActionResult<MediaMigrationStatus>> {
  return asAdmin(getMediaMigrationStatus);
}

export async function mediaMigrationCopyAction(): Promise<ActionResult<CopyBatchResult>> {
  return asAdmin(copyNextMediaBatch);
}

export async function mediaMigrationSwapAction(): Promise<ActionResult<{ items: number }>> {
  return asAdmin(async () => {
    const result = await swapMediaLinks();
    refreshSite();
    return { items: result.items };
  });
}

export async function mediaMigrationUndoAction(): Promise<ActionResult<{ restored: number; skipped: number }>> {
  return asAdmin(async () => {
    const result = await undoLastMediaSwap();
    refreshSite();
    return result;
  });
}
