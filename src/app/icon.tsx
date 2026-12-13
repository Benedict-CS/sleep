import { ImageResponse } from "next/og";

export const size = { width: 192, height: 192 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#080b14",
          borderRadius: "40px",
          border: "4px solid #818cf8",
        }}
      >
        <svg width="112" height="112" viewBox="0 0 112 112">
          <circle cx="49" cy="58" r="37" fill="#c7d2fe" />
          <circle cx="65" cy="42" r="35" fill="#080b14" />
          <circle cx="81" cy="78" r="3" fill="#5eead4" />
          <circle cx="32" cy="25" r="2" fill="#5eead4" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
