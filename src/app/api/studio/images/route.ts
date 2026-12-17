import {
  createReplicateClient,
  errorResponse,
  getFileOutput,
} from "@/lib/replicate";

export const maxDuration = 120;

const aspectRatios = [
  "1:1",
  "16:9",
  "21:9",
  "3:2",
  "2:3",
  "4:5",
  "5:4",
  "3:4",
  "4:3",
  "9:16",
  "9:21",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  if (!process.env.REPLICATE_API_TOKEN?.trim()) {
    return Response.json(
      { error: "Ajoutez REPLICATE_API_TOKEN dans .env.local pour générer des images." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Le corps de la demande doit être du JSON valide." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Paramètres invalides." }, { status: 400 });
  }

  const prompt = body.prompt;
  const aspectRatio = body.aspectRatio;
  if (
    typeof prompt !== "string" ||
    prompt.trim().length < 8 ||
    prompt.length > 2000 ||
    typeof aspectRatio !== "string" ||
    !aspectRatios.includes(aspectRatio as (typeof aspectRatios)[number])
  ) {
    return Response.json(
      { error: "Décrivez l’image et choisissez un format valide." },
      { status: 400 },
    );
  }

  const replicate = createReplicateClient();
  if (!replicate) {
    return Response.json({ error: "Replicate n’est pas configuré." }, { status: 503 });
  }

  try {
    const output = await replicate.run("black-forest-labs/flux-schnell", {
      input: {
        prompt: prompt.trim(),
        aspect_ratio: aspectRatio,
        megapixels: "1",
        num_outputs: 1,
        num_inference_steps: 4,
        output_format: "png",
        output_quality: 90,
        go_fast: true,
      },
    });

    return new Response(getFileOutput(output), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "Replicate image generation failed.");
  }
}
