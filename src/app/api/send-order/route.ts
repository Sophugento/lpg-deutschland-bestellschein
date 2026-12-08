import { NextRequest, NextResponse } from "next/server";
import { isValidPromo, normalizePromo } from "@/lib/promo";
import { saveOrder } from "@/lib/orderStore";
import { BF_CATEGORIES, blackFridayDiscount } from "@/lib/blackFriday";
import { SHIPPING_COST, FREE_SHIPPING_THRESHOLD } from "@/data/products";

interface OrderLine {
  ref: string;
  name: string;
  type: string;
  size: string;
  qty: number;
  unitPrice: number;
  retailPrice?: number;
  category?: string;
  freeQty: number;
  lineTotal: number;
  description?: string;
  gift?: string;
  refsPaid?: string;
  refsFree?: string;
}

interface Address {
  company: string;
  address: string;
  postalCode: string;
  city: string;
}

interface ContactInfo {
  firstName: string;
  lastName: string;
  company: string;
  address: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
  notes: string;
  sameDelivery: boolean;
}

interface OrderPayload {
  contact: ContactInfo;
  deliveryAddress: Address;
  orderLines: OrderLine[];
  subtotal: number;
  shipping: number;
  total: number;
  promoCode?: string | null;
  bfDiscount?: number;
}

function eur(n: number) {
  return n.toFixed(2).replace(".", ",") + " €";
}

