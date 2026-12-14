/* =========================================================
   DEFAULTS
========================================================= */

const DEFAULTS = {
    brightness: 20,
    exposure: 30,
    contrast: 12,
    highlight: 35,
    shadow: 20,
    vignette: 20,
    saturation: 40,
    warmth: 0,
    tint: 0,
    sharpness: 50,
    rotation: 0,
    flipH: false,
    flipV: false,
    crop: null
};

const SLIDERS = [
    ["brightness", "Brightness", -100, 100],
    ["exposure", "Exposure", -100, 100],
    ["contrast", "Contrast", -100, 100],
    ["highlight", "Highlight", -100, 100],
    ["shadow", "Shadow", -100, 100],
    ["vignette", "Vignette", -100, 100],
    ["saturation", "Saturation", -100, 100],
    ["warmth", "Warmth", -100, 100],
    ["tint", "Tint", -100, 100],
    ["sharpness", "Sharpness", 0, 100]
];

let photos = [];
let current = -1;
let settings = structuredClone(DEFAULTS);
let copied = structuredClone(DEFAULTS);
let busy = false;
let cropRatio = "1.333333";



/* =========================================================
   ELEMENTS
========================================================= */

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const cropStage = document.getElementById("cropStage");
const cropImage = document.getElementById("cropImage");
const cropBox = document.getElementById("cropBox");
const zoomLabel = document.getElementById("zoomLabel");
const status = document.getElementById("status");


/* =========================================================
   YEAR
========================================================= */

document.getElementById("year").textContent =
    new Date().getFullYear();


/* =========================================================
   SLIDERS
========================================================= */

const slidersBox = document.getElementById("sliders");

SLIDERS.forEach(([key, label, min, max]) => {

    const el = document.createElement("div");

    el.className = "control";

    el.innerHTML = `
    <div class="control-head">
      <span class="control-name">${label}</span>
      <span class="control-value" id="${key}Value">
        ${fmt(DEFAULTS[key])}
      </span>
    </div>

    <input class="range"
           id="${key}"
           type="range"
           min="${min}"
           max="${max}"
           value="${DEFAULTS[key]}">
  `;

    slidersBox.appendChild(el);

    paintRange(document.getElementById(key));

    document.getElementById(key)
        .addEventListener("input", e => {

            settings[key] = Number(e.target.value);

            updateValue(key);
            saveSettings();
            render();

        });

});


function fmt(v) {
    return Number(v) > 0 ? "+" + v : String(v);
}


function updateValue(key) {

    document.getElementById(key + "Value")
        .textContent = fmt(settings[key]);

    paintRange(document.getElementById(key));

}


/*
  Fluent slider: the filled part of the track is drawn by CSS
  from the --pn custom property (0-100).
*/

function paintRange(el) {

    if (!el)
        return;

    const min = Number(el.min);
    const max = Number(el.max);
    const v = Number(el.value);

    el.style.setProperty(
        "--pn",
        max > min ? ((v - min) / (max - min)) * 100 : 0
    );

}


/* =========================================================
   UPLOAD
========================================================= */

document.getElementById("fileInput")
    .addEventListener("change", async e => {

        await loadFiles(
            [...e.target.files].map(file => ({ file }))
        );

        e.target.value = "";

    });


document.getElementById("uploadLabel")
    .addEventListener("click", async e => {

        if (busy) {

            e.preventDefault();
            return;

        }

        if (!window.showOpenFilePicker)
            return;

        e.preventDefault();

        try {

            const handles = await showOpenFilePicker({

                multiple: true,

                id: "EditPix-Edit-Folder",

                types: [{
                    description: "Images",
                    accept: {
                        "image/*": [
                            ".jpg",
                            ".jpeg",
                            ".png",
                            ".webp"
                        ]
                    }
                }]

            });

            const list = [];

            for (const handle of handles) {

                const file = await handle.getFile();

                list.push({
                    file,
                    handle
                });

            }

            await loadFiles(list);

        } catch (e) {

            if (e.name !== "AbortError")
                setStatus("Unable to open files");

        }

    });


async function loadFiles(list) {

    if (!list.length)
        return;

    setStatus("Loading photos...");

    for (const item of list) {

        const file = item.file;

        if (!file.type.startsWith("image/"))
            continue;

        /*
          The same file picked twice would be written twice.
        */

        if (item.handle && await isDuplicateHandle(item.handle))
            continue;

        const url = URL.createObjectURL(file);

        const image = new Image();

        image.src = url;

        await waitImage(image);

        if (!image.naturalWidth || !image.naturalHeight) {

            URL.revokeObjectURL(url);
            continue;

        }

        photos.push({

            file,
            handle: item.handle || null,

            name: file.name,
            type: file.type,

            url,
            image,

            settings: structuredClone(DEFAULTS),

            replaceError: false,
            errorMessage: ""

        });

    }

    if (current < 0 && photos.length) {

        current = 0;
        loadCurrent();

    }

    renderThumbs();
    counter();

    setStatus(`${photos.length} photos ready`);

}


async function isDuplicateHandle(handle) {

    for (const p of photos) {

        if (!p.handle)
            continue;

        try {

            if (await p.handle.isSameEntry(handle))
                return true;

        } catch (_) { }

    }

    return false;

}


/* =========================================================
   THUMBNAILS
========================================================= */

function renderThumbs() {

    const box = document.getElementById("thumbs");

    box.innerHTML = "";

    if (!photos.length) {

        box.innerHTML =
            `<div class="empty-list">
        Upload photos to begin
      </div>`;

        return;

    }

    photos.forEach((p, i) => {

        const el = document.createElement("div");

        el.className =
            "thumb" +
            (i === current ? " active" : "") +
            (p.replaceError ? " failed" : "");

        let meta = "Ready";

        if (i === current)
            meta = "Editing";

        if (p.replaceError)
            meta = p.errorMessage
                ? "Replace failed"
                : "Replace failed";

        el.innerHTML = `

      <img src="${p.url}">

      <div class="thumb-info">

        <div class="thumb-name">
          ${esc(p.name)}
        </div>

        <div class="thumb-meta
          ${p.replaceError ? "thumb-failed" : ""}">
          ${meta}
        </div>

      </div>
    `;

        el.onclick = () => {

            if (busy)
                return;

            if (isCropOpen())
                closeCrop();

            current = i;

            loadCurrent();
            renderThumbs();

        };

        box.appendChild(el);

    });

}


/* =========================================================
   CURRENT
========================================================= */

