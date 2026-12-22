import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import LoginPage from "@/app/(auth)/login/page";
import LandingPage from "@/app/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("next-auth/react", () => ({ signIn: async () => undefined }));

const text = (element: React.ReactElement) =>
  renderToStaticMarkup(element).replace(/<[^>]+>/g, " ").replace(/\S+@\S+|Demo\w+!123/g, "");

describe("páginas públicas em português", () => {
  beforeAll(() => {
    vi.stubEnv("DEMO_PROFILE_SWITCHER", "true");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["página inicial", () => text(<LandingPage />)],
    ["login", () => text(<LoginPage />)],
  ])("%s", (_name, render) => {
    const screen = render();
    expect(screen).toMatch(/Administrador[\s\S]*Gerente[\s\S]*Vendedor/);
    expect(screen).not.toMatch(
      /\b(admin|manager|seller|compare seller|allowlist|only|rate limit(ed)?|seed|headers|landing|tour)\b/i,
    );
  });
});
