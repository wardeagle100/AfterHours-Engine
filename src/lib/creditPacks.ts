import { siteConfig } from "@/config/siteConfig";

export type CreditPackMatch = {
  rail: "fanvue" | "nowpayments";
  pack: "pack10" | "pack30";
  sku: string;
  credits: number;
  priceUsd: number;
};

const PACKS = siteConfig.pricing.creditPacks;

/** Resolve a purchased SKU to credit grant amount (Fanvue or NOWPayments). */
export function matchCreditPackSku(sku: string | null | undefined): CreditPackMatch | null {
  if (!sku) return null;
  const normalized = sku.trim();

  if (normalized === PACKS.pack10.fanvue.sku) {
    return {
      rail: "fanvue",
      pack: "pack10",
      sku: normalized,
      credits: PACKS.pack10.credits,
      priceUsd: PACKS.pack10.fanvue.priceUsd,
    };
  }
  if (normalized === PACKS.pack30.fanvue.sku) {
    return {
      rail: "fanvue",
      pack: "pack30",
      sku: normalized,
      credits: PACKS.pack30.credits,
      priceUsd: PACKS.pack30.fanvue.priceUsd,
    };
  }
  if (normalized === PACKS.pack10.nowpayments.sku) {
    return {
      rail: "nowpayments",
      pack: "pack10",
      sku: normalized,
      credits: PACKS.pack10.credits,
      priceUsd: PACKS.pack10.nowpayments.priceUsd,
    };
  }
  if (normalized === PACKS.pack30.nowpayments.sku) {
    return {
      rail: "nowpayments",
      pack: "pack30",
      sku: normalized,
      credits: PACKS.pack30.credits,
      priceUsd: PACKS.pack30.nowpayments.priceUsd,
    };
  }
  return null;
}

export function allCreditPackSkus(): string[] {
  return [
    PACKS.pack10.fanvue.sku,
    PACKS.pack30.fanvue.sku,
    PACKS.pack10.nowpayments.sku,
    PACKS.pack30.nowpayments.sku,
  ];
}
