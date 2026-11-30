import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { SettingsField } from "@/components/settings/SettingsField";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import type { SyncConfigResult, SyncStatus } from "@/types/player";

const STATUS_KEY = ["sync-status"];
const CONFIG_KEY = ["sync-config"];

const SYNC_STATE_LABELS: Record<SyncStatus["state"], string> = {
  disabled: "Not set up",
  idle: "Up to date",
  syncing: "Syncing…",
  error: "Last attempt failed",
};

// Keeps the play counts the same on every computer. The default is the user's
// own Google Drive (one click, a hidden folder only Waves can see); a Turso
// database is the advanced alternative. Only one is active at a time.
export function CloudSyncSection() {
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => window.api.getSyncStatus(),
    refetchInterval: 10_000,
  });
  const configQuery = useQuery({ queryKey: CONFIG_KEY, queryFn: () => window.api.getSyncConfig() });
  const [isEditingTurso, setIsEditingTurso] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [deleteCloudCopy, setDeleteCloudCopy] = useState(false);
  const [databaseUrl, setDatabaseUrl] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const status = statusQuery.data;
  const config = configQuery.data;
  const provider = config?.provider ?? "none";

  const syncNow = async () => {
    queryClient.setQueryData<SyncStatus>(STATUS_KEY, (current) =>
      current ? { ...current, state: "syncing" } : current,
    );
    queryClient.setQueryData(STATUS_KEY, await window.api.runSyncNow());
  };

  const applyResult = async (result: SyncConfigResult): Promise<boolean> => {
    if (!result.success) {
      setFormError(result.error);
      return false;
    }
    queryClient.setQueryData(STATUS_KEY, result.status);
    await queryClient.invalidateQueries({ queryKey: CONFIG_KEY });
    setFormError(null);
    return true;
  };

  const runBusy = async (work: () => Promise<SyncConfigResult>): Promise<boolean> => {
    setIsBusy(true);
    setFormError(null);
    try {
      return await applyResult(await work());
    } finally {
      setIsBusy(false);
    }
  };

  const saveTurso = async (event: FormEvent) => {
    event.preventDefault();
    if (await runBusy(() => window.api.saveSyncConfig(databaseUrl, authToken))) {
      setIsEditingTurso(false);
      setAuthToken("");
    }
  };

  const disconnectGoogle = async () => {
    if (await runBusy(() => window.api.disconnectGoogleSync(deleteCloudCopy))) {
      setIsConfirmingDisconnect(false);
      setDeleteCloudCopy(false);
    }
  };

  const startEditingTurso = () => {
    setDatabaseUrl(config?.databaseUrl ?? "");
    setAuthToken("");
    setFormError(null);
    setIsEditingTurso(true);
  };

  const description =
    provider === "google-drive"
      ? "Your play counts are kept in a hidden folder of your Google Drive that only Waves can see, so they follow you to every computer where you connect the same account."
      : provider === "turso"
        ? config?.source === "env"
          ? "Play counts are copied to the Turso database set in the .env file (TURSO_DATABASE_URL and TURSO_AUTH_TOKEN)."
          : "Play counts are copied to your Turso database so they follow you across devices."
        : "Keep your play counts the same on all your computers. Connect your Google account once on each one; Waves only gets access to its own hidden folder in your Drive, not to your files. Without it, counts stay on this device.";

  return (
    <SettingsSection title="Play count sync" description={description}>
      {status?.isConfigured && (
        <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="sync-status">
          <span className={status.state === "error" ? "text-destructive" : "text-foreground"}>
            {SYNC_STATE_LABELS[status.state]}
          </span>
          {status.lastSyncedAt && (
            <span className="text-muted-foreground">
              Last sync {new Date(status.lastSyncedAt).toLocaleString()}
            </span>
          )}
          {status.pendingTracks > 0 && (
            <span className="text-muted-foreground">{status.pendingTracks} waiting to be sent</span>
          )}
          <Button variant="outline" size="sm" onClick={() => void syncNow()} disabled={status.state === "syncing"}>
            Sync now
          </Button>
        </div>
      )}
      {status?.lastError && <p className="mt-2 text-sm text-destructive">{status.lastError}</p>}
      {formError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {formError}
        </p>
      )}

      {provider === "google-drive" && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground" data-testid="sync-google-account">
            Google account: {config?.googleAccountEmail ?? "connected"}
          </p>
          {isConfirmingDisconnect ? (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={deleteCloudCopy}
                  onChange={(event) => setDeleteCloudCopy(event.target.checked)}
                />
                Also delete the copy kept in Google Drive (counts on this computer stay)
              </label>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={isBusy} onClick={() => void disconnectGoogle()}>
                  {isBusy ? "Disconnecting…" : "Disconnect"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setIsConfirmingDisconnect(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setIsConfirmingDisconnect(true)}>
              Disconnect Google account
            </Button>
          )}
        </div>
      )}

      {provider === "none" && (
        <div className="mt-3 space-y-2">
          <Button
            disabled={isBusy || !config?.isGoogleAvailable}
            onClick={() => void runBusy(() => window.api.connectGoogleSync())}
          >
            {isBusy ? "Waiting for Google in your browser…" : "Continue with Google"}
          </Button>
          {config && !config.isGoogleAvailable && (
            <p className="text-xs text-muted-foreground">
              This build was made without a Google sign-in client, so Google sync is off. Whoever built
              it can add one (README, “Your own build or fork”); Turso below still works.
            </p>
          )}
        </div>
      )}

      {provider === "turso" && config?.databaseUrl && !isEditingTurso && (
        <p className="mt-2 truncate text-sm text-muted-foreground" data-testid="sync-database-url">
          Database: {config.databaseUrl}
        </p>
      )}

      {provider !== "google-drive" && config?.source !== "env" && (
        <details className="mt-4 text-sm" open={provider === "turso" || isEditingTurso}>
          <summary className="cursor-pointer text-muted-foreground">Advanced: use a Turso database instead</summary>
          <div className="mt-3">
            {!isEditingTurso && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={startEditingTurso}>
                  {config?.source === "stored" ? "Change database" : "Set up Turso"}
                </Button>
                {config?.source === "stored" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void runBusy(() => window.api.clearSyncConfig())}
                  >
                    Stop syncing
                  </Button>
                )}
              </div>
            )}
            {isEditingTurso && (
              <form
                onSubmit={(event) => void saveTurso(event)}
                className="flex max-w-xl flex-col gap-3"
                data-testid="sync-form"
              >
                <SettingsField
                  label="Database URL"
                  placeholder="libsql://your-database.turso.io"
                  value={databaseUrl}
                  onChange={(event) => setDatabaseUrl(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <SettingsField
                  label="Auth token"
                  type="password"
                  placeholder={
                    config?.source === "stored" ? "Paste the token again to change it" : "Token from the Turso dashboard"
                  }
                  value={authToken}
                  onChange={(event) => setAuthToken(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={isBusy}>
                    {isBusy ? "Checking…" : "Save"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditingTurso(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </details>
      )}
    </SettingsSection>
  );
}