function loadCurrent() {

    if (current < 0 || current >= photos.length)
        return;

    settings =
        structuredClone(
            photos[current].settings
        );

    SLIDERS.forEach(([key]) => {

        document.getElementById(key).value =
            settings[key];

        updateValue(key);

    });

    syncRotation();

    document.getElementById("emptyState")
        .style.display = "none";

    document.getElementById("saveBtn")
        .disabled = false;

    document.getElementById("saveAllBtn")
        .disabled = false;

    render();

}


function saveSettings() {

    if (current >= 0 && current < photos.length) {

        photos[current].settings =
            structuredClone(settings);

    }

}


/* =========================================================
   ROTATION
========================================================= */

/*
  Shared tail for every rotate / flip action.
  Keeps settings, the canvas preview and (if open) the crop stage in sync.
*/

function afterTransformChange() {

    syncRotation();
    saveSettings();
    render();

    refreshCropIfOpen();

}


function quarterTurn(dir) {

    if (isCropOpen())
        saveCropState();

    settings.rotation += dir * 90;

    settings.crop =
        remapCropQuarterTurn(settings.crop, dir);

    normalizeRotation();
    afterTransformChange();

}


document.getElementById("rotateLeft").onclick = () => {

    quarterTurn(-1);

};


document.getElementById("rotateRight").onclick = () => {

    quarterTurn(1);

};


document.getElementById("applyDegree").onclick = () => {

    const n = Number(
        document.getElementById("degreeInput").value
    );

    if (!Number.isFinite(n))
        return;

    if (isCropOpen())
        saveCropState();

    const turns = (n - settings.rotation) / 90;

    settings.rotation = n;

    /*
      A change that is an exact multiple of 90 degrees keeps
      the crop on the same part of the picture.
    */

    if (Math.abs(turns - Math.round(turns)) < 1e-6) {

        const t = ((Math.round(turns) % 4) + 4) % 4;

        for (let i = 0; i < t; i++)
            settings.crop =
                remapCropQuarterTurn(settings.crop, 1);

    }

    normalizeRotation();
    afterTransformChange();

};


document.getElementById("degreeRange").oninput = e => {

    if (isCropOpen())
        saveCropState();

    settings.rotation = Number(e.target.value);

    syncRotation();
    saveSettings();
    render();

    refreshCropIfOpen(120);

};


function normalizeRotation() {

    while (settings.rotation > 360)
        settings.rotation -= 360;

    while (settings.rotation < -360)
        settings.rotation += 360;

}


function syncRotation() {

    document.getElementById("degreeInput").value =
        Number(settings.rotation.toFixed(2));

    document.getElementById("degreeRange").value =
        clamp(settings.rotation, -180, 180);

    paintRange(document.getElementById("degreeRange"));

}


document.getElementById("flipH").onclick = () => {

    if (isCropOpen())
        saveCropState();

    settings.crop = remapCropFlip(settings.crop, "h");
    settings.flipH = !settings.flipH;

    afterTransformChange();

};


document.getElementById("flipV").onclick = () => {

    if (isCropOpen())
        saveCropState();

    settings.crop = remapCropFlip(settings.crop, "v");
    settings.flipV = !settings.flipV;

    afterTransformChange();

};


/* =========================================================
   CROP <-> TRANSFORM COORDINATE HELPERS

   The crop rectangle is stored normalized (0..1) in the space
   of the ROTATED / FLIPPED image, which is the exact image the
   crop stage shows and the exact canvas render() / renderFull()
   crop. When the transform changes, the rectangle is carried
   along so it stays on the same part of the picture.
========================================================= */

function isCropOpen() {

    return cropStage.style.display === "block";

}


/* rotate crop rect by 90deg (dir = 1 clockwise, -1 counter) */

function remapCropQuarterTurn(crop, dir) {

    if (!crop)
        return crop;

    const x = crop.x;
    const y = crop.y;
    const w = crop.width;
    const h = crop.height;

    if (dir > 0)
        return {
            x: 1 - (y + h),
            y: x,
            width: h,
            height: w
        };

    return {
        x: y,
        y: 1 - (x + w),
        width: h,
        height: w
    };

}


/*
  Flip is applied in the image's own axes (before rotation),
  so on screen it mirrors across a line rotated by the current
  angle. Exact for multiples of 90deg, nearest fit otherwise.
*/

function remapCropFlip(crop, axis) {

    if (!crop || current < 0 || !photos[current])
        return crop;

    const img = photos[current].image;

    const rad = settings.rotation * Math.PI / 180;

    const c = Math.cos(rad);
    const s = Math.sin(rad);

    const rw =
        img.naturalWidth * Math.abs(c) +
        img.naturalHeight * Math.abs(s);

    const rh =
        img.naturalWidth * Math.abs(s) +
        img.naturalHeight * Math.abs(c);

    const px = (crop.x + crop.width / 2 - .5) * rw;
    const py = (crop.y + crop.height / 2 - .5) * rh;

    let lx = px * c + py * s;
    let ly = -px * s + py * c;

    if (axis === "h")
        lx = -lx;
    else
        ly = -ly;

    const nx = lx * c - ly * s;
    const ny = lx * s + ly * c;

    const cx = nx / rw + .5;
    const cy = ny / rh + .5;

    return {
        x: clamp(cx - crop.width / 2, 0, 1 - crop.width),
        y: clamp(cy - crop.height / 2, 0, 1 - crop.height),
        width: crop.width,
        height: crop.height
    };

}


let cropRefreshTimer = null;

function refreshCropIfOpen(delay = 0) {

    if (!isCropOpen())
        return;

    clearTimeout(cropRefreshTimer);

    cropRefreshTimer = setTimeout(() => {
        openCrop();
    }, delay);

}


/* =========================================================
   CROP
========================================================= */


document.querySelectorAll(".ratio").forEach(btn => {

    btn.onclick = () => {

        document.querySelectorAll(".ratio")
            .forEach(x => x.classList.remove("active"));

        btn.classList.add("active");

        cropRatio = btn.dataset.ratio;

    };

});


let cropState = {

    zoom: 1,
    baseScale: 1,

    panX: 0,
    panY: 0,

    x: 0,
    y: 0,
    w: 0,
    h: 0,

    dragging: false,
    draggingBox: false,
    resizing: false,

    handle: null,

    sx: 0,
    sy: 0,

    startX: 0,
    startY: 0,

    startW: 0,
    startH: 0

};


