import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
  resendConfirmation: vi.fn(),
}));
vi.mock("@/app/actions/auth", () => actions);
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const { LoginForm } = await import("./login/form");
const { RegisterForm } = await import("./register/form");
const { ForgotPasswordForm } = await import("./forgot-password/form");
const { ResetPasswordForm } = await import("./reset-password/form");
const { ResendConfirmationForm } = await import("@/components/auth/pending-email");

/** Each auth form with the autocomplete value every field must have. */
const FORMS: [string, ComponentType, Record<string, string>][] = [
  ["login", LoginForm, { email: "email", password: "current-password" }],
  [
    "register",
    RegisterForm,
    { name: "name", email: "email", password: "new-password", confirmPassword: "new-password" },
  ],
  ["forgot password", ForgotPasswordForm, { email: "email" }],
  [
    "reset password",
    ResetPasswordForm,
    { password: "new-password", confirmPassword: "new-password" },
  ],
  ["resend confirmation", ResendConfirmationForm, { email: "email" }],
];

function renderIn(locale: "tr" | "en", Form: ComponentType) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "tr" ? tr : en}>
      <Form />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe.each(["tr", "en"] as const)("auth forms in %s", (locale) => {
  it.each(FORMS)(
    "%s: every field has a visible label, a placeholder and the right autocomplete",
    (_, Form, fields) => {
      const { container } = renderIn(locale, Form);
      const inputs = [...container.querySelectorAll("input")];
      expect(inputs.map((input) => input.name).sort()).toEqual(Object.keys(fields).sort());
      for (const input of inputs) {
        const label = container.querySelector(`label[for="${input.id}"]`);
        expect(label?.textContent?.trim(), input.name).toBeTruthy();
        expect(input.placeholder.trim(), input.name).not.toBe("");
        // A placeholder is a hint, never the label repeated.
        expect(input.placeholder).not.toBe(label?.textContent);
        expect(input.getAttribute("autocomplete"), input.name).toBe(fields[input.name]);
      }
    },
  );
});

describe("error messages", () => {
  it("shows translated field errors and never a raw value", async () => {
    actions.signUp.mockResolvedValue({
      error: "invalidInput",
      fieldErrors: {
        password: ["passwordTooWeak"],
        confirmPassword: ["passwordMismatch"],
        name: ["Raw provider text"],
      },
    });
    renderIn("en", RegisterForm);
    fireEvent.submit(screen.getByRole("button", { name: en.auth.registerButton }).closest("form")!);
    await waitFor(() =>
      expect(screen.getByText(en.validation.passwordTooWeak)).toBeInTheDocument(),
    );
    expect(screen.getByText(en.validation.passwordMismatch)).toBeInTheDocument();
    expect(screen.queryByText("Raw provider text")).toBeNull();
    // The error is tied to its field for screen readers, next to the requirements hint.
    const password = screen.getByLabelText(en.auth.password);
    expect(password).toHaveAttribute("aria-invalid", "true");
    expect(password.getAttribute("aria-describedby")).toBe("password-error password-requirements");
  });

  it("maps sign-in failures to one message that does not reveal whether the account exists", async () => {
    actions.signIn.mockResolvedValue({ error: "invalidCredentials" });
    renderIn("tr", LoginForm);
    fireEvent.submit(screen.getByRole("button", { name: tr.auth.loginButton }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(tr.errors.invalidCredentials);
  });

  it("falls back to the generic message for an unknown code", async () => {
    actions.requestPasswordReset.mockResolvedValue({ error: "AuthApiError: something internal" });
    renderIn("en", ForgotPasswordForm);
    fireEvent.submit(screen.getByRole("button", { name: en.auth.sendResetLink }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.serverError);
  });
});
