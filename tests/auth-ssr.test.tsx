import { expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
vi.mock("next-auth/react", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
import { AuthFrame } from "@/components/auth/AuthFrame";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { LegacyLogin } from "@/components/auth/LegacyLogin";
import { AccountActions } from "@/components/auth/AccountActions";
it.each([true, false])(
  "renders deterministic auth HTML with configured=%s",
  (configured) => {
    const tree = (
      <AuthFrame>
        <GoogleButton configured={configured} />
        <LegacyLogin />
        <AccountActions />
      </AuthFrame>
    );
    const first = renderToString(tree);
    expect(renderToString(tree)).toBe(first);
    expect(first).toContain("login-story");
    expect(first).toContain("login-form");
    expect(first).toContain("Masuk dengan Google");
    expect(first).toContain("Masuk akun lama");
    expect(first).not.toMatch(
      /bis_skin_checked|bis_register|__processed_|suppressHydrationWarning/,
    );
    expect(first).not.toContain('aria-busy="true"');
  },
);
