import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./supabase";

export type Status = "issued" | "awaiting" | "partial" | "paid" | "refunded";
export type Profile = { id: string; full_name: string; role: "manager" | "owner" };
export type Client = { id: string; name: string; phone: string | null; manager_id: string };
export type Invoice = {
  id: string;
  number: number;
  client_id: string;
  client_name: string;
  client_phone: string | null;
  manager_id: string;
  manager_name: string | null;
  description: string;
  amount: number;
  paid: number;
  balance: number;
  status: Status;
  due_on: string;
  days_overdue: number;
  refund_reason: string | null;
  refunded_at: string | null;
};
export type Payment = { id: string; amount: number; paid_on: string; voided_at: string | null };

function unwrap<T>({ data, error }: { data: T; error: { code?: string; message: string } | null }) {
  if (error?.code === "22P02") notFound(); // некоректний id в адресі
  if (error) throw new Error(error.message);
  return data;
}

export const currentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await db();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  return unwrap(await supabase.from("profiles").select("*").eq("id", data.claims.sub).maybeSingle());
});

export async function requireProfile() {
  return (await currentProfile()) ?? redirect("/login");
}

/** Власник отримує всіх, менеджер лише себе: так вирішує база. */
export async function getProfiles(): Promise<Profile[]> {
  return unwrap(await (await db()).from("profiles").select("*").order("full_name")) ?? [];
}

export async function getClients(managerId?: string): Promise<Client[]> {
  let query = (await db()).from("clients").select("id, name, phone, manager_id").order("name");
  if (managerId) query = query.eq("manager_id", managerId);
  return unwrap(await query) ?? [];
}

export async function getClient(id: string): Promise<Client> {
  const query = (await db()).from("clients").select("id, name, phone, manager_id").eq("id", id);
  return unwrap(await query.maybeSingle()) ?? notFound();
}

export async function getInvoices(
  filter: { managerId?: string; clientId?: string; status?: Status; unpaid?: boolean } = {},
): Promise<Invoice[]> {
  let query = (await db()).from("invoice_overview").select("*");
  if (filter.managerId) query = query.eq("manager_id", filter.managerId);
  if (filter.clientId) query = query.eq("client_id", filter.clientId);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.unpaid) query = query.gt("balance", 0);
  return unwrap(await query.order("due_on", { ascending: filter.unpaid ?? false }).order("number")) ?? [];
}

export async function getInvoice(id: string): Promise<{ invoice: Invoice; payments: Payment[] }> {
  const supabase = await db();
  const [invoice, payments] = await Promise.all([
    supabase.from("invoice_overview").select("*").eq("id", id).maybeSingle(),
    supabase.from("payments").select("id, amount, paid_on, voided_at").eq("invoice_id", id)
      .order("paid_on", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  return { invoice: unwrap(invoice) ?? notFound(), payments: unwrap(payments) ?? [] };
}
