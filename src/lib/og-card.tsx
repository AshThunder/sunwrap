import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

const OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
};

type OgFontWeight = 400 | 500 | 600 | 700;

interface OgFontDescriptor {
  name: string;
  data: Buffer;
  weight: OgFontWeight;
  style: "normal" | "italic";
}

const FONT_DIR = join(process.cwd(), "src/assets/fonts");

let cachedFontsPromise: Promise<OgFontDescriptor[]> | null = null;

async function readLocalOgFonts(): Promise<OgFontDescriptor[]> {
  const [
    garamondSemiBold,
    garamondMediumItalic,
    jakartaRegular,
    jakartaSemiBold,
    jakartaBold,
  ] = await Promise.all([
    readFile(join(FONT_DIR, "EBGaramond-SemiBold.ttf")),
    readFile(join(FONT_DIR, "EBGaramond-MediumItalic.ttf")),
    readFile(join(FONT_DIR, "PlusJakartaSans-Regular.ttf")),
    readFile(join(FONT_DIR, "PlusJakartaSans-SemiBold.ttf")),
    readFile(join(FONT_DIR, "PlusJakartaSans-Bold.ttf")),
  ]);

  return [
    {
      name: "EB Garamond",
      data: garamondSemiBold,
      weight: 600,
      style: "normal",
    },
    {
      name: "EB Garamond",
      data: garamondMediumItalic,
      weight: 500,
      style: "italic",
    },
    {
      name: "Plus Jakarta Sans",
      data: jakartaRegular,
      weight: 400,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans",
      data: jakartaSemiBold,
      weight: 600,
      style: "normal",
    },
    {
      name: "Plus Jakarta Sans",
      data: jakartaBold,
      weight: 700,
      style: "normal",
    },
  ];
}

function loadOgFonts(): Promise<OgFontDescriptor[]> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = readLocalOgFonts();
  }
  return cachedFontsPromise;
}

