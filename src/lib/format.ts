import type { Status } from "./data";

export const STATUS: Record<Status, string> = {
  issued: "Виставлено",
  awaiting: "Очікуємо",
  partial: "Частково оплачено",
  paid: "Оплачено",
  refunded: "Повернення",
};

export function money(value: number) {
  const digits = Number.isInteger(value) ? 0 : 2;
  return `${new Intl.NumberFormat("uk-UA", { minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(value)} ₴`;
}

/** Додає в копійках, щоб не накопичувалась похибка дробових чисел. */
export function sum(values: number[]) {
  return values.reduce((total, v) => total + Math.round(v * 100), 0) / 100;
}

export function date(iso: string) {
  return new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))
    .replace(/\s*р\.$/, "");
}

/** Сьогодні за Києвом у форматі РРРР-ММ-ДД. */
export function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date());
}

function plural(n: number, one: string, few: string, many: string) {
  const rule = new Intl.PluralRules("uk").select(n);
  return `${n} ${rule === "one" ? one : rule === "few" ? few : many}`;
}
export const days = (n: number) => plural(n, "день", "дні", "днів");
export const invoicesCount = (n: number) => plural(n, "рахунок", "рахунки", "рахунків");
export const clientsCount = (n: number) => plural(n, "клієнт", "клієнти", "клієнтів");

export function dueLabel(invoice: { due_on: string; days_overdue: number }) {
  if (invoice.days_overdue > 0) return `${days(invoice.days_overdue)} прострочки`;
  return invoice.due_on === today() ? "строк сьогодні" : "строк не настав";
}
