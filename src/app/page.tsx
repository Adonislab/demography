"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  getNumericValue,
  parseDemographicCsv,
  type DemographicDataset,
} from "@/lib/demography";

type Tool = "home" | "image" | "video" | "montage" | "demography";
type VideoMode = "text" | "image" | "transition";
type StudioAsset = {
  id: string;
  name: string;
  file: File;
  previewUrl: string;
  kind: "image" | "video";
  source: "generated" | "uploaded" | "data";
};
type ChartPoint = { label: string; value: number };

const navigation: { id: Tool; label: string; icon: string }[] = [
  { id: "home", label: "Vue d’ensemble", icon: "⌂" },
  { id: "image", label: "Image IA", icon: "✳" },
  { id: "video", label: "Génération vidéo", icon: "▶" },
  { id: "montage", label: "Montage", icon: "▤" },
  { id: "demography", label: "Atelier démographie", icon: "⌁" },
];

const aspectRatios = ["1:1", "16:9", "9:16", "4:3", "3:2"] as const;
const videoRatios = ["16:9", "9:16", "1:1"] as const;
const videoDurations = [5, 8, 10, 15] as const;
const videoQualities = ["360p", "540p", "720p", "1080p"] as const;
const maxImageBytes = 10 * 1024 * 1024;
const maxAudioBytes = 20 * 1024 * 1024;

