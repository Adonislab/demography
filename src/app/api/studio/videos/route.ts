import {
  createReplicateClient,
  errorResponse,
  getFileOutput,
  isImageFile,
  validateImageFile,
} from "@/lib/replicate";

export const maxDuration = 300;

const durations = [5, 8, 10, 15] as const;
const qualities = ["360p", "540p", "720p", "1080p"] as const;
const aspectRatios = ["16:9", "9:16", "1:1"] as const;

function isOneOf<T extends readonly (string | number)[]>(
  value: unknown,
  options: T,
): value is T[number] {
  return options.some((option) => option === value);
}

function parseSeed(value: FormDataEntryValue | null): number | undefined | null {
  if (value === null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) return null;
  const seed = Number(value);
  return Number.isSafeInteger(seed) && seed <= 4_294_967_295 ? seed : null;
}

export async function POST(request: Request) {
  if (!process.env.REPLICATE_API_TOKEN?.trim()) {
    return Response.json(
      { error: "Ajoutez REPLICATE_API_TOKEN dans .env.local pour générer des vidéos." },
      { status: 503 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "Le formulaire d’envoi n’est pas valide." },
      { status: 400 },
    );
  }

  const mode = formData.get("mode");
  const prompt = formData.get("prompt");
  const negativePrompt = formData.get("negativePrompt") ?? "";
  const aspectRatio = formData.get("aspectRatio");
  const duration = Number(formData.get("duration"));
  const quality = formData.get("quality");
  const seed = parseSeed(formData.get("seed"));
  const generateAudio = formData.get("generateAudio") === "true";
  const multiClip = formData.get("multiClip") === "true";

  if (
    (mode !== "text" && mode !== "image" && mode !== "transition") ||
    typeof prompt !== "string" ||
    prompt.trim().length < 8 ||
    prompt.length > 2000 ||
    typeof negativePrompt !== "string" ||
    negativePrompt.length > 500 ||
    !isOneOf(duration, durations) ||
    !isOneOf(quality, qualities) ||
    !isOneOf(aspectRatio, aspectRatios) ||
    seed === null ||
    (mode === "transition" && multiClip)
  ) {
    return Response.json(
      { error: "Vérifiez le scénario et les réglages vidéo." },
      { status: 400 },
    );
  }

  const inputImage = formData.get("image");
  const lastFrameImage = formData.get("lastFrameImage");
  if (mode !== "text" && !isImageFile(inputImage)) {
    return Response.json(
      { error: "Ajoutez une image PNG, JPEG ou WebP pour animer." },
      { status: 400 },
    );
  }
  if (mode === "transition" && !isImageFile(lastFrameImage)) {
    return Response.json(
      { error: "Ajoutez aussi l’image de fin pour créer une transition." },
      { status: 400 },
    );
  }

  if (mode !== "text" && isImageFile(inputImage)) {
    const imageError = await validateImageFile(inputImage);
    if (imageError) {
      return Response.json({ error: imageError }, { status: 400 });
    }
  }
  if (mode === "transition" && isImageFile(lastFrameImage)) {
    const imageError = await validateImageFile(lastFrameImage);
    if (imageError) {
      return Response.json({ error: imageError }, { status: 400 });
    }
  }

  const replicate = createReplicateClient();
  if (!replicate) {
    return Response.json({ error: "Replicate n’est pas configuré." }, { status: 503 });
  }

  const input: Record<string, unknown> = {
    prompt: prompt.trim(),
    quality,
    duration,
    aspect_ratio: aspectRatio,
    negative_prompt: negativePrompt.trim(),
    generate_audio_switch: generateAudio,
    generate_multi_clip_switch: multiClip && mode !== "transition",
    ...(seed === undefined ? {} : { seed }),
    ...(mode !== "text" && isImageFile(inputImage) ? { image: inputImage } : {}),
    ...(mode === "transition" && isImageFile(lastFrameImage)
      ? { last_frame_image: lastFrameImage }
      : {}),
  };

  try {
    const output = await replicate.run("pixverse/pixverse-v6", { input });
    return new Response(getFileOutput(output), {
      headers: {
        "Content-Type": "video/mp4",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "Replicate video generation failed.");
  }
}
