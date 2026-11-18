"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEnvoi(true);
    setErreur(null);

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setErreur(
        error.code === "invalid_credentials"
          ? "Email ou mot de passe incorrect."
          : error.message,
      );
      setEnvoi(false);
      return;
    }

    router.replace("/dashboard");
  }

  const champ =
    "mt-2 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900 outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50 dark:focus:border-neutral-300";

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <form onSubmit={handleSubmit} className="w-full max-w-sm">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
          Connexion
        </h1>

        <label className="mt-8 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={champ}
          />
        </label>

        <label className="mt-4 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
          Mot de passe
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={champ}
          />
        </label>

        {erreur && (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {erreur}
          </p>
        )}

        <button
          type="submit"
          disabled={envoi}
          className="mt-6 w-full rounded-md bg-neutral-900 px-4 py-2 font-medium text-white disabled:opacity-50 dark:bg-neutral-50 dark:text-neutral-900"
        >
          {envoi ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </main>
  );
}
