"use client";

import { useState, useMemo } from "react";
import { calcPromoRevente, calcPromoCabine } from "@/lib/utils";
import { BF_CATEGORIES, blackFridayDiscount, isBlackFridayActive } from "@/lib/blackFriday";
import { T } from "@/lib/i18n";
import { Catalog } from "@/lib/catalog";
import CategorySection from "@/components/CategorySection";
import OfferRow from "@/components/OfferRow";
import OrderBar from "@/components/OrderBar";
import OrderModal from "@/components/OrderModal";
import PriceListModal from "@/components/PriceListModal";

interface Props {
  catalog: Catalog;
}

export default function OrderForm({ catalog }: Props) {
  const { products, offers, productInfo } = catalog;

  const lang = "de" as const;
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [offerQtys, setOfferQtys] = useState<Record<string, number>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [priceListOpen, setPriceListOpen] = useState(false);
  const [promoCode, setPromoCode] = useState<string | null>(null);

  const t = T;

  function updateQty(ref: string, qty: number) {
    setQuantities((q) => ({ ...q, [ref]: qty }));
  }

  function updateOfferQty(id: string, qty: number) {
    setOfferQtys((q) => ({ ...q, [id]: qty }));
  }

  const bfActive = isBlackFridayActive();

  const { subtotal, cosmeticTotal, bfDiscount } = useMemo(() => {
    let productTotal = 0;
    let cosmeticTotal = 0;
    for (const p of products) {
      const qty = quantities[p.ref] || 0;
      if (qty === 0) continue;
      const promoFn = p.type === "professionnel" ? calcPromoCabine : calcPromoRevente;
      const { paid } = p.promoEligible ? promoFn(qty) : { paid: qty };
      productTotal += paid * p.price;
      if (BF_CATEGORIES.includes(p.category)) cosmeticTotal += paid * p.price;
    }
    const offerTotal = offers.reduce(
      (sum, o) => sum + (offerQtys[o.id] || 0) * o.price,
      0
    );
    cosmeticTotal = Math.round(cosmeticTotal * 100) / 100;
    const bfDiscount = blackFridayDiscount(cosmeticTotal);
    return {
      subtotal: Math.round((productTotal + offerTotal - bfDiscount) * 100) / 100,
      cosmeticTotal,
      bfDiscount,
    };
  }, [quantities, offerQtys, products, offers]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))),
    [products]
  );

  const categorizedProducts = useMemo(() => {
    return categories.reduce((acc, cat) => {
      acc[cat] = products.filter((p) => p.category === cat);
      return acc;
    }, {} as Record<string, typeof products>);
  }, [categories, products]);

  return (
    <main className="min-h-screen pb-52">
      {/* Header */}
      <header
        className="sticky top-0 z-40 px-4 py-3 flex items-center justify-between shadow-sm"
        style={{ backgroundColor: "white", borderBottom: "1px solid #ded5d1" }}
      >
        <div>
          <p className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: "#d598aa" }}>
            {t.brand}
          </p>
          <h1 className="text-base font-bold leading-tight" style={{ color: "#2d2020" }}>
            {t.title}
          </h1>
        </div>
        <button
          onClick={() => setPriceListOpen(true)}
          title="Preisliste anzeigen"
          className="p-2 rounded-lg transition-colors"
          style={{ color: "#bba8a1" }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <line x1="3" y1="6" x2="3.01" y2="6" />
            <line x1="3" y1="12" x2="3.01" y2="12" />
            <line x1="3" y1="18" x2="3.01" y2="18" />
          </svg>
        </button>
      </header>

      {bfActive && (
        <div
          className="mx-4 mt-4 rounded-xl px-4 py-3 text-center"
          style={{ backgroundColor: "#111111", color: "white" }}
        >
          <p className="text-lg font-extrabold tracking-widest">BLACK FRIDAY · −20 %</p>
          <p className="text-xs mt-1" style={{ color: "#f0cad6" }}>
            {t.bfBanner}
          </p>
          <p className="text-[10px] mt-1" style={{ color: "#bba8a1" }}>{t.bfDates}</p>
        </div>
      )}

      {/* Règles */}
      <div
        className="mx-4 mt-4 mb-3 rounded-xl p-3 text-xs space-y-1"
        style={{ backgroundColor: "#f0cad620", border: "1px solid #f0cad6" }}
      >
        <p className="font-bold" style={{ color: "#bf7585" }}>
          {t.rulesTitle}
        </p>
        <p style={{ color: "#8a5565" }}>
          • {t.ruleMin} <strong>200 €</strong> {t.priceNote}
        </p>
        <p style={{ color: "#8a5565" }}>
          • {t.ruleShipping} <strong>10 €</strong> {t.ruleShippingDetail}
        </p>
        <p style={{ color: "#8a5565" }}>• {t.rulePromo}</p>
        <p style={{ color: "#8a5565" }}>• {t.rulePromoKabine}</p>
        <p className="pt-1 font-semibold" style={{ color: "#bf7585" }}>
          ⚠️ {t.htNote}
        </p>
      </div>

      <div className="px-4">
        {/* Offres spéciales */}
        {offers.length > 0 && (
          <div className="mb-3 rounded-2xl overflow-hidden border" style={{ borderColor: "#d598aa40" }}>
            <div
              className="px-4 py-3 flex items-center gap-2"
              style={{ backgroundColor: "#d598aa15" }}
            >
              <span className="font-bold text-sm tracking-wide uppercase" style={{ color: "#d598aa" }}>
                🎁 {t.offresSpeciales}
              </span>
            </div>
            <div className="px-3 py-3" style={{ backgroundColor: "#f7f4f3" }}>
              {offers.map((offer) => (
                <OfferRow
                  key={offer.id}
                  offer={offer}
                  qty={offerQtys[offer.id] || 0}
                  onChange={updateOfferQty}
                  t={t}
                  lang={lang}
                />
              ))}
            </div>
          </div>
        )}

        {/* Catégories produits */}
        {categories.map((cat) => (
          <CategorySection
            key={cat}
            category={cat}
            products={categorizedProducts[cat]}
            quantities={quantities}
            onChange={updateQty}
            t={t}
            lang={lang}
            productInfo={productInfo}
          />
        ))}
      </div>

      <OrderBar
        subtotal={subtotal}
        onSubmit={() => setModalOpen(true)}
        t={t}
        promoCode={promoCode}
        onPromoChange={setPromoCode}
        bfActive={bfActive}
        cosmeticTotal={cosmeticTotal}
        bfDiscount={bfDiscount}
      />

      {priceListOpen && (
        <PriceListModal products={products} onClose={() => setPriceListOpen(false)} />
      )}

      {modalOpen && (
        <OrderModal
          onClose={() => setModalOpen(false)}
          onSuccess={() => { setModalOpen(false); setQuantities({}); setOfferQtys({}); setPromoCode(null); }}
          products={products}
          offers={offers}
          quantities={quantities}
          offerQtys={offerQtys}
          subtotal={subtotal}
          promoCode={promoCode}
          bfDiscount={bfDiscount}
          t={t}
          lang={lang}
        />
      )}
    </main>
  );
}
