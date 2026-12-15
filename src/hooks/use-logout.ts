"use client";
import { useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
export function useLogout() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  const logout = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await signOut({ callbackUrl: "/login" });
    } catch {
      inFlight.current = false;
      setBusy(false);
      const message = "Logout belum berhasil. Silakan coba kembali.";
      setError(message);
      return message;
    }
  };
  return { busy, error, logout };
}
