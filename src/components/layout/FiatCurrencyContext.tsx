"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  FIAT_CURRENCIES,
  type ApiTier,
  type FiatCurrency,
  type FiatRatesResponse,
} from "@/lib/types";

const VALID_CODES = new Set<string>(FIAT_CURRENCIES.map((c) => c.code));
const STORAGE_KEY = "sunwrap_fiat_currency";

interface FiatCurrencyContextValue {
  currency: FiatCurrency;
  setCurrency: (code: FiatCurrency) => void;
  rates: Partial<Record<FiatCurrency, number>>;
  solPrices: Partial<Record<FiatCurrency, number>>;
  loading: boolean;
  error: string | null;
  tier: ApiTier | null;
  updatedAt: string | null;
  refreshRates: () => Promise<void>;
}

const FiatCurrencyContext = createContext<FiatCurrencyContextValue | null>(
  null
);

export function FiatCurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<FiatCurrency>("usd");
  const [rates, setRates] = useState<Partial<Record<FiatCurrency, number>>>({
    usd: 1,
  });
  const [solPrices, setSolPrices] = useState<
    Partial<Record<FiatCurrency, number>>
  >({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [tier, setTier] = useState<ApiTier | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const setCurrency = useCallback((code: FiatCurrency) => {
    if (!VALID_CODES.has(code)) return;
    setCurrencyState(code);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, code);
    } catch {
      // sessionStorage unavailable
    }
  }, []);

  const applyRatesPayload = useCallback((data: FiatRatesResponse) => {
    if (data?.rates) {
      setRates({ ...data.rates, usd: data.rates.usd || 1 });
    }
    if (data?.solPrices) {
      setSolPrices(data.solPrices);
    }
    if (data?.tier) {
      setTier(data.tier);
    }
    if (data?.updatedAt) {
      setUpdatedAt(data.updatedAt);
    }
  }, []);

  const refreshRates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/cg/fiat", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Exchange rate lookup returned ${res.status}`);
      }
      const data = (await res.json()) as FiatRatesResponse;
      applyRatesPayload(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Live currency rates could not be refreshed right now."
      );
    } finally {
      setLoading(false);
    }
  }, [applyRatesPayload]);

  // Restore saved session currency asynchronously after hydration & fetch live rates
  useEffect(() => {
    let active = true;

    const timer = window.setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem(STORAGE_KEY);
        if (active && saved && VALID_CODES.has(saved)) {
          setCurrencyState(saved as FiatCurrency);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);

    fetch("/api/cg/fiat", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Exchange rate lookup returned ${res.status}`);
        }
        return (await res.json()) as FiatRatesResponse;
      })
      .then((data) => {
        if (!active) return;
        applyRatesPayload(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Live currency rates could not be refreshed right now."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [applyRatesPayload]);

  const value = useMemo<FiatCurrencyContextValue>(
    () => ({
      currency,
      setCurrency,
      rates,
      solPrices,
      loading,
      error,
      tier,
      updatedAt,
      refreshRates,
    }),
    [
      currency,
      setCurrency,
      rates,
      solPrices,
      loading,
      error,
      tier,
      updatedAt,
      refreshRates,
    ]
  );

  return (
    <FiatCurrencyContext.Provider value={value}>
      {children}
    </FiatCurrencyContext.Provider>
  );
}

export function useFiatCurrency(): FiatCurrencyContextValue {
  const ctx = useContext(FiatCurrencyContext);
  if (!ctx) {
    throw new Error(
      "useFiatCurrency must be used within a FiatCurrencyProvider"
    );
  }
  return ctx;
}
