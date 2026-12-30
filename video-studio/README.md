# HakkaBakka AI Video Studio

An isolated video-production workspace for HakkaBakka. This folder is intentionally separate from the live website at the repository root.

## What is included

- `studio/index.html`: lightweight browser-based Reel editor with live preview, editable Punjabi/Hinglish copy, optional photo/logo upload, settings JSON export, and HTML composition export.
- `projects/hakkabakka-first-reel/`: first 15-second vertical HyperFrames composition for an Amritsari Kulcha campaign.
- `brand-assets.json`: references existing HakkaBakka brand assets and output presets.

## Open the editor

Open `studio/index.html` in a browser. It is a static editor prototype and does not require changing the restaurant website.

## Render the first MP4

Requires Node.js 22.19+ and FFmpeg on a computer or configured rendering host:

```bash
cd video-studio/projects/hakkabakka-first-reel
npx hyperframes lint
npx hyperframes check
npx hyperframes preview
npx hyperframes render --output ../../renders/hakkabakka-first-reel.mp4
```

The composition has been authored to the documented HTML/timing model, but it has not yet been executed through the HyperFrames renderer in this environment. Do not treat an MP4 as ready until render completes and the output is reviewed. If the CLI requires additional scaffold files, initialize a blank portrait project using `npx hyperframes init <folder> --example blank --resolution portrait --skip-skills` and move the composition into that scaffold.

## Safety boundary

- Do not edit the live website files in the repository root as part of video work.
- Keep compositions, generated media, captions, audio, and renders inside this folder (or external media storage).
- Do not commit API keys, provider tokens, private customer data, or paid-media credentials.
- GitHub Pages is for the website, not the video-rendering runtime.
- The first production pass uses approved HakkaBakka logo/food asset paths from the public repository. Confirm the current logo and menu details before publishing.

## Output formats

- Instagram Reel / YouTube Short: 1080 × 1920 (9:16), 15–30 seconds.
- Facebook / Instagram feed: 1080 × 1350 (4:5).
- Landscape promo: 1920 × 1080 (16:9).

## Production workflow

1. Edit copy and select approved media in the editor.
2. Review the preview on a phone-sized screen.
3. Run HyperFrames lint/check.
4. Render MP4 on a machine with the required runtime.
5. Review spelling, logo, food imagery, audio, and final frame.
6. Publish only after human approval.

## Official references

- HyperFrames: https://github.com/heygen-com/hyperframes
- CLI reference: https://github.com/heygen-com/hyperframes/blob/main/docs/packages/cli.mdx
- Build and render guide: https://hyperframes.mintlify.app/developers/index
