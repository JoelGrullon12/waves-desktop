import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { SettingsField } from "@/components/settings/SettingsField";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/hooks/useLogout";

const QUERY_KEY = ["credentials-status"];

// Advanced: which TIDAL developer app reads the catalog and the library. By
// default it is Waves' own, shared by every copy; a user can bring their own
// from the TIDAL developer dashboard (for example to have its rate limit to
// themselves). Changing it signs out: the session belongs to the old app.
export function TidalAppSection() {
  const queryClient = useQueryClient();
  const handleLogout = useLogout();
  const statusQuery = useQuery({ queryKey: QUERY_KEY, queryFn: () => window.api.getCredentialsStatus() });
  const [isEditing, setIsEditing] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const source = statusQuery.data?.source ?? null;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const result = await window.api.saveCredentials(clientId, clientSecret || null);
    if (!result.success) {
      setFormError(result.error ?? "Could not save the credentials.");
      return;
    }
    await handleLogout();
  };

  const switchToWavesApp = async () => {
    await handleLogout();
    await window.api.clearCredentials();
    await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  };

  const description =
    source === "env"
      ? "Advanced. The app comes from TIDAL_CLIENT_ID (and TIDAL_CLIENT_SECRET) in the .env file."
      : source === "stored"
        ? `Advanced. Your own app from the TIDAL developer dashboard (client ID ${statusQuery.data?.clientId}). Changing it signs you out.`
        : "Advanced. Waves signs in through its own TIDAL app, shared by every copy. You can use your own app from the TIDAL developer dashboard instead; changing it signs you out.";

  return (
    <SettingsSection title="TIDAL developer app" description={description}>
      {source !== "env" && !isEditing && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setClientId("");
              setClientSecret("");
              setFormError(null);
              setIsEditing(true);
            }}
          >
            {source === "stored" ? "Change my app" : "Use my own app"}
          </Button>
          {source === "stored" && (
            <Button variant="ghost" size="sm" onClick={() => void switchToWavesApp()}>
              Use Waves' app and sign out
            </Button>
          )}
        </div>
      )}
      {isEditing && (
        <form onSubmit={(event) => void save(event)} className="flex max-w-xl flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            The app's redirect URI must be exactly http://127.0.0.1:8899/tidal-callback. Leave the
            secret empty if the app is used as a public client.
          </p>
          <SettingsField
            label="Client ID"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            required
          />
          <SettingsField
            label="Client secret (optional)"
            type="password"
            value={clientSecret}
            onChange={(event) => setClientSecret(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Save and sign out
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </SettingsSection>
  );
}