export async function renderSunwrapOgImage(): Promise<ImageResponse> {
  const fonts = await loadOgFonts();

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          padding: "28px",
          backgroundColor: "#FAF6EE",
          backgroundImage:
            "radial-gradient(circle at 12% 8%, rgba(255, 243, 212, 0.9) 0%, rgba(250, 246, 238, 0) 56%), radial-gradient(circle at 90% 92%, rgba(242, 231, 210, 0.72) 0%, rgba(250, 246, 238, 0) 52%)",
          fontFamily: "Plus Jakarta Sans",
        }}
      >
        {/* Archival Inner Framed Stationery Card */}
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "#FFFDF9",
            border: "1.5px solid #E3D8C5",
            borderRadius: "20px",
            boxShadow: "0 18px 42px rgba(35, 27, 21, 0.06)",
            padding: "46px 52px",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Left Column: Brand, Headline, Subtitle & Bottom Attribution Pill */}
          <div
            style={{
              width: "542px",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Brand Emblem + Wordmark */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: "26px",
                }}
              >
                <svg
                  width="42"
                  height="42"
                  viewBox="0 0 32 32"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M16 2 C18.4 1.6 20.6 2.8 22.8 3.6 C25 4.4 27 5.8 28.2 7.9 C29.5 10 29.8 12.6 30.3 15 C30.8 17.5 30.2 20 29.2 22.2 C28.1 24.4 26.4 26.3 24.3 27.6 C22.1 28.9 19.6 29.8 17 30 C14.4 30.2 11.8 29.5 9.5 28.2 C7.2 26.9 5.2 25.1 3.9 22.9 C2.5 20.6 1.8 18 1.9 15.3 C2 12.6 2.8 10 4.3 7.8 C5.8 5.6 7.9 3.9 10.3 2.9 C12.2 2.1 14.1 2.2 16 2 Z"
                    fill="#B8422A"
                    stroke="#8F301D"
                    strokeWidth="1"
                  />
                  <circle
                    cx="16"
                    cy="16"
                    r="10.4"
                    fill="none"
                    stroke="#FAF6EE"
                    strokeOpacity="0.38"
                    strokeWidth="0.95"
                  />
                  <circle cx="16" cy="16" r="3.8" fill="#FAF6EE" />
                  <path
                    d="M16 7.8 V10.4 M16 21.6 V24.2 M7.8 16 H10.4 M21.6 16 H24.2 M10.2 10.2 L12.0 12.0 M20.0 20.0 L21.8 21.8 M21.8 10.2 L20.0 12.0 M12.0 20.0 L10.2 21.8"
                    stroke="#FAF6EE"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                  />
                </svg>
                <div
                  style={{
                    display: "flex",
                    fontFamily: "EB Garamond",
                    fontSize: "38px",
                    fontWeight: 600,
                    letterSpacing: "-0.02em",
                    color: "#231B15",
                    marginLeft: "12px",
                  }}
                >
                  Sunwrap
                </div>
              </div>

              {/* Main Editorial Headline */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  fontFamily: "EB Garamond",
                  fontSize: "68px",
                  fontWeight: 600,
                  lineHeight: 1.02,
                  letterSpacing: "-0.025em",
                  color: "#231B15",
                  marginBottom: "22px",
                }}
              >
                <div style={{ display: "flex" }}>Wrap Solana&apos;s</div>
                <div style={{ display: "flex" }}>long tail, safely.</div>
              </div>

              {/* Friendly Subtitle */}
              <div
                style={{
                  display: "flex",
                  fontFamily: "Plus Jakarta Sans",
                  fontSize: "19px",
                  fontWeight: 400,
                  lineHeight: 1.56,
                  color: "#54473D",
                  maxWidth: "524px",
                }}
              >
                Gift tokenized gold, stocks, or Solana favorites in a wax-sealed
                envelope with live CoinGecko safety checks and one-tap Jupiter
                cash-out.
              </div>
            </div>

            {/* Subtle Bottom Pill */}
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: "#FAF6EE",
                  border: "1px solid #E3D8C5",
                  borderRadius: "999px",
                  padding: "10px 18px",
                }}
              >
                <div
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "999px",
                    backgroundColor: "#B8422A",
                    marginRight: "10px",
                  }}
                />
                <div
                  style={{
                    display: "flex",
                    fontFamily: "Plus Jakarta Sans",
                    fontSize: "13.5px",
                    fontWeight: 600,
                    color: "#54473D",
                  }}
                >
                  sunwrap.vercel.app · Powered by CoinGecko API &amp; Solana
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Keepsake Envelope + Golden Gift-Safe Seal Pill */}
          <div
            style={{
              width: "460px",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* Stylized Wax-Sealed Keepsake Envelope */}
            <div
              style={{
                width: "452px",
                height: "320px",
                borderRadius: "12px",
                backgroundColor: "#F3ECDF",
                border: "1.5px solid #D8CCB6",
                boxShadow:
                  "0 20px 44px rgba(35, 27, 21, 0.12), 0 4px 12px rgba(35, 27, 21, 0.06)",
                position: "relative",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              {/* Diagonal Envelope Fold & Flap Geometry */}
              <svg
                width="452"
                height="320"
                viewBox="0 0 452 320"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                }}
                xmlns="http://www.w3.org/2000/svg"
              >
                <polygon points="0,0 226,172 0,320" fill="#F3ECDF" />
                <polygon points="452,0 226,172 452,320" fill="#F3ECDF" />
                <polygon points="0,320 226,154 452,320" fill="#EAE0CC" />
                <polyline
                  points="0,320 226,154 452,320"
                  fill="none"
                  stroke="#D5C7AE"
                  strokeWidth="1.4"
                />
                <polygon points="0,0 452,0 226,166" fill="#EBE2CE" />
                <polyline
                  points="0,3 226,169 452,3"
                  fill="none"
                  stroke="#231B15"
                  strokeOpacity="0.07"
                  strokeWidth="3"
                />
                <polyline
                  points="0,0 226,166 452,0"
                  fill="none"
                  stroke="#D1C2A8"
                  strokeWidth="1.5"
                />
              </svg>

              {/* Top Row: Archival Label + Corner Postage Stamp */}
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  display: "flex",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  padding: "20px 22px 0 22px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      fontFamily: "Plus Jakarta Sans",
                      fontSize: "11px",
                      fontWeight: 700,
                      letterSpacing: "0.11em",
                      color: "#54473D",
                    }}
                  >
                    SUNWRAP KEEPSAKE
                  </div>
                  <div
                    style={{
                      width: "34px",
                      height: "2px",
                      backgroundColor: "#1D4D3C",
                      opacity: 0.55,
                      marginTop: "6px",
                      borderRadius: "2px",
                    }}
                  />
                </div>

                {/* Archival Corner Postage Stamp */}
                <div
                  style={{
                    width: "48px",
                    height: "56px",
                    backgroundColor: "#FFFDF9",
                    border: "1.5px dashed #CBBBA0",
                    borderRadius: "4px",
                    padding: "4px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 2px 6px rgba(35, 27, 21, 0.08)",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      border: "1px solid #E3D8C5",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <svg
                      width="28"
                      height="34"
                      viewBox="0 0 32 38"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M16 5 V31 M5 18 H27"
                        stroke="#1D4D3C"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M9 11 L23 25 M23 11 L9 25"
                        stroke="#1D4D3C"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M16 14 L20 18 L16 22 L12 18 Z"
                        fill="#E3EDE7"
                        stroke="#1D4D3C"
                        strokeWidth="1.4"
                      />
                      <circle cx="6.5" cy="7.5" r="1.0" fill="#1D4D3C" />
                      <circle cx="25.5" cy="7.5" r="1.0" fill="#1D4D3C" />
                      <circle cx="6.5" cy="29.5" r="1.0" fill="#1D4D3C" />
                      <circle cx="25.5" cy="29.5" r="1.0" fill="#1D4D3C" />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Center Terracotta Wax Seal ("OPEN") */}
              <div
                style={{
                  position: "absolute",
                  left: "182px",
                  top: "120px",
                  width: "88px",
                  height: "88px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg
                  width="88"
                  height="88"
                  viewBox="0 0 40 40"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M20 3.2 C22.5 2.7 24.5 4.2 27 4.7 C29.5 5.2 32 6.2 33.5 8.2 C35.5 10.2 36 12.7 37 15.2 C38 17.7 38.5 20.2 37.5 22.7 C37 25.2 36.5 28.2 35 30.2 C33.5 32.7 31.5 34.7 29 36.2 C26.5 37.7 23.5 38.7 20.5 39.2 C17.5 39.2 15 38.2 12.5 37.2 C10 35.7 7.5 34.2 6 31.7 C4 29.2 3 26.2 2.5 23.2 C2 20.2 2.5 17.2 3.5 14.7 C4.5 11.7 6 9.2 8.5 7.2 C11 5.2 13.5 4.2 16.5 3.7 C18 3.4 19 3.3 20 3.2 Z"
                    fill="#231B15"
                    fillOpacity="0.22"
                  />
                  <path
                    d="M20 2 C22.5 1.5 24.5 3 27 3.5 C29.5 4 32 5 33.5 7 C35.5 9 36 11.5 37 14 C38 16.5 38.5 19 37.5 21.5 C37 24 36.5 27 35 29 C33.5 31.5 31.5 33.5 29 35 C26.5 36.5 23.5 37.5 20.5 38 C17.5 38 15 37 12.5 36 C10 34.5 7.5 33 6 30.5 C4 28 3 25 2.5 22 C2 19 2.5 16 3.5 13.5 C4.5 10.5 6 8 8.5 6 C11 4 13.5 3 16.5 2.5 C18 2.2 19 2.1 20 2 Z"
                    fill="#B8422A"
                    stroke="#8F301D"
                    strokeWidth="1.2"
                  />
                  <circle
                    cx="20"
                    cy="20"
                    r="13.2"
                    fill="none"
                    stroke="#FFFDF9"
                    strokeOpacity="0.38"
                    strokeWidth="0.9"
                  />
                </svg>
                <div
                  style={{
                    position: "absolute",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "Plus Jakarta Sans",
                    fontSize: "13px",
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: "#FFFDF9",
                  }}
                >
                  OPEN
                </div>
              </div>

              {/* Bottom Row: Addressing + Token Value Chip */}
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  display: "flex",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  padding: "0 24px 20px 24px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      fontFamily: "EB Garamond",
                      fontStyle: "italic",
                      fontSize: "34px",
                      fontWeight: 500,
                      lineHeight: 1.05,
                      color: "#231B15",
                    }}
                  >
                    For Maya
                  </div>
                  <div
                    style={{
                      display: "flex",
                      fontFamily: "Plus Jakarta Sans",
                      fontSize: "13.5px",
                      fontWeight: 400,
                      color: "#54473D",
                      marginTop: "3px",
                    }}
                  >
                    From Elena
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: "#FFFDF9",
                    border: "1px solid #DDD0BA",
                    borderRadius: "999px",
                    padding: "7px 14px",
                    boxShadow: "0 2px 6px rgba(35, 27, 21, 0.05)",
                  }}
                >
                  <div
                    style={{
                      width: "9px",
                      height: "9px",
                      borderRadius: "999px",
                      backgroundColor: "#D4A135",
                      border: "1px solid #B5831B",
                      marginRight: "8px",
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      fontFamily: "Plus Jakarta Sans",
                      fontSize: "14px",
                      fontWeight: 700,
                      color: "#231B15",
                    }}
                  >
                    GLDx · $50
                  </div>
                </div>
              </div>
            </div>

            {/* Golden Gift-Safe Seal Pill */}
            <div
              style={{
                marginTop: "22px",
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#FBF4E2",
                border: "1.5px solid #D4A135",
                borderRadius: "999px",
                padding: "8px 18px 8px 10px",
                boxShadow: "0 6px 18px rgba(35, 27, 21, 0.06)",
              }}
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 40 40"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M20 2 C22.5 1.5 24.5 3 27 3.5 C29.5 4 32 5 33.5 7 C35.5 9 36 11.5 37 14 C38 16.5 38.5 19 37.5 21.5 C37 24 36.5 27 35 29 C33.5 31.5 31.5 33.5 29 35 C26.5 36.5 23.5 37.5 20.5 38 C17.5 38 15 37 12.5 36 C10 34.5 7.5 33 6 30.5 C4 28 3 25 2.5 22 C2 19 2.5 16 3.5 13.5 C4.5 10.5 6 8 8.5 6 C11 4 13.5 3 16.5 2.5 C18 2.2 19 2.1 20 2 Z"
                  fill="#D4A135"
                  stroke="#B5831B"
                  strokeWidth="1.2"
                />
                <circle
                  cx="20"
                  cy="20"
                  r="13.2"
                  fill="none"
                  stroke="#2A1D06"
                  strokeOpacity="0.3"
                  strokeWidth="0.9"
                />
                <path
                  d="M20 11.5 L27 14.5 V20.2 C27 24.7 23.9 28.2 20 29.5 C16.1 28.2 13 24.7 13 20.2 V14.5 L20 11.5 Z"
                  fill="none"
                  stroke="#2A1D06"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M16.8 20.2 L19.1 22.5 L23.5 17.8"
                  fill="none"
                  stroke="#2A1D06"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div
                style={{
                  display: "flex",
                  fontFamily: "Plus Jakarta Sans",
                  fontSize: "14.5px",
                  fontWeight: 700,
                  color: "#7D5208",
                  marginLeft: "10px",
                }}
              >
                Gift-Safe
              </div>
              <div
                style={{
                  width: "1px",
                  height: "15px",
                  backgroundColor: "#D4A135",
                  opacity: 0.65,
                  marginLeft: "12px",
                  marginRight: "12px",
                }}
              />
              <div
                style={{
                  display: "flex",
                  fontFamily: "Plus Jakarta Sans",
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#7D5208",
                }}
              >
                CoinGecko Verified
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      fonts,
    }
  );
}
