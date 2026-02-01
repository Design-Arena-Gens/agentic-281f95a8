"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

type GenerationState = "idle" | "generating" | "error" | "success";

const DEFAULT_DURATION_SECONDS = 5;
const DEFAULT_FPS = 30;
const DEFAULT_ZOOM_MULTIPLIER = 1.5;

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const downloadLinkRef = useRef<HTMLAnchorElement | null>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number>(DEFAULT_DURATION_SECONDS);
  const [fps, setFps] = useState<number>(DEFAULT_FPS);
  const [zoomMultiplier, setZoomMultiplier] = useState<number>(
    DEFAULT_ZOOM_MULTIPLIER,
  );
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<GenerationState>("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const mediaRecorderMimeType = useMemo(() => {
    if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
      return null;
    }
    const candidates = [
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
      "video/mp4",
    ];
    for (const type of candidates) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return null;
  }, []);

  const resetVideoUrl = useCallback(() => {
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
      setVideoUrl(null);
    }
  }, [videoUrl]);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0] ?? null;
      resetVideoUrl();
      setImageFile(file);
      setStatus("idle");
      setMessage(null);
    },
    [resetVideoUrl],
  );

  const loadImageElement = useCallback((file: File) => {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      };
      image.onerror = (error) => {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      };
      image.src = objectUrl;
    });
  }, []);

  const waitForMs = useCallback(
    (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    [],
  );

  const ensureCanvasContext = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      throw new Error("Canvas is unavailable.");
    }
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Unable to access 2D canvas context.");
    }
    return { canvas, context };
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!imageFile) {
      setStatus("error");
      setMessage("يرجى اختيار صورة أولاً.");
      return;
    }
    if (!mediaRecorderMimeType) {
      setStatus("error");
      setMessage("متصفحك لا يدعم إنشاء الفيديو باستخدام MediaRecorder.");
      return;
    }
    try {
      resetVideoUrl();
      setStatus("generating");
      setMessage("جاري إنشاء الفيديو...");

      const { canvas, context } = ensureCanvasContext();
      const imageElement = await loadImageElement(imageFile);

      canvas.width = imageElement.width;
      canvas.height = imageElement.height;

      const stream = canvas.captureStream(fps);
      const recorder = new MediaRecorder(stream, {
        mimeType: mediaRecorderMimeType,
        videoBitsPerSecond: 5_000_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      const recorderStopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () =>
          reject(new Error("حدث خطأ أثناء التسجيل. يرجى المحاولة مجدداً."));
      });

      recorder.start();

      const totalFrames = Math.max(1, Math.floor(duration * fps));
      const finalZoom = Math.max(1.01, zoomMultiplier);

      for (let frame = 0; frame < totalFrames; frame += 1) {
        const progress =
          totalFrames === 1 ? 1 : frame / (totalFrames - 1); // ensure zoom reaches final frame
        const zoom = 1 + progress * (finalZoom - 1);

        const sourceWidth = imageElement.width / zoom;
        const sourceHeight = imageElement.height / zoom;
        const sourceX = (imageElement.width - sourceWidth) / 2;
        const sourceY = (imageElement.height - sourceHeight) / 2;

        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(
          imageElement,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          0,
          0,
          canvas.width,
          canvas.height,
        );

        await waitForMs(1000 / fps);
      }

      recorder.stop();
      await recorderStopped;

      const videoBlob = new Blob(chunks, { type: mediaRecorderMimeType });
      const objectUrl = URL.createObjectURL(videoBlob);
      setVideoUrl(objectUrl);
      setStatus("success");
      setMessage("تم إنشاء الفيديو بنجاح!");

      if (videoRef.current) {
        videoRef.current.load();
      }
      if (downloadLinkRef.current) {
        downloadLinkRef.current.href = objectUrl;
        const baseName =
          imageFile.name.replace(/\.[^.]+$/, "") || "zoom-video";
        downloadLinkRef.current.download = `${baseName}.webm`;
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "تعذر إنشاء الفيديو. حاول مرة أخرى.";
      setStatus("error");
      setMessage(errorMessage);
      resetVideoUrl();
    }
  }, [
    duration,
    ensureCanvasContext,
    fps,
    imageFile,
    loadImageElement,
    mediaRecorderMimeType,
    resetVideoUrl,
    waitForMs,
    zoomMultiplier,
  ]);

  return (
    <div className="flex min-h-screen justify-center bg-gradient-to-br from-zinc-900 via-zinc-800 to-black px-6 py-12 text-white">
      <main className="flex w-full max-w-4xl flex-col items-center gap-10 rounded-3xl border border-white/10 bg-black/60 p-10 shadow-2xl backdrop-blur-xl">
        <header className="flex w-full flex-col gap-2 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-white">
            محول الصور إلى فيديو مع تأثير الزووم
          </h1>
          <p className="text-base text-zinc-300">
            ارفع صورة بصيغة JPG أو PNG، ثم أنشئ فيديو قصير مع تأثير زووم دقيق.
          </p>
        </header>

        <section className="flex w-full flex-col gap-6 rounded-2xl bg-white/5 p-8">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/20 px-8 py-10 text-center transition hover:border-white/40 hover:bg-white/5">
            <span className="text-lg font-medium text-white">
              اختر صورة من جهازك
            </span>
            <span className="text-sm text-zinc-400">
              يدعم ملفات ‎.jpg و ‎.png (حتى 12 ميغابايت)
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/jpg"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {imageFile && (
            <div className="rounded-xl border border-white/10 bg-black/40 px-6 py-4 text-sm text-zinc-300">
              <p>
                <span className="font-medium text-white">الملف المختار:</span>{" "}
                {imageFile.name} · {(imageFile.size / (1024 * 1024)).toFixed(2)}{" "}
                MB
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-white">
                مدة الفيديو (ثوانٍ)
              </span>
              <input
                type="number"
                value={duration}
                min={1}
                max={30}
                step={1}
                onChange={(event) =>
                  setDuration(Math.max(1, Number(event.target.value)))
                }
                className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-white outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/40"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-white">
                عدد الإطارات في الثانية
              </span>
              <input
                type="number"
                value={fps}
                min={10}
                max={60}
                step={1}
                onChange={(event) =>
                  setFps(Math.max(1, Number(event.target.value)))
                }
                className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-white outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/40"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-medium text-white">
                قوة الزووم (x)
              </span>
              <input
                type="number"
                value={zoomMultiplier}
                min={1.1}
                max={3}
                step={0.1}
                onChange={(event) =>
                  setZoomMultiplier(Math.max(1.1, Number(event.target.value)))
                }
                className="rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-white outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/40"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={status === "generating"}
            className="inline-flex items-center justify-center gap-3 rounded-xl bg-indigo-500 px-6 py-3 text-lg font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-indigo-500/70"
          >
            {status === "generating" ? "جاري الإنشاء..." : "إنشاء الفيديو"}
          </button>

          {message && (
            <p
              className={`rounded-lg px-4 py-3 text-sm ${
                status === "error"
                  ? "bg-red-500/10 text-red-300"
                  : status === "success"
                  ? "bg-emerald-500/10 text-emerald-300"
                  : "bg-indigo-500/10 text-indigo-200"
              }`}
            >
              {message}
            </p>
          )}
        </section>

        <section className="flex w-full flex-col gap-6 rounded-2xl bg-white/5 p-8">
          <h2 className="text-2xl font-semibold text-white">معاينة الفيديو</h2>
          <canvas ref={canvasRef} className="hidden" />
          <video
            ref={videoRef}
            controls
            className="w-full rounded-xl border border-white/10 bg-black"
          >
            {videoUrl && <source src={videoUrl} type={mediaRecorderMimeType ?? "video/webm"} />}
            متصفحك لا يدعم تشغيل الفيديو.
          </video>
          <a
            ref={downloadLinkRef}
            className="inline-flex items-center justify-center rounded-xl border border-white/20 px-6 py-3 text-lg font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
            href={videoUrl ?? undefined}
            download
            aria-disabled={!videoUrl}
          >
            تنزيل الفيديو
          </a>
        </section>
      </main>
    </div>
  );
}