function buildHtml(payload: OrderPayload): string {
  const { contact, deliveryAddress, orderLines, subtotal, shipping, total, promoCode, bfDiscount = 0 } = payload;
  const date = new Date().toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const labels = {
    title: "Bestellschein",
    date: `Datum: ${date}`,
    coord: "Kontaktdaten",
    delivery: "Lieferadresse",
    order: "Bestellung",
    ref: "Ref.",
    product: "Produkt",
    qty: "Anz.",
    unit: "E.P.",
    total: "Total",
    subtotal: "Zwischensumme",
    shipping: "Porto",
    shippingFree: "Gratis",
    grandTotal: "Total",
    totalTTC: "Total inkl. MwSt. (19%)",
    notes: "Bemerkungen",
    name: "Name",
    studio: "Firma / Studio",
    addr: "Adresse",
    email: "E-Mail",
    phone: "Tel.",
    typeRevente: "Verkauf",
    typeCabine: "Professionell",
    typeRecharge: "Nachfüllung",
  };

  const sameDelivery = contact.sameDelivery;
  const deliveryHtml = sameDelivery
    ? `<tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.delivery}</td><td style="font-size:13px">Gleich</td></tr>`
    : `<tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.delivery}</td><td style="font-size:13px">${deliveryAddress.company ? deliveryAddress.company + "<br>" : ""}${deliveryAddress.address}<br>${deliveryAddress.postalCode} ${deliveryAddress.city}</td></tr>`;

  const typeLabel = (type: string) => {
    if (type === "revente") return labels.typeRevente;
    if (type === "professionnel") return labels.typeCabine;
    if (type === "recharge") return labels.typeRecharge;
    return "";
  };

  const rows = orderLines.map((l) => {
    const tl = typeLabel(l.type);
    const detail = [tl, l.size].filter(Boolean).join(" – ");
    const descHtml = l.type === "offre" && (l.description || l.gift)
      ? `${l.description ? `<br><span style="font-size:11px;color:#bba8a1;font-weight:400">${l.description}</span>` : ""}${l.gift ? `<br><span style="font-size:11px;color:#d598aa;font-weight:400">🎁 ${l.gift}</span>` : ""}`
      : "";
    // Internal only: article refs the order desk enters for this offer
    const refsHtml = l.type === "offre" && (l.refsPaid || l.refsFree)
      ? `<div style="margin-top:6px;padding:6px 8px;background:#fff8e6;border-left:3px solid #f5c542;font-size:11px;color:#5c4400;font-weight:400">${l.refsPaid ? `<strong>Ref zu bezahlen:</strong> ${l.refsPaid}` : ""}${l.refsPaid && l.refsFree ? "<br>" : ""}${l.refsFree ? `<strong>Ref kostenlos:</strong> ${l.refsFree}` : ""}</div>`
      : "";
    return `
    <tr style="border-bottom:1px solid #f0ebe9">
      <td style="padding:7px 8px;font-size:11px;color:#999">${l.ref}</td>
      <td style="padding:7px 8px;font-size:13px">${l.name}${detail ? ` <span style="color:#bba8a1;font-size:11px">(${detail})</span>` : ""}${l.retailPrice ?`<br><span style="font-size:11px;color:#bba8a1">Empf. VK: ${eur(l.retailPrice)}</span>` : ""}${descHtml}${refsHtml}</td>
      <td style="padding:7px 8px;font-size:12px;text-align:center">${l.qty}${l.freeQty > 0 ? ` <span style="color:#d598aa">+${l.freeQty} gratis</span>` : ""}</td>
      <td style="padding:7px 8px;font-size:12px;text-align:right">${eur(l.unitPrice)}</td>
      <td style="padding:7px 8px;font-size:13px;font-weight:600;text-align:right">${eur(l.lineTotal)}</td>
    </tr>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="de">
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f7f4f3;font-family:system-ui,sans-serif">
  <div style="max-width:620px;margin:24px auto;background:white;border-radius:16px;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.08)">
    <div style="background:linear-gradient(135deg,#d598aa,#c47d94);padding:28px 32px">
      <h1 style="margin:0;color:white;font-size:22px;font-weight:700;letter-spacing:-0.5px">LPG Deutschland</h1>
      <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:13px">${labels.title} — ${date}</p>
    </div>
    <div style="padding:28px 32px">
      <h2 style="font-size:11px;color:#bba8a1;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 12px">${labels.coord}</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
        <tr><td style="padding:4px 0;font-size:13px;color:#666;width:140px">${labels.name}</td><td style="font-size:13px;font-weight:600">${contact.firstName} ${contact.lastName}</td></tr>
        ${contact.company ? `<tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.studio}</td><td style="font-size:13px">${contact.company}</td></tr>` : ""}
        <tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.addr}</td><td style="font-size:13px">${contact.address}, ${contact.postalCode} ${contact.city}</td></tr>
        <tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.email}</td><td style="font-size:13px">${contact.email}</td></tr>
        ${contact.phone ? `<tr><td style="padding:4px 0;font-size:13px;color:#666">${labels.phone}</td><td style="font-size:13px">${contact.phone}</td></tr>` : ""}
        ${deliveryHtml}
      </table>

      <h2 style="font-size:11px;color:#bba8a1;text-transform:uppercase;letter-spacing:0.1em;margin:0 0 12px">${labels.order}</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #ded5d1;border-radius:8px;overflow:hidden">
        <thead>
          <tr style="background:#f7f4f3">
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:left;font-weight:700">${labels.ref}</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:left;font-weight:700">${labels.product}</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:center;font-weight:700">${labels.qty}</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:right;font-weight:700">${labels.unit}</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:right;font-weight:700">${labels.total}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-top:16px">
        <tr><td style="padding:5px 0;font-size:13px;color:#666">${labels.subtotal}</td><td style="font-size:13px;text-align:right">${eur(subtotal + bfDiscount)}</td></tr>
        ${bfDiscount > 0 ? `<tr><td style="padding:5px 0;font-size:13px;font-weight:700">Black Friday −20 % (Körper / Gesicht / Nahrungsergänzung)</td><td style="font-size:13px;font-weight:700;text-align:right">−${eur(bfDiscount)}</td></tr>` : ""}
        <tr><td style="padding:5px 0;font-size:13px;color:#666">${labels.shipping}</td><td style="font-size:13px;text-align:right">${shipping === 0 ? labels.shippingFree : eur(shipping)}</td></tr>
        ${promoCode ? `<tr><td colspan="2" style="padding:6px 8px;font-size:12px;background:#fff8e6;border-left:3px solid #f5c542;color:#5c4400"><strong>Promo-Code ${promoCode}</strong> — kein Mindestbestellwert, Porto gratis</td></tr>` : ""}
        <tr><td style="padding:10px 0 4px;font-size:16px;font-weight:700;border-top:2px solid #ded5d1">${labels.grandTotal}</td><td style="padding:10px 0 4px;font-size:16px;font-weight:700;text-align:right;border-top:2px solid #ded5d1;color:#d598aa">${eur(total)}</td></tr>
        <tr><td style="padding:3px 0;font-size:11px;color:#bba8a1">${labels.totalTTC}</td><td style="font-size:11px;text-align:right;color:#bba8a1">${eur(total * 1.19)}</td></tr>
      </table>

      ${contact.notes ? `<div style="margin-top:20px;padding:14px;background:#f7f4f3;border-radius:10px"><p style="margin:0;font-size:12px;color:#666"><strong>${labels.notes} :</strong> ${contact.notes}</p></div>` : ""}
    </div>
    <div style="background:#f7f4f3;padding:16px 32px;text-align:center;border-top:1px solid #ded5d1">
      <p style="margin:0;font-size:11px;color:#bba8a1">LPG Deutschland — ${labels.title} 2026</p>
    </div>
  </div>
</body>
</html>`;
}

function buildConfirmHtml(payload: OrderPayload): string {
  const { contact, orderLines, subtotal, shipping, total, bfDiscount = 0 } = payload;
  const date = new Date().toLocaleDateString("de-DE", {
    day: "2-digit", month: "2-digit", year: "numeric",
  });

  const rows = orderLines.map((l) => `
    <tr>
      <td style="padding:8px;font-size:13px;color:#2d2020;border-bottom:1px solid #f0ebe9;font-family:Arial,sans-serif">${l.name}${l.size ? ` <span style="color:#bba8a1;font-size:11px">(${l.size})</span>` : ""}${l.retailPrice ?`<br><span style="font-size:11px;color:#bba8a1;font-family:Arial,sans-serif">Empf. VK: ${eur(l.retailPrice)}</span>` : ""}${l.type === "offre" && l.gift ? `<br><span style="font-size:11px;color:#d598aa">🎁 ${l.gift}</span>` : ""}</td>
      <td style="padding:8px;font-size:12px;text-align:center;border-bottom:1px solid #f0ebe9;font-family:Arial,sans-serif">${l.qty}${l.freeQty > 0 ? ` <span style="color:#d598aa">+${l.freeQty} gratis</span>` : ""}</td>
      <td style="padding:8px;font-size:12px;text-align:right;border-bottom:1px solid #f0ebe9;white-space:nowrap;font-family:Arial,sans-serif">${eur(l.unitPrice)}</td>
      <td style="padding:8px;font-size:13px;font-weight:700;text-align:right;border-bottom:1px solid #f0ebe9;white-space:nowrap;font-family:Arial,sans-serif">${eur(l.lineTotal)}</td>
    </tr>`).join("");

  return `<!DOCTYPE html>
<html lang="de">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f7f4f3;font-family:Arial,Helvetica,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f4f3">
<tr><td align="center" style="padding:24px 16px">
  <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #ded5d1">

    <tr>
      <td bgcolor="#d598aa" style="padding:28px 32px;background-color:#d598aa">
        <p style="margin:0;color:#ffffff;font-size:22px;font-weight:700;font-family:Arial,sans-serif">LPG Deutschland</p>
        <p style="margin:6px 0 0;color:#f9e8ef;font-size:13px;font-family:Arial,sans-serif">Bestellbestätigung — ${date}</p>
      </td>
    </tr>

    <tr>
      <td style="padding:28px 32px">
        <p style="margin:0 0 8px;font-size:15px;font-weight:700;color:#2d2020;font-family:Arial,sans-serif">Guten Tag ${contact.firstName},</p>
        <p style="margin:0 0 24px;font-size:13px;color:#555555;line-height:1.6;font-family:Arial,sans-serif">Wir haben Ihre Bestellung erhalten und bearbeiten sie so schnell wie möglich. Nachfolgend finden Sie die Zusammenfassung Ihrer Bestellung.</p>

        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px">
          <tr>
            <td bgcolor="#fff8f0" style="padding:14px 16px;background-color:#fff8f0;border:1px solid #f5c542;border-left:4px solid #f5c542">
              <p style="margin:0;font-size:13px;color:#7a5c00;line-height:1.6;font-family:Arial,sans-serif">⚠️ Diese Bestellung erfolgt vorbehaltlich der Verfügbarkeit der Produkte auf Lager. Unser Team meldet sich bei Ihnen, falls ein Artikel nicht verfügbar sein sollte.</p>
            </td>
          </tr>
        </table>

        <p style="margin:0 0 10px;font-size:11px;color:#bba8a1;font-weight:700;letter-spacing:1px;text-transform:uppercase;font-family:Arial,sans-serif">Ihre Bestellung</p>
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border:1px solid #ded5d1">
          <tr bgcolor="#f7f4f3">
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:left;font-weight:700;font-family:Arial,sans-serif">Produkt</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:center;font-weight:700;font-family:Arial,sans-serif">Anz.</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:right;font-weight:700;font-family:Arial,sans-serif">E.P.</th>
            <th style="padding:8px;font-size:10px;color:#bba8a1;text-align:right;font-weight:700;font-family:Arial,sans-serif">Total</th>
          </tr>
          ${rows}
        </table>

        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px">
          <tr>
            <td style="padding:5px 0;font-size:13px;color:#666666;font-family:Arial,sans-serif">Zwischensumme</td>
            <td style="padding:5px 0;font-size:13px;text-align:right;font-family:Arial,sans-serif">${eur(subtotal + bfDiscount)}</td>
          </tr>
          ${bfDiscount > 0 ? `<tr>
            <td style="padding:5px 0;font-size:13px;font-weight:700;color:#2d2020;font-family:Arial,sans-serif">Black Friday −20 %</td>
            <td style="padding:5px 0;font-size:13px;font-weight:700;text-align:right;font-family:Arial,sans-serif">−${eur(bfDiscount)}</td>
          </tr>` : ""}
          <tr>
            <td style="padding:5px 0;font-size:13px;color:#666666;font-family:Arial,sans-serif">Porto</td>
            <td style="padding:5px 0;font-size:13px;text-align:right;font-family:Arial,sans-serif">${shipping === 0 ? "Gratis" : eur(shipping)}</td>
          </tr>
          <tr>
            <td style="padding:12px 0 4px;font-size:16px;font-weight:700;color:#2d2020;border-top:2px solid #ded5d1;font-family:Arial,sans-serif">Total netto</td>
            <td style="padding:12px 0 4px;font-size:16px;font-weight:700;text-align:right;color:#d598aa;border-top:2px solid #ded5d1;font-family:Arial,sans-serif;white-space:nowrap">${eur(total)}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;font-size:11px;color:#bba8a1;font-family:Arial,sans-serif">Total inkl. MwSt. (19%)</td>
            <td style="padding:3px 0;font-size:11px;text-align:right;color:#bba8a1;font-family:Arial,sans-serif;white-space:nowrap">${eur(total * 1.19)}</td>
          </tr>
        </table>

        ${contact.notes ? `
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px">
          <tr>
            <td style="padding:14px 16px;background-color:#f7f4f3;border-radius:8px;font-size:12px;color:#666666;font-family:Arial,sans-serif;line-height:1.6">
              <strong style="color:#2d2020">Bemerkungen :</strong> ${contact.notes}
            </td>
          </tr>
        </table>` : ""}

        <p style="margin:28px 0 4px;font-size:13px;color:#555555;font-family:Arial,sans-serif">Vielen Dank für Ihr Vertrauen.</p>
        <p style="margin:0;font-size:13px;font-weight:700;color:#2d2020;font-family:Arial,sans-serif">Das LPG Deutschland Team</p>
      </td>
    </tr>

    <tr>
      <td bgcolor="#f7f4f3" style="padding:16px 32px;text-align:center;border-top:1px solid #ded5d1;background-color:#f7f4f3">
        <p style="margin:0;font-size:11px;color:#bba8a1;font-family:Arial,sans-serif">LPG Deutschland — Bestellbestätigung 2026</p>
      </td>
    </tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  const payload: OrderPayload = await req.json();
  // Never trust the client: recompute discount and totals from the lines, using server time
  payload.promoCode = isValidPromo(payload.promoCode) ? normalizePromo(payload.promoCode) : null;
  const round = (n: number) => Math.round(n * 100) / 100;
  const linesTotal = round(payload.orderLines.reduce((s, l) => s + l.lineTotal, 0));
  const cosmeticTotal = round(
    payload.orderLines.filter((l) => l.category && BF_CATEGORIES.includes(l.category)).reduce((s, l) => s + l.lineTotal, 0)
  );
  payload.bfDiscount = blackFridayDiscount(cosmeticTotal);
  payload.subtotal = round(linesTotal - payload.bfDiscount);
  payload.shipping = payload.promoCode || payload.subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_COST;
  payload.total = round(payload.subtotal + payload.shipping);
  const { contact, orderLines } = payload;

  if (!contact.email || !contact.firstName || orderLines.length === 0) {
    return NextResponse.json({ error: "Fehlende Daten" }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const orderEmail = process.env.ORDER_EMAIL || "customer.de@lpgdeutschland.com";

  if (!apiKey) {
    return NextResponse.json(
      { error: "Resend API-Key fehlt — RESEND_API_KEY in Vercel > Settings > Environment Variables prüfen" },
      { status: 500 }
    );
  }

  const html = buildHtml(payload);
  const subject = `Bestellung — ${contact.firstName} ${contact.lastName}${contact.company ? " — " + contact.company : ""}`;

  const sendEmail = async (to: string[], emailSubject: string, emailHtml: string) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `LPG Deutschland <${orderEmail}>`,
        to,
        subject: emailSubject,
        html: emailHtml,
      }),
    });
    return res;
  };

  try {
    const orderRes = await sendEmail([orderEmail], subject, html);
    if (!orderRes.ok) {
      const body = await orderRes.json().catch(() => ({}));
      const msg = (body as { message?: string }).message ?? orderRes.statusText;
      return NextResponse.json({ error: `Resend (${orderRes.status}): ${msg}` }, { status: 500 });
    }

    // Keep a record for the weekly recap (never blocks the order). Orders mentioning "test" are not recorded.
    const isTest = /test/i.test([contact.company, contact.firstName, contact.lastName, contact.city, contact.notes].join(" "));
    if (!isTest) {
      await saveOrder({
        createdAt: new Date().toISOString(),
        company: (contact.company || "").trim(),
        name: `${contact.firstName} ${contact.lastName}`.trim(),
        postalCode: (contact.postalCode || "").trim(),
        city: (contact.city || "").trim(),
        subtotal: payload.subtotal,
        shipping: payload.shipping,
        total: payload.total,
        internal: /@lpg[a-z-]*\./i.test(contact.email),
        source: "app",
      }).catch((e) => console.error("saveOrder failed:", e));
    }

    const confirmHtml = buildConfirmHtml(payload);
    const confirmSubject = `Ihre Bestellbestätigung — LPG Deutschland`;
    await sendEmail([contact.email], confirmSubject, confirmHtml);
  } catch (e) {
    return NextResponse.json({ error: `Netzwerkfehler: ${e}` }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
