import Link from "next/link";

interface SunwrapLogoProps {
  compact?: boolean;
}

export function SunwrapLogo({ compact = false }: SunwrapLogoProps) {
  return (
    <Link
      href="/"
      className="inline-flex items-center gap-1.5 sm:gap-2.5 group shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] rounded-full py-1"
      aria-label="Sunwrap home"
    >
      <span
        className={`relative inline-flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
          compact ? "w-6 h-6" : "w-6 h-6 sm:w-7 sm:h-7"
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="w-full h-full">
          <path
            d="M16 2 C18.4 1.6 20.6 2.8 22.8 3.6 C25 4.4 27 5.8 28.2 7.9 C29.5 10 29.8 12.6 30.3 15 C30.8 17.5 30.2 20 29.2 22.2 C28.1 24.4 26.4 26.3 24.3 27.6 C22.1 28.9 19.6 29.8 17 30 C14.4 30.2 11.8 29.5 9.5 28.2 C7.2 26.9 5.2 25.1 3.9 22.9 C2.5 20.6 1.8 18 1.9 15.3 C2 12.6 2.8 10 4.3 7.8 C5.8 5.6 7.9 3.9 10.3 2.9 C12.2 2.1 14.1 2.2 16 2 Z"
            fill="#B8422A"
            stroke="#8F301D"
            strokeWidth="1"
          />
          <circle
            cx="16"
            cy="16"
            r="9.8"
            fill="none"
            stroke="#FFFDF9"
            strokeOpacity="0.35"
            strokeWidth="0.9"
          />
          <circle cx="16" cy="16" r="3.4" fill="#FFFDF9" />
          <path
            d="M16 8.4 V10.6 M16 21.4 V23.6 M8.4 16 H10.6 M21.4 16 H23.6 M10.6 10.6 L12.2 12.2 M19.8 19.8 L21.4 21.4 M21.4 10.6 L19.8 12.2 M12.2 19.8 L10.6 21.4"
            stroke="#FFFDF9"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span
        className={`font-serif font-semibold tracking-[-0.02em] text-[var(--ink-primary)] leading-none ${
          compact ? "text-[19px] sm:text-[21px]" : "text-[20px] sm:text-[24px]"
        }`}
      >
        Sunwrap
      </span>
    </Link>
  );
}
