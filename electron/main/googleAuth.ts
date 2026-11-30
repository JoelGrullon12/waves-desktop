import { shell } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readAppSecrets, updateAppSecrets } from "./appSecrets";
import { oauthRedirectResult } from "./validation";

// Sign-in with Google for the play count sync (googleDriveSync.ts).
//
// Waves asks for one permission only: its own hidden folder in the user's
// Google Drive (drive.appdata), plus the account's e-mail to show which
// account is connected. drive.appdata is not a sensitive scope, so Google needs
// no review of the app and shows no "unverified app" screen.
//
// Google does not allow its sign-in inside embedded windows, so it opens in the
// user's browser and comes back to a one-off local address (loopback + PKCE,
// Google's flow for desktop apps). Only the refresh token is kept, encrypted
// with the other secrets.

// Waves' OAuth client in Google Cloud ("Desktop app" type, project published
// 2026-11-28). A fork or own build uses its own client instead: both values are
// compiled in from WAVES_GOOGLE_CLIENT_ID / WAVES_GOOGLE_CLIENT_SECRET at build
// time (electron.vite.config.ts; README, "Your own build or fork"), and the
// same variables override them at run time for development.
const WAVES_GOOGLE_CLIENT_ID = "664857026831-nb761a40gmdcvhdkd8p9jk2rf8lurtl9.apps.googleusercontent.com";

// Google's token endpoint refuses a desktop client without its "secret"
// ("client_secret is missing", verified 2026-11-28), although Google documents
// that a desktop app's secret can not be kept confidential. It never sits in
// the public repo; only builds made with it can sign in to Google.
declare const __WAVES_GOOGLE_CLIENT_ID__: string;
declare const __WAVES_GOOGLE_CLIENT_SECRET__: string;
const BUILT_IN_GOOGLE_CLIENT_ID =
  (typeof __WAVES_GOOGLE_CLIENT_ID__ === "string" && __WAVES_GOOGLE_CLIENT_ID__) || WAVES_GOOGLE_CLIENT_ID;
const BUILT_IN_GOOGLE_CLIENT_SECRET =
  typeof __WAVES_GOOGLE_CLIENT_SECRET__ === "string" ? __WAVES_GOOGLE_CLIENT_SECRET__ : "";

const AUTHORIZE_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const SCOPES = "https://www.googleapis.com/auth/drive.appdata openid email";
const CALLBACK_PATH = "/google-callback";
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;
const HTTP_TIMEOUT_MS = 15_000;
const TOKEN_REFRESH_LEAD_TIME_MS = 60_000;

interface GoogleClient {
  clientId: string;
  clientSecret: string | null;
}

// Null when this build can not sign in to Google (built without a secret, as
// a fork or own build is until it sets up its own client); Settings then says
// the sync is not available.
export function googleClient(): GoogleClient | null {
  const clientId = process.env["WAVES_GOOGLE_CLIENT_ID"]?.trim() || BUILT_IN_GOOGLE_CLIENT_ID;
  const clientSecret = process.env["WAVES_GOOGLE_CLIENT_SECRET"]?.trim() || BUILT_IN_GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

// Google stopped accepting the refresh token (the user removed Waves from
// their Google account, or it expired): the account counts as disconnected.
export class GoogleSessionEnded extends Error {
  constructor() {
    super("Google Drive access was removed. Connect your Google account again to keep syncing.");
    this.name = "GoogleSessionEnded";
  }
}

const disconnectListeners = new Set<() => void>();

export function onGoogleDisconnected(listener: () => void): void {
  disconnectListeners.add(listener);
}

export function connectedGoogleAccount(): { email: string | null } | null {
  const secrets = readAppSecrets();
  return secrets.googleRefreshToken ? { email: secrets.googleAccountEmail ?? null } : null;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let refreshInFlight: Promise<string> | null = null;

function base64Url(input: Buffer): string {
  return input.toString("base64url");
}

// The e-mail inside the id_token. It comes straight from Google's token
// endpoint over TLS, so the signature does not need checking here.
function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      email?: unknown;
    };
    return typeof payload.email === "string" && payload.email.length <= 320 ? payload.email : null;
  } catch {
    return null;
  }
}

interface TokenAnswer {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
  error?: string;
  error_description?: string;
}

async function postToken(parameters: Record<string, string>): Promise<{ status: number; body: TokenAnswer }> {
  const client = googleClient();
  if (!client) throw new Error("Google sign-in is not available in this build.");
  const body = new URLSearchParams({ client_id: client.clientId, ...parameters });
  if (client.clientSecret) body.set("client_secret", client.clientSecret);
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  return { status: response.status, body: (await response.json().catch(() => ({}))) as TokenAnswer };
}

function rememberAccessToken(answer: TokenAnswer): string {
  if (!answer.access_token) throw new Error("Google returned no access token.");
  cachedAccessToken = {
    token: answer.access_token,
    expiresAt: Date.now() + (answer.expires_in ?? 3600) * 1000 - TOKEN_REFRESH_LEAD_TIME_MS,
  };
  return answer.access_token;
}