function isOneOf<T extends readonly (string | number)[]>(
  value: unknown,
  options: T,
): value is T[number] {
  return options.some((option) => option === value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(
    value,
  );
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function drawImageCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(
    image,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

function createTimestampedFile(
  parts: BlobPart[],
  baseName: string,
  extension: string,
  type: string,
) {
  return new File(parts, `${baseName}-${Date.now()}.${extension}`, { type });
}

function drawTextOverlay(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
) {
  const trimmedText = text.trim();
  if (!trimmedText) return;

  context.save();
  context.font = "600 38px Arial, sans-serif";
  context.textBaseline = "top";
  const maxTextWidth = width - 128;
  const lines: string[] = [];
  let line = "";
  for (const word of trimmedText.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxTextWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  const lineHeight = 48;
  const padding = 22;
  const boxHeight = lines.length * lineHeight + padding * 2;
  const top = height - boxHeight - 36;
  context.fillStyle = "rgba(9, 18, 16, 0.78)";
  context.fillRect(40, top, width - 80, boxHeight);
  context.fillStyle = "#ffffff";
  lines.forEach((textLine, index) => {
    context.fillText(
      textLine,
      40 + padding,
      top + padding + index * lineHeight,
      maxTextWidth,
    );
  });
  context.restore();
}

async function drawMontageFrames(
  context: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  width: number,
  height: number,
  overlayText: string,
) {
  for (const image of images) {
    const slideStartedAt = performance.now();
    while (performance.now() - slideStartedAt < 2200) {
      const fade = Math.min(1, (performance.now() - slideStartedAt) / 250);
      context.fillStyle = "#0b1215";
      context.fillRect(0, 0, width, height);
      context.globalAlpha = fade;
      drawImageCover(context, image, width, height);
      context.globalAlpha = 1;
      drawTextOverlay(context, overlayText, width, height);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }
  }
}

export default function Home() {
  const [activeTool, setActiveTool] = useState<Tool>("home");
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [montageIds, setMontageIds] = useState<string[]>([]);
  const [montageAudio, setMontageAudio] = useState<File | null>(null);
  const [montageText, setMontageText] = useState("");
  const [selectedImageId, setSelectedImageId] = useState("");
  const [selectedLastImageId, setSelectedLastImageId] = useState("");
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageAspectRatio, setImageAspectRatio] =
    useState<(typeof aspectRatios)[number]>("16:9");
  const [videoMode, setVideoMode] = useState<VideoMode>("text");
  const [videoPrompt, setVideoPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [videoAspectRatio, setVideoAspectRatio] =
    useState<(typeof videoRatios)[number]>("16:9");
  const [duration, setDuration] = useState<(typeof videoDurations)[number]>(5);
  const [quality, setQuality] = useState<(typeof videoQualities)[number]>("540p");
  const [seed, setSeed] = useState("");
  const [generateAudio, setGenerateAudio] = useState(false);
  const [multiClip, setMultiClip] = useState(false);
  const [dataset, setDataset] = useState<DemographicDataset | null>(null);
  const [datasetName, setDatasetName] = useState("");
  const [xColumn, setXColumn] = useState(0);
  const [yColumn, setYColumn] = useState<number | null>(null);
  const [chartType, setChartType] = useState<"bar" | "line">("bar");
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const chartRef = useRef<SVGSVGElement>(null);
  const objectUrls = useRef(new Set<string>());
  const imageAssets = assets.filter((asset) => asset.kind === "image");
  const montageAssets = montageIds
    .map((id) => imageAssets.find((asset) => asset.id === id))
    .filter((asset): asset is StudioAsset => asset !== undefined);
  const numericColumn =
    yColumn !== null ? yColumn : (dataset?.numericColumns[0] ?? null);

  useEffect(
    () => () => {
      objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrls.current.clear();
    },
    [],
  );

  function addAsset(
    file: File,
    kind: StudioAsset["kind"],
    source: StudioAsset["source"],
  ) {
    const previewUrl = URL.createObjectURL(file);
    objectUrls.current.add(previewUrl);
    const asset: StudioAsset = {
      id: crypto.randomUUID(),
      name: file.name,
      file,
      previewUrl,
      kind,
      source,
    };
    setAssets((current) => [asset, ...current]);
    if (kind === "image") setSelectedImageId(asset.id);
    return asset;
  }

  function removeAsset(id: string) {
    const asset = assets.find((item) => item.id === id);
    if (asset) {
      URL.revokeObjectURL(asset.previewUrl);
      objectUrls.current.delete(asset.previewUrl);
    }
    setAssets((current) => current.filter((item) => item.id !== id));
    setMontageIds((current) => current.filter((item) => item !== id));
    if (selectedImageId === id) setSelectedImageId("");
    if (selectedLastImageId === id) setSelectedLastImageId("");
  }

  async function createImage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsWorking(true);

    try {
      const response = await fetch("/api/studio/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          aspectRatio: imageAspectRatio,
        }),
      });
      if (!response.ok) {
        throw new Error(
          await errorMessage(response, "La création de l’image a échoué."),
        );
      }

      const blob = await response.blob();
      if (!blob.size || !blob.type.startsWith("image/")) {
        throw new Error("Replicate n’a pas renvoyé une image valide.");
      }
      const image = createTimestampedFile([blob], "scenario", "png", blob.type);
      addAsset(image, "image", "generated");
      setNotice("Image ajoutée à votre bibliothèque de médias.");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  function uploadImages(files: FileList | null) {
    setError("");
    setNotice("");
    if (!files) return;

    const rejected: string[] = [];
    Array.from(files).forEach((file) => {
      if (
        file.size > maxImageBytes ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      ) {
        rejected.push(file.name);
      } else {
        addAsset(file, "image", "uploaded");
      }
    });

    if (rejected.length) {
      setError(
        `Images ignorées (PNG, JPEG ou WebP, 10 Mo max) : ${rejected.join(", ")}`,
      );
    } else {
      setNotice("Image(s) ajoutée(s) à votre bibliothèque.");
    }
  }

  async function createVideo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    const firstImage = imageAssets.find((asset) => asset.id === selectedImageId);
    const lastImage = imageAssets.find(
      (asset) => asset.id === selectedLastImageId,
    );
    if (videoMode !== "text" && !firstImage) {
      setError("Choisissez une image à animer dans votre bibliothèque.");
      return;
    }
    if (videoMode === "transition" && !lastImage) {
      setError("Choisissez aussi l’image de fin de la transition.");
      return;
    }

    setIsWorking(true);
    try {
      const formData = new FormData();
      formData.set("mode", videoMode);
      formData.set("prompt", videoPrompt.trim());
      formData.set("negativePrompt", negativePrompt);
      formData.set("aspectRatio", videoAspectRatio);
      formData.set("duration", String(duration));
      formData.set("quality", quality);
      formData.set("seed", seed);
      formData.set("generateAudio", String(generateAudio));
      formData.set("multiClip", String(multiClip));
      if (firstImage) formData.set("image", firstImage.file, firstImage.name);
      if (videoMode === "transition" && lastImage) {
        formData.set("lastFrameImage", lastImage.file, lastImage.name);
      }

      const response = await fetch("/api/studio/videos", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        throw new Error(
          await errorMessage(response, "La génération de la vidéo a échoué."),
        );
      }

      const blob = await response.blob();
      if (!blob.size || !blob.type.startsWith("video/")) {
        throw new Error("Replicate n’a pas renvoyé un fichier vidéo valide.");
      }
      const video = createTimestampedFile([blob], "scenario", "mp4", blob.type);
      addAsset(video, "video", "generated");
      setNotice("Vidéo ajoutée à votre bibliothèque de médias.");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  function toggleMontageImage(id: string) {
    setMontageIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  function moveMontageImage(id: string, direction: -1 | 1) {
    setMontageIds((current) => {
      const index = current.indexOf(id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const updated = [...current];
      [updated[index], updated[target]] = [updated[target], updated[index]];
      return updated;
    });
  }

  function chooseMontageAudio(file: File | undefined) {
    setError("");
    setNotice("");
    if (!file) return;
    if (!file.type.startsWith("audio/") || file.size > maxAudioBytes) {
      setError("Choisissez un fichier audio lisible de 20 Mo maximum.");
      return;
    }
    setMontageAudio(file);
    setNotice("Bande-son ajoutée au montage local.");
  }

  async function createMontage() {
    setError("");
    setNotice("");
    if (montageAssets.length < 2) {
      setError("Ajoutez au moins deux images au montage.");
      return;
    }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      setError("Votre navigateur ne prend pas en charge l’export vidéo WebM.");
      return;
    }
    if (montageAudio && !window.AudioContext) {
      setError("Votre navigateur ne prend pas en charge l’ajout d’une bande-son.");
      return;
    }

    setIsWorking(true);
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context) {
      setIsWorking(false);
      setError("Impossible de préparer le canevas vidéo.");
      return;
    }

    const mimeType = (
      montageAudio
        ? [
            "video/webm;codecs=vp8,opus",
            "video/webm;codecs=vp9,opus",
            "video/webm",
          ]
        : [
            "video/webm;codecs=vp8",
            "video/webm;codecs=vp9",
            "video/webm",
          ]
    ).find((candidate) => MediaRecorder.isTypeSupported(candidate));
    if (!mimeType) {
      setIsWorking(false);
      setError("Aucun encodeur WebM compatible n’est disponible.");
      return;
    }

    const stream = canvas.captureStream(24);
    let recorder: MediaRecorder | undefined;
    let audioContext: AudioContext | undefined;
    try {
      const images = await Promise.all(
        montageAssets.map(async (asset) => {
          const image = new window.Image();
          image.src = asset.previewUrl;
          await image.decode();
          return image;
        }),
      );
      let audioSource: AudioBufferSourceNode | undefined;
      if (montageAudio) {
        audioContext = new AudioContext();
        await audioContext.resume();
        let audioBuffer: AudioBuffer;
        try {
          audioBuffer = await audioContext.decodeAudioData(
            await montageAudio.arrayBuffer(),
          );
        } catch {
          throw new Error(
            "Le navigateur ne peut pas lire ce fichier audio. Essayez un MP3, WAV, OGG ou M4A.",
          );
        }
        const audioDestination = audioContext.createMediaStreamDestination();
        audioSource = audioContext.createBufferSource();
        audioSource.buffer = audioBuffer;
        audioSource.connect(audioDestination);
        audioDestination.stream
          .getAudioTracks()
          .forEach((track) => stream.addTrack(track));
      }

      const chunks: Blob[] = [];
      recorder = new MediaRecorder(stream, { mimeType });
      const recordedVideo = new Promise<Blob>((resolve, reject) => {
        recorder?.addEventListener("dataavailable", (event) => {
          if (event.data.size) chunks.push(event.data);
        });
        recorder?.addEventListener("error", () =>
          reject(new Error("L’enregistrement du montage a échoué.")),
        );
        recorder?.addEventListener("stop", () => {
          if (!chunks.length) {
            reject(new Error("Le montage vidéo généré est vide."));
            return;
          }
          resolve(new Blob(chunks, { type: mimeType }));
        });
      });

      recorder.start(250);
      audioSource?.start();
      await drawMontageFrames(
        context,
        images,
        canvas.width,
        canvas.height,
        montageText,
      );
      recorder.stop();
      const blob = await recordedVideo;
      const video = createTimestampedFile([blob], "montage", "webm", blob.type);
      addAsset(video, "video", "generated");
      setNotice("Montage WebM créé localement et ajouté à la bibliothèque.");
    } catch (montageError) {
      setError(
        montageError instanceof Error
          ? montageError.message
          : "Impossible de créer le montage.",
      );
      if (recorder && recorder.state !== "inactive") recorder.stop();
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      await audioContext?.close();
      setIsWorking(false);
    }
  }

  async function loadDataset(file: File | undefined) {
    setError("");
    setNotice("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024 || !file.name.toLowerCase().endsWith(".csv")) {
      setError("Choisissez un fichier CSV de 5 Mo maximum.");
      return;
    }

    try {
      const parsed = parseDemographicCsv(await file.text());
      setDataset(parsed);
      setDatasetName(file.name);
      setXColumn(0);
      setYColumn(
        parsed.numericColumns.find((column) => column !== 0) ??
          parsed.numericColumns[0],
      );
      setNotice(
        `${parsed.rows.length} lignes chargées localement. Les lignes brutes ne sont pas envoyées à Replicate.`,
      );
    } catch (parseError) {
      setDataset(null);
      setDatasetName("");
      setError(
        parseError instanceof Error
          ? parseError.message
          : "Le fichier CSV n’a pas pu être lu.",
      );
    }
  }

  const chartPoints: ChartPoint[] = dataset && numericColumn !== null
    ? dataset.rows
        .map((row) => ({
          label: row[xColumn]?.trim() || "Sans libellé",
          value: getNumericValue(row[numericColumn] ?? ""),
        }))
        .filter((point): point is ChartPoint => point.value !== null)
        .slice(0, 20)
    : [];
  const values = chartPoints.map((point) => point.value);
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(1, ...values);
  const valueRange = maximum - minimum || 1;
  const chartY = (value: number) => 228 - ((value - minimum) / valueRange) * 170;
  const zeroY = chartY(0);
  const average = values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : 0;
  const change =
    values.length > 1 && values[0] !== 0
      ? ((values.at(-1)! - values[0]) / Math.abs(values[0])) * 100
      : null;

  async function exportChart() {
    setError("");
    const svg = chartRef.current;
    if (!svg || chartPoints.length < 2) {
      setError("Chargez au moins deux valeurs pour exporter un graphique.");
      return;
    }

    const imageUrl = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: "image/svg+xml;charset=utf-8",
      }),
    );
    try {
      const image = new window.Image();
      image.src = imageUrl;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1440;
      canvas.height = 720;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Impossible de préparer le graphique.");
      context.fillStyle = "#f4f6f4";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("L’export PNG du graphique a échoué.")),
        );
      });
      addAsset(
        createTimestampedFile(
          [png],
          "graphique-demographique",
          "png",
          "image/png",
        ),
        "image",
        "data",
      );
      setNotice("Graphique exporté comme image dans votre bibliothèque.");
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Impossible d’exporter le graphique.",
      );
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  const title =
    navigation.find((item) => item.id === activeTool)?.label ?? "Studio";

  return (
    <main className="studio-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#home"
          onClick={(event) => {
            event.preventDefault();
            setActiveTool("home");
          }}
        >
          <span className="brand-mark">S</span>
          <span>scénario<span className="brand-dot">.</span></span>
        </a>

        <div className="workspace-card">
          <span className="workspace-avatar">D</span>
          <span><small>ESPACE DE TRAVAIL</small><strong>Démographie & récits</strong></span>
          <span className="workspace-caret">⌄</span>
        </div>

        <nav className="studio-nav" aria-label="Outils du studio">
          <span className="nav-caption">CRÉER</span>
          {navigation.map((item) => (
            <button
              className={`nav-item${activeTool === item.id ? " selected" : ""}`}
              key={item.id}
              onClick={() => {
                setError("");
                setNotice("");
                setActiveTool(item.id);
              }}
              type="button"
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.id === "image" && assets.length > 0 && (
                <span className="nav-count">{imageAssets.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="provider-card">
            <span className="provider-status" />
            <div>
              <small>MOTEUR IA</small>
              <strong>Replicate · PixVerse</strong>
              <p>Les générations peuvent être facturées.</p>
            </div>
          </div>
          <div className="profile-row">
            <span className="profile-avatar">S</span>
            <span><strong>Mon studio</strong><small>Projet local</small></span>
            <span className="profile-more">···</span>
          </div>
        </div>
      </aside>

      <section className="studio-main">
        <header className="topbar">
          <div className="breadcrumb"><span>Studio</span><span>/</span><strong>{title}</strong></div>
          <div className="topbar-badge"><span /> PROJET LOCAL</div>
        </header>

        <div className="workspace">
          {activeTool === "home" && (
            <section className="home-view">
              <div className="hero-panel">
                <div className="hero-copy">
                  <span className="eyebrow"><span /> STUDIO NUMÉRIQUE · DÉMOGRAPHIE</span>
                  <h1>Les données racontent.<br /><em>Le studio leur donne forme.</em></h1>
                  <p>
                    Explorez des tendances de population, transformez des
                    scénarios en images et assemblez un récit visuel.
                  </p>
                  <button className="primary-button" onClick={() => setActiveTool("demography")} type="button">
                    Ouvrir l’atelier démographie <span>↗</span>
                  </button>
                </div>
                <div className="hero-graphic" aria-hidden="true">
                  <div className="orbit orbit-one" /><div className="orbit orbit-two" />
                  <div className="hero-sphere" /><div className="hero-spark">✳</div>
                  <span className="graphic-label label-pop">POPULATION</span>
                  <span className="graphic-label label-time">TEMPS</span>
                </div>
              </div>

              <div className="section-title-row">
                <div><span className="eyebrow">VOTRE CHAÎNE DE CRÉATION</span><h2>De la donnée au film</h2></div>
                <span className="local-note">Les CSV sont analysés dans ce navigateur.</span>
              </div>
              <div className="tool-cards">
                <button className="tool-card card-data" onClick={() => setActiveTool("demography")} type="button">
                  <span className="card-index">01 / DONNÉES</span><span className="tool-art chart-art"><i /><i /><i /><i /><i /></span>
                  <strong>Explorer les données</strong><span>Importez un CSV, comparez les indicateurs et exportez un graphique.</span>
                  <b>Ouvrir l’atelier <span>↗</span></b>
                </button>
                <button className="tool-card card-image" onClick={() => setActiveTool("image")} type="button">
                  <span className="card-index">02 / IMAGE IA</span><span className="tool-art image-art"><i>✳</i></span>
                  <strong>Imaginer une image</strong><span>Créez une illustration originale à partir d’un scénario textuel.</span>
                  <b>Créer une image <span>↗</span></b>
                </button>
                <button className="tool-card card-video" onClick={() => setActiveTool("video")} type="button">
                  <span className="card-index">03 / VIDÉO IA</span><span className="tool-art video-art"><i>▶</i></span>
                  <strong>Générer une vidéo</strong><span>Créez une vidéo depuis un texte ou animez une image avec PixVerse.</span>
                  <b>Ouvrir la génération vidéo <span>↗</span></b>
                </button>
                <button className="tool-card card-montage" onClick={() => setActiveTool("montage")} type="button">
                  <span className="card-index">04 / MONTAGE</span><span className="tool-art montage-art"><i /><i /><i /></span>
                  <strong>Assembler un montage</strong><span>Ordonnez vos images et créez une séquence vidéo localement.</span>
                  <b>Monter une vidéo <span>↗</span></b>
                </button>
              </div>
              <div className="privacy-strip"><span>◉</span><p><strong>Vos données restent à vous.</strong> L’analyse du CSV et le montage simple se font localement. Seules les demandes de génération envoyées à Replicate utilisent son service et peuvent être facturées.</p></div>
            </section>
          )}

          {activeTool === "image" && (
            <section className="tool-view">
              <div className="tool-heading">
                <span className="eyebrow">ATELIER 01 · IMAGE GÉNÉRATIVE</span>
                <h1>Une idée prend forme.</h1>
                <p>Décrivez un sujet, son action, le décor, la lumière et le cadrage. Pour les sujets démographiques, traitez l’image comme une illustration, pas comme une preuve statistique.</p>
              </div>
              <div className="creation-grid">
                <form className="studio-form" onSubmit={createImage}>
                  <label htmlFor="image-prompt">Votre description</label>
                  <textarea id="image-prompt" value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} minLength={8} maxLength={2000} required placeholder="Ex. Une place de marché dans une ville côtière en 2050, plusieurs générations échangent, lumière du matin, photographie documentaire chaleureuse…" />
                  <div className="field-foot"><span>Ajoutez sujet, action, décor, lumière et cadrage.</span><span>{imagePrompt.length}/2000</span></div>
                  <div className="field-row">
                    <label>Format
                      <select value={imageAspectRatio} onChange={(event) => {
                        if (isOneOf(event.target.value, aspectRatios)) setImageAspectRatio(event.target.value);
                      }}>
                        {aspectRatios.map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}
                      </select>
                    </label>
                    <label>Modèle
                      <input value="FLUX Schnell · Replicate" readOnly />
                    </label>
                  </div>
                  <div className="cost-note"><span>i</span> Cette génération est facturée par Replicate selon son tarif courant.</div>
                  <button className="primary-button wide-button" disabled={isWorking || imagePrompt.trim().length < 8} type="submit">
                    {isWorking ? <><span className="spinner" /> Création en cours…</> : <>Générer l’image <span>↗</span></>}
                  </button>
                </form>

                <div className="preview-panel">
                  <div className="panel-heading"><div><small>BIBLIOTHÈQUE DE MÉDIAS</small><strong>{imageAssets.length} image{imageAssets.length === 1 ? "" : "s"}</strong></div>
                    <label className="secondary-button upload-button">Importer
                      <input accept="image/png,image/jpeg,image/webp" multiple type="file" onChange={(event) => {
                        uploadImages(event.target.files);
                        event.target.value = "";
                      }} />
                    </label>
                  </div>
                  {imageAssets.length ? (
                    <div className="asset-grid">
                      {imageAssets.map((asset) => (
                        <article className={`asset-card${selectedImageId === asset.id ? " asset-selected" : ""}`} key={asset.id}>
                          <button aria-label={`Sélectionner ${asset.name}`} className="asset-preview" onClick={() => setSelectedImageId(asset.id)} type="button">
                            <Image alt={asset.name} height={180} src={asset.previewUrl} unoptimized width={260} />
                          </button>
                          <div className="asset-meta"><span>{asset.source === "data" ? "CSV" : asset.source === "uploaded" ? "IMPORTÉE" : "GÉNÉRÉE"}</span><button aria-label={`Supprimer ${asset.name}`} onClick={() => removeAsset(asset.id)} type="button">×</button></div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-library"><span>✳</span><strong>Votre bibliothèque démarre ici</strong><p>Générez une illustration ou importez une image pour l’animer et la monter.</p></div>
                  )}
                  {notice && <p className="notice-message" role="status">{notice}</p>}
                  {error && <p className="error-message" role="alert">{error}</p>}
                </div>
              </div>
            </section>
          )}

          {activeTool === "video" && (
            <section className="tool-view">
              <div className="tool-heading">
                <span className="eyebrow">ATELIER 02 · PIXVERSE V6</span>
                <h1>Générez une vidéo.</h1>
                <p>Générez une scène depuis un texte, animez une image générée/importée ou créez une transition. Pour capter l’attention, décrivez une intention, une action visible, un changement et l’image finale souhaitée.</p>
              </div>
              <div className="video-workspace">
                <form className="studio-form video-form" onSubmit={createVideo}>
                  <label htmlFor="video-mode">Mode de création</label>
                  <select id="video-mode" value={videoMode} onChange={(event) => {
                    if (event.target.value === "text" || event.target.value === "image" || event.target.value === "transition") {
                      setVideoMode(event.target.value);
                      if (event.target.value === "transition") setMultiClip(false);
                    }
                  }}>
                    <option value="text">Texte vers vidéo</option>
                    <option value="image">Animer une image</option>
                    <option value="transition">Transition début → fin</option>
                  </select>

                  {videoMode !== "text" && (
                    <ImagePicker
                      assets={imageAssets}
                      label={videoMode === "transition" ? "Image de départ" : "Image à animer"}
                      selectedId={selectedImageId}
                      onChange={setSelectedImageId}
                    />
                  )}
                  {videoMode === "transition" && (
                    <ImagePicker
                      assets={imageAssets}
                      label="Image de fin"
                      selectedId={selectedLastImageId}
                      onChange={setSelectedLastImageId}
                    />
                  )}

                  <label htmlFor="video-prompt">Scénario et mouvement</label>
                  <textarea id="video-prompt" value={videoPrompt} onChange={(event) => setVideoPrompt(event.target.value)} minLength={8} maxLength={2000} required placeholder="Décrivez le mouvement du sujet et de la caméra, le rythme et l’ambiance…" />
                  <label htmlFor="negative-prompt">À éviter <span className="optional">(facultatif)</span></label>
                  <input id="negative-prompt" value={negativePrompt} onChange={(event) => setNegativePrompt(event.target.value)} maxLength={500} placeholder="Flou, texte illisible, mouvements brusques…" />
                  <div className="field-row three-fields">
                    <label>Durée
                      <select value={duration} onChange={(event) => {
                        const value = Number(event.target.value);
                        if (isOneOf(value, videoDurations)) setDuration(value);
                      }}>{videoDurations.map((value) => <option key={value} value={value}>{value} s</option>)}</select>
                    </label>
                    <label>Qualité
                      <select value={quality} onChange={(event) => {
                        if (isOneOf(event.target.value, videoQualities)) setQuality(event.target.value);
                      }}>{videoQualities.map((value) => <option key={value} value={value}>{value}</option>)}</select>
                    </label>
                    <label>Format
                      <select value={videoAspectRatio} onChange={(event) => {
                        if (isOneOf(event.target.value, videoRatios)) setVideoAspectRatio(event.target.value);
                      }}>{videoRatios.map((value) => <option key={value} value={value}>{value}</option>)}</select>
                    </label>
                  </div>
                  <label htmlFor="seed">Graine <span className="optional">(facultatif)</span></label>
                  <input id="seed" inputMode="numeric" max="4294967295" min="0" onChange={(event) => setSeed(event.target.value)} placeholder="Aléatoire" type="number" value={seed} />
                  <div className="switch-row">
                    <label><input checked={generateAudio} onChange={(event) => setGenerateAudio(event.target.checked)} type="checkbox" /> Audio généré <span>peut augmenter le coût</span></label>
                    <label><input checked={multiClip} disabled={videoMode === "transition"} onChange={(event) => setMultiClip(event.target.checked)} type="checkbox" /> Multi-plans</label>
                  </div>
                  <div className="cost-note"><span>i</span> Les générations PixVerse sont facturées selon la durée, la résolution et l’audio.</div>
                  {videoMode !== "text" && <p className="privacy-message">L’image choisie sera envoyée à Replicate pour l’animation. N’envoyez pas d’image contenant des données personnelles ou confidentielles.</p>}
                  <button className="primary-button wide-button" disabled={isWorking || videoPrompt.trim().length < 8} type="submit">
                    {isWorking ? <><span className="spinner" /> Génération en cours…</> : <>Générer la vidéo <span>↗</span></>}
                  </button>
                </form>

                <div className="preview-panel">
                  <div className="panel-heading"><div><small>RÉSULTAT VIDÉO</small><strong>Vos créations</strong></div></div>
                  {assets.filter((asset) => asset.kind === "video").length ? (
                    <div className="video-results">
                      {assets.filter((asset) => asset.kind === "video").map((asset) => (
                        <article className="video-result" key={asset.id}>
                          <video controls playsInline src={asset.previewUrl} />
                          <div><span>{asset.source === "generated" ? "CRÉÉE" : "MONTAGE LOCAL"}</span><a download={asset.name} href={asset.previewUrl}>Télécharger</a><button aria-label={`Supprimer ${asset.name}`} onClick={() => removeAsset(asset.id)} type="button">×</button></div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-library"><span>▶</span><strong>Aucune vidéo pour le moment</strong><p>Une vidéo générée apparaîtra ici, avec les commandes d’aperçu et de téléchargement.</p></div>
                  )}
                  {notice && <p className="notice-message" role="status">{notice}</p>}
                  {error && <p className="error-message" role="alert">{error}</p>}
                </div>
              </div>
            </section>
          )}

          {activeTool === "montage" && (
            <section className="tool-view">
              <div className="tool-heading">
                <span className="eyebrow">ATELIER 03 · MONTAGE LOCAL</span>
                <h1>Assemblez les images en récit.</h1>
                <p>Réordonnez vos images, ajoutez si vous le souhaitez une bande-son et un texte incrusté, puis exportez une vidéo WebM. Le montage se fait dans votre navigateur, sans appel au modèle.</p>
              </div>
              <div className="montage-actions">
                <label className="secondary-button upload-button">Importer des images
                  <input accept="image/png,image/jpeg,image/webp" multiple type="file" onChange={(event) => {
                    uploadImages(event.target.files);
                    event.target.value = "";
                  }} />
                </label>
                <button className="primary-button" disabled={isWorking || montageAssets.length < 2} onClick={createMontage} type="button">
                  {isWorking ? <><span className="spinner" /> Création locale…</> : <>Exporter le montage WebM <span>↗</span></>}
                </button>
              </div>
              <div className="montage-options">
                <div className="montage-option">
                  <span className="montage-option-label">Bande-son <span className="optional">(facultative)</span></span>
                  <div className="montage-audio-controls">
                    <label className="secondary-button upload-button">Choisir un son
                      <input accept="audio/*" type="file" onChange={(event) => {
                        chooseMontageAudio(event.target.files?.[0]);
                        event.target.value = "";
                      }} />
                    </label>
                    {montageAudio ? (
                      <span className="audio-file-name" title={montageAudio.name}>
                        {montageAudio.name}
                        <button aria-label="Retirer la bande-son" onClick={() => setMontageAudio(null)} type="button">×</button>
                      </span>
                    ) : <span className="option-hint">Aucun son ajouté</span>}
                  </div>
                  <small>MP3, WAV, OGG ou M4A · 20 Mo max. Le son démarre au début; s’il est plus court que la séquence, la vidéo continue sans son.</small>
                </div>
                <label className="montage-option" htmlFor="montage-overlay-text">
                  <span className="montage-option-label">Texte incrusté <span className="optional">(facultatif)</span></span>
                  <input id="montage-overlay-text" maxLength={140} onChange={(event) => setMontageText(event.target.value)} placeholder="Ex. Les villes de demain" value={montageText} />
                  <small>Le texte choisi s’affiche sur chaque image. Laissez vide pour ne pas en ajouter.</small>
                </label>
              </div>
              {error && <p className="error-message" role="alert">{error}</p>}
              {notice && <p className="notice-message" role="status">{notice}</p>}
              <div className="montage-layout">
                <div className="montage-library">
                  <div className="panel-heading"><div><small>IMAGES DISPONIBLES</small><strong>{imageAssets.length} élément{imageAssets.length === 1 ? "" : "s"}</strong></div></div>
                  {imageAssets.length ? <div className="asset-grid">
                    {imageAssets.map((asset) => (
                      <article className={`asset-card${montageIds.includes(asset.id) ? " asset-selected" : ""}`} key={asset.id}>
                        <button aria-label={`Ajouter ${asset.name} au montage`} className="asset-preview" onClick={() => toggleMontageImage(asset.id)} type="button">
                          <Image alt={asset.name} height={180} src={asset.previewUrl} unoptimized width={260} />
                        </button>
                        <div className="asset-meta"><span>{asset.source === "data" ? "GRAPHIQUE" : asset.source === "uploaded" ? "IMPORTÉE" : "GÉNÉRÉE"}</span><button onClick={() => toggleMontageImage(asset.id)} type="button">{montageIds.includes(asset.id) ? "Retirer" : "Ajouter"}</button></div>
                      </article>
                    ))}
                  </div> : <div className="empty-library"><span>▤</span><strong>Ajoutez vos premières images</strong><p>Les images générées, importées ou exportées depuis l’atelier démographie seront disponibles ici.</p></div>}
                </div>
                <div className="timeline-panel">
                  <div className="panel-heading"><div><small>SÉQUENCE</small><strong>{montageAssets.length} plans · environ {(montageAssets.length * 2.2).toFixed(1)} s</strong></div></div>
                  {montageAssets.length ? <ol className="timeline-list">
                    {montageAssets.map((asset, index) => (
                      <li key={asset.id}>
                        <span className="timeline-number">{String(index + 1).padStart(2, "0")}</span>
                        <Image alt="" height={68} src={asset.previewUrl} unoptimized width={92} />
                        <span className="timeline-name">{asset.name}</span>
                        <button aria-label="Déplacer vers le haut" disabled={index === 0} onClick={() => moveMontageImage(asset.id, -1)} type="button">↑</button>
                        <button aria-label="Déplacer vers le bas" disabled={index === montageAssets.length - 1} onClick={() => moveMontageImage(asset.id, 1)} type="button">↓</button>
                        <button aria-label="Retirer du montage" onClick={() => toggleMontageImage(asset.id)} type="button">×</button>
                      </li>
                    ))}
                  </ol> : <div className="empty-timeline">Sélectionnez deux images ou plus pour créer une séquence.</div>}
                  <p className="privacy-message">L’export WebM et le texte sont créés localement. Le fichier audio choisi reste dans votre navigateur. Pour générer une vidéo par IA, ouvrez l’onglet « Génération vidéo ».</p>
                </div>
              </div>
            </section>
          )}

          {activeTool === "demography" && (
            <section className="tool-view">
              <div className="tool-heading">
                <span className="eyebrow">ATELIER 04 · EXPLORATION LOCALE</span>
                <h1>Donnez une forme aux tendances.</h1>
                <p>Importez un tableau agrégé, choisissez une dimension et un indicateur, puis exportez un graphique dans votre bibliothèque de médias.</p>
              </div>
              <div className="data-toolbar">
                <label className="secondary-button upload-button">Importer un CSV
                  <input accept=".csv,text/csv" type="file" onChange={(event) => {
                    void loadDataset(event.target.files?.[0]);
                    event.target.value = "";
                  }} />
                </label>
                {datasetName && <span className="dataset-name">▤ {datasetName}</span>}
                <span className="local-note">CSV analysé dans ce navigateur · 5 Mo / 5000 lignes max</span>
              </div>
              {error && <p className="error-message" role="alert">{error}</p>}
              {notice && <p className="notice-message" role="status">{notice}</p>}
              {dataset && numericColumn !== null ? (
                <>
                  <div className="data-summary">
                    <article><small>LIGNES IMPORTÉES</small><strong>{dataset.rows.length}</strong><span>Observations dans le fichier</span></article>
                    <article><small>INDICATEUR MOYEN</small><strong>{formatNumber(average)}</strong><span>{dataset.headers[numericColumn]}</span></article>
                    <article><small>ÉVOLUTION AFFICHÉE</small><strong className={change !== null && change < 0 ? "negative-value" : ""}>{change === null ? "—" : `${change > 0 ? "+" : ""}${formatNumber(change)} %`}</strong><span>Première à dernière valeur du graphique</span></article>
                  </div>
                  <div className="data-workspace">
                    <div className="chart-panel">
                      <div className="chart-panel-heading"><div><small>VISUALISATION · 20 PREMIÈRES VALEURS</small><strong>{dataset.headers[numericColumn]} par {dataset.headers[xColumn]}</strong></div>
                        <label className="chart-type-select"><span className="sr-only">Type de graphique</span><select value={chartType} onChange={(event) => setChartType(event.target.value === "line" ? "line" : "bar")}><option value="bar">Barres</option><option value="line">Courbe</option></select></label>
                      </div>
                      <div className="chart-options">
                        <label>Dimension
                          <select value={xColumn} onChange={(event) => setXColumn(Number(event.target.value))}>{dataset.headers.map((header, index) => <option key={`${header}-${index}`} value={index}>{header}</option>)}</select>
                        </label>
                        <label>Indicateur numérique
                          <select value={numericColumn} onChange={(event) => setYColumn(Number(event.target.value))}>{dataset.numericColumns.map((index) => <option key={index} value={index}>{dataset.headers[index]}</option>)}</select>
                        </label>
                        <button className="secondary-button" disabled={chartPoints.length < 2} onClick={() => void exportChart()} type="button">Exporter en image</button>
                      </div>
                      <div className="chart-wrap">
                        {chartPoints.length >= 2 ? (
                          <svg aria-label={`${chartType === "bar" ? "Graphique en barres" : "Graphique en courbe"} de ${dataset.headers[numericColumn]}`} className="demographic-chart" ref={chartRef} role="img" viewBox="0 0 900 340">
                            <rect height="340" width="900" fill="#f4f6f4" rx="18" />
                            {[0, 1, 2, 3].map((line) => {
                              const y = 52 + line * 58;
                              return <g key={line}><line x1="62" x2="870" y1={y} y2={y} stroke="#dde2de" strokeDasharray="4 7" /><text fill="#72807a" fontSize="12" x="14" y={y + 4}>{formatNumber(maximum - (line / 3) * valueRange)}</text></g>;
                            })}
                            {chartType === "bar" ? chartPoints.map((point, index) => {
                              const slot = 790 / chartPoints.length;
                              const barWidth = Math.min(32, slot * 0.62);
                              const height = Math.abs(zeroY - chartY(point.value));
                              return <g key={`${point.label}-${index}`}><rect fill="#3e7864" height={height} rx="6" width={barWidth} x={72 + index * slot + (slot - barWidth) / 2} y={Math.min(zeroY, chartY(point.value))} /><text fill="#66736c" fontSize="10" textAnchor="middle" transform={`rotate(-30 ${72 + index * slot + slot / 2} 294)`} x={72 + index * slot + slot / 2} y="294">{point.label.slice(0, 13)}</text></g>;
                            }) : (
                              <g><polyline fill="none" points={chartPoints.map((point, index) => `${72 + index * (790 / (chartPoints.length - 1))},${chartY(point.value)}`).join(" ")} stroke="#3e7864" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />{chartPoints.map((point, index) => <circle key={`${point.label}-${index}`} cx={72 + index * (790 / (chartPoints.length - 1))} cy={chartY(point.value)} fill="#fff" r="5" stroke="#3e7864" strokeWidth="3" />)}</g>
                            )}
                          </svg>
                        ) : <div className="empty-chart">Sélectionnez un indicateur contenant au moins deux valeurs numériques.</div>}
                      </div>
                      {change !== null && <p className="data-story">
                        <span>LECTURE RAPIDE</span>
                        {change === 0 ? "L’indicateur est stable entre la première et la dernière observation affichée." : `Entre « ${chartPoints[0]?.label} » et « ${chartPoints.at(-1)?.label} », ${dataset.headers[numericColumn]} ${change > 0 ? "augmente" : "diminue"} de ${formatNumber(Math.abs(change))} % dans les données importées.`}
                      </p>}
                    </div>
                    <aside className="data-side-panel">
                      <div className="panel-heading"><div><small>APERÇU DU TABLEAU</small><strong>{dataset.headers.length} colonnes</strong></div></div>
                      <div className="table-scroll"><table><thead><tr>{dataset.headers.slice(0, 5).map((header, index) => <th key={`${header}-${index}`}>{header}</th>)}</tr></thead><tbody>{dataset.rows.slice(0, 8).map((row, rowIndex) => <tr key={rowIndex}>{row.slice(0, 5).map((value, index) => <td key={`${rowIndex}-${index}`}>{value || "—"}</td>)}</tr>)}</tbody></table></div>
                      <div className="privacy-message"><strong>Confidentialité</strong><br />Les lignes du CSV restent dans ce navigateur. Si vous animez ensuite le graphique, seule l’image exportée sera envoyée à Replicate.</div>
                    </aside>
                  </div>
                </>
              ) : (
                <div className="csv-empty">
                  <span>⌁</span><h2>Commencez par un jeu de données agrégé</h2>
                  <p>Un CSV avec une colonne de période ou de catégorie et au moins une colonne numérique permet de tracer une tendance. Les valeurs sont explorées localement, pas envoyées au modèle.</p>
                  <div className="csv-example"><strong>annee;population</strong><br />2020;12000<br />2021;12450<br />2022;12900</div>
                </div>
              )}
            </section>
          )}

          {assets.length > 0 && activeTool !== "image" && activeTool !== "video" && (
            <div className="media-footer"><span>Bibliothèque locale</span><strong>{assets.length} média{assets.length === 1 ? "" : "s"}</strong><button onClick={() => setActiveTool("image")} type="button">Voir les images ↗</button></div>
          )}
        </div>
      </section>
    </main>
  );
}

function ImagePicker({
  assets,
  label,
  selectedId,
  onChange,
}: {
  assets: StudioAsset[];
  label: string;
  selectedId: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="picker-label">{label}
      <select value={selectedId} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choisir dans la bibliothèque…</option>
        {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
      </select>
      {!assets.length && <span className="picker-hint">Importez une image ou créez-en une dans l’atelier Image IA.</span>}
    </label>
  );
}
