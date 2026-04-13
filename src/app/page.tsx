"use client";

import { useEffect, useRef, useState } from "react";

type ApiResponse = {
  videoUrl?: string;
  error?: string;
};

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [statusText, setStatusText] = useState("Drop an MP4 to begin");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processProgress, setProcessProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [resultPreviewUrl, setResultPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const processTimerRef = useRef<number | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isProcessing) {
      if (processTimerRef.current) {
        window.clearInterval(processTimerRef.current);
        processTimerRef.current = null;
      }
      return;
    }

    processTimerRef.current = window.setInterval(() => {
      setProcessProgress((current) => {
        if (current >= 95) {
          return current;
        }
        return current + Math.max(1, Math.round((95 - current) / 8));
      });
    }, 500);

    return () => {
      if (processTimerRef.current) {
        window.clearInterval(processTimerRef.current);
        processTimerRef.current = null;
      }
    };
  }, [isProcessing]);

  useEffect(() => {
    return () => {
      if (sourcePreviewUrl) {
        URL.revokeObjectURL(sourcePreviewUrl);
      }
      if (resultPreviewUrl) {
        URL.revokeObjectURL(resultPreviewUrl);
      }
    };
  }, [sourcePreviewUrl, resultPreviewUrl]);

  const clearResult = () => {
    if (resultPreviewUrl) {
      URL.revokeObjectURL(resultPreviewUrl);
    }
    setResultPreviewUrl(null);
  };

  const resetState = (status = "Drop an MP4 to begin") => {
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }

    if (sourcePreviewUrl) {
      URL.revokeObjectURL(sourcePreviewUrl);
    }
    clearResult();
    setFile(null);
    setStatusText(status);
    setUploadProgress(0);
    setProcessProgress(0);
    setIsUploading(false);
    setIsProcessing(false);
    setErrorMessage(null);
    setSourcePreviewUrl(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const cancelProcessing = () => {
    if (!isUploading && !isProcessing) {
      return;
    }
    resetState("Canceled");
  };

  const handleFile = (nextFile: File | null) => {
    if (!nextFile) {
      return;
    }

    if (!nextFile.type.includes("mp4")) {
      setErrorMessage("Only MP4 files are supported.");
      return;
    }

    setErrorMessage(null);
    setStatusText("Ready to process");
    setUploadProgress(0);
    setProcessProgress(0);
    clearResult();

    if (sourcePreviewUrl) {
      URL.revokeObjectURL(sourcePreviewUrl);
    }

    setFile(nextFile);
    setSourcePreviewUrl(URL.createObjectURL(nextFile));
  };

  const onDrop: React.DragEventHandler<HTMLDivElement> = (event) => {
    event.preventDefault();
    setDragActive(false);
    const droppedFile = event.dataTransfer.files?.[0] ?? null;
    handleFile(droppedFile);
  };

  const processVideo = async () => {
    if (!file || isUploading || isProcessing) {
      return;
    }

    setErrorMessage(null);
    setUploadProgress(0);
    setProcessProgress(0);
    setIsUploading(true);
    setStatusText("Uploading video...");

    const formData = new FormData();
    formData.append("video", file);

    await new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open("POST", "/api/eye-contact");

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
          return;
        }
        const nextUpload = Math.round((event.loaded / event.total) * 100);
        setUploadProgress(nextUpload);
      };

      xhr.onerror = () => {
        xhrRef.current = null;
        setIsUploading(false);
        setIsProcessing(false);
        setStatusText("Upload failed");
        setErrorMessage("Network error while uploading file.");
        resolve();
      };

      xhr.onabort = () => {
        xhrRef.current = null;
        resolve();
      };

      xhr.onload = async () => {
        xhrRef.current = null;
        setIsUploading(false);
        setIsProcessing(true);
        setStatusText("Applying AI Eye Contact...");

        const contentType = xhr.getResponseHeader("content-type") ?? "";

        if (xhr.status < 200 || xhr.status >= 300) {
          let message = "Failed to process video.";
          try {
            const payload = JSON.parse(
              await (xhr.response as Blob).text(),
            ) as ApiResponse;
            if (payload.error) {
              message = payload.error;
            }
          } catch {
            // fall through with default error
          }

          setIsProcessing(false);
          setProcessProgress(0);
          setStatusText("Processing failed");
          setErrorMessage(message);
          resolve();
          return;
        }

        if (contentType.includes("application/json")) {
          const payload = JSON.parse(
            await (xhr.response as Blob).text(),
          ) as ApiResponse;
          if (!payload.videoUrl) {
            setIsProcessing(false);
            setStatusText("Processing failed");
            setErrorMessage("NVIDIA API returned no output URL.");
            resolve();
            return;
          }

          clearResult();
          setResultPreviewUrl(payload.videoUrl);
        } else {
          const blob = new Blob([xhr.response], {
            type: contentType || "video/mp4",
          });
          clearResult();
          setResultPreviewUrl(URL.createObjectURL(blob));
        }

        setProcessProgress(100);
        setIsProcessing(false);
        setStatusText("Done");
        resolve();
      };

      xhr.responseType = "blob";
      xhr.send(formData);
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-zinc-100 shadow-lg">
        <p className="text-xs uppercase tracking-[0.2em] text-zinc-400">
          AI Video Tool
        </p>
        <h1 className="mt-2 text-3xl font-semibold">AI Eye Contact</h1>
        <p className="mt-2 text-sm text-zinc-300">
          Upload an MP4, run NVIDIA NIM Eye Contact, and preview the enhanced
          output.
        </p>
      </header>

      <section
        onDragEnter={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragActive(false);
        }}
        onDrop={onDrop}
        className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          dragActive ? "border-indigo-500 bg-indigo-500/5" : "border-zinc-700"
        }`}
      >
        <p className="text-lg font-medium">Drag and drop MP4 video here</p>
        <p className="mt-1 text-sm text-zinc-400">or choose from your device</p>
        <label className="mx-auto mt-5 inline-flex cursor-pointer rounded-xl bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-zinc-200">
          Select Video
          <input
            className="hidden"
            type="file"
            accept="video/mp4"
            ref={fileInputRef}
            onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
          />
        </label>

        {file ? (
          <p className="mt-4 text-sm text-zinc-300">
            {file.name} ({Math.round(file.size / 1024 / 1024)} MB)
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-medium text-zinc-200">{statusText}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={processVideo}
              disabled={!file || isUploading || isProcessing}
              className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-700"
            >
              {isUploading || isProcessing ? "Processing..." : "Process"}
            </button>
            <button
              type="button"
              onClick={isUploading || isProcessing ? cancelProcessing : () => resetState()}
              disabled={!file && !resultPreviewUrl}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading || isProcessing ? "Cancel" : "Reset"}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-zinc-400">
            Upload: {isUploading ? uploadProgress : uploadProgress || 0}%
          </p>
          <div className="h-2 overflow-hidden rounded bg-zinc-800">
            <div
              className="h-full bg-sky-400 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs text-zinc-400">
            AI Processing: {isProcessing ? processProgress : processProgress || 0}
            %
          </p>
          <div className="h-2 overflow-hidden rounded bg-zinc-800">
            <div
              className="h-full bg-violet-400 transition-all"
              style={{ width: `${processProgress}%` }}
            />
          </div>
        </div>

        {errorMessage ? (
          <p className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">
            {errorMessage}
          </p>
        ) : null}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">Original</h2>
          {sourcePreviewUrl ? (
            <video
              controls
              className="aspect-video w-full rounded-xl bg-black"
              src={sourcePreviewUrl}
            />
          ) : (
            <div className="flex aspect-video items-center justify-center rounded-xl bg-zinc-900 text-sm text-zinc-500">
              No source video selected
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-300">AI Result</h2>
            {resultPreviewUrl ? (
              <a
                href={resultPreviewUrl}
                download={file ? `eye-contact-${file.name}` : "eye-contact-result.mp4"}
                className="rounded-md bg-white px-3 py-1.5 text-xs font-medium text-black transition hover:bg-zinc-200"
              >
                Download Result
              </a>
            ) : null}
          </div>
          {resultPreviewUrl ? (
            <video
              controls
              className="aspect-video w-full rounded-xl bg-black"
              src={resultPreviewUrl}
            />
          ) : (
            <div className="flex aspect-video items-center justify-center rounded-xl bg-zinc-900 text-sm text-zinc-500">
              Processed output will appear here
            </div>
          )}
        </article>
      </section>
    </main>
  );
}
