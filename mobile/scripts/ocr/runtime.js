/* Runs only in an isolated browser frame/WebView. Never sends an image over the network. */
(() => {
  let running = false;
  const emit = (message) => {
    const value = JSON.stringify({ source: "vitbuddy-local-ocr", ...message });
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(value);
    else parent.postMessage(value, "*");
  };
  const decode = (base64) =>
    Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  async function scan(request) {
    if (running || request?.type !== "scan" || typeof request.id !== "string")
      return;
    running = true;
    const id = request.id;
    let worker, workerURL, languageURL;
    const started = performance.now();
    try {
      if (
        !/^data:image\/(png|jpeg|webp);base64,/.test(request.image) ||
        request.image.length > 17000000
      )
        throw new Error("Choose a PNG, JPEG or WebP image smaller than 12 MB.");
      const image = new Image();
      image.src = request.image;
      await image.decode();
      if (image.width * image.height > 24000000)
        throw new Error(
          "This image is too large. Crop it to the timetable and try again.",
        );
      const rotation = [0, 90, 180, 270].includes(request.rotation)
        ? request.rotation
        : 0;
      const rotated = document.createElement("canvas");
      rotated.width = rotation % 180 ? image.height : image.width;
      rotated.height = rotation % 180 ? image.width : image.height;
      const r = rotated.getContext("2d");
      r.translate(rotated.width / 2, rotated.height / 2);
      r.rotate((rotation * Math.PI) / 180);
      r.drawImage(image, -image.width / 2, -image.height / 2);
      const crop = request.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
      if (
        Object.values(crop).some((v) => !Number.isFinite(v) || v < 0 || v > 40)
      )
        throw new Error("Crop values must be between 0 and 40 percent.");
      const sx = (rotated.width * crop.left) / 100,
        sy = (rotated.height * crop.top) / 100;
      const sw = rotated.width * (1 - (crop.left + crop.right) / 100);
      const sh = rotated.height * (1 - (crop.top + crop.bottom) / 100);
      const scale = Math.min(2, 3000 / Math.max(sw, sh));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(rotated, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      rotated.width = rotated.height = 1;
      const preview = document.createElement("canvas");
      const previewScale = Math.min(
        1,
        1000 / Math.max(canvas.width, canvas.height),
      );
      preview.width = Math.round(canvas.width * previewScale);
      preview.height = Math.round(canvas.height * previewScale);
      preview
        .getContext("2d")
        .drawImage(canvas, 0, 0, preview.width, preview.height);
      emit({
        id,
        type: "preview",
        image: preview.toDataURL("image/jpeg", 0.8),
        width: canvas.width,
        height: canvas.height,
      });
      if (request.prepare_only) {
        emit({
          id,
          type: "prepared",
          image: canvas.toDataURL("image/jpeg", 0.92),
        });
        return;
      }
      languageURL = URL.createObjectURL(new Blob([decode(ENGINE_LANGUAGE)]));
      // Resolve the language asset from memory inside this worker. Tesseract 7's
      // object-language initialization is broken; use its supported string path.
      const assetResolver = `const localFetch = self.fetch.bind(self); self.fetch = (url, init) => localFetch(url === "https://vitbuddy-ocr.invalid/eng.traineddata" ? ${JSON.stringify(languageURL)} : url, init);\n`;
      workerURL = URL.createObjectURL(
        new Blob([assetResolver, decode(ENGINE_WORKER)], {
          type: "application/javascript",
        }),
      );
      worker = await Tesseract.createWorker("eng", 1, {
        workerPath: workerURL,
        workerBlobURL: false,
        cacheMethod: "none",
        langPath: "https://vitbuddy-ocr.invalid",
        gzip: false,
        errorHandler: () =>
          emit({
            id,
            type: "error",
            message:
              "The image could not be read on this device. Try a smaller, clearer crop.",
          }),
        logger: (message) =>
          emit({
            id,
            type: "progress",
            progress:
              message.status === "recognizing text" ? message.progress : 0,
          }),
      });
      await worker.setParameters({
        tessedit_pageseg_mode: "3",
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      const { data } = await worker.recognize(
        canvas,
        {},
        { text: true, blocks: true },
      );
      const words = [];
      for (const block of data.blocks ?? [])
        for (const paragraph of block.paragraphs ?? [])
          for (const line of paragraph.lines ?? [])
            for (const word of line.words ?? []) {
              if (word.text.trim())
                words.push({
                  text: word.text,
                  confidence: word.confidence,
                  ...word.bbox,
                });
            }
      if (words.length > 8000 || data.text.length > 100000)
        throw new Error("Crop the image to just one timetable and try again.");
      emit({
        id,
        type: "result",
        result: {
          text: data.text,
          words,
          width: canvas.width,
          height: canvas.height,
          elapsed_ms: Math.round(performance.now() - started),
        },
      });
      canvas.width = canvas.height = 1;
    } catch (error) {
      emit({
        id,
        type: "error",
        message:
          error?.message || "The image could not be read on this device.",
      });
    } finally {
      if (worker) await worker.terminate();
      if (workerURL) URL.revokeObjectURL(workerURL);
      if (languageURL) URL.revokeObjectURL(languageURL);
      running = false;
    }
  }
  window.vitbuddyScan = scan;
  window.addEventListener("message", (event) => {
    if (event.source === parent) scan(event.data);
  });
  emit({ type: "ready" });
})();
