import { Download, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUpdateStore } from "@/store/updateStore";
import type { AppUpdateStatus, AppUpdateUnsupportedReason } from "@/types/player";

const UNSUPPORTED_EXPLANATIONS: Record<AppUpdateUnsupportedReason, string> = {
  development: "Updates are off while running from the source code (npm run dev / npm start).",
  "linux-package":
    "This copy was installed from the .deb package, which does not update itself. Install the new version by hand, or use the AppImage, which does.",
  "no-update-config":
    "This copy (the portable zip) does not update itself. Use the Windows installer to get automatic updates.",
};

// Current version, check / download / restart, and the beta channel switch.
export function UpdatesSection() {
  const status = useUpdateStore((state) => state.status);

  return (
    <section className="rounded-lg border p-5">
      <h2 className="text-base font-semibold">Updates</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Waves looks for a new version when it starts and every 6 hours, and asks before downloading
        it. A downloaded update installs when you restart or close the app; your settings, play
        counts and TIDAL session stay as they are.
      </p>
      {status && (
        <div className="mt-3 flex flex-col gap-3 text-sm" data-testid="update-status">
          <p>
            Version <span className="font-medium tabular-nums">{status.currentVersion}</span>
          </p>
          {status.phase === "unsupported" && status.unsupportedReason ? (
            <p className="text-muted-foreground">{UNSUPPORTED_EXPLANATIONS[status.unsupportedReason]}</p>
          ) : (
            <>
              <UpdateActions status={status} />
              <UpdateProgress status={status} />
              <BetaChannelSwitch status={status} />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function UpdateActions({ status }: { status: AppUpdateStatus }) {
  const check = useUpdateStore((state) => state.check);
  const download = useUpdateStore((state) => state.download);
  const install = useUpdateStore((state) => state.install);
  const isBusy = status.phase === "checking" || status.phase === "downloading";
  const canRetryDownload = status.phase === "error" && status.availableVersion !== null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status.phase === "downloaded" ? (
        <Button onClick={() => void install()}>
          <RotateCcw className="size-4" aria-hidden />
          Restart to update
        </Button>
      ) : status.phase === "available" || canRetryDownload ? (
        <Button onClick={() => void download()}>
          <Download className="size-4" aria-hidden />
          {canRetryDownload ? "Try the download again" : `Download ${status.availableVersion}`}
        </Button>
      ) : null}
      {status.phase !== "downloaded" && (
        <Button variant="outline" onClick={() => void check()} disabled={isBusy}>
          {status.phase === "checking" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-4" aria-hidden />
          )}
          Check for updates
        </Button>
      )}
    </div>
  );
}

function UpdateProgress({ status }: { status: AppUpdateStatus }) {
  if (status.phase === "downloading") {
    const percent = status.downloadPercent ?? 0;
    return (
      <div className="flex items-center gap-3">
        <div
          className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={`Downloading ${status.availableVersion ?? "the update"}`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
        </div>
        <span className="tabular-nums text-muted-foreground">{percent} %</span>
      </div>
    );
  }
  if (status.phase === "downloaded") {
    return (
      <p className="text-muted-foreground">
        Version {status.availableVersion} is ready. It also installs by itself when you close Waves.
      </p>
    );
  }
  if (status.phase === "available") {
    return <p className="text-muted-foreground">Version {status.availableVersion} is available.</p>;
  }
  if (status.phase === "not-available") {
    return (
      <p className="text-muted-foreground">
        Waves is up to date
        {status.checkedAt && ` · checked ${new Date(status.checkedAt).toLocaleString()}`}.
      </p>
    );
  }
  if (status.phase === "error" && status.error) {
    return (
      <p role="alert" className="text-destructive">
        {status.availableVersion ? "The download failed" : "The last check failed"}: {status.error}
      </p>
    );
  }
  return null;
}

function BetaChannelSwitch({ status }: { status: AppUpdateStatus }) {
  const setPrerelease = useUpdateStore((state) => state.setPrerelease);
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={status.allowPrerelease}
        onChange={(event) => void setPrerelease(event.target.checked)}
        className="mt-0.5 size-4 accent-primary"
      />
      <span>
        <span className="font-medium">Beta versions</span>
        <span className="block text-muted-foreground">
          Also offers test versions before they are released, which may have bugs. Turning it off
          does not go back to the stable version: Waves waits for the next stable one newer than
          the beta you have.
        </span>
      </span>
    </label>
  );
}
