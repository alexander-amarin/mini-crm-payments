"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "./data";
import { db } from "./supabase";

export type Result = { error?: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** «1 250,50» → «1250.50». Рядок, а не число: копійки рахує база. */
function amount(form: FormData) {
  const value = text(form, "amount").replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? value : null;
}

function finish(error: { code?: string; message: string } | null): Result {
  if (error) {
    // P0001: зрозуміле повідомлення з наших функцій у базі. Решту не показуємо.
    if (error.code === "P0001") return { error: error.message };
    console.error(error);
    return { error: "Не вдалося зберегти. Перевірте дані та спробуйте ще раз." };
  }
  revalidatePath("/", "layout");
  return {};
}

const BAD_AMOUNT = "Вкажіть суму більше нуля, наприклад 1250,50";
const NOT_FOUND = { message: "Запис недоступний", code: "P0001" };

export async function login(form: FormData): Promise<Result> {
  const { error } = await (await db()).auth.signInWithPassword({
    email: text(form, "email"),
    password: String(form.get("password") ?? ""),
  });
  if (error) {
    return { error: error.status === 400 ? "Невірна пошта або пароль" : "Вхід тимчасово недоступний, спробуйте за хвилину" };
  }
  redirect("/");
}

export async function logout() {
  await (await db()).auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function saveClient(form: FormData): Promise<Result> {
  const profile = await requireProfile();
  const id = text(form, "id");
  const name = text(form, "name");
  if (!name) return { error: "Вкажіть назву клієнта" };
  const values = {
    name,
    phone: text(form, "phone") || null,
    manager_id: profile.role === "owner" ? text(form, "manager_id") : profile.id,
  };
  const clients = (await db()).from("clients");
  if (!id) return finish((await clients.insert(values)).error);
  const { data, error } = await clients.update(values).eq("id", id).select("id");
  return finish(error ?? (data.length ? null : NOT_FOUND));
}

export async function saveInvoice(form: FormData): Promise<Result> {
  await requireProfile();
  const id = text(form, "id");
  const value = amount(form);
  if (!value) return { error: BAD_AMOUNT };
  if (!text(form, "due_on")) return { error: "Вкажіть строк оплати" };
  const values = { amount: value, due_on: text(form, "due_on"), description: text(form, "description") };
  const invoices = (await db()).from("invoices");
  if (!id) return finish((await invoices.insert({ ...values, client_id: text(form, "client_id") })).error);
  const { data, error } = await invoices.update(values).eq("id", id).select("id");
  return finish(error ?? (data.length ? null : NOT_FOUND));
}

export async function setState(form: FormData): Promise<Result> {
  await requireProfile();
  const state = text(form, "state") === "awaiting" ? "awaiting" : "issued";
  const { data, error } = await (await db()).from("invoices").update({ state }).eq("id", text(form, "id")).select("id");
  return finish(error ?? (data.length ? null : NOT_FOUND));
}

export async function addPayment(form: FormData): Promise<Result> {
  await requireProfile();
  const value = amount(form);
  if (!value) return { error: BAD_AMOUNT };
  const { error } = await (await db()).rpc("add_payment", {
    p_invoice: text(form, "id"),
    p_amount: value,
    p_paid_on: text(form, "paid_on") || null,
  });
  return finish(error);
}

export async function voidPayment(form: FormData): Promise<Result> {
  await requireProfile();
  return finish((await (await db()).rpc("void_payment", { p_payment: text(form, "id") })).error);
}

export async function refundInvoice(form: FormData): Promise<Result> {
  await requireProfile();
  const { error } = await (await db()).rpc("refund_invoice", {
    p_invoice: text(form, "id"),
    p_reason: text(form, "reason"),
  });
  return finish(error);
}
