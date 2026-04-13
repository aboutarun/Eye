# AI Eye Contact (Next.js + NVIDIA NIM)

Single-feature web app to upload MP4 videos, process AI eye contact correction using NVIDIA NIM Cloud API, and preview the result.

## Features

- Drag-and-drop MP4 upload zone
- `Process` action wired to a Next.js API route
- Upload + AI processing progress bars
- Original/result side-by-side player preview
- Cloud-only processing through NVIDIA API (`integrate.api.nvidia.com`)

## Environment Setup

1. Copy `.env.example` to `.env.local`.
2. Set your NVIDIA API key:

```bash
cp .env.example .env.local
```

Then edit `.env.local`:

```env
NVIDIA_API_KEY=your_real_key
# Optional (defaults to this value in code)
NVIDIA_EYE_CONTACT_ENDPOINT=https://integrate.api.nvidia.com/v1/video/eye-contact
```

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Backend Flow (`/api/eye-contact`)

1. Receives uploaded file (`multipart/form-data`)
2. Validates MP4 input
3. Calls NVIDIA NIM endpoint with `Authorization: Bearer $NVIDIA_API_KEY`
4. Handles direct responses or async job polling (`operation-location` / `location`)
5. Returns either:
   - processed video blob, or
   - JSON with `videoUrl`

## CPU/Hardware Note

No local RTX/GPU is required. All AI processing happens in NVIDIA cloud endpoints; this app runs on standard CPU servers.

## Important

NVIDIA may update endpoint paths or response schema for specific NIM deployments. If needed, set `NVIDIA_EYE_CONTACT_ENDPOINT` in `.env.local` to match your provisioned eye contact endpoint.
