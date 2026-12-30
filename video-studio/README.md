# HakkaBakka AI Video Studio

An isolated video-production workspace for HakkaBakka. This folder is intentionally separate from the live website at the repository root.

## Chosen engine

[HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0) is the rendering engine. It turns HTML/CSS/JavaScript compositions into deterministic MP4 videos and is designed to work with coding agents. It supports preview, lint/check, and MP4 rendering.

## Safety boundary

- Do not edit the live website files in the repository root as part of video work.
- Keep all compositions, generated media, captions, audio, and renders inside this folder (or external media storage).
- Do not commit API keys, provider tokens, private customer data, or paid-media credentials.
- GitHub Pages is for the website, not the video-rendering runtime. Rendering requires Node.js 22.19+ and FFmpeg locally, or a separately configured cloud renderer.
- The first production pass should use approved HakkaBakka brand assets and manually reviewed Punjabi/Hinglish copy.

## Existing brand assets

Use the existing root-level assets by relative path; do not duplicate or rename them:
- `../newlogo.jpg` or `../logo.jpg`
- `../amritsarikulcha.jpg`
- `../muttonrogan.jpg`
- `../sweetlassi.jpg`
- `../coffee.png`
- `../Menu100826.png`

Confirm the intended logo and current menu prices before publishing a video.

## Create the first HyperFrames project

From this directory, on a computer with Node.js 22.19+ and FFmpeg installed:

```bash
npx hyperframes init .
npx hyperframes preview
npx hyperframes lint
npx hyperframes check
npx hyperframes render --output renders/hakkabakka-reel.mp4 --resolution portrait-1080p
```

The generated project files should remain inside `video-studio/`. Check the current HyperFrames CLI documentation for the latest supported flags.

## Initial content formats

- Instagram Reel / YouTube Short: 1080 × 1920 (9:16), 15–30 seconds.
- Facebook / Instagram feed: 1080 × 1350 (4:5).
- Landscape promo: 1920 × 1080 (16:9).

## Production workflow

1. Select a campaign and approved menu item.
2. Draft a short scene-by-scene script in Punjabi/Hinglish.
3. Select approved food photography and logo.
4. Build an editable HTML composition with captions, transitions, and audio.
5. Preview and run lint/check.
6. Render MP4, review spelling, logo, food imagery, and audio.
7. Publish only after human approval.

## Official references

- HyperFrames: https://github.com/heygen-com/hyperframes
- CLI rendering: https://github.com/heygen-com/hyperframes/blob/main/docs/packages/cli.mdx
- Rendering guide: https://github.com/heygen-com/hyperframes/blob/main/docs/guides/rendering.mdx
