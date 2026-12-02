import { signInInputSchema } from "@prism/shared";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { type SyntheticEvent, useRef, useState } from "react";
import { Brand } from "../../components/brand";
import { Button } from "../../components/ui/button";
import { TextField } from "../../components/ui/text-field";
import { signIn } from "./auth-api";
import { signInErrorMessage } from "./sign-in-messages";

interface FieldErrors {
  email?: string;
  password?: string;
}

export interface LoginPageProps {
  /** Called once the session cookie is set. */
  onSignedIn: () => Promise<void>;
}

/** Sign-in screen (maquettes D-Connexion and M-Connexion). */
export function LoginPage({ onSignedIn }: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const parsed = signInInputSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if ((field === "email" || field === "password") && !next[field]) {
          next[field] = issue.message;
        }
      }
      setErrors(next);
      (next.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setErrors({});
    setSubmitting(true);
    const result = await signIn(parsed.data);
    if (result.ok) {
      await onSignedIn();
      return;
    }
    setSubmitting(false);
    setErrors({ password: signInErrorMessage(result) });
    passwordRef.current?.select();
  }

  return (
    <main className="relative isolate grid min-h-dvh overflow-hidden bg-bg p-3 max-md:items-end md:place-items-center md:p-6">
      {/* Pearly halo: decoration only, never behind text (the card sits on glass). */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 -right-32 size-[560px] rounded-full bg-holo opacity-35 blur-[60px]" />
        <div className="absolute -bottom-48 -left-40 size-[520px] rounded-full bg-holo opacity-20 blur-[80px]" />
      </div>

      <form
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        aria-labelledby="login-title"
        className="flex w-full flex-col gap-4 rounded-2xl bg-glass-fill p-6 text-fg shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150 md:w-[420px] md:gap-[18px] md:p-9"
      >
        <Brand />
        <div className="flex flex-col gap-1">
          <h1 id="login-title" className="text-2xl leading-tight font-bold tracking-[-0.02em]">
            Bon retour
          </h1>
          <p className="text-sm text-muted">Connecte-toi pour retrouver tes photos.</p>
        </div>

        <TextField
          ref={emailRef}
          label="Email"
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          error={errors.email}
          leading={<Mail aria-hidden="true" className="size-4 flex-none" />}
          size="lg"
        />

        <TextField
          ref={passwordRef}
          label="Mot de passe"
          type={showPassword ? "text" : "password"}
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          error={errors.password}
          leading={<Lock aria-hidden="true" className="size-4 flex-none" />}
          trailing={
            <Button
              variant="ghost"
              size="sm"
              icon
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              aria-pressed={showPassword}
              className="-mr-1.5"
              onClick={() => {
                setShowPassword((shown) => !shown);
              }}
            >
              {showPassword ? (
                <EyeOff aria-hidden="true" className="size-4" />
              ) : (
                <Eye aria-hidden="true" className="size-4" />
              )}
            </Button>
          }
          size="lg"
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={submitting}
          loadingLabel="Connexion…"
          className="max-md:h-[50px]"
        >
          Se connecter
        </Button>
        <p className="text-center text-[12.5px] text-muted">
          Pas de compte ? Demande à l&apos;administrateur d&apos;en créer un.
        </p>
      </form>
    </main>
  );
}
