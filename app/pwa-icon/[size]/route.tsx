import { ImageResponse } from "next/og";

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const px = raw === "512" ? 512 : 192;
  const fontSize = Math.round(px * 0.56);
  const radius = Math.round(px * 0.22);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #059669, #065f46)",
          borderRadius: radius,
          color: "#ffffff",
          fontSize,
          fontWeight: 900,
        }}
      >
        C
      </div>
    ),
    { width: px, height: px },
  );
}
