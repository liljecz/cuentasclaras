import { ImageResponse } from "next/og";

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const px = raw === "512" ? 512 : 192;
  const radius = Math.round(px * 0.22);
  const svgSize = Math.round(px * 0.64);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(145deg, #10b981 0%, #047857 58%, #064e3b 100%)",
          borderRadius: radius,
        }}
      >
        <svg width={svgSize} height={svgSize} viewBox="0 0 64 64" fill="none">
          <path
            d="M44 21.5A16 16 0 1 0 44 42.5"
            stroke="#FFFFFF"
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <circle cx="46" cy="43" r="9.5" fill="#FBBF24" />
          <path
            d="M41.8 43.2L44.7 46.1L50.5 40.3"
            stroke="#064E3B"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    { width: px, height: px },
  );
}
