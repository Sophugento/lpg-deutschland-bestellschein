// Black Friday 2026: -20 % on cosmetics once cosmetics (paid units, before discount) reach 500 € net.
// Other categories and special offers neither count toward the threshold nor get the discount.
export const BF_CATEGORIES = ["Körper", "Gesicht", "Nahrungsergänzungsmittel"];
export const BF_THRESHOLD = 500;
export const BF_RATE = 0.2;
const BF_START = Date.parse("2026-11-26T08:00:00+01:00");
const BF_END = Date.parse("2026-12-01T00:00:00+01:00");

export function isBlackFridayActive(now: number = Date.now()): boolean {
  return now >= BF_START && now < BF_END;
}

export function blackFridayDiscount(cosmeticTotal: number, now?: number): number {
  return isBlackFridayActive(now) && cosmeticTotal >= BF_THRESHOLD
    ? Math.round(cosmeticTotal * BF_RATE * 100) / 100
    : 0;
}
