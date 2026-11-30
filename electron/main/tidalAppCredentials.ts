import { readAppSecrets, updateAppSecrets } from "./appSecrets";
import { handleTrusted } from "./secureIpc";
import {
  parseTidalAppCredentials,
  resolveTidalAppCredentials,
  type TidalAppCredentials,
} from "./validation";

// Which TIDAL developer app the Dashboard sign-in uses. By default it is Waves'
// own app (a public client, see DEFAULT_TIDAL_CLIENT_ID); a user can bring
// their own in Settings, kept with the other secrets, encrypted in the data
// folder, and TIDAL_CLIENT_ID in .env overrides both for development.

function loadStoredCredentials(): TidalAppCredentials | null {
  const secrets = readAppSecrets();
  if (!secrets.tidalClientId) return null;
  try {
    return parseTidalAppCredentials(secrets.tidalClientId, secrets.tidalClientSecret ?? null);
  } catch {
    return null;
  }
}

function resolveCredentials() {
  return resolveTidalAppCredentials(process.env, loadStoredCredentials());
}

export function getTidalAppCredentials(): TidalAppCredentials {
  return resolveCredentials().credentials;
}

function credentialsStatus() {
  const resolved = resolveCredentials();
  return { configured: true, source: resolved.source, clientId: resolved.credentials.clientId };
}

export function registerCredentialHandlers(): void {
  handleTrusted("credentials:get-status", () => credentialsStatus());

  handleTrusted("credentials:save", (_event, clientId, clientSecret) => {
    try {
      const credentials = parseTidalAppCredentials(clientId, clientSecret);
      updateAppSecrets({ tidalClientId: credentials.clientId, tidalClientSecret: credentials.clientSecret });
      return { success: true };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  // Back to Waves' own app. The renderer logs out first: tokens minted for one
  // client are useless with another.
  handleTrusted("credentials:clear", () => {
    updateAppSecrets({ tidalClientId: null, tidalClientSecret: null });
    return credentialsStatus();
  });
}
