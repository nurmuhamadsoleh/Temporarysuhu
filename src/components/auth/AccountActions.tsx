"use client";
import { useLogout } from "@/hooks/use-logout";
export function AccountActions() {
  const { busy, error, logout } = useLogout();
  return (
    <>
      <button
        type="button"
        className="btn secondary mt-5"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void logout()}
      >
        Kembali ke Login
      </button>
      {error && (
        <p className="field-error mt-3" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