document.getElementById("startCrop").onclick = openCrop;


let cropOpenToken = 0;
let cropSourceUrl = null;


async function openCrop() {

    if (current < 0)
        return;

    const token = ++cropOpenToken;

    clearTimeout(cropRefreshTimer);

    const p = photos[current];

    let url = null;

    try {

        /*
          ROOT-CAUSE FIX:
          The crop stage must show the SAME image that render()
          and renderFull() crop, i.e. the rotated / flipped image,
          not the untouched original file. Crop coordinates are
          therefore always in rotated-image space.
        */

        const max = 1500;

        const sc = Math.min(
            1,
            max / Math.max(
                p.image.naturalWidth,
                p.image.naturalHeight
            )
        );

        const out = renderTransform(
            p.image,
            settings,
            Math.max(1, Math.round(p.image.naturalWidth * sc)),
            Math.max(1, Math.round(p.image.naturalHeight * sc))
        );

        const blob =
            await canvasToBlobSafe(out, "image/png");

        if (token !== cropOpenToken || photos[current] !== p)
            return;

        url = URL.createObjectURL(blob);

        cropStage.style.display = "block";

        await new Promise((resolve, reject) => {

            cropImage.onload = resolve;

            cropImage.onerror = () =>
                reject(new Error("Crop image failed to load"));

            cropImage.src = url;

        });

        if (token !== cropOpenToken || photos[current] !== p) {

            URL.revokeObjectURL(url);
            return;

        }

        if (cropSourceUrl)
            URL.revokeObjectURL(cropSourceUrl);

        cropSourceUrl = url;
        url = null;

        canvas.style.visibility = "hidden";

        cropState.zoom = 1;
        cropState.panX = 0;
        cropState.panY = 0;

        fitCropImage();
        createCropBox();

        if (p.settings.crop)
            restoreCropFromSettings(p.settings.crop);

        constrainImage();
        updateCrop();

        setStatus(
            "Crop mode • Mouse wheel to zoom • Drag to move"
        );

    } catch (error) {

        console.error("Open crop failed:", error);

        if (url)
            URL.revokeObjectURL(url);

        if (token === cropOpenToken) {

            cropStage.style.display = "none";
            canvas.style.visibility = "visible";

            setStatus("Unable to open crop");

        }

    }

}


function fitCropImage() {

    const sw = cropStage.clientWidth;
    const sh = cropStage.clientHeight;

    const iw = cropImage.naturalWidth;
    const ih = cropImage.naturalHeight;

    const fit =
        Math.min(sw / iw, sh / ih) * .88;

    cropState.baseScale = fit;
    cropState.zoom = 1;

    cropState.panX = 0;
    cropState.panY = 0;

    cropImage.style.width = iw * fit + "px";
    cropImage.style.height = ih * fit + "px";

    cropImage.style.transform =
        "translate(-50%,-50%)";

    zoomLabel.textContent = "100%";

}


function createCropBox() {

    /*
      The default box lives INSIDE the visible image. (It used to
      be sized from the stage, which for a portrait / rotated image
      put part of the box outside the picture.)
    */

    const b = cropBounds();

    let w = b.r - b.l;
    let h = b.b - b.t;

    if (cropRatio !== "free") {

        const r = Number(cropRatio);

        if (w / h > r)
            w = h * r;
        else
            h = w / r;

    }

    cropState.x = b.l + (b.r - b.l - w) / 2;
    cropState.y = b.t + (b.b - b.t - h) / 2;

    cropState.w = w;
    cropState.h = h;

}


function restoreCropFromSettings(crop) {

    if (!crop)
        return;

    const sw = cropStage.clientWidth;
    const sh = cropStage.clientHeight;

    const imageW =
        cropImage.naturalWidth *
        cropState.baseScale;

    const imageH =
        cropImage.naturalHeight *
        cropState.baseScale;

    cropState.x =
        (sw - imageW) / 2 +
        crop.x * imageW;

    cropState.y =
        (sh - imageH) / 2 +
        crop.y * imageH;

    cropState.w = crop.width * imageW;
    cropState.h = crop.height * imageH;

    cropState.x = clamp(
        cropState.x,
        0,
        sw - cropState.w
    );

    cropState.y = clamp(
        cropState.y,
        0,
        sh - cropState.h
    );

    constrainBox();

}


function updateCrop() {

    cropBox.style.left = cropState.x + "px";
    cropBox.style.top = cropState.y + "px";

    cropBox.style.width = cropState.w + "px";
    cropBox.style.height = cropState.h + "px";

    const scale =
        cropState.baseScale *
        cropState.zoom;

    cropImage.style.width =
        cropImage.naturalWidth * scale + "px";

    cropImage.style.height =
        cropImage.naturalHeight * scale + "px";

    cropImage.style.transform =
        `translate(
      calc(-50% + ${cropState.panX}px),
      calc(-50% + ${cropState.panY}px)
    )`;

    zoomLabel.textContent =
        Math.round(cropState.zoom * 100) + "%";

}


cropStage.addEventListener(
    "wheel",
    e => {

        if (cropStage.style.display === "none")
            return;

        e.preventDefault();

        const rect = cropStage.getBoundingClientRect();

        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const old = cropState.zoom;

        const factor = e.deltaY < 0 ? 1.12 : .89;

        const next = clamp(old * factor, .25, 5);

        const ratio = next / old;

        const cx =
            cropStage.clientWidth / 2 +
            cropState.panX;

        const cy =
            cropStage.clientHeight / 2 +
            cropState.panY;

        cropState.panX =
            mx - (mx - cx) * ratio -
            cropStage.clientWidth / 2;

        cropState.panY =
            my - (my - cy) * ratio -
            cropStage.clientHeight / 2;

        cropState.zoom = next;

        constrainImage();
        constrainBox();
        updateCrop();
        saveCropState();

    },
    { passive: false }
);


document.getElementById("zoomIn").onclick = () => {
    zoomButton(1.15);
};


document.getElementById("zoomOut").onclick = () => {
    zoomButton(.87);
};


function zoomButton(f) {

    cropState.zoom =
        clamp(cropState.zoom * f, .25, 5);

    cropState.panX *= f;
    cropState.panY *= f;

    constrainImage();
    constrainBox();
    updateCrop();
    saveCropState();

}


document.getElementById("fitCrop").onclick = () => {

    fitCropImage();
    constrainBox();
    updateCrop();
    saveCropState();

};


