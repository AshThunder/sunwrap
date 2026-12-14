"use client";

import { useCallback, useRef, useState } from "react";
import { EvidenceReceiptDrawer } from "@/components/evidence/EvidenceReceiptDrawer";
import { useFiatCurrency } from "@/components/layout/FiatCurrencyContext";
import type { EnvelopeOccasion, TokenEvaluationResponse } from "@/lib/types";
import { GiftStudio, type GiftStudioHandle } from "./GiftStudio";
import { HeroDesk } from "./HeroDesk";

export function SunwrapHomeClient() {
  const { currency, rates } = useFiatCurrency();
  const studioRef = useRef<GiftStudioHandle | null>(null);

  const [receiptState, setReceiptState] = useState<{
    open: boolean;
    evaluation: TokenEvaluationResponse | null;
    amountUsd: number;
  }>({
    open: false,
    evaluation: null,
    amountUsd: 50,
  });

  const handleOpenReceipt = useCallback(
    (evaluation: TokenEvaluationResponse, amountUsd: number) => {
      setReceiptState({
        open: true,
        evaluation,
        amountUsd,
      });
    },
    []
  );

  const handleWrapLikeThis = useCallback(
    (preset: {
      mint: string;
      occasion: EnvelopeOccasion;
      amountUsd: number;
      evaluation?: TokenEvaluationResponse | null;
    }) => {
      studioRef.current?.selectFromHero(preset);
      const el = document.getElementById("wrap");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    []
  );

  return (
    <>
      <HeroDesk
        onOpenReceipt={handleOpenReceipt}
        onWrapLikeThis={handleWrapLikeThis}
      />

      <GiftStudio ref={studioRef} onOpenReceipt={handleOpenReceipt} />

      <EvidenceReceiptDrawer
        open={receiptState.open}
        onClose={() => setReceiptState((prev) => ({ ...prev, open: false }))}
        evaluation={receiptState.evaluation}
        amountUsd={receiptState.amountUsd}
        fiatCurrency={currency}
        fiatRates={rates}
      />
    </>
  );
}
