/**
 * background-cropper.js
 * Interactive 16:9 canvas crop modal for custom wallpaper uploads.
 */

const CROP_WIDTH = 640;
const CROP_HEIGHT = 360;

let currentImage = null;
let cropScale = 1;
let imgX = 0;
let imgY = 0;
let isDragging = false;
let startX = 0;
let startY = 0;

export function drawCropPreview(canvas, ctx) {
    if (!currentImage) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const drawW = currentImage.width * cropScale;
    const drawH = currentImage.height * cropScale;
    ctx.drawImage(currentImage, imgX, imgY, drawW, drawH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(canvas.width / 3, 0);
    ctx.lineTo(canvas.width / 3, canvas.height);
    ctx.moveTo((canvas.width * 2) / 3, 0);
    ctx.lineTo((canvas.width * 2) / 3, canvas.height);
    ctx.moveTo(0, canvas.height / 3);
    ctx.lineTo(canvas.width, canvas.height / 3);
    ctx.moveTo(0, (canvas.height * 2) / 3);
    ctx.lineTo(canvas.width, (canvas.height * 2) / 3);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, canvas.width, canvas.height);
}

export function openCropModal(img) {
    currentImage = img;
    const modal = document.getElementById('image-crop-modal');
    const canvas = document.getElementById('crop-canvas');
    if (!modal || !canvas) return;

    const ctx = canvas.getContext('2d');
    canvas.width = CROP_WIDTH;
    canvas.height = CROP_HEIGHT;

    cropScale = Math.max(CROP_WIDTH / img.width, CROP_HEIGHT / img.height);
    imgX = (CROP_WIDTH - img.width * cropScale) / 2;
    imgY = (CROP_HEIGHT - img.height * cropScale) / 2;

    modal.classList.remove('hidden');
    drawCropPreview(canvas, ctx);
}

function bindCropDragEvents(canvas, ctx) {
    const dragStart = (clientX, clientY) => {
        isDragging = true;
        startX = clientX - imgX;
        startY = clientY - imgY;
    };

    const dragMove = (clientX, clientY) => {
        if (!isDragging || !currentImage) return;
        const minLimitX = CROP_WIDTH - currentImage.width * cropScale;
        const minLimitY = CROP_HEIGHT - currentImage.height * cropScale;
        imgX = Math.max(minLimitX, Math.min(0, clientX - startX));
        imgY = Math.max(minLimitY, Math.min(0, clientY - startY));
        drawCropPreview(canvas, ctx);
    };

    const dragEnd = () => {
        isDragging = false;
    };

    canvas.addEventListener('mousedown', (e) => dragStart(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => {
        if (isDragging) dragMove(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', dragEnd);

    canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) dragStart(e.touches[0].clientX, e.touches[0].clientY);
    });
    canvas.addEventListener('touchmove', (e) => {
        if (isDragging && e.touches.length === 1) dragMove(e.touches[0].clientX, e.touches[0].clientY);
    });
    canvas.addEventListener('touchend', dragEnd);
}

function exportCroppedBlob(onApply, modal) {
    if (!currentImage) return;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = 1920;
    outCanvas.height = 1080;
    const outCtx = outCanvas.getContext('2d');

    const sX = -imgX / cropScale;
    const sY = -imgY / cropScale;
    const sW = CROP_WIDTH / cropScale;
    const sH = CROP_HEIGHT / cropScale;
    outCtx.drawImage(currentImage, sX, sY, sW, sH, 0, 0, 1920, 1080);

    outCanvas.toBlob((blob) => {
        onApply(blob);
        modal.classList.add('hidden');
        currentImage = null;
    }, 'image/webp', 0.88);
}

export function setupCropCanvasEvents(onApply) {
    const canvas = document.getElementById('crop-canvas');
    const modal = document.getElementById('image-crop-modal');
    const btnCancel = document.getElementById('btn-crop-cancel');
    const btnApply = document.getElementById('btn-crop-apply');

    if (!canvas) return;
    bindCropDragEvents(canvas, canvas.getContext('2d'));

    if (btnCancel && modal) {
        btnCancel.addEventListener('click', () => {
            modal.classList.add('hidden');
            currentImage = null;
        });
    }

    if (btnApply && modal) {
        btnApply.addEventListener('click', () => exportCroppedBlob(onApply, modal));
    }
}
