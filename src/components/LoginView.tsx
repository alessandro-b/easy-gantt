import { useState } from "react";
import { useAuth, evaluatePasswordStrength } from "../auth";

export function LoginView() {
  const { signInWithGoogle, signInWithEmail, registerWithEmail, resetPassword, configured } = useAuth();
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);
  const canRegister = strength.score >= 2 && password === confirm;

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "login") await signInWithEmail(email, password);
      else if (mode === "register") {
        if (strength.score < 2) {
          setError("Password too weak. " + (strength.reason ?? "Try a longer/stronger password."));
          return;
        }
        if (password !== confirm) {
          setError("Passwords do not match.");
          return;
        }
        await registerWithEmail(email, password);
        setInfo("Account created. Check your inbox for a verification email.");
      } else {
        await resetPassword(email);
        setInfo("If that email exists, a reset link has been sent.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: "login" | "register" | "reset") {
    setMode(next);
    setError(null);
    setInfo(null);
    setConfirm("");
  }

  if (!configured) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Easy Gantt</h1>
          <p className="login-error">
            Firebase isn't configured. Copy <code>.env.example</code> to <code>.env</code> and
            fill in the <code>VITE_FIREBASE_*</code> values, then restart <code>npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>Easy Gantt</h1>
        <p className="login-sub">
          {mode === "login" && "Sign in to continue"}
          {mode === "register" && "Create your account"}
          {mode === "reset" && "Reset your password"}
        </p>

        {mode !== "reset" && (
          <>
            <button className="primary login-google" onClick={handleGoogle} disabled={busy}>
              <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 6.5 29.5 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5c10.8 0 19.5-8.7 19.5-19.5 0-1.2-.1-2.3-.4-3.5z"/>
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 16 18.9 13 24 13c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.5 7 29.5 5 24 5 16.3 5 9.7 9 6.3 14.7z"/>
                <path fill="#4CAF50" d="M24 43c5.3 0 10.1-2 13.7-5.3l-6.3-5.3c-2 1.5-4.6 2.4-7.4 2.4-5.3 0-9.7-3.3-11.3-8L6.2 31.3C9.6 37.4 16.3 43 24 43z"/>
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.5l6.3 5.3c-.4.4 6.4-4.7 6.4-14.8 0-1.2-.1-2.3-.4-3.5z"/>
              </svg>
              Continue with Google
            </button>

            <div className="login-sep"><span>or</span></div>
          </>
        )}

        <form onSubmit={handleEmail} className="login-form">
          <label className="ent-field">
            <span className="ent-field-label">Email</span>
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {mode !== "reset" && (
            <label className="ent-field">
              <span className="ent-field-label">Password</span>
              <input
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                minLength={mode === "register" ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {mode === "register" && (
            <>
              <PasswordStrengthBar score={strength.score} label={strength.label} reason={strength.reason} />
              <label className="ent-field">
                <span className="ent-field-label">Confirm password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
              {confirm && password !== confirm && (
                <p className="login-error">Passwords do not match.</p>
              )}
            </>
          )}
          {error && <p className="login-error">{error}</p>}
          {info && <p className="login-info">{info}</p>}
          <button
            type="submit"
            className="primary"
            disabled={busy || (mode === "register" && !canRegister)}
          >
            {mode === "login" && "Sign in"}
            {mode === "register" && "Create account"}
            {mode === "reset" && "Send reset link"}
          </button>
        </form>

        <div className="login-switches">
          {mode === "login" && (
            <>
              <button type="button" className="login-switch" onClick={() => changeMode("register")} disabled={busy}>
                Need an account? Register
              </button>
              <button type="button" className="login-switch" onClick={() => changeMode("reset")} disabled={busy}>
                Forgot password?
              </button>
            </>
          )}
          {mode === "register" && (
            <button type="button" className="login-switch" onClick={() => changeMode("login")} disabled={busy}>
              Already have an account? Sign in
            </button>
          )}
          {mode === "reset" && (
            <button type="button" className="login-switch" onClick={() => changeMode("login")} disabled={busy}>
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function PasswordStrengthBar({ score, label, reason }: { score: 0 | 1 | 2 | 3 | 4; label: string; reason?: string }) {
  const colors = ["#9ca3af", "#ef4444", "#f59e0b", "#10b981", "#059669"];
  return (
    <div className="pw-strength">
      <div className="pw-strength-bars">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className="pw-strength-bar"
            style={{ background: i <= score ? colors[score] : "var(--border, #e5e7eb)" }}
          />
        ))}
      </div>
      <span className="pw-strength-label" style={{ color: colors[score] }}>
        {label}{reason ? ` · ${reason}` : ""}
      </span>
    </div>
  );
}
