import { app, safeStorage } from "electron";
import { forgetAccount, httpStatus } from "./tidalApiClient";
import { createHash, randomBytes, createHmac } from "node:crypto";
import { Buffer } from "node:buffer";
import path from "node:path";
import fs from "node:fs";
import axios from "axios";
import dotenv from "dotenv";
import { writePrivateFile } from "./privateFile";
import { getTidalAppCredentials } from "./tidalAppCredentials";
import { handleTrusted } from "./secureIpc";
import { reportSessionEnded } from "./sessionEvents";
import { resolveOAuthRedirect, type TidalAppCredentials } from "./validation";
import { captureAuthorizationCode } from "./webSessionAuth";

// Load .env at module scope: with ESM, imported modules evaluate before the
// entry module's body, so env must be ready before these constants are read.
dotenv.config();

const AUTHORIZE_ENDPOINT = "https://login.tidal.com/authorize";
const TOKEN_ENDPOINT = "https://auth.tidal.com/v1/oauth2/token";
const USERS_ME_ENDPOINT = "https://openapi.tidal.com/v2/users/me";
const OAUTH_SCOPE =
  "user.read collection.read collection.write playlists.read playlists.write playback search.read recommendations.read";
const TOKEN_BUNDLE_FILE = "tidal-token-bundle";
const HTTP_TIMEOUT_MS = 15_000;
// Only this process ever signs and verifies the OAuth state, so a random key per
// launch is enough.
const STATE_SECRET = randomBytes(32);

interface TokenBundle {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
  userId: string | null;
  clientId: string;
}

interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

function tokenBundleFilePath(): string {
  return path.join(app.getPath("userData"), TOKEN_BUNDLE_FILE);
}

function isTokenBundleFresh(tokenBundle: TokenBundle): boolean {
  return Date.now() < Date.parse(tokenBundle.accessTokenExpiresAt) - 60_000;
}

