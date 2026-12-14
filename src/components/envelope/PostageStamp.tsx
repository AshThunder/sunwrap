import type { EnvelopeOccasion } from "@/lib/types";

interface PostageStampProps {
  occasion: EnvelopeOccasion;
  size?: "md" | "sm";
  className?: string;
}

export function PostageStamp({
  occasion,
  size = "md",
  className = "",
}: PostageStampProps) {
  const isSmall = size === "sm";

  return (
    <div
      className={`stationery-stamp ${className}`}
      style={
        isSmall
          ? { width: 32, height: 38, padding: 3 }
          : undefined
      }
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 38"
        className="w-full h-full"
        fill="none"
        stroke="var(--occ-trim)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {occasion === "holiday" && (
          <>
            {/* 8-Point North Star */}
            <path d="M16 5 V31 M5 18 H27" />
            <path d="M9 11 L23 25 M23 11 L9 25" />
            <path
              d="M16 14 L20 18 L16 22 L12 18 Z"
              fill="var(--occ-liner-bg)"
            />
            <circle cx="6.5" cy="7.5" r="0.9" fill="var(--occ-trim)" stroke="none" />
            <circle cx="25.5" cy="7.5" r="0.9" fill="var(--occ-trim)" stroke="none" />
            <circle cx="6.5" cy="29.5" r="0.9" fill="var(--occ-trim)" stroke="none" />
            <circle cx="25.5" cy="29.5" r="0.9" fill="var(--occ-trim)" stroke="none" />
          </>
        )}

        {occasion === "birthday" && (
          <>
            {/* Sunburst Taper */}
            <rect x="13" y="18" width="6" height="13" rx="1" />
            <path d="M13 22 L19 20 M13 26 L19 24" strokeOpacity="0.6" />
            <path
              d="M16 7 C18.6 10.5 18.6 13.8 16 15 C13.4 13.8 13.4 10.5 16 7 Z"
              fill="var(--occ-liner-bg)"
            />
            {/* 5 short radial sunbeams */}
            <path d="M16 2.5 V4.5" />
            <path d="M9.5 6 L11 7.5" />
            <path d="M22.5 6 L21 7.5" />
            <path d="M7.5 12 H9.8" />
            <path d="M24.5 12 H22.2" />
          </>
        )}

        {occasion === "thank-you" && (
          <>
            {/* Botanical Olive Sprig */}
            <path d="M10.5 31 Q15.5 20.5 21.5 7.5" />
            <path
              d="M13.5 25 Q8.5 23 9.5 18.5 Q13.5 19.5 13.5 25 Z"
              fill="var(--occ-liner-bg)"
            />
            <path
              d="M15.5 22 Q20.5 23.5 21.5 19 Q17.5 18.5 15.5 22 Z"
              fill="var(--occ-liner-bg)"
            />
            <path
              d="M17.2 15.5 Q12.2 13.5 13.2 9 Q17.2 10 17.2 15.5 Z"
              fill="var(--occ-liner-bg)"
            />
            <path
              d="M19 13 Q23.5 14 24.5 9.8 Q20.8 9.2 19 13 Z"
              fill="var(--occ-liner-bg)"
            />
          </>
        )}

        {occasion === "lucky" && (
          <>
            {/* Lantern Knot */}
            <circle cx="16" cy="4.2" r="1.6" />
            <path d="M16 6 L25 18 L16 30 L7 18 Z" />
            <path
              d="M16 11 L21 18 L16 25 L11 18 Z"
              fill="var(--occ-liner-bg)"
            />
            <path d="M16 30 V35.5" />
            <path d="M13.5 33.5 L16 35.5 L18.5 33.5" />
          </>
        )}

        {occasion === "milestone" && (
          <>
            {/* Archival Compass Arch */}
            <path d="M8 31 V16.5 A8 8 0 0 1 24 16.5 V31 Z" />
            <path
              d="M16 11.5 L18 17.5 L16 23.5 L14 17.5 Z"
              fill="var(--occ-liner-bg)"
            />
            <path d="M10.5 17.5 L16 15.8 L21.5 17.5 L16 19.2 Z" />
            <path d="M11.5 27.5 H20.5" strokeOpacity="0.6" />
          </>
        )}
      </svg>
    </div>
  );
}
