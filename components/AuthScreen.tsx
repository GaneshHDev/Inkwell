"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { IconGoogle } from "./Icons";

type Mode = "signin" | "signup" | "forgot" | "reset";

const friendly = (msg: string) => {
  if (/invalid login/i.test(msg)) return "That email and password don’t match.";
  if (/email not confirmed/i.test(msg)) return "Confirm your email first. Check your inbox for the link.";
  if (/already registered/i.test(msg)) return "There’s already an account with that email. Try signing in.";
  if (/password should be/i.test(msg)) return "Use a password of at least 8 characters.";
  if (/rate limit/i.test(msg)) return "Too many attempts. Wait a minute and try again.";
  return msg;
};

export function AuthScreen({ initialMode = "signin", onResetDone }: { initialMode?: Mode; onResetDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  const go = (m: Mode) => {
    setMode(m);
    setErr("");
    setInfo("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setBusy(true);
    const auth = supabase().auth;
    try {
      if (mode === "signin") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("Password should be at least 8 characters.");
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) setInfo("Check your email to confirm your account, then sign in.");
      } else if (mode === "forgot") {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setInfo("If that email has an account, a reset link is on its way.");
      } else if (mode === "reset") {
        if (password.length < 8) throw new Error("Password should be at least 8 characters.");
        const { error } = await auth.updateUser({ password });
        if (error) throw error;
        onResetDone?.();
      }
    } catch (e) {
      setErr(friendly((e as Error).message || "Something went wrong."));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setErr("");
    const { error } = await supabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setErr(friendly(error.message));
  };

  const title = {
    signin: "Welcome back",
    signup: "Start your journal",
    forgot: "Reset your password",
    reset: "Choose a new password",
  }[mode];

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark" />
          Inkwell
        </div>
        <h1>{title}</h1>
        <p className="auth-sub">
          {mode === "forgot"
            ? "We’ll email you a link to set a new password."
            : mode === "reset"
              ? "Enter a new password for your account."
              : "Your entries sync privately across your devices."}
        </p>

        {(mode === "signin" || mode === "signup") && (
          <>
            <button className="btn google" onClick={google} type="button">
              <IconGoogle size={16} /> Continue with Google
            </button>
            <div className="auth-or">
              <span>or</span>
            </div>
          </>
        )}

        <form onSubmit={submit} className="auth-form">
          {mode !== "reset" && (
            <input
              id="auth-email"
              className="field"
              type="email"
              placeholder="Email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
          {mode !== "forgot" && (
            <input
              id="auth-password"
              className="field"
              type="password"
              placeholder={mode === "signin" ? "Password" : "Password (8+ characters)"}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          {err && <div className="form-error">{err}</div>}
          {info && <div className="form-info">{info}</div>}
          <button className="btn" disabled={busy}>
            {busy
              ? "One moment…"
              : { signin: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Save password" }[mode]}
          </button>
        </form>

        <div className="auth-links">
          {mode === "signin" && (
            <>
              <button className="link-btn" onClick={() => go("forgot")}>
                Forgot password?
              </button>
              <button className="link-btn" onClick={() => go("signup")}>
                Create an account
              </button>
            </>
          )}
          {mode === "signup" && (
            <button className="link-btn" onClick={() => go("signin")}>
              Already have an account? Sign in
            </button>
          )}
          {mode === "forgot" && (
            <button className="link-btn" onClick={() => go("signin")}>
              Back to sign in
            </button>
          )}
        </div>
      </div>
      <p className="auth-foot">Locked entries are encrypted on your device. Only you hold the passphrase.</p>
    </div>
  );
}
