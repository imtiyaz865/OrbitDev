import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { resolveApiBaseUrl } from "../../config/csp.js";
import { getSupabaseClient } from "../../services/supabase.js";

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
import "../../styles/admin.css";
import { useSeo } from '../../seo/useSeo.js';
import { gsap, runWithMotion, useGSAP } from '../../utils/gsap.js';

export function AdminLoginPage() {
  useSeo({ title: 'Admin sign in · The Orbit', robots: 'noindex, nofollow' })
  const pageRef = useRef(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get("next") || "";
  const safeNext = rawNext.startsWith("/admin") && !rawNext.startsWith("/admin/login") ? rawNext : "/admin";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [resetMode, setResetMode] = useState(false);
  const [resetMessage, setResetMessage] = useState("");

  useEffect(() => {
    try {
      const supabase = getSupabaseClient();
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) navigate(safeNext, { replace: true });
      });
    } catch {
      setConfigured(false);
    }
  }, [navigate, safeNext]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error?.message || "Unable to sign in.");
      }
      const session = payload.data?.session;
      if (!session?.access_token || !session?.refresh_token) {
        throw new Error("Sign-in did not create a session.");
      }
      const { error: sessionError } = await getSupabaseClient().auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
      if (sessionError) throw sessionError;
      navigate(safeNext, { replace: true });
    } catch (err) {
      setError(err.message || "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset(event) {
    event.preventDefault();
    setError("");
    setResetMessage("");

    if (!email.trim()) {
      setError("Please enter your email address first.");
      return;
    }

    setBusy(true);

    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/reset-password`,
        },
      );

      if (error) throw error;

      setResetMessage(
        "If an account exists for this email, a password reset link will be sent.",
      );
    } catch (err) {
      setError(err.message || "Unable to send the password reset email.");
    } finally {
      setBusy(false);
    }
  }

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return;
      gsap.from('.admin-login-aside > *', {
        y: 18,
        autoAlpha: 0,
        duration: 0.56,
        stagger: 0.08,
        clearProps: 'transform,opacity,visibility',
      });
      gsap.from('.admin-back, .admin-login-form > *', {
        y: 16,
        autoAlpha: 0,
        duration: 0.52,
        stagger: 0.05,
        clearProps: 'transform,opacity,visibility',
      });
    });
  }, { scope: pageRef });

  return (
    <main ref={pageRef} className="admin-login-page">
      <div className="admin-login-aside">
        <Link to="/" className="wordmark">
          <span className="admin-mark" aria-hidden="true"><img className="admin-mark-light" src="/brand/orbit-mark-light.png" alt="" /><img className="admin-mark-dark" src="/brand/orbit-mark-dark.png" alt="" /></span>
          <span>The Orbit</span>
        </Link>
        <div>
          <span className="admin-eyebrow">THE ORBIT · OPERATIONS</span>
          <h1>
            Gather the
            <br />
            <em>good stuff.</em>
          </h1>
        </div>
        <span className="admin-login-foot">
          A quieter way to bring the community together.
        </span>
      </div>
      <section className="admin-login-form-wrap">
        <Link to="/" className="admin-back">
          <ArrowLeft size={14} /> Back to the public site
        </Link>
        <form
          className="admin-login-form"
          onSubmit={resetMode ? handlePasswordReset : submit}
        >
          <span className="admin-eyebrow">PRIVATE WORKSPACE</span>
          <h2>Welcome back.</h2>
          <p>
            {resetMode
              ? "Enter your email and we’ll send you a secure reset link."
              : "Sign in to manage the weekend."}
          </p>
          <label>
            Email address
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          {!resetMode && (
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
          )}
          <button
            type="button"
            className="admin-forgot-password"
            onClick={() => {
              setError("");
              setResetMessage("");
              setResetMode(true);
            }}
          >
            Forgot password?
          </button>
          {error && (
            <p className="admin-form-error" role="alert">
              {error}
            </p>
          )}

          {resetMessage && (
            <p className="admin-form-hint" role="status">
              {resetMessage}
            </p>
          )}
          {!configured && (
            <p className="admin-form-hint">
              Check your Supabase configuration and owner account.
            </p>
          )}
          <button
            className="admin-primary-button"
            type="submit"
            disabled={busy}
          >
            {busy
              ? resetMode
                ? "Sending link…"
                : "Signing in…"
              : resetMode
                ? "Send reset link"
                : "Sign in"}
            <ArrowUpRight size={15} />
          </button>

          {resetMode && (
            <button
              type="button"
              className="admin-forgot-password"
              onClick={() => {
                setResetMode(false);
                setError("");
                setResetMessage("");
              }}
            >
              Back to sign in
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
