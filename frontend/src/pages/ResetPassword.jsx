import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getSupabaseClient } from "../services/supabase.js";
import "../styles/admin.css";
import { useSeo } from '../seo/useSeo.js';
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js';

export default function ResetPassword() {
  useSeo({ title: 'Reset password · The Orbit', robots: 'noindex, nofollow' })
  const pageRef = useRef(null);
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function verifyRecoverySession() {
      const { data, error } = await getSupabaseClient().auth.getSession();

      if (!active) return;

      if (error || !data.session) {
        setMessage(
          "Reset link invalid ya expired hai. Please naya reset link request karein.",
        );
      } else {
        setReady(true);
      }

      setLoading(false);
    }

    verifyRecoverySession();

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");

    if (password.length < 8) {
      setMessage("Password kam se kam 8 characters ka hona chahiye.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Dono passwords match nahi kar rahe.");
      return;
    }

    setSaving(true);

    const { error } = await getSupabaseClient().auth.updateUser({
      password,
    });

    setSaving(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage("Password successfully update ho gaya!");

    setTimeout(async () => {
      await getSupabaseClient().auth.signOut();
      navigate("/admin", { replace: true });
    }, 1500);
  }

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return;
      gsap.from('section', {
        y: 20,
        scale: 0.98,
        autoAlpha: 0,
        duration: 0.55,
        clearProps: 'transform,opacity,visibility',
      });
    });
  }, { scope: pageRef });

  return (
    <main ref={pageRef} className="min-h-screen flex items-center justify-center bg-[#080A18] px-5 py-12 text-[#F5F7FA]">
      <section className="w-full max-w-md rounded-xl border border-white/10 bg-[#0D1530] p-7 sm:p-9">
        <p className="mb-3 text-[11px] font-medium uppercase tracking-[2px] text-[#55D6DF]">
          The Orbit · Account Recovery
        </p>

        <h1 className="text-3xl font-normal tracking-tight text-[#F5F7FA]">
          Set a new password<span className="text-[#55D6DF]">.</span>
        </h1>

        <p className="mt-3 text-sm leading-6 text-[#A4AFCA]">
          Choose a new password for your administrator account.
        </p>

        {loading ? (
          <p className="mt-7 text-sm text-[#A4AFCA]">
            Verifying your recovery link...
          </p>
        ) : !ready ? (
          <div className="mt-6">
            <p className="text-sm leading-6 text-[#91E9DF]">{message}</p>

            <button
              type="button"
              onClick={() => navigate("/admin")}
              className="mt-5 w-full rounded-lg border border-white/15 bg-[#080A18] px-4 py-3 text-sm font-medium text-[#F5F7FA] transition hover:border-[#55D6DF] hover:text-[#55D6DF]"
            >
              Return to login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label
                htmlFor="new-password"
                className="mb-2 block text-sm font-medium text-[#F5F7FA]"
              >
                New password
              </label>

              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#080A18] px-4 py-3 text-sm text-[#F5F7FA] outline-none transition focus:border-[#55D6DF]"
                placeholder="At least 8 characters"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="mb-2 block text-sm font-medium text-[#F5F7FA]"
              >
                Confirm new password
              </label>

              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#080A18] px-4 py-3 text-sm text-[#F5F7FA] outline-none transition focus:border-[#55D6DF]"
                placeholder="Enter password again"
              />
            </div>

            {message && (
              <p role="status" className="text-sm leading-5 text-[#A4AFCA]">
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-[#F5F7FA] px-4 py-3 text-sm font-medium text-[#080A18] transition hover:bg-[#91E9DF] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Updating password..." : "Update password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
