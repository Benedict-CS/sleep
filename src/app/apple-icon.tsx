import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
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
          background: "#080b14",
          borderRadius: "38px",
          border: "4px solid #818cf8",
        }}
      >
        <svg width="104" height="104" viewBox="0 0 104 104">
          <circle cx="46" cy="54" r="34" fill="#c7d2fe" />
          <circle cx="61" cy="39" r="32" fill="#080b14" />
          <circle cx="75" cy="72" r="3" fill="#5eead4" />
          <circle cx="30" cy="24" r="2" fill="#5eead4" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
