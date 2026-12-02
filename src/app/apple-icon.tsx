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
        <span style={{ fontSize: "88px" }}>🌙</span>
      </div>
    ),
    { ...size }
  );
}
