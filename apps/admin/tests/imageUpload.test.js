import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareImageForUpload } from "../src/imageUpload.js";

function installImageMocks(t, { width, height, outputSize }) {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalDocument = globalThis.document;
  let closed = false;
  const drawnDimensions = [];
  const encodedQualities = [];
  let canvas;

  globalThis.createImageBitmap = async () => ({
    width,
    height,
    close: () => { closed = true; },
  });
  globalThis.document = {
    createElement: (tagName) => {
      assert.equal(tagName, "canvas");
      canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: (_bitmap, _x, _y, drawWidth, drawHeight) => {
            drawnDimensions.push([drawWidth, drawHeight]);
          },
        }),
        toBlob: (callback, type, quality) => {
          encodedQualities.push(quality);
          const blob = new Blob(["optimized"], { type });
          Object.defineProperty(blob, "size", { value: outputSize(canvas.width, quality) });
          callback(blob);
        },
      };
      return canvas;
    },
  };
  t.after(() => {
    if (originalCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originalCreateImageBitmap;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });

  return {
    wasBitmapClosed: () => closed,
    drawnDimensions,
    encodedQualities,
    getCanvas: () => canvas,
  };
}

test("keeps an image unchanged when it meets the upload limits", async (t) => {
  const mocks = installImageMocks(t, {
    width: 1200,
    height: 800,
    outputSize: () => 1,
  });
  const image = new File(["image"], "small.png", { type: "image/png" });

  const result = await prepareImageForUpload(image);

  assert.strictEqual(result, image);
  assert.equal(mocks.wasBitmapClosed(), true);
  assert.deepEqual(mocks.drawnDimensions, []);
});

test("resizes and encodes an oversized image as WebP under the upload limits", async (t) => {
  const maxBytes = 4 * 1024 * 1024;
  const mocks = installImageMocks(t, {
    width: 5000,
    height: 3000,
    outputSize: (canvasWidth) => (canvasWidth > 3500 ? maxBytes + 1 : maxBytes - 1),
  });
  const image = new File(
    [new Uint8Array(maxBytes + 1)],
    "phone-photo.png",
    { type: "image/png" },
  );

  const result = await prepareImageForUpload(image);

  assert.notStrictEqual(result, image);
  assert.equal(result.name, "phone-photo.webp");
  assert.equal(result.type, "image/webp");
  assert.ok(result.size <= maxBytes);
  assert.deepEqual(mocks.drawnDimensions, [[4000, 2400], [3400, 2040]]);
  assert.deepEqual(mocks.encodedQualities, [0.9, 0.8, 0.7, 0.6, 0.9]);
  assert.equal(mocks.wasBitmapClosed(), true);
  assert.equal(mocks.getCanvas().width, 0);
});

test("rejects unsupported image types before attempting to decode them", async (t) => {
  const mocks = installImageMocks(t, {
    width: 100,
    height: 100,
    outputSize: () => 1,
  });
  const file = new File(["document"], "resume.pdf", { type: "application/pdf" });

  await assert.rejects(prepareImageForUpload(file), /Choose a JPEG, PNG, or WebP image/);
  assert.equal(mocks.wasBitmapClosed(), false);
});
