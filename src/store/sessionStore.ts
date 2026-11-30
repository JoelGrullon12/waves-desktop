import { create } from "zustand";
import type { AuthState } from "@/types/auth";

// Waves needs two TIDAL sign-ins, but the user signs in once:
// - the web session lets TIDAL's own web player play full tracks;
// - the Dashboard app (Waves' own, or the user's) reads the catalog and the library.
// signIn() opens the web sign-in first; the second window then finds the user
// already signed in on the same partition and only asks to allow Waves.
interface SessionStore extends AuthState {
  isLoading: boolean;
  loggingIn: boolean;
  loginError: string | null;
  isWebSessionConnected: boolean;
  init: () => Promise<void>;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}

let isListeningForSessionEnd = false;

export const useSessionStore = create<SessionStore>((set, get) => ({
  is_authenticated: false,
  user_id: null,
  isLoading: true,
  loggingIn: false,
  loginError: null,
  isWebSessionConnected: false,

  init: async () => {
    if (!isListeningForSessionEnd) {
      isListeningForSessionEnd = true;
      window.api.onSessionEnded(() => {
        set({ loginError: "Your TIDAL session ended. Sign in again to keep listening." });
        void get().init();
      });
    }
    try {
      const [isAuthenticated, webSessionConnected] = await Promise.all([
        window.api.isAuthenticated(),
        window.api.isWebSessionConnected(),
      ]);
      set({
        is_authenticated: isAuthenticated && webSessionConnected,
        isWebSessionConnected: webSessionConnected,
        isLoading: false,
      });
    } catch {
      set({ is_authenticated: false, isLoading: false });
    }
  },

  signIn: async () => {
    set({ loggingIn: true, loginError: null });
    try {
      if (!(await window.api.isWebSessionConnected())) {
        const webResult = await window.api.webLogin();
        if (!webResult.success) {
          set({ loggingIn: false, loginError: webResult.error ?? "The TIDAL sign-in did not finish." });
          return;
        }
      }
      set({ isWebSessionConnected: true });
      const result = (await window.api.isAuthenticated())
        ? { isAuthenticated: true, userId: get().user_id }
        : await window.api.login();
      set({ is_authenticated: result.isAuthenticated, user_id: result.userId, loggingIn: false });
    } catch (error) {
      set({ loggingIn: false, loginError: `Sign-in failed: ${error instanceof Error ? error.message : error}` });
    }
  },

  logout: async () => {
    await Promise.all([window.api.logout(), window.api.webLogout()]);
    set({ is_authenticated: false, user_id: null, loginError: null, isWebSessionConnected: false });
  },
}));