cropStage.addEventListener(
    "pointerdown",
    e => {

        /*
          Toolbar buttons must receive their own click.
          Capturing the pointer here would redirect the click
          to the stage and the zoom / fit / close buttons
          would silently do nothing.
        */

        if (
            e.target.closest(".crop-toolbar") ||
            e.target.classList.contains("handle") ||
            e.target === cropBox ||
            cropBox.contains(e.target)
        )
            return;

        cropState.dragging = true;

        cropState.sx = e.clientX;
        cropState.sy = e.clientY;

        cropState.startX = cropState.panX;
        cropState.startY = cropState.panY;

        cropStage.setPointerCapture(e.pointerId);

    }
);


cropStage.addEventListener(
    "pointermove",
    e => {

        if (!cropState.dragging)
            return;

        cropState.panX =
            cropState.startX +
            e.clientX -
            cropState.sx;

        cropState.panY =
            cropState.startY +
            e.clientY -
            cropState.sy;

        constrainImage();
        updateCrop();
        saveCropState();

    }
);


cropStage.addEventListener(
    "pointerup",
    () => {
        cropState.dragging = false;
    }
);


cropBox.addEventListener(
    "pointerdown",
    e => {

        if (e.target.classList.contains("handle"))
            return;

        e.stopPropagation();

        cropState.draggingBox = true;

        cropState.sx = e.clientX;
        cropState.sy = e.clientY;

        cropState.startX = cropState.x;
        cropState.startY = cropState.y;

        cropBox.setPointerCapture(e.pointerId);

    }
);


cropBox.addEventListener(
    "pointermove",
    e => {

        if (!cropState.draggingBox)
            return;

        cropState.x =
            cropState.startX +
            e.clientX -
            cropState.sx;

        cropState.y =
            cropState.startY +
            e.clientY -
            cropState.sy;

        constrainBox();
        updateCrop();
        saveCropState();

    }
);


cropBox.addEventListener(
    "pointerup",
    () => {
        cropState.draggingBox = false;
    }
);


document.querySelectorAll(".handle")
    .forEach(handle => {

        handle.addEventListener(
            "pointerdown",
            e => {

                e.stopPropagation();

                cropState.resizing = true;
                cropState.handle = handle.dataset.h;

                cropState.sx = e.clientX;
                cropState.sy = e.clientY;

                cropState.startX = cropState.x;
                cropState.startY = cropState.y;

                cropState.startW = cropState.w;
                cropState.startH = cropState.h;

                handle.setPointerCapture(e.pointerId);

            }
        );


        handle.addEventListener(
            "pointermove",
            e => {

                if (!cropState.resizing)
                    return;

                resizeCrop(
                    e.clientX - cropState.sx,
                    e.clientY - cropState.sy
                );

                updateCrop();
                saveCropState();

            }
        );


        handle.addEventListener(
            "pointerup",
            () => {
                cropState.resizing = false;
            }
        );

    });


function resizeCrop(dx, dy) {

    let x = cropState.startX;
    let y = cropState.startY;

    let w = cropState.startW;
    let h = cropState.startH;

    const handle = cropState.handle;
    const min = 35;

    if (handle.includes("e"))
        w = Math.max(min, cropState.startW + dx);

    if (handle.includes("s"))
        h = Math.max(min, cropState.startH + dy);

    if (handle.includes("w")) {

        const nx = Math.min(
            cropState.startX +
            cropState.startW -
            min,

            cropState.startX + dx
        );

        x = nx;

        w =
            cropState.startW +
            cropState.startX -
            nx;

    }

    if (handle.includes("n")) {

        const ny = Math.min(
            cropState.startY +
            cropState.startH -
            min,

            cropState.startY + dy
        );

        y = ny;

        h =
            cropState.startH +
            cropState.startY -
            ny;

    }

    if (cropRatio !== "free") {

        const ratio = Number(cropRatio);

        if (
            handle.includes("e") ||
            handle.includes("w")
        )
            h = w / ratio;
        else
            w = h * ratio;

        if (handle.includes("n"))
            y =
                cropState.startY +
                cropState.startH -
                h;

        if (handle.includes("w"))
            x =
                cropState.startX +
                cropState.startW -
                w;

    }

    cropState.x = x;
    cropState.y = y;
    cropState.w = w;
    cropState.h = h;

    constrainBox(handle);

}


/* area where the crop box may live: visible image ∩ stage */

function cropBounds() {

    const sw = cropStage.clientWidth;
    const sh = cropStage.clientHeight;

    const scale =
        cropState.baseScale *
        cropState.zoom;

    const iw = cropImage.naturalWidth * scale;
    const ih = cropImage.naturalHeight * scale;

    const cx = sw / 2 + cropState.panX;
    const cy = sh / 2 + cropState.panY;

    return {
        l: Math.max(0, cx - iw / 2),
        t: Math.max(0, cy - ih / 2),
        r: Math.min(sw, cx + iw / 2),
        b: Math.min(sh, cy + ih / 2)
    };

}


/*
  handle = resize handle in use (so the opposite edge stays put),
  or null when the box is simply moved / re-fitted.
*/

function constrainBox(handle = null) {

    const b = cropBounds();

    const min = 35;

    const right = cropState.x + cropState.w;
    const bottom = cropState.y + cropState.h;

    let maxW = b.r - b.l;
    let maxH = b.b - b.t;

    if (handle) {

        if (handle.includes("e"))
            maxW = b.r - cropState.x;
        else if (handle.includes("w"))
            maxW = right - b.l;

        if (handle.includes("s"))
            maxH = b.b - cropState.y;
        else if (handle.includes("n"))
            maxH = bottom - b.t;

    }

    maxW = Math.max(1, maxW);
    maxH = Math.max(1, maxH);

    let w = clamp(cropState.w, Math.min(min, maxW), maxW);
    let h = clamp(cropState.h, Math.min(min, maxH), maxH);

    if (cropRatio !== "free") {

        const r = Number(cropRatio);

        if (w / h > r)
            w = h * r;
        else
            h = w / r;

    }

    let x = cropState.x;
    let y = cropState.y;

    if (handle && handle.includes("w"))
        x = right - w;

    if (handle && handle.includes("n"))
        y = bottom - h;

    cropState.w = w;
    cropState.h = h;

    cropState.x = clamp(x, b.l, Math.max(b.l, b.r - w));
    cropState.y = clamp(y, b.t, Math.max(b.t, b.b - h));

}


