import { redirect } from "next/navigation";
import { ActionForm } from "@/components/forms";
import { Field } from "@/components/ui";
import { login } from "@/lib/actions";
import { currentProfile } from "@/lib/data";

export default async function LoginPage() {
  if (await currentProfile()) redirect("/");
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center px-4 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Облік оплат</h1>
      <p className="mt-2 mb-8 text-muted">Хто винен, скільки і відколи.</p>
      <ActionForm action={login} submit="Увійти">
        <Field label="Пошта"><input className="field" name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Пароль"><input className="field" name="password" type="password" autoComplete="current-password" required /></Field>
      </ActionForm>
    </main>
  );
}
