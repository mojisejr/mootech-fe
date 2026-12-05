// lib/v2/avatar-upload.ts — the picked profile photo, ready for /api/v2/avatar (edit-profile "เปลี่ยนรูปโปรไฟล์").
//
// History: phone photos of 3–5 MB broke Vercel's 4.5 MB body limit (พล 2026-09-29), so big files were shrunk to a 512 px
// JPEG in the browser; files under 1 MB went as they were. CIEL mumate-home-v3-001 slice 24 (owner 2026-12-05): the
// engine's sharp cannot read HEIC, so a small iPhone/Samsung HEIC photo went as it was and failed as "ไฟล์รูปไม่ถูกต้อง".
// Now EVERY picture is re-encoded to a JPEG here first, whatever its size. Only a picture this browser cannot decode
// goes as it is, and the engine decodes HEIC itself.
export const AVATAR_UPLOAD_MAX_EDGE = 512

/** read a file as a data URL (base64) */
export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result ?? ''))
    r.onerror = () => reject(new Error('read failed'))
    r.readAsDataURL(file)
  })
}

function decodeImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const el = new Image()
    const timer = setTimeout(() => reject(new Error('decode timeout')), 8000)
    el.onload = () => { clearTimeout(timer); resolve(el) }
    el.onerror = () => { clearTimeout(timer); reject(new Error('decode failed')) }
    el.src = url
  })
}

export async function prepareAvatarUpload(file: File, max = AVATAR_UPLOAD_MAX_EDGE): Promise<{ dataUrl: string; mime: string }> {
  try {
    const url = URL.createObjectURL(file)
    try {
      const img = await decodeImage(url)
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no canvas')
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
      if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('no jpeg encoder')
      return { dataUrl, mime: 'image/jpeg' }
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return { dataUrl: await fileToDataUrl(file), mime: file.type }
  }
}
