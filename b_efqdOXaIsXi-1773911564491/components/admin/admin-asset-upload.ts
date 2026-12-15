"use client";

interface PrepareUploadPayload {
  action: "prepare";
  filename: string;
  contentType: string;
}

interface CompleteUploadPayload {
  action: "complete";
  originalName: string;
  filename: string;
  mimeType: string;
  url: string;
}

interface PrepareResponse {
  strategy?: "signed" | "r2" | "direct";
  signedUrl?: string;
  uploadHeaders?: Record<string, string>;
  filename?: string;
  url?: string;
  mimeType?: string;
  error?: string;
}

interface CompleteResponse {
  id?: number | null;
  url?: string;
  warning?: string | null;
  error?: string;
}

interface DirectResponse {
  id?: number | null;
  url?: string;
  warning?: string | null;
  error?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function finalizeAdminUpload(payload: CompleteUploadPayload) {
  const response = await fetch("/api/admin/upload", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await readJson<CompleteResponse>(response);

  if (!response.ok) {
    throw new Error(data.error || "La finalisation du media a echoue.");
  }

  return data;
}

async function uploadDirectly(file: File) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/admin/upload", {
    method: "POST",
    body: formData,
  });

  const data = await readJson<DirectResponse>(response);

  if (!response.ok) {
    throw new Error(data.error || `Upload failed with status ${response.status}`);
  }

  if (!data.url) {
    throw new Error("La reponse d'upload ne contient pas d'URL.");
  }

  return {
    url: data.url,
    warning: data.warning ?? null,
  };
}

// HEIC/HEIF (iPhone photo format) only displays in Safari: on Chrome, Firefox and
// Android the photo would appear broken on the website.
function assertWebFriendlyFormat(file: File) {
  if (/^image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    throw new Error(
      `« ${file.name} » est au format HEIC (iPhone), illisible sur la plupart des navigateurs. Exportez la photo en JPEG (ou réglez l'appareil photo de l'iPhone sur « Le plus compatible »), puis réessayez.`
    );
  }
}

export async function uploadAdminAsset(file: File) {
  assertWebFriendlyFormat(file);

  const prepareResponse = await fetch("/api/admin/upload", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      action: "prepare",
      filename: file.name,
      contentType: file.type,
    } satisfies PrepareUploadPayload),
  });

  const prepareData = await readJson<PrepareResponse>(prepareResponse);

  if (!prepareResponse.ok) {
    throw new Error(prepareData.error || "La preparation du televersement a echoue.");
  }

  if (prepareData.strategy !== "signed" && prepareData.strategy !== "r2") {
    return uploadDirectly(file);
  }

  if (!prepareData.signedUrl || !prepareData.url || !prepareData.filename) {
    throw new Error("Les informations de televersement signe sont incompletes.");
  }

  let storageResponse: Response;
  if (prepareData.strategy === "r2") {
    // Cloudflare R2: the raw file, with exactly the headers the link was signed for.
    storageResponse = await fetch(prepareData.signedUrl, {
      method: "PUT",
      headers: prepareData.uploadHeaders ?? {},
      body: file,
    });
  } else {
    const uploadBody = new FormData();
    uploadBody.append("cacheControl", "3600");
    uploadBody.append("", file);

    storageResponse = await fetch(prepareData.signedUrl, {
      method: "PUT",
      headers: {
        "x-upsert": "false",
      },
      body: uploadBody,
    });
  }

  if (!storageResponse.ok) {
    const details = await storageResponse.text();
    throw new Error(details || "Le televersement vers le stockage a echoue.");
  }

  const completeData = await finalizeAdminUpload({
    action: "complete",
    originalName: file.name,
    filename: prepareData.filename,
    mimeType: prepareData.mimeType || file.type || "application/octet-stream",
    url: prepareData.url,
  });

  return {
    url: prepareData.url,
    warning: completeData.warning ?? null,
  };
}
