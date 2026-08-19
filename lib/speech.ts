import { PollyClient, SynthesizeSpeechCommand } from "@aws-sdk/client-polly";

export async function synthesizeSpeech(text: string, language: "ko" | "en"): Promise<Uint8Array | null> {
  if (process.env.SPEECH_MODE !== "polly") return null;
  const client = new PollyClient({ region: process.env.AWS_REGION ?? "ap-northeast-2" });
  const response = await client.send(
    new SynthesizeSpeechCommand({
      Engine: "neural",
      OutputFormat: "mp3",
      Text: text.slice(0, 1500),
      VoiceId: language === "ko" ? "Seoyeon" : "Joanna",
    }),
  );
  return response.AudioStream ? response.AudioStream.transformToByteArray() : null;
}
