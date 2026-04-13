import { NextResponse } from "next/server";

const DEFAULT_ENDPOINT =
  "https://integrate.api.nvidia.com/v1/video/eye-contact";
const MAX_POLL_ATTEMPTS = 90;
const POLL_INTERVAL_MS = 2000;

type JsonLike = Record<string, unknown>;

function getPossibleVideoUrl(payload: JsonLike | null): string | null {
  if (!payload) {
    return null;
  }

  const candidates: unknown[] = [
    payload.videoUrl,
    payload.video_url,
    payload.outputUrl,
    payload.output_url,
    payload.resultUrl,
    payload.result_url,
    payload.url,
    (payload.data as JsonLike | undefined)?.videoUrl,
    (payload.data as JsonLike | undefined)?.video_url,
    (payload.data as JsonLike | undefined)?.url,
  ];

  for (const value of candidates) {
    if (typeof value === "string" && value.startsWith("http")) {
      return value;
    }
  }

  return null;
}

function getStatusValue(payload: JsonLike | null): string | null {
  if (!payload) {
    return null;
  }

  const rawStatus =
    payload.status ??
    payload.state ??
    (payload.data as JsonLike | undefined)?.status ??
    (payload.data as JsonLike | undefined)?.state;

  return typeof rawStatus === "string" ? rawStatus.toLowerCase() : null;
}

async function tryJson(response: Response): Promise<JsonLike | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return null;
  }

  const parsed = (await response.json()) as unknown;
  return parsed && typeof parsed === "object" ? (parsed as JsonLike) : null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(request: Request) {
  try {
    const apiKey = process.env.NVIDIA_API_KEY;
    const endpoint = process.env.NVIDIA_EYE_CONTACT_ENDPOINT ?? DEFAULT_ENDPOINT;

    if (!apiKey) {
      return NextResponse.json(
        { error: "NVIDIA_API_KEY is missing. Add it to .env.local." },
        { status: 500 },
      );
    }

    const incoming = await request.formData();
    const video = incoming.get("video");

    if (!(video instanceof File)) {
      return NextResponse.json(
        { error: "No video file was uploaded." },
        { status: 400 },
      );
    }

    if (!video.type.includes("mp4")) {
      return NextResponse.json(
        { error: "Only MP4 files are accepted." },
        { status: 400 },
      );
    }

    const outboundData = new FormData();
    outboundData.append("video", video, video.name);

    const startResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json, video/mp4",
      },
      body: outboundData,
    });

    const startJson = await tryJson(startResponse);
    const directOutputUrl = getPossibleVideoUrl(startJson);
    const directContentType = startResponse.headers.get("content-type") ?? "";

    if (directOutputUrl) {
      return NextResponse.json({ videoUrl: directOutputUrl });
    }

    if (startResponse.ok && directContentType.startsWith("video/")) {
      const bytes = await startResponse.arrayBuffer();
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": directContentType,
          "Content-Disposition": 'inline; filename="eye-contact-result.mp4"',
        },
      });
    }

    const pollUrl =
      startResponse.headers.get("operation-location") ??
      startResponse.headers.get("location") ??
      (typeof startJson?.polling_url === "string"
        ? startJson.polling_url
        : null) ??
      (typeof startJson?.status_url === "string" ? startJson.status_url : null);

    if (!startResponse.ok && !pollUrl) {
      return NextResponse.json(
        {
          error:
            (startJson?.error as string | undefined) ??
            `NVIDIA API request failed (${startResponse.status}).`,
        },
        { status: startResponse.status || 502 },
      );
    }

    if (!pollUrl) {
      return NextResponse.json(
        { error: "Unable to determine polling URL for NVIDIA job." },
        { status: 502 },
      );
    }

    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
      await sleep(POLL_INTERVAL_MS);

      const pollResponse = await fetch(pollUrl, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json, video/mp4",
        },
      });

      const pollJson = await tryJson(pollResponse);
      const status = getStatusValue(pollJson);
      const outputUrl = getPossibleVideoUrl(pollJson);

      if (outputUrl) {
        return NextResponse.json({ videoUrl: outputUrl });
      }

      const pollType = pollResponse.headers.get("content-type") ?? "";
      if (pollResponse.ok && pollType.startsWith("video/")) {
        const outputBytes = await pollResponse.arrayBuffer();
        return new NextResponse(outputBytes, {
          status: 200,
          headers: {
            "Content-Type": pollType,
            "Content-Disposition": 'inline; filename="eye-contact-result.mp4"',
          },
        });
      }

      if (status === "failed" || status === "error") {
        return NextResponse.json(
          {
            error:
              (pollJson?.error as string | undefined) ??
              "NVIDIA Eye Contact processing failed.",
          },
          { status: 502 },
        );
      }

      if (status === "completed" || status === "succeeded" || status === "done") {
        return NextResponse.json(
          {
            error:
              "NVIDIA reported completion but returned no output URL or file.",
          },
          { status: 502 },
        );
      }
    }

    return NextResponse.json(
      { error: "Timed out waiting for NVIDIA Eye Contact processing." },
      { status: 504 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected server error during processing.",
      },
      { status: 500 },
    );
  }
}
