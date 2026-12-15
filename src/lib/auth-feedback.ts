const messages: Record<string, string> = {
  OAuthSignin:
    "Koneksi ke Google belum dapat dimulai. Coba lagi atau hubungi administrator.",
  OAuthCallback:
    "Login Google belum dapat diverifikasi. Coba lagi atau hubungi administrator.",
  AccessDenied:
    "Akses akun belum tersedia. Hubungi administrator untuk memeriksa status akun.",
  Configuration: "Layanan login belum tersedia. Hubungi administrator.",
  SessionRequired: "Silakan masuk untuk melanjutkan.",
};
export function authErrorCode(code: unknown) {
  return typeof code === "string" && Object.hasOwn(messages, code)
    ? code
    : "Default";
}
export function authErrorMessage(code?: string) {
  const safeCode = authErrorCode(code);
  return safeCode !== "Default"
    ? messages[safeCode]
    : "Login belum dapat diselesaikan. Coba lagi atau hubungi administrator.";
}

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function localGoogleAuthUrl(
  current: URL,
  developmentOrigin?: string,
): URL | undefined {
  if (!developmentOrigin || !loopback.has(current.hostname)) return;
  const target = new URL(developmentOrigin);
  if (
    !loopback.has(target.hostname) ||
    target.protocol !== current.protocol ||
    target.port !== current.port ||
    target.hostname === current.hostname
  )
    return;

  // NextAuth writes its OAuth cookies on the host that starts sign-in.
  target.pathname = current.pathname;
  target.search = current.search;
  return target;
}
