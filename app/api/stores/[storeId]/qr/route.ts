import QRCode from "qrcode";

export async function GET(request: Request, context: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await context.params;
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? new URL(request.url).origin;
  const svg = await QRCode.toString(`${baseUrl}/?store=${encodeURIComponent(storeId)}`, {
    type: "svg",
    margin: 2,
    width: 320,
    color: { dark: "#0b172a", light: "#ffffff" },
  });
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
}
