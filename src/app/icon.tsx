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
        <span style={{ fontSize: "96px" }}>🌙</span>
      </div>
    ),
    { ...size }
  );
}
