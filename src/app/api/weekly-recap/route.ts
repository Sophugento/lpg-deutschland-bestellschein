// Weekly recap email (Thursday 18:00, German time): orders from last Thursday 18:00 to now
// for Germany and Austria together, plus the running total for the current month.
// Called by the Vercel cron (see vercel.json) — protected by CRON_SECRET.
//   ?test=1    → sends the email to the test address only, subject prefixed with [TEST]
//   ?preview=1 → returns the email HTML, sends nothing
//   ?force=1   → skips the "is it Thursday 18:00?" check
import { NextRequest, NextResponse } from "next/server";
import { listOrders, OrderRecord } from "@/lib/orderStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TZ = "Europe/Berlin";
const TO = "luc.bourguignon@lpgswitzerland.com";
const CC = "sophie.hugentobler@lpgswitzerland.com";
const TEST_TO = "sophie.hugentobler@lpgswitzerland.com";
const LABEL = "Allemagne / Autriche";
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// ── Local time helpers ────────────────────────────────────────────────
function localParts(d: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, weekday: p.weekday as string };
}
/** Local date/time → UTC Date */
function localToUtc(y: number, m: number, d: number, h = 0): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, h));
  const p = localParts(guess);
  const offsetMs = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess.getTime();
  return new Date(guess.getTime() - offsetMs);
}
/** Most recent Thursday 18:00 (local time) at least one hour before `now` */
function previousThursday18(now: Date): Date {
  const ref = new Date(now.getTime() - 3600_000);
  for (let i = 0; i < 8; i++) {
    const day = new Date(ref.getTime() - i * 86400_000);
    const p = localParts(day);
    if (p.weekday !== "Thu") continue;
    const t = localToUtc(p.y, p.m, p.d, 18);
    if (t <= ref) return t;
  }
  return new Date(now.getTime() - 7 * 86400_000);
}
const fmtDay = (d: Date) => new Intl.DateTimeFormat("fr-CH", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
const fmtDateTime = (d: Date) => new Intl.DateTimeFormat("fr-CH", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);

// ── Numbers ───────────────────────────────────────────────────────────
function eur(n: number) {
  const [int, dec] = n.toFixed(2).split(".");
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec} €`;
}
function stats(orders: OrderRecord[]) {
  const ca = orders.reduce((s, o) => s + o.subtotal, 0);
  return { count: orders.length, ca, avg: orders.length ? ca / orders.length : 0 };
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function isTestOrder(o: OrderRecord) {
  return /test/i.test(`${o.company} ${o.name} ${o.city}`);
}

/** Orders placed by LPG colleagues: LPG email, LPG as company, or no company at the LPG office postal code (Frankfurt) */
function isInternalOrder(o: OrderRecord) {
  const company = o.company.trim();
  return (
    !!o.internal ||
    /^lpg[\s-]*(deutschland|germany|switzerland|systems)?[\s-]*(gmbh)?$/i.test(company) ||
    (o.postalCode === "60322" && (!company || /lpg/i.test(company)))
  );
}

// ── Email ─────────────────────────────────────────────────────────────
const LOGO_URL = "https://lpg-deutschland-bestellschein-de.vercel.app/lpg-mail-logo.png";
const F = "font-family:Arial,Helvetica,sans-serif";
const INK = "#2d2020";
const MUTED = "#8a7a74";
const LINE = "#ece4e1";
const PINK = "#bf7585";

const fmtRow = (d: Date) => {
  const day = new Intl.DateTimeFormat("fr-CH", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("fr-CH", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
  return `${day} · ${time}`;
};

function weekKpis(s: ReturnType<typeof stats>) {
  const cell = (label: string, value: string, last = false) => `
    <td class="kc" width="33%" valign="top" style="padding:18px 16px;${last ? "" : `border-right:1px solid ${LINE};`}${F}">
      <div style="font-size:11px;line-height:14px;color:${MUTED};text-transform:uppercase;letter-spacing:1px;font-weight:bold">${label}</div>
      <div class="kv" style="padding-top:8px;font-size:26px;line-height:30px;font-weight:bold;color:${INK};white-space:nowrap">${value}</div>
    </td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid ${LINE};border-top:3px solid #d598aa">
    <tr>${cell("Commandes", String(s.count))}${cell("CA HT", eur(s.ca))}${cell("Panier moyen", s.count ? eur(s.avg) : "—", true)}</tr>
  </table>`;
}

function monthKpis(s: ReturnType<typeof stats>, monthLabel: string) {
  const item = (label: string, value: string) =>
    `<td class="mi" style="padding:0 20px 0 0;${F};font-size:13px;line-height:18px;color:${MUTED};white-space:nowrap">${label}&nbsp; <strong style="color:${INK};font-size:15px">${value}</strong></td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f7f4f3">
    <tr><td style="padding:14px 16px">
      <div style="${F};font-size:11px;line-height:14px;color:${PINK};text-transform:uppercase;letter-spacing:1px;font-weight:bold;padding-bottom:8px">Cumul ${monthLabel}</div>
      <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>
        ${item("Commandes", String(s.count))}${item("CA HT", eur(s.ca))}${item("Panier moyen", s.count ? eur(s.avg) : "—")}
      </tr></table>
    </td></tr>
  </table>`;
}

const sectionTitle = (t: string) =>
  `<div style="${F};font-size:11px;line-height:14px;color:${PINK};text-transform:uppercase;letter-spacing:1px;font-weight:bold;padding:0 0 10px">${t}</div>`;

function buildRecapHtml(opts: { label: string; from: Date; to: Date; week: OrderRecord[]; month: OrderRecord[]; monthLabel: string; test: boolean }) {
  const { label, from, to, week, month, monthLabel, test } = opts;
  const th = (t: string, right = false, cls = "") =>
    `<th${cls ? ` class="${cls}"` : ""} align="${right ? "right" : "left"}" style="padding:9px 10px;${F};font-size:11px;color:${MUTED};text-transform:uppercase;letter-spacing:0.5px;font-weight:bold;background:#f7f4f3;border-bottom:1px solid ${LINE}">${t}</th>`;
  const td = (t: string, opts: { right?: boolean; muted?: boolean; bold?: boolean; cls?: string } = {}) =>
    `<td${opts.cls ? ` class="${opts.cls}"` : ""} align="${opts.right ? "right" : "left"}" valign="top" style="padding:10px;${F};font-size:13px;line-height:18px;color:${opts.muted ? MUTED : INK};${opts.bold ? "font-weight:bold;" : ""}border-bottom:1px solid ${LINE};${opts.right || opts.muted ? "white-space:nowrap;" : ""}">${t}</td>`;
  const rows = week
    .map((o) =>
      `<tr>${td(fmtRow(new Date(o.createdAt)), { muted: true })}${td(`<strong>${esc(o.company || o.name)}</strong>`)}${td(esc(`${o.postalCode} ${o.city}`.trim()) || "—", { cls: "loc" })}${td(eur(o.subtotal), { right: true })}</tr>`)
    .join("");
  const table = week.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
        <tr>${th("Date")}${th("Client")}${th("Localité", false, "loc")}${th("Montant HT", true)}</tr>
        ${rows}
        <tr>
          <td colspan="2" style="padding:12px 10px;${F};font-size:13px;font-weight:bold;color:${INK};border-top:2px solid ${INK}">Total semaine</td>
          <td class="loc" style="border-top:2px solid ${INK}"></td>
          <td align="right" style="padding:12px 10px;${F};font-size:13px;font-weight:bold;color:${INK};border-top:2px solid ${INK};white-space:nowrap">${eur(stats(week).ca)}</td>
        </tr>
      </table>`
    : `<p style="margin:0;padding:16px;${F};font-size:13px;color:${MUTED};font-style:italic;background:#f7f4f3">Aucune commande cette semaine.</p>`;

  const period = `Du ${fmtDay(from)} 18:00 au ${fmtDay(to)} ${fmtDateTime(to).slice(-5)}`;

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Overview - Cosmétiques | ${label}</title>
<style>
  @media only screen and (max-width:600px) {
    .px { padding-left:18px !important; padding-right:18px !important; }
    .kc { display:block !important; width:auto !important; border-right:0 !important; border-bottom:1px solid ${LINE} !important; padding:12px 14px !important; }
    .kv { font-size:22px !important; line-height:26px !important; padding-top:4px !important; }
    .mi { display:block !important; padding:2px 0 !important; }
    .period, .loc { display:none !important; }
    .pm { display:block !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#f7f4f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4f3">
  <tr><td align="center" style="padding:32px 12px">
    <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#ffffff;border-collapse:collapse">
      ${test ? `<tr><td style="background:#fff3cd;padding:8px 36px;${F};font-size:12px;font-weight:bold;color:#7a5b00" class="px">TEST — cet e-mail n'a été envoyé qu'à Sophie</td></tr>` : ""}
      <tr><td class="px" style="padding:28px 36px 24px;border-bottom:1px solid ${LINE}">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
          <td width="64" valign="middle" style="padding-right:18px"><img src="${LOGO_URL}" width="56" height="56" alt="LPG" style="display:block;border:0;width:56px;height:56px"></td>
          <td valign="middle" style="${F}">
            <div style="font-size:22px;line-height:28px;font-weight:bold;color:${INK}">Overview - Cosmétiques</div>
            <div style="padding-top:3px;font-size:14px;line-height:20px;color:${PINK};font-weight:bold">${label}</div>
            <div class="pm" style="display:none;padding-top:4px;font-size:12px;line-height:16px;color:${MUTED}">${period}</div>
          </td>
          <td class="period" valign="middle" align="right" style="${F};font-size:12px;line-height:17px;color:${MUTED}">${period.replace(" au ", "<br>au ")}</td>
        </tr></table>
      </td></tr>
      <tr><td class="px" style="padding:28px 36px 0;${F};font-size:14px;line-height:21px;color:${INK}">
        Bonjour Luc,<br>voici les commandes cosmétiques reçues via le bon de commande cette semaine.
      </td></tr>
      <tr><td class="px" style="padding:24px 36px 0">${sectionTitle("Cette semaine")}${weekKpis(stats(week))}</td></tr>
      <tr><td class="px" style="padding:12px 36px 0">${monthKpis(stats(month), monthLabel)}</td></tr>
      <tr><td class="px" style="padding:32px 36px 0">${sectionTitle(`Détail de la semaine (${week.length})`)}${table}</td></tr>
      <tr><td class="px" style="padding:28px 36px 32px;${F};font-size:11px;line-height:16px;color:${MUTED}">
        CA = montant HT des produits, hors frais de port, remises déduites, d'après les bons de commande envoyés (Allemagne et Autriche). Commandes internes LPG exclues.
      </td></tr>
    </table>
    <div style="${F};font-size:11px;color:${MUTED};padding-top:14px">LPG · Frankfurt</div>
  </td></tr>
</table>
</body></html>`;
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const test = req.nextUrl.searchParams.get("test") === "1";
  const preview = req.nextUrl.searchParams.get("preview") === "1";
  const force = test || preview || req.nextUrl.searchParams.get("force") === "1";
  const now = new Date();
  const ln = localParts(now);

  // The cron fires at 16:00 and 17:00 UTC so that one of them is 18:00 in Germany (summer/winter time)
  if (!force && !(ln.weekday === "Thu" && ln.h === 18)) {
    return NextResponse.json({ skipped: true, local: `${ln.weekday} ${ln.h}h` });
  }

  const from = previousThursday18(now);
  const monthStart = localToUtc(ln.y, ln.m, 1);
  const monthLabel = `${MONTHS[ln.m - 1]} ${ln.y}`;
  const orders = (await listOrders(from < monthStart ? from : monthStart, now)).filter((o) => !isTestOrder(o) && !isInternalOrder(o));
  const week = orders.filter((o) => new Date(o.createdAt) >= from);
  const month = orders.filter((o) => new Date(o.createdAt) >= monthStart);
  const html = buildRecapHtml({ label: LABEL, from, to: now, week, month, monthLabel, test });
  if (preview) return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "RESEND_API_KEY manquante" }, { status: 500 });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `LPG Deutschland <${process.env.ORDER_EMAIL || "customer.de@lpgdeutschland.com"}>`,
      to: [test ? TEST_TO : TO],
      ...(test ? {} : { cc: [CC] }),
      subject: `${test ? "[TEST] " : ""}Overview - Cosmétiques | ${LABEL}`,
      html,
    }),
  });
  if (!res.ok) {
    const error = await res.text();
    console.error("weekly-recap failed:", res.status, error);
    return NextResponse.json({ error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, from: from.toISOString(), to: now.toISOString(), week: stats(week), month: stats(month) });
}
