import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/store/sessionStore";

// The only thing a new user has to do: sign in with their TIDAL account. A
// TIDAL window opens for the sign-in, then a second one asks to allow Waves
// (usually one click, the user is already signed in there).
export function LoginView() {
  const { loggingIn, loginError, signIn, isWebSessionConnected } = useSessionStore();

  return (
    <main className="flex h-screen flex-col items-center justify-center gap-6 bg-background px-4">
      <h1 className="text-3xl font-bold text-foreground">Waves Desktop</h1>
      <p className="max-w-md text-center text-muted-foreground">
        Sign in with your TIDAL account to start listening. A TIDAL window opens; once you are
        signed in, TIDAL asks you to allow Waves and the window closes by itself.
      </p>
      <Button onClick={() => void signIn()} size="lg" disabled={loggingIn}>
        {loggingIn
          ? isWebSessionConnected
            ? "Waiting for TIDAL to allow Waves..."
            : "Waiting for the TIDAL sign-in..."
          : "Sign in with TIDAL"}
      </Button>
      {loginError && (
        <div className="max-w-md space-y-2 text-center">
          <p role="alert" className="text-sm text-destructive">
            {loginError}
          </p>
          <p className="text-xs text-muted-foreground">
            If it keeps failing, make sure your system keyring is unlocked and try again.
          </p>
        </div>
      )}
    </main>
  );
}
