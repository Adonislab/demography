import Replicate from "replicate";

export function createReplicateClient() {
  const token = process.env.REPLICATE_API_TOKEN?.trim();
  return token ? new Replicate({ auth: token, useFileOutput: true }) : null;
}

export function getFileOutput(output: object): ReadableStream<Uint8Array> {
  const file = Array.isArray(output) ? output[0] : output;
  if (!(file instanceof ReadableStream)) {
    throw new Error("Replicate did not return a file stream.");
  }
  return file;
}

export function isImageFile(value: FormDataEntryValue | null): value is File {
  return value instanceof File;
}

export async function validateImageFile(file: File): Promise<string | null> {
  const maxSize = 10 * 1024 * 1024;
  const supportedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

  if (file.size === 0 || file.size > maxSize) {
    return "L’image doit peser moins de 10 Mo.";
  }
  if (!supportedTypes.has(file.type)) {
    return "Utilisez une image PNG, JPEG ou WebP.";
  }

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng =
    file.type === "image/png" &&
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg =
    file.type === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;
  const isWebp =
    file.type === "image/webp" &&
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  if (!isPng && !isJpeg && !isWebp) {
    return "Le fichier ne semble pas être une image valide.";
  }
  return null;
}

export function errorResponse(error: unknown, context: string) {
  console.error(
    context,
    error instanceof Error ? error.name : "Unknown error",
  );
  return Response.json(
    { error: "Replicate n’a pas pu terminer cette génération. Réessayez." },
    { status: 502 },
  );
}
