---
title: "V3 media"
description: Capture or select photos and upload files in V3 apps with Fliplet.Media. Display stored media using the app's file access rules.
type: guide
tags: [js-api, v3, media]
v3_relevant: true
deprecated: false
package: fliplet-media
namespace: Fliplet.Media
category: media
capabilities: [capture photo, take photo, camera, photo, image, photo library, gallery, upload file, file upload, attachment, media, store file]
---

# V3 media

The `fliplet-media` package does two things in a V3 app, both the same on **web and native**: it **captures or selects a photo** with `Fliplet.Media.capture()`, and it **stores files** with `Fliplet.Media.Files.upload()`. `capture()` only *acquires* an image — you then `upload()` it to get the media file ID for display in your app. The two steps are separate on purpose: capture the image, decide what to do with it, then store it.

This guide covers capturing a photo, uploading any file, displaying a stored image, and the full capture → upload → display flow.

## Prerequisites

Add the `fliplet-media` package to the screen, then load it before use:

```js
await Fliplet.require.lazy.chain('fliplet-media');
```

## Capturing a photo: Fliplet.Media.capture()

`Fliplet.Media.capture()` resolves with the chosen image as a `File`, downscaled to `maxWidth`/`maxHeight` so you don't ship a multi-megapixel original over the wire. It works the same on web and native — on native it drives the device camera or photo library; on web it opens the file picker (hinting the camera when you ask for one). You never touch the platform camera APIs yourself, the same way you build a login screen on top of `Fliplet.Session`.

You don't need to care what the image is encoded as — hand the result to `Files.upload()` and Fliplet handles the rest.

```js
await Fliplet.require.lazy.chain('fliplet-media');

// Let the user choose camera or library (the default)
const file = await Fliplet.Media.capture();

// Preview it locally before uploading
document.getElementById('preview').src = URL.createObjectURL(file); // <img id="preview">
```

Force a specific source instead of prompting:

```js
const photo = await Fliplet.Media.capture({ source: 'camera' });   // straight to the camera
const picked = await Fliplet.Media.capture({ source: 'library' }); // straight to the gallery
```

`capture(options)` accepts:

* **options.source** (String) — `'ask'` (**default**, lets the user choose), `'camera'`, or `'library'`. On native, `'ask'` shows the OS chooser; on web the browser decides, and `'camera'` hints the rear camera on mobile.
* **options.quality** (Number) — image quality `0`–`100`. **Default** `80`.
* **options.maxWidth** (Number) — longest-edge width cap in px; the image is scaled down to fit and never upscaled. **Default** `2048`.
* **options.maxHeight** (Number) — longest-edge height cap in px. **Default** `2048`.

It resolves with a `File` and rejects if the user cancels or no camera is available — handle the rejection so the screen doesn't hang.

> **Photos only.** `capture()` takes still images. To collect audio or video, let the user **upload an existing file** with `Files.upload()` (below) — there is no audio/video *recording* API.

## Uploading a file: Fliplet.Media.Files.upload()

`Fliplet.Media.Files.upload()` stores a `File` or `Blob` (from `capture()`, an `<input type="file">`, or anywhere else) and resolves with the created media files. Send it as `FormData`:

```js
const data = new FormData();
data.append('file', file, file.name);

const files = await Fliplet.Media.Files.upload({
  data: data,
  folderId: myFolderId // optional — where to store it
});

const uploaded = files[0];
// Store uploaded.id if the app needs to display this file later.
```

`upload()` accepts any file type, so this is also how you store an **attached** audio or video file. Fliplet scans uploads for viruses and auto-resizes large images (both dimensions capped at `3840px`).

## Displaying a stored image

To display an uploaded image under the app's file security rules, build the ordinary `/v1/media/files/{fileId}/contents` URL from the returned ID and the app's regional API host. Pass it to `Fliplet.Media.authenticate()` when you display the image, as shown in the full example. The helper applies the runtime's media credentials and handles CDN and custom domains. The upload response's `url` can point directly at storage, where the helper leaves it unchanged.

Use `Fliplet.Media.Files.getContents()` to fetch the contents with server-side resizing or conversion.

```js
// A 960px-wide WebP instead of the full-size original
const contents = await Fliplet.Media.Files.getContents(uploaded.id, {
  size: 'medium',  // small | medium | large | xlarge | xxlarge | xxxlarge
  format: 'webp',  // jpg | webp
  quality: 80      // 1–100
});
```

If an email client, link preview or external site needs to retrieve an intentionally public asset, use the [public media endpoint](/REST-API/fliplet-media#read-a-public-file-without-credentials). Use the `/contents/public` URL unchanged. Both `Fliplet.Media.authenticate()` and the Handlebars `auth` helper can add media credentials. Test the exact public URL without credentials before using it.

A screen that appears before sign-in can still use the runtime's media credentials.

## Full example: capture → upload → display

Run this example in an app that can persist uploads. To test the stored image, use a published app. The SDK can return a sample file in development mode.

```js
await Fliplet.require.lazy.chain('fliplet-media');

const img = document.getElementById('photo'); // <img id="photo">

document.getElementById('add-photo').addEventListener('click', async function () {
  let file;

  try {
    file = await Fliplet.Media.capture({ source: 'ask' });
  } catch (err) {
    return; // user cancelled or no camera — leave the screen as-is
  }

  const data = new FormData();
  data.append('file', file, file.name);

  const [uploaded] = await Fliplet.Media.Files.upload({ data: data });
  const apiOrigin = Fliplet.Env.get('originalRegionalApiUrl') || Fliplet.Env.get('regionalApiUrl');
  const contentsUrl = new URL(`/v1/media/files/${uploaded.id}/contents`, apiOrigin);

  img.src = Fliplet.Media.authenticate(contentsUrl.href);
});
```

## Patterns — DO and DON'T

**DO**

- Capture with `Fliplet.Media.capture()`, then store the returned `File` with `Fliplet.Media.Files.upload()`.
- Handle the `capture()` rejection (cancel / no camera) with a user-facing fallback.
- For app display, authenticate the ordinary contents URL derived from the stored file ID. Use `getContents()` to fetch resized image contents.

**DON'T**

- Don't call `navigator.camera.getPicture()` or `getUserMedia()` directly — that's native-only (or web-only) and won't run cross-platform. `Fliplet.Media.capture()` is the supported cross-platform primitive.
- Don't expect audio/video **recording** — `capture()` is for photos. Let users **upload** existing audio/video files with `Files.upload()`.

## Related

- [V3 routing](./routing.md) — base-path and navigation patterns for the screen that hosts your capture UI.