function constrainImage() {

    const scale =
        cropState.baseScale *
        cropState.zoom;

    const iw = cropImage.naturalWidth * scale;
    const ih = cropImage.naturalHeight * scale;

    const sw = cropStage.clientWidth;
    const sh = cropStage.clientHeight;

    let cx = sw / 2 + cropState.panX;
    let cy = sh / 2 + cropState.panY;

    const boxL = cropState.x;
    const boxR = cropState.x + cropState.w;
    const boxT = cropState.y;
    const boxB = cropState.y + cropState.h;

    let left = cx - iw / 2;
    let right = cx + iw / 2;
    let top = cy - ih / 2;
    let bottom = cy + ih / 2;

    if (iw >= cropState.w) {

        if (left > boxL)
            cx -= left - boxL;

        if (right < boxR)
            cx += boxR - right;

    }

    if (ih >= cropState.h) {

        if (top > boxT)
            cy -= top - boxT;

        if (bottom < boxB)
            cy += boxB - bottom;

    }

    cropState.panX = cx - sw / 2;
    cropState.panY = cy - sh / 2;

}


function saveCropState() {

    if (current < 0 || !photos[current])
        return;

    if (!isCropOpen())
        return;

    /*
      Normalize against the image shown in the crop stage
      (the rotated image), not the original source image.
    */

    const imgW = cropImage.naturalWidth;
    const imgH = cropImage.naturalHeight;

    if (!imgW || !imgH)
        return;

    const p = photos[current];

    const scale =
        cropState.baseScale *
        cropState.zoom;

    const imageCX =
        cropStage.clientWidth / 2 +
        cropState.panX;

    const imageCY =
        cropStage.clientHeight / 2 +
        cropState.panY;

    const imageW = imgW * scale;
    const imageH = imgH * scale;

    const imageLeft = imageCX - imageW / 2;
    const imageTop = imageCY - imageH / 2;

    let sx =
        (cropState.x - imageLeft) / scale;

    let sy =
        (cropState.y - imageTop) / scale;

    let sw = cropState.w / scale;
    let sh = cropState.h / scale;

    sx = clamp(sx, 0, imgW);
    sy = clamp(sy, 0, imgH);

    sw = Math.min(sw, imgW - sx);
    sh = Math.min(sh, imgH - sy);

    if (sw <= 0 || sh <= 0)
        return;

    p.settings.crop = {

        x: sx / imgW,
        y: sy / imgH,

        width: sw / imgW,
        height: sh / imgH

    };

    settings.crop =
        structuredClone(p.settings.crop);

}


document.getElementById("cancelCrop")
    .onclick = closeCrop;


function closeCrop() {

    cropOpenToken++;
    clearTimeout(cropRefreshTimer);

    if (
        isCropOpen() &&
        current >= 0
    )
        saveCropState();

    cropStage.style.display = "none";
    canvas.style.visibility = "visible";

    cropState.dragging = false;
    cropState.draggingBox = false;
    cropState.resizing = false;

    if (cropSourceUrl) {

        URL.revokeObjectURL(cropSourceUrl);
        cropSourceUrl = null;

    }

    cropImage.removeAttribute("src");

    render();

}


/* =========================================================
   RENDER
========================================================= */

function render() {

    if (current < 0 || current >= photos.length)
        return;

    const p = photos[current];
    const img = p.image;

    const max = 1500;

    const scale =
        Math.min(
            1,
            max / Math.max(
                img.naturalWidth,
                img.naturalHeight
            )
        );

    const w = Math.max(
        1,
        Math.round(img.naturalWidth * scale)
    );

    const h = Math.max(
        1,
        Math.round(img.naturalHeight * scale)
    );

    let out = renderTransform(
        img,
        settings,
        w,
        h
    );

    if (settings.crop)
        out = cropNormalized(
            out,
            settings.crop
        );

    canvas.width = out.width;
    canvas.height = out.height;

    ctx.clearRect(
        0,
        0,
        canvas.width,
        canvas.height
    );

    ctx.drawImage(out, 0, 0);

}


/* =========================================================
   TRANSFORM
========================================================= */

function renderTransform(img, s, w, h) {

    const rad = s.rotation * Math.PI / 180;

    const c = Math.abs(Math.cos(rad));
    const si = Math.abs(Math.sin(rad));

    const rw = Math.ceil(w * c + h * si);
    const rh = Math.ceil(w * si + h * c);

    const out = document.createElement("canvas");

    out.width = rw;
    out.height = rh;

    const cxt = out.getContext("2d");

    if (!cxt)
        throw new Error(
            "Image is too large to process in this browser"
        );

    cxt.save();

    cxt.translate(rw / 2, rh / 2);

    cxt.rotate(rad);

    cxt.scale(
        s.flipH ? -1 : 1,
        s.flipV ? -1 : 1
    );

    cxt.filter = `
    brightness(${100 + s.brightness + s.exposure}%)
    contrast(${100 + s.contrast}%)
    saturate(${100 + s.saturation}%)
  `;

    cxt.drawImage(
        img,
        -w / 2,
        -h / 2,
        w,
        h
    );

    cxt.restore();

    cxt.filter = "none";

    tone(
        cxt,
        rw,
        rh,
        s.shadow,
        s.highlight
    );

    color(
        cxt,
        rw,
        rh,
        s.warmth,
        s.tint
    );

    vignette(
        cxt,
        rw,
        rh,
        s.vignette
    );

    if (s.sharpness > 0)
        sharp(out, s.sharpness);

    return out;

}


/* =========================================================
   EFFECTS
========================================================= */

function tone(c, w, h, shadow, highlight) {

    if (!shadow && !highlight)
        return;

    const d = c.getImageData(0, 0, w, h);
    const p = d.data;

    for (let i = 0; i < p.length; i += 4) {

        let r = p[i];
        let g = p[i + 1];
        let b = p[i + 2];

        const lum = (r + g + b) / 3;

        if (shadow > 0 && lum < 128) {

            const f =
                (1 - lum / 128) *
                shadow / 100 *
                .18;

            r += (255 - r) * f;
            g += (255 - g) * f;
            b += (255 - b) * f;

        }

        if (highlight > 0 && lum > 128) {

            const f =
                ((lum - 128) / 127) *
                highlight / 100 *
                .1;

            r += (255 - r) * f;
            g += (255 - g) * f;
            b += (255 - b) * f;

        }

        p[i] = c255(r);
        p[i + 1] = c255(g);
        p[i + 2] = c255(b);

    }

    c.putImageData(d, 0, 0);

}


