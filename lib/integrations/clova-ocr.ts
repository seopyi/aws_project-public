export interface ClovaOcrField {
  index: number;
  text: string;
  confidence: number;
  vertices: Array<{ x: number; y: number }>;
}

export interface ClovaOcrDocument {
  fields: ClovaOcrField[];
  width?: number;
  height?: number;
}

interface ClovaResponse {
  images?: Array<{
    inferResult?: string;
    message?: string;
    convertedImageInfo?: { width?: number; height?: number };
    fields?: Array<{
      inferText?: string;
      inferConfidence?: number;
      boundingPoly?: { vertices?: Array<{ x?: number; y?: number }> };
    }>;
  }>;
}

function imageFormat(type: string): "png" | "jpg" {
  return type.includes("png") ? "png" : "jpg";
}

export function hasClovaOcrConfiguration(): boolean {
  return Boolean(process.env.CLOVA_OCR_INVOKE_URL?.trim() && process.env.CLOVA_OCR_SECRET?.trim());
}

export async function recognizeMenuText(file: File): Promise<ClovaOcrDocument> {
  const endpoint = process.env.CLOVA_OCR_INVOKE_URL?.trim();
  const secret = process.env.CLOVA_OCR_SECRET?.trim();
  if (!endpoint || !secret) throw new Error("CLOVA OCR 연결 설정이 필요합니다.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-OCR-SECRET": secret },
    body: JSON.stringify({
      version: "V2",
      requestId: crypto.randomUUID(),
      timestamp: Date.now(),
      lang: "ko",
      enableTableDetection: false,
      images: [{
        format: imageFormat(file.type),
        name: "menu",
        data: Buffer.from(await file.arrayBuffer()).toString("base64"),
      }],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => ({})) as ClovaResponse & { message?: string };
  if (!response.ok) throw new Error(`CLOVA OCR 호출 실패 (${response.status})`);
  const image = payload.images?.[0];
  if (!image || image.inferResult !== "SUCCESS") {
    throw new Error(image?.message || payload.message || "CLOVA OCR이 이미지를 읽지 못했습니다.");
  }
  const fields = (image.fields ?? []).map((field, index) => ({
    index,
    text: field.inferText?.normalize("NFC").trim() ?? "",
    confidence: Math.max(0, Math.min(1, Number(field.inferConfidence) || 0)),
    vertices: (field.boundingPoly?.vertices ?? []).map((vertex) => ({
      x: Number(vertex.x) || 0,
      y: Number(vertex.y) || 0,
    })),
  })).filter((field) => field.text);
  return {
    fields,
    ...(image.convertedImageInfo?.width ? { width: image.convertedImageInfo.width } : {}),
    ...(image.convertedImageInfo?.height ? { height: image.convertedImageInfo.height } : {}),
  };
}

export function compactOcrDocument(document: ClovaOcrDocument): string {
  return document.fields.map((field) => {
    const xs = field.vertices.map((vertex) => vertex.x);
    const ys = field.vertices.map((vertex) => vertex.y);
    const box = xs.length > 0
      ? `${Math.round(Math.min(...xs))},${Math.round(Math.min(...ys))},${Math.round(Math.max(...xs))},${Math.round(Math.max(...ys))}`
      : "0,0,0,0";
    return `[${field.index}] ${JSON.stringify(field.text)} box=${box} confidence=${field.confidence.toFixed(3)}`;
  }).join("\n");
}
