export function communityInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/[\s\-_./]+/)
    .filter(Boolean)
    .map((word) => word.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean)
  if (!words.length) return 'CO'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function slugifyCommunityName(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'community'
}

export function validateHttpUrl(value) {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed) return { valid: true, url: null }
  try {
    const parsed = new URL(trimmed)
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
      return { valid: false, error: 'Enter a valid http:// or https:// URL.' }
    }
    return { valid: true, url: parsed.href }
  } catch {
    return { valid: false, error: 'Enter a valid http:// or https:// URL.' }
  }
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Could not read the selected image file.'))
    }
    img.src = objectUrl
  })
}

function canvasToWebpBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Your browser could not compress this image to WebP.'))
          return
        }
        if (blob.type !== 'image/webp') {
          reject(new Error('WebP compression is not supported in this browser. Paste a logo URL instead.'))
          return
        }
        resolve(blob)
      },
      'image/webp',
      quality,
    )
  })
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not encode compressed logo.'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Resizes an uploaded image so its longest side is at most `maxDimension` (400px)
 * and compresses it to WebP in the browser before upload.
 */
export async function compressLogoToWebp(file, { maxDimension = 400, quality = 0.86 } = {}) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Select a valid image file (PNG, JPG, WebP, or SVG).')
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Select an image smaller than 15 MB.')
  }

  const image = await loadImageElement(file)
  const sourceWidth = image.naturalWidth || image.width || maxDimension
  const sourceHeight = image.naturalHeight || image.height || maxDimension
  const longest = Math.max(sourceWidth, sourceHeight)
  const scale = longest > maxDimension ? maxDimension / longest : 1
  const targetWidth = Math.max(1, Math.round(sourceWidth * scale))
  const targetHeight = Math.max(1, Math.round(sourceHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Image processing is unavailable in this browser.')
  context.drawImage(image, 0, 0, targetWidth, targetHeight)

  let blob = await canvasToWebpBlob(canvas, quality)
  if (blob.size > 480 * 1024) {
    blob = await canvasToWebpBlob(canvas, 0.72)
  }
  if (blob.size > 512 * 1024) {
    throw new Error('Compressed logo still exceeds 512 KB. Try a simpler image.')
  }
  const dataUrl = await blobToDataUrl(blob)
  return { dataUrl, width: targetWidth, height: targetHeight, bytes: blob.size }
}
