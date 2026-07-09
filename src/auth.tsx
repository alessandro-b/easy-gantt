import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload as reloadUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updatePassword as fbUpdatePassword,
  type User,
} from "firebase/auth";
import { getFirebase, isFirebaseConfigured } from "./firebase";

/** Returns 0..4 with a label, mirroring zxcvbn-style scoring (lightweight). */
export function evaluatePasswordStrength(pw: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  reason?: string;
} {
  if (!pw) return { score: 0, label: "Empty" };
  if (pw.length < 8) return { score: 1, label: "Too short", reason: "Use at least 8 characters" };
  let score = 1;
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^A-Za-z0-9]/.test(pw);
  const variety = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (variety >= 2) score = 2;
  if (variety >= 3 && pw.length >= 10) score = 3;
  if (variety === 4 && pw.length >= 12) score = 4;
  const labels = ["Empty", "Weak", "Fair", "Good", "Strong"] as const;
  let reason: string | undefined;
  if (score < 3) {
    const missing: string[] = [];
    if (!hasLower) missing.push("lowercase");
    if (!hasUpper) missing.push("uppercase");
    if (!hasDigit) missing.push("number");
    if (!hasSymbol) missing.push("symbol");
    if (missing.length) reason = `Add ${missing.slice(0, 2).join(" + ")}`;
    else if (pw.length < 10) reason = "Use at least 10 characters";
  }
  return { score: score as 0 | 1 | 2 | 3 | 4, label: labels[score], reason };
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  configured: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  refreshUser: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }
    const { auth } = getFirebase();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      configured: isFirebaseConfigured,
      async signInWithGoogle() {
        const { auth } = getFirebase();
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
      },
      async signInWithEmail(email, password) {
        const { auth } = getFirebase();
        await signInWithEmailAndPassword(auth, email, password);
      },
      async registerWithEmail(email, password) {
        const { auth } = getFirebase();
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        // Send verification email immediately on signup; don't block on errors.
        try {
          await sendEmailVerification(cred.user);
        } catch (e) {
          console.warn("Could not send verification email", e);
        }
      },
      async signOut() {
        const { auth } = getFirebase();
        await fbSignOut(auth);
      },
      async sendVerificationEmail() {
        const { auth } = getFirebase();
        if (!auth.currentUser) throw new Error("Not signed in");
        await sendEmailVerification(auth.currentUser);
      },
      async refreshUser() {
        const { auth } = getFirebase();
        if (!auth.currentUser) return;
        await reloadUser(auth.currentUser);
        // Force a state update so UI reflects new emailVerified flag.
        setUser({ ...auth.currentUser } as User);
      },
      async changePassword(currentPassword, newPassword) {
        const { auth } = getFirebase();
        const u = auth.currentUser;
        if (!u || !u.email) throw new Error("Not signed in with an email account");
        const cred = EmailAuthProvider.credential(u.email, currentPassword);
        await reauthenticateWithCredential(u, cred);
        await fbUpdatePassword(u, newPassword);
      },
      async resetPassword(email) {
        const { auth } = getFirebase();
        await sendPasswordResetEmail(auth, email);
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
