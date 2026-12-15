"use client";
import { useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
export function LegacyLogin() {
  const inFlight = useRef(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    router = useRouter();
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      inFlight.current = false;
      setBusy(false);
      setError("");
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (inFlight.current) return;
        inFlight.current = true;
        setError("");
        setBusy(true);
        const f = new FormData(e.currentTarget);
        let navigating = false;
        try {
          const r = await signIn("credentials", {
            email: f.get("email"),
            password: f.get("password"),
            redirect: false,
          });
          if (!r?.ok || r.error)
            setError(
              "Akun tidak dapat masuk. Gunakan Google atau hubungi administrator.",
            );
          else {
            router.replace("/auth/continue");
            navigating = true;
          }
        } catch {
          setError("Layanan login belum tersedia.");
        } finally {
          if (!navigating) {
            inFlight.current = false;
            setBusy(false);
          }
        }
      }}
    >
      <label>
        Email
        <input name="email" type="email" required autoComplete="username" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          maxLength={72}
          autoComplete="current-password"
        />
      </label>
      {error && (
        <p role="alert" className="field-error my-3">
          {error}
        </p>
      )}
      <button className="btn primary w-full" disabled={busy} aria-busy={busy}>
        {busy ? "Memverifikasi…" : "Masuk akun lama"}
      </button>
    </form>
  );
}