function backendBase64UrlEncode(input: Buffer): string {
  return input
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function generatePkcePair(): PkcePair {
  const codeVerifier = backendBase64UrlEncode(randomBytes(48));
  const codeChallenge = backendBase64UrlEncode(
    createHash("sha256").update(codeVerifier).digest(),
  );
  return { codeVerifier, codeChallenge };
}

function createStateToken(): string {
  const payload = Buffer.from(randomBytes(16)).toString("hex");
  const signature = createHmac("sha256", STATE_SECRET)
    .update(payload)
    .digest("base64url");
  return [payload, signature].join(".");
}

function buildAuthorizationUrl(state: string, codeChallenge: string, redirectUri: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: getTidalAppCredentials().clientId,
    redirect_uri: redirectUri,
    scope: OAUTH_SCOPE,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTHORIZE_ENDPOINT}?${params.toString()}`;
}

function saveTokenBundle(tokenBundle: TokenBundle): void {
  const filePath = tokenBundleFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const plaintext = JSON.stringify(tokenBundle);
  if (safeStorage.isEncryptionAvailable()) {
    writePrivateFile(filePath, safeStorage.encryptString(plaintext));
  } else {
    writePrivateFile(filePath, Buffer.from(plaintext, "utf8"));
  }
}

function loadTokenBundle(): TokenBundle | null {
  const filePath = tokenBundleFilePath();
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath);
    const plaintext = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(raw)
      : raw.toString("utf8");
    return JSON.parse(plaintext) as TokenBundle;
  } catch {
    return null;
  }
}

// Waves' own app is a public client: PKCE proves the request, and there is no
// secret to send. A user's own app may still have one.
function tokenRequestOptions(credentials: TidalAppCredentials) {
  return {
    timeout: HTTP_TIMEOUT_MS,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    ...(credentials.clientSecret
      ? { auth: { username: credentials.clientId, password: credentials.clientSecret } }
      : {}),
  };
}

async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
  redirectUri: string,
): Promise<TokenBundle> {
  const params = new URLSearchParams();
  params.set("grant_type", "authorization_code");
  params.set("code", code);
  params.set("redirect_uri", redirectUri);
  const credentials = getTidalAppCredentials();
  const { clientId } = credentials;
  params.set("client_id", clientId);
  params.set("code_verifier", codeVerifier);
  const response = await axios.post(TOKEN_ENDPOINT, params.toString(), tokenRequestOptions(credentials));
  const data = response.data as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    token_type: string;
    scope: string;
  };
  const expiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    accessTokenExpiresAt: expiresAt,
    refreshTokenExpiresAt: "",
    userId: null,
    clientId,
  };
}

async function refreshTokenBundle(): Promise<TokenBundle> {
  const current = loadTokenBundle();
  if (!current) throw new Error("no token bundle to refresh");
  const params = new URLSearchParams();
  params.set("grant_type", "refresh_token");
  params.set("refresh_token", current.refreshToken);
  params.set("client_id", current.clientId);
  const response = await axios.post(
    TOKEN_ENDPOINT,
    params.toString(),
    tokenRequestOptions(getTidalAppCredentials()),
  );
  const data = response.data as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };
  const expiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
  const updated: TokenBundle = {
    ...current,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || current.refreshToken,
    accessTokenExpiresAt: expiresAt,
  };
  saveTokenBundle(updated);
  return updated;
}

// TIDAL rotates refresh tokens: the old one stops working once a new one is
// issued. Two refreshes at the same moment (a start fires several requests at
// once) would make the second one use a dead token and sign the user out, so
// there is only ever one refresh in flight and everyone waits for it.
let refreshInFlight: Promise<TokenBundle> | null = null;

export async function getValidAccessToken(): Promise<string | null> {
  const current = loadTokenBundle();
  if (!current) return null;
  // Tokens belong to the app that minted them: after switching between Waves'
  // app and the user's own, the old tokens can not even be refreshed.
  if (current.clientId !== getTidalAppCredentials().clientId) return null;
  if (isTokenBundleFresh(current)) return current.accessToken;
  refreshInFlight ??= refreshTokenBundle().finally(() => {
    refreshInFlight = null;
  });
  try {
    return (await refreshInFlight).accessToken;
  } catch (error) {
    // 400/401 means TIDAL no longer accepts the refresh token (revoked, or
    // expired after a long time off): the session is over and the login screen
    // must say so. A network failure keeps the session for the next try.
    const status = httpStatus(error);
    if (status === 400 || status === 401) {
      console.warn(`auth: the TIDAL session expired (refresh answered ${status}); signing out`);
      await logout();
      reportSessionEnded();
    } else {
      console.warn(`auth: could not refresh the TIDAL session: ${error instanceof Error ? error.message : error}`);
    }
    return null;
  }
}

function getCurrentUserId(
  accessToken: string,
): Promise<string | null> {
  return axios
    .get(USERS_ME_ENDPOINT, {
      timeout: HTTP_TIMEOUT_MS,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    .then((response) => {
      const data = response.data as {
        data?: { id?: string | number };
      };
      const id = data.data?.id;
      return id == null ? null : String(id);
    })
    .catch(() => null);
}

async function login(): Promise<TokenBundle> {
  // Read at login time so a wrong TIDAL_REDIRECT_URI shows up as a login error.
  const redirect = resolveOAuthRedirect(process.env["TIDAL_REDIRECT_URI"]);
  const pkce = generatePkcePair();
  const state = createStateToken();
  const authorizationUrl = buildAuthorizationUrl(state, pkce.codeChallenge, redirect.uri);
  // The same kind of app-owned window as the web session, on the same
  // partition: right after the web sign-in TIDAL already knows the user and
  // only asks to allow Waves. The redirect to the loopback URL is caught
  // before it loads, so nothing has to listen on that port.
  const captured = await captureAuthorizationCode(authorizationUrl, redirect.uri, "Allow Waves on TIDAL");
  if (captured.state !== state) throw new Error("The TIDAL sign-in came back with a different state.");
  const tokenBundle = await exchangeCodeForTokens(captured.code, pkce.codeVerifier, redirect.uri);
  const userId = await getCurrentUserId(tokenBundle.accessToken);
  tokenBundle.userId = userId;
  saveTokenBundle(tokenBundle);
  return tokenBundle;
}

async function logout(): Promise<void> {
  forgetAccount();
  const filePath = tokenBundleFilePath();
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

export function registerAuthHandlers(): void {
  handleTrusted("auth:login", async () => {
    const tokenBundle = await login();
    return { isAuthenticated: true, userId: tokenBundle.userId };
  });

  handleTrusted("auth:is-authenticated", async () => {
    const tokenBundle = await getValidAccessToken();
    return Boolean(tokenBundle);
  });

  handleTrusted("auth:logout", async () => {
    await logout();
    return { isAuthenticated: false };
  });
}
