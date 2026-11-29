/** Shared media file constraints, extensions, and file-reading utilities. */

export const MAX_UPLOAD_AUDIO_BYTES = 35 * 1024 * 1024;
export const MAX_EDIT_AUDIO_BYTES   = 100 * 1024 * 1024;
export const MAX_COVER_IMAGE_BYTES  = 15 * 1024 * 1024;
export const MAX_LRC_BYTES          = 2 * 1024 * 1024;
export const MAX_TOTAL_QUOTA_BYTES  = 500 * 1024 * 1024;

export const ALLOWED_AUDIO_EXTS = ['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac'];
export const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'];
export const ALLOWED_LRC_EXTS   = ['.lrc', '.txt'];

export function getFileExtension(filename) {
    return '.' + (filename || '').split('.').pop().toLowerCase();
}

export function readTextFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result || '');
        reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
        reader.readAsText(file);
    });
}
