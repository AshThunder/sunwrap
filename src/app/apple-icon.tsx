import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#FAF6EE",
          backgroundImage:
            "radial-gradient(circle at 28% 20%, #FFFBF2 0%, #FAF6EE 58%, #EFE5D1 100%)",
        }}
      >
        <svg
          width="136"
          height="136"
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M16 2.8 C18.4 2.4 20.6 3.6 22.8 4.4 C25 5.2 27 6.6 28.2 8.7 C29.5 10.8 29.8 13.4 30.3 15.8 C30.8 18.3 30.2 20.8 29.2 23 C28.1 25.2 26.4 27.1 24.3 28.4 C22.1 29.7 19.6 30.6 17 30.8 C14.4 31 11.8 30.3 9.5 29 C7.2 27.7 5.2 25.9 3.9 23.7 C2.5 21.4 1.8 18.8 1.9 16.1 C2 13.4 2.8 10.8 4.3 8.6 C5.8 6.4 7.9 4.7 10.3 3.7 C12.2 2.9 14.1 3 16 2.8 Z"
            fill="#231B15"
            fillOpacity="0.14"
          />
          <path
            d="M16 2 C18.4 1.6 20.6 2.8 22.8 3.6 C25 4.4 27 5.8 28.2 7.9 C29.5 10 29.8 12.6 30.3 15 C30.8 17.5 30.2 20 29.2 22.2 C28.1 24.4 26.4 26.3 24.3 27.6 C22.1 28.9 19.6 29.8 17 30 C14.4 30.2 11.8 29.5 9.5 28.2 C7.2 26.9 5.2 25.1 3.9 22.9 C2.5 20.6 1.8 18 1.9 15.3 C2 12.6 2.8 10 4.3 7.8 C5.8 5.6 7.9 3.9 10.3 2.9 C12.2 2.1 14.1 2.2 16 2 Z"
            fill="#B8422A"
            stroke="#8F301D"
            strokeWidth="0.95"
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
      </div>
    ),
    {
      ...size,
    }
  );
}