function color(c, w, h, warmth, tint) {

    if (!warmth && !tint)
        return;

    c.save();

    c.globalCompositeOperation = "soft-light";

    if (warmth) {

        c.fillStyle =
            warmth > 0
                ? `rgba(255,145,45,${Math.abs(warmth) / 500})`
                : `rgba(35,120,255,${Math.abs(warmth) / 500})`;

        c.fillRect(0, 0, w, h);

    }

    if (tint) {

        c.fillStyle =
            tint > 0
                ? `rgba(255,30,170,${Math.abs(tint) / 600})`
                : `rgba(30,255,120,${Math.abs(tint) / 600})`;

        c.fillRect(0, 0, w, h);

    }

    c.restore();

}


function vignette(c, w, h, v) {

    if (!v)
        return;

    const a = Math.abs(v) / 100;

    const g = c.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * .18,
        w / 2,
        h / 2,
        Math.max(w, h) * .72
    );

    if (v > 0) {

        g.addColorStop(
            0,
            `rgba(255,255,255,${a * .14})`
        );

        g.addColorStop(
            1,
            "rgba(255,255,255,0)"
        );

    } else {

        g.addColorStop(
            0,
            "rgba(0,0,0,0)"
        );

        g.addColorStop(
            1,
            `rgba(0,0,0,${a * .85})`
        );

    }

    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

}


function sharp(out, amount) {

    const a = Math.min(
        .22,
        amount / 100 * .22
    );

    if (a <= 0)
        return;

    const temp = document.createElement("canvas");

    temp.width = out.width;
    temp.height = out.height;

    temp.getContext("2d")
        .drawImage(out, 0, 0);

    const c = out.getContext("2d");

    c.save();

    c.globalAlpha = a;
    c.globalCompositeOperation = "overlay";

    c.drawImage(temp, -1, 0);
    c.drawImage(temp, 1, 0);

    c.restore();

}


function cropNormalized(src, crop) {

    const x = Math.round(crop.x * src.width);
    const y = Math.round(crop.y * src.height);

    const w = Math.max(
        1,
        Math.round(crop.width * src.width)
    );

    const h = Math.max(
        1,
        Math.round(crop.height * src.height)
    );

    const safeX = clamp(x, 0, src.width - 1);
    const safeY = clamp(y, 0, src.height - 1);

    const safeW = Math.min(
        w,
        src.width - safeX
    );

    const safeH = Math.min(
        h,
        src.height - safeY
    );

    const out = document.createElement("canvas");

    out.width = Math.max(1, safeW);
    out.height = Math.max(1, safeH);

    out.getContext("2d")
        .drawImage(
            src,
            safeX,
            safeY,
            out.width,
            out.height,
            0,
            0,
            out.width,
            out.height
        );

    return out;

}


/* =========================================================
   COPY / APPLY
========================================================= */

document.getElementById("copyBtn").onclick = () => {

    if (current < 0)
        return;

    copied = structuredClone(settings);

    setStatus("✓ Edit copied");

};


document.getElementById("applyBtn").onclick = () => {

    if (current < 0)
        return;

    photos.forEach(p => {

        p.settings =
            structuredClone(settings);

        p.replaceError = false;
        p.errorMessage = "";

    });

    renderThumbs();

    setStatus(
        `✓ Applied to ${photos.length} photos`
    );

};


/* =========================================================
   RESET
========================================================= */

document.getElementById("resetBtn").onclick = () => {

    if (current < 0)
        return;

    settings = structuredClone(DEFAULTS);

    saveSettings();

    SLIDERS.forEach(([key]) => {

        document.getElementById(key).value =
            settings[key];

        updateValue(key);

    });

    syncRotation();

    render();

    refreshCropIfOpen();

    setStatus("↻ Reset");

};


/* =========================================================
   IMPORTANT:
   SAFE FULL RENDER
========================================================= */

async function renderFull(p) {

    const s = structuredClone(p.settings);

    const img = p.image;

    if (
        !img ||
        !img.naturalWidth ||
        !img.naturalHeight
    )
        throw new Error("Source image is invalid");

    /*
      Create the full-resolution canvas.
    */

    const full = renderTransform(
        img,
        s,
        img.naturalWidth,
        img.naturalHeight
    );

    let out = full;

    try {

        if (s.crop) {

            out = cropNormalized(full, s.crop);
            releaseCanvas(full);

        }

        if (
            !out.width ||
            !out.height
        )
            throw new Error("Invalid output dimensions");

        /*
          Choose correct MIME.
        */

        let mime = p.type;

        if (mime === "image/jpg")
            mime = "image/jpeg";

        if (
            ![
                "image/jpeg",
                "image/png",
                "image/webp"
            ].includes(mime)
        )
            mime = "image/jpeg";

        const quality =
            mime === "image/png"
                ? undefined
                : .94;

        const blob =
            await canvasToBlobSafe(
                out,
                mime,
                quality
            );

        if (!blob)
            throw new Error("Canvas returned no blob");

        /*
          Decode the exported blob and make sure it has
          exactly the size we rendered, before the original
          file is ever touched.
        */

        await verifyImageBlob(
            blob,
            out.width,
            out.height
        );

        return blob;

    } finally {

        /*
          Big canvases are not garbage collected quickly.
          Free them now so a long batch cannot run out of
          memory half way through.
        */

        releaseCanvas(out);
        releaseCanvas(full);

    }

}


function releaseCanvas(c) {

    try {

        if (c) {
            c.width = 0;
            c.height = 0;
        }

    } catch (_) { }

}


/* =========================================================
   SAFE CANVAS -> BLOB
========================================================= */

function canvasToBlobSafe(
    source,
    mime,
    quality
) {

    return new Promise((resolve, reject) => {

        let finished = false;

        const timeout = setTimeout(() => {

            if (finished)
                return;

            finished = true;

            reject(
                new Error(
                    "Canvas export timed out"
                )
            );

        }, 30000);

        try {

            source.toBlob(
                blob => {

                    if (finished)
                        return;

                    finished = true;

                    clearTimeout(timeout);

                    if (!blob) {

                        reject(
                            new Error(
                                "Canvas toBlob returned null"
                            )
                        );

                        return;

                    }

                    resolve(blob);

                },
                mime,
                quality
            );

        } catch (error) {

            if (finished)
                return;

            finished = true;
            clearTimeout(timeout);

            reject(error);

        }

    });

}


