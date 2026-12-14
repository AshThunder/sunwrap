"use client";

import { useState } from "react";

interface TokenAvatarProps {
  logoUrl: string | null | undefined;
  symbol: string;
  name?: string;
  size?: number;
  className?: string;
}

export function TokenAvatar({
  logoUrl,
  symbol,
  name,
  size = 36,
  className = "",
}: TokenAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = (symbol || name || "?").slice(0, 2).toUpperCase();

  if (!logoUrl || failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full border border-[var(--border-paper)] bg-[var(--bg-linen-tray)] font-serif font-semibold text-[var(--ink-primary)] shrink-0 select-none ${className}`}
        style={{
          width: size,
          height: size,
          fontSize: Math.max(11, Math.round(size * 0.36)),
        }}
        aria-hidden="true"
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-parchment)] overflow-hidden shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt={`${name || symbol} icon`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </span>
  );
}
