import { randomBytes } from "node:crypto";
import { googleAccessToken } from "./googleAuth";
import type { DriveFile, DriveStorage } from "./googleDriveSync";
import { DEVICE_FILE_PREFIX } from "./playSyncFile";

// The few Drive API v3 calls the play count sync needs, on the app data
// folder only (the scope gives access to nothing else). Plain fetch: no SDK.

const FILES_ENDPOINT = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_ENDPOINT = "https://www.googleapis.com/upload/drive/v3/files";
const FILE_FIELDS = "id,name,md5Checksum";
const HTTP_TIMEOUT_MS = 30_000;
const DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

function requireDriveFileId(fileId: string): string {
  if (!DRIVE_FILE_ID_PATTERN.test(fileId)) throw new Error("Google Drive returned an unexpected file id.");
  return fileId;
}

function driveFileFrom(value: unknown): DriveFile {
  const file = value as { id?: unknown; name?: unknown; md5Checksum?: unknown };
  if (typeof file.id !== "string" || typeof file.name !== "string") {
    throw new Error("Google Drive returned an unexpected file.");
  }
  return {
    id: requireDriveFileId(file.id),
    name: file.name,
    md5Checksum: typeof file.md5Checksum === "string" ? file.md5Checksum : null,
  };
}

// One authorized request; a 401 gets one more try with a fresh token.
async function driveRequest(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const accessToken = await googleAccessToken(attempt > 0);
    const response = await fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    if (response.status === 401 && attempt === 0) continue;
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Google Drive answered HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }
    return response;
  }
}

export class HttpDriveStorage implements DriveStorage {
  async listFiles(): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | null = null;
    do {
      const url = new URL(FILES_ENDPOINT);
      url.searchParams.set("spaces", "appDataFolder");
      url.searchParams.set("q", `name contains '${DEVICE_FILE_PREFIX}' and trashed = false`);
      url.searchParams.set("fields", `nextPageToken,files(${FILE_FIELDS})`);
      url.searchParams.set("pageSize", "100");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const page = (await (await driveRequest(url.toString())).json()) as { files?: unknown[]; nextPageToken?: unknown };
      files.push(...(page.files ?? []).map(driveFileFrom));
      pageToken = typeof page.nextPageToken === "string" ? page.nextPageToken : null;
    } while (pageToken);
    return files;
  }

  async download(fileId: string): Promise<Buffer> {
    const response = await driveRequest(`${FILES_ENDPOINT}/${requireDriveFileId(fileId)}?alt=media`);
    return Buffer.from(await response.arrayBuffer());
  }

  // A multipart upload: the metadata (name, inside the app data folder) and
  // the content in one request.
  async create(name: string, content: Buffer): Promise<DriveFile> {
    const boundary = `waves-${randomBytes(12).toString("hex")}`;
    const metadata = JSON.stringify({ name, parents: ["appDataFolder"], mimeType: "application/gzip" });
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
          `--${boundary}\r\nContent-Type: application/gzip\r\n\r\n`,
      ),
      content,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const response = await driveRequest(`${UPLOAD_ENDPOINT}?uploadType=multipart&fields=${FILE_FIELDS}`, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    });
    return driveFileFrom(await response.json());
  }

  async update(fileId: string, content: Buffer): Promise<DriveFile> {
    const response = await driveRequest(
      `${UPLOAD_ENDPOINT}/${requireDriveFileId(fileId)}?uploadType=media&fields=${FILE_FIELDS}`,
      { method: "PATCH", headers: { "Content-Type": "application/gzip" }, body: content },
    );
    return driveFileFrom(await response.json());
  }

  // "Disconnect and delete": removes every file Waves keeps in the folder.
  async removeAll(): Promise<number> {
    const files = await this.listFiles();
    for (const file of files) {
      await driveRequest(`${FILES_ENDPOINT}/${requireDriveFileId(file.id)}`, { method: "DELETE" });
    }
    return files.length;
  }
}