/* =========================================================
   VERIFY EXPORTED IMAGE
========================================================= */

async function verifyImageBlob(blob, width, height) {

    if (!blob)
        throw new Error("Missing output blob");

    /*
      A real image is never empty. (The old 1 KB limit
      rejected perfectly valid small crops.)
    */

    if (blob.size < 64)
        throw new Error(
            `Invalid output size: ${blob.size} bytes`
        );

    let w = 0;
    let h = 0;

    if ("createImageBitmap" in window) {

        let bitmap = null;

        try {

            bitmap =
                await createImageBitmap(blob);

            w = bitmap.width;
            h = bitmap.height;

            bitmap.close();

        } catch (error) {

            try {
                if (bitmap)
                    bitmap.close();
            } catch (_) { }

            throw new Error(
                "Exported image could not be decoded"
            );

        }

    } else {

        const url = URL.createObjectURL(blob);

        try {

            const img = new Image();

            img.src = url;

            await waitImage(img);

            w = img.naturalWidth;
            h = img.naturalHeight;

        } catch (error) {

            throw new Error(
                "Exported image could not be decoded"
            );

        } finally {

            URL.revokeObjectURL(url);

        }

    }

    if (!w || !h)
        throw new Error(
            "Output image has invalid dimensions"
        );

    if (
        width && height &&
        (w !== width || h !== height)
    )
        throw new Error(
            `Exported image is ${w}x${h}, expected ${width}x${height}`
        );

}


/* =========================================================
   WRITE PERMISSION

   ROOT CAUSE of the intermittent bulk failures:
   requestPermission() only works while the browser still
   considers the click "fresh" (transient user activation,
   a few seconds). The old code asked for permission for
   each file AFTER rendering it at full resolution, so the
   request was rejected as soon as rendering took long
   enough, and every file after that failed.

   Permission is now requested for ALL files up front,
   straight from the click handler, before any heavy work.
========================================================= */

async function queryWriteState(handle) {

    if (!handle || !handle.queryPermission)
        return "granted";

    try {

        return await handle.queryPermission({
            mode: "readwrite"
        });

    } catch (_) {

        return "prompt";

    }

}


async function requestWriteAccess(list) {

    const handles = list
        .map(p => p.handle)
        .filter(Boolean);

    const states = await Promise.all(
        handles.map(queryWriteState)
    );

    const pending = handles.filter(
        (h, i) => states[i] !== "granted"
    );

    if (!pending.length)
        return;

    /*
      Started together, in the same tick, so every request
      is still inside the user-activation window.
    */

    await Promise.all(
        pending.map(async h => {

            try {

                await h.requestPermission({
                    mode: "readwrite"
                });

            } catch (error) {

                console.warn(
                    "Permission request failed",
                    error
                );

            }

        })
    );

}


/* =========================================================
   SAFE FILE REPLACEMENT
========================================================= */

async function replaceFile(
    handle,
    blob
) {

    if (!handle)
        throw new Error(
            "File handle unavailable"
        );

    if (
        !blob ||
        blob.size < 64
    )
        throw new Error(
            `Refusing to write suspicious blob (${blob?.size || 0} bytes)`
        );

    /*
      The blob was already decoded and size-checked in
      renderFull(); it is not decoded a second time here.
    */

    let permission =
        await queryWriteState(handle);

    if (permission !== "granted") {

        try {

            permission =
                await handle.requestPermission({
                    mode: "readwrite"
                });

        } catch (error) {

            throw new Error(
                "Write permission expired — press Replace again"
            );

        }

    }

    if (permission !== "granted")
        throw new Error(
            "Write permission denied"
        );

    /*
      Retry with growing delays: the file can be briefly
      locked by a viewer, a sync client or an antivirus.
    */

    let lastError = null;

    const ATTEMPTS = 4;

    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {

        let writable = null;

        try {

            writable =
                await handle.createWritable({
                    keepExistingData: false
                });

            await writable.write(blob);

            await writable.close();

            writable = null;

            /*
              Read the file back: the write only counts
              if the file on disk really is our blob.
            */

            const written = await handle.getFile();

            if (written.size !== blob.size)
                throw new Error(
                    `Written file size mismatch (${written.size} / ${blob.size})`
                );

            return;

        } catch (error) {

            lastError = error;

            console.warn(
                `File replace attempt ${attempt} failed`,
                error
            );

            if (writable) {

                try {
                    await writable.abort();
                } catch (_) { }

            }

            if (attempt < ATTEMPTS)
                await sleep(300 * attempt * attempt);

        }

    }

    throw new Error(
        `File write failed after ${ATTEMPTS} attempts: ` +
        (
            lastError?.message ||
            "Unknown filesystem error"
        )
    );

}


/* =========================================================
   BUSY LOCK

   While files are being replaced the lists and controls are
   locked, so the selection / settings cannot change under
   the running batch.
========================================================= */

function setBusyUI(on) {

    document.body.classList.toggle("is-busy", on);

    document
        .querySelectorAll(".sidebar, .rightbar, .workspace")
        .forEach(el => {
            el.inert = on;
        });

}


function nextFrame() {

    return new Promise(resolve =>
        requestAnimationFrame(() =>
            setTimeout(resolve, 0)
        )
    );

}


/* keep `current` pointing at the same photo after removals */

function relocateCurrent(shown) {

    if (!photos.length) {

        current = -1;
        return;

    }

    const i = shown ? photos.indexOf(shown) : -1;

    if (i >= 0)
        current = i;
    else
        current = clamp(current, 0, photos.length - 1);

}


/* =========================================================
   SINGLE REPLACE
========================================================= */

document.getElementById("saveBtn").onclick =
    async () => {

        if (
            busy ||
            current < 0 ||
            current >= photos.length
        )
            return;

        const index = current;
        const p = photos[index];

        if (!p.handle) {

            setStatus(
                "Use Chrome/Edge and select files with the file picker."
            );

            return;

        }

        busy = true;
        setBusyUI(true);

        try {

            if (isCropOpen())
                closeCrop();

            /*
              Ask for permission FIRST, while the click is
              still fresh.
            */

            await requestWriteAccess([p]);

            if (await queryWriteState(p.handle) !== "granted")
                throw new Error("Write permission denied");

            p.replaceError = false;
            p.errorMessage = "";

            setStatus(
                `Rendering ${p.name}...`
            );

            await nextFrame();

            const blob =
                await renderFull(p);

            setStatus(
                `Replacing ${p.name}...`
            );

            await replaceFile(
                p.handle,
                blob
            );

            /*
              Only remove the photo AFTER the write
              has been verified.
            */

            removePhotoAt(index);

            if (photos.length) {

                current =
                    Math.min(
                        index,
                        photos.length - 1
                    );

                loadCurrent();

            } else {

                current = -1;
                resetEmptyUI();

            }

            renderThumbs();
            counter();

            setStatus(
                `✓ Replaced: ${p.name}`
            );

        } catch (error) {

            console.error(
                "Single replace failed:",
                error
            );

            p.replaceError = true;
            p.errorMessage = error.message || "Write failed";

            renderThumbs();

            setStatus(
                `✕ Replace failed: ${p.name} — ${p.errorMessage}`
            );

        } finally {

            busy = false;
            setBusyUI(false);

        }

    };


