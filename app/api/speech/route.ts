import { synthesizeSpeech } from "@/lib/speech";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const text = url.searchParams.get("text")?.trim();
  const language = url.searchParams.get("language") === "en" ? "en" : "ko";
  if (!text) return Response.json({ mode: "browser", error: "text가 필요합니다." }, { status: 400 });
  const audio = await synthesizeSpeech(text, language);
  if (!audio) return Response.json({ mode: "browser" });
  return new Response(Uint8Array.from(audio).buffer, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" } });
}