function forgetGoogleAccount(): void {
  cachedAccessToken = null;
  updateAppSecrets({ googleRefreshToken: null, googleAccountEmail: null });
}

// A valid access token, refreshed when needed (one refresh at a time).
// `forceRefresh` after Drive answered 401.
export async function googleAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedAccessToken && Date.now() < cachedAccessToken.expiresAt) return cachedAccessToken.token;
  refreshInFlight ??= (async () => {
    const refreshToken = readAppSecrets().googleRefreshToken;
    if (!refreshToken) throw new GoogleSessionEnded();
    const { status, body } = await postToken({ grant_type: "refresh_token", refresh_token: refreshToken });
    if (body.error === "invalid_grant" || status === 401) {
      console.warn("google-auth: Google no longer accepts the refresh token; disconnecting");
      forgetGoogleAccount();
      for (const listener of disconnectListeners) listener();
      throw new GoogleSessionEnded();
    }
    if (status !== 200) throw new Error(`Google token refresh failed (HTTP ${status}${body.error ? `: ${body.error}` : ""}).`);
    return rememberAccessToken(body);
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

const CALLBACK_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Waves</title></head>
<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
<p>__MESSAGE__ You can close this tab and go back to Waves.</p></body></html>`;

// Opens Google's sign-in in the browser and waits for it to come back to a
// local address on a free port. Resolves with the authorization code.
function waitForGoogleSignIn(buildAuthorizationUrl: (redirectUri: string) => string, state: string): Promise<{
  code: string;
  redirectUri: string;
}> {
  return new Promise((resolve, reject) => {
    let redirectUri = "";
    const server = createServer((request, response) => {
      const result = oauthRedirectResult(new URL(request.url ?? "/", redirectUri).toString(), redirectUri);
      if (!result) {
        response.writeHead(404).end();
        return;
      }
      const isSuccess = "code" in result && result.state === state;
      response.writeHead(isSuccess ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
      response.end(
        CALLBACK_PAGE.replace("__MESSAGE__", isSuccess ? "Google account connected." : "The Google sign-in did not finish."),
      );
      if ("error" in result) finish(() => reject(new Error(`Google refused the sign-in (${result.error}).`)));
      else if (result.state !== state) finish(() => reject(new Error("The Google sign-in came back with a different state.")));
      else finish(() => resolve({ code: result.code, redirectUri }));
    });
    const timeout = setTimeout(
      () => finish(() => reject(new Error("Timed out waiting for the Google sign-in."))),
      SIGN_IN_TIMEOUT_MS,
    );
    function finish(settle: () => void): void {
      clearTimeout(timeout);
      server.close();
      settle();
    }
    server.on("error", (error) => finish(() => reject(error)));
    // Port 0: the system picks a free one; Google accepts any loopback port
    // for desktop clients.
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        finish(() => reject(new Error("Could not open a local port for the Google sign-in.")));
        return;
      }
      redirectUri = `http://127.0.0.1:${address.port}${CALLBACK_PATH}`;
      void shell.openExternal(buildAuthorizationUrl(redirectUri)).catch((error: unknown) =>
        finish(() => reject(error instanceof Error ? error : new Error(String(error)))),
      );
    });
  });
}

export async function connectGoogleAccount(): Promise<{ email: string | null }> {
  const client = googleClient();
  if (!client) throw new Error("Google sign-in is not available in this build.");
  const codeVerifier = base64Url(randomBytes(48));
  const codeChallenge = base64Url(createHash("sha256").update(codeVerifier).digest());
  const state = base64Url(randomBytes(16));
  const { code, redirectUri } = await waitForGoogleSignIn((uri) => {
    const url = new URL(AUTHORIZE_ENDPOINT);
    url.searchParams.set("client_id", client.clientId);
    url.searchParams.set("redirect_uri", uri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", SCOPES);
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("state", state);
    // A refresh token, so the sign-in happens once.
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    return url.toString();
  }, state);
  const { status, body } = await postToken({
    grant_type: "authorization_code",
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
  });
  if (status !== 200 || !body.refresh_token) {
    throw new Error(
      `Google did not finish the sign-in (HTTP ${status}${body.error ? `: ${body.error_description ?? body.error}` : ""}).`,
    );
  }
  rememberAccessToken(body);
  const email = emailFromIdToken(body.id_token);
  updateAppSecrets({ googleRefreshToken: body.refresh_token, googleAccountEmail: email });
  console.info(`google-auth: connected${email ? ` as ${email}` : ""}`);
  return { email };
}

// Removes Waves from the Google account (best effort) and forgets it here.
export async function disconnectGoogleAccount(): Promise<void> {
  const refreshToken = readAppSecrets().googleRefreshToken;
  forgetGoogleAccount();
  if (!refreshToken) return;
  try {
    await fetch(REVOKE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }).toString(),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
  } catch (error) {
    console.warn(`google-auth: could not revoke the token: ${error instanceof Error ? error.message : error}`);
  }
}