/* =========================================================
   REPLACE ALL — ROBUST VERSION
========================================================= */

document.getElementById("saveAllBtn").onclick =
    async () => {

        if (
            busy ||
            !photos.length
        )
            return;

        busy = true;
        setBusyUI(true);

        const progress =
            document.getElementById("progress");

        const bar =
            document.getElementById("progressBar");

        let success = 0;
        let failed = 0;

        try {

            if (isCropOpen())
                closeCrop();

            /*
              Snapshot the queue. Photos opened without a
              file handle cannot be written: they are
              flagged instead of blocking the whole batch.
            */

            const queue = [...photos];
            const total = queue.length;

            const writable = queue.filter(p => p.handle);

            progress.style.display = "block";
            bar.style.width = "0%";

            setStatus("Requesting write access...");

            /*
              Everything that needs the user's click happens
              HERE, before any slow rendering starts.
            */

            await requestWriteAccess(writable);

            const shown = photos[current] || null;

            for (let i = 0; i < queue.length; i++) {

                const p = queue[i];

                const index = photos.indexOf(p);

                if (index === -1)
                    continue;

                try {

                    p.replaceError = false;
                    p.errorMessage = "";

                    if (!p.handle)
                        throw new Error(
                            "Opened without a file handle — add it with the Upload button"
                        );

                    setStatus(
                        `Rendering ${i + 1} / ${total}: ${p.name}`
                    );

                    /*
                      Let the browser paint the progress before
                      the heavy synchronous rendering starts.
                    */

                    await nextFrame();

                    const blob =
                        await renderFull(p);

                    setStatus(
                        `Replacing ${i + 1} / ${total}: ${p.name}`
                    );

                    await replaceFile(
                        p.handle,
                        blob
                    );

                    /*
                      ONLY NOW remove from memory.
                    */

                    try {
                        URL.revokeObjectURL(p.url);
                    } catch (_) { }

                    photos.splice(photos.indexOf(p), 1);

                    relocateCurrent(shown);

                    success++;

                } catch (error) {

                    console.error(
                        `Replace failed: ${p.name}`,
                        error
                    );

                    /*
                      Keep the failed file in the list and
                      continue with the next one.
                    */

                    p.replaceError = true;
                    p.errorMessage =
                        error.message || "Unknown error";

                    failed++;

                }

                bar.style.width =
                    Math.round(
                        (success + failed) / total * 100
                    ) + "%";

                renderThumbs();
                counter();

                await sleep(80);

            }

            if (photos.length) {

                current = 0;

                loadCurrent();
                renderThumbs();

                const firstError =
                    photos.find(p => p.errorMessage)?.errorMessage;

                setStatus(
                    `✓ ${success} replaced • ✕ ${failed} failed — failed files kept` +
                    (firstError ? ` (${firstError})` : "")
                );

            } else {

                current = -1;

                resetEmptyUI();
                renderThumbs();
                counter();

                setStatus(
                    `✓ Replace All complete — ${success} photos replaced`
                );

            }

        } catch (error) {

            /*
              Anything unexpected must still release the
              lock and report, never leave the app stuck.
            */

            console.error("Replace All failed:", error);

            setStatus(
                `✕ Replace All stopped: ${error.message || error}`
            );

            renderThumbs();
            counter();

        } finally {

            busy = false;
            setBusyUI(false);

            setTimeout(() => {

                progress.style.display = "none";
                bar.style.width = "0%";

            }, 1500);

        }

    };


/* =========================================================
   REMOVE
========================================================= */

function removePhotoAt(index) {

    if (
        index < 0 ||
        index >= photos.length
    )
        return;

    const p = photos[index];

    try {
        URL.revokeObjectURL(p.url);
    } catch (_) { }

    photos.splice(index, 1);

}


/* =========================================================
   EMPTY UI
========================================================= */

function resetEmptyUI() {

    ctx.clearRect(
        0,
        0,
        canvas.width,
        canvas.height
    );

    document.getElementById("emptyState")
        .style.display = "grid";

    document.getElementById("saveBtn")
        .disabled = true;

    document.getElementById("saveAllBtn")
        .disabled = true;

}


/* =========================================================
   CLEAR
========================================================= */

document.getElementById("clearBtn").onclick = () => {

    if (busy)
        return;

    photos.forEach(p => {

        try {
            URL.revokeObjectURL(p.url);
        } catch (_) { }

    });

    photos = [];

    current = -1;

    cropStage.style.display = "none";
    canvas.style.visibility = "visible";

    resetEmptyUI();

    renderThumbs();
    counter();

    setStatus("Photos cleared");

};


/* =========================================================
   HELPERS
========================================================= */

function counter() {

    document.getElementById("counter")
        .textContent =
        `${photos.length} ${photos.length === 1
            ? "image"
            : "images"
        }`;

}


function setStatus(s) {
    status.textContent = s;
}


function waitImage(img) {

    return new Promise((resolve, reject) => {

        if (img.complete) {

            if (img.naturalWidth > 0)
                resolve();
            else
                reject(
                    new Error("Image failed to load")
                );

            return;

        }

        img.onload = resolve;

        img.onerror = () => reject(
            new Error("Image failed to load")
        );

    });

}


function sleep(ms) {

    return new Promise(
        resolve => setTimeout(resolve, ms)
    );

}


function clamp(v, min, max) {

    return Math.max(
        min,
        Math.min(max, v)
    );

}


function c255(v) {

    return Math.max(
        0,
        Math.min(
            255,
            Math.round(v)
        )
    );

}


function esc(s) {

    return String(s)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");

}


/* =========================================================
   INITIAL
========================================================= */

counter();

paintRange(document.getElementById("degreeRange"));
