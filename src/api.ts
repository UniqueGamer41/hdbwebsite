export type Media = { id: string; kind: 'photo' | 'video' | 'audio'; width: number; height: number; caption?: string }
export type Wish = { id: number; name: string; message: string; createdAt: string; media: Media[] }
export type Site = { wishesOpen: boolean; song: string; gallery: Media[]; wishes: Wish[]; ameen: number }

export const mediaUrl = (id: string) => `/api/media/${id}`

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const raw = body instanceof Blob
  const res = await fetch(path, {
    method,
    headers: body === undefined || raw ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError('No connection. Check your internet and try again.', 0)
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) {
    throw new ApiError(res.status === 429 ? 'Too many tries. Wait a minute, then try again.' : (data?.error ?? 'Something went wrong. Please try again.'), res.status)
  }
  return data as T
}

/** Shrinks photos in the browser, so phone pictures upload fast and location data is dropped. */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new ApiError(`${file.name} can’t be read here. Save it as a JPG and try again.`, 415)
  })
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new ApiError(`${file.name} can’t be read here. Save it as a JPG and try again.`, 415)
  return { blob, width: canvas.width, height: canvas.height }
}

/** Sends a file in parts and returns its id. `progress` goes from 0 to 1. */
export async function upload(file: File, progress: (done: number) => void = () => {}): Promise<string> {
  let blob: Blob = file
  let mime = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : /\.mp3$/i.test(file.name) ? 'audio/mpeg' : '')
  let width = 0
  let height = 0
  if (mime.startsWith('image/') || /\.hei[cf]$/i.test(file.name)) {
    ;({ blob, width, height } = await shrink(file))
    mime = 'image/jpeg'
  }
  if (mime === 'audio/mp3') mime = 'audio/mpeg'
  const { id, partSize } = await api<{ id: string; partSize: number }>('/api/uploads', 'POST', { mime, size: blob.size, width, height })
  const parts = Math.ceil(blob.size / partSize)
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < parts) {
      const part = next++
      const chunk = new Blob([blob.slice(part * partSize, (part + 1) * partSize)], { type: 'application/octet-stream' })
      const send = () => api(`/api/uploads/${id}/${part}`, 'PUT', chunk)
      // Phone connections drop often enough that one retry is worth it.
      await send().catch((e: ApiError) => (e.status === 0 || e.status >= 500 ? send() : Promise.reject(e)))
      progress(++done / parts)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  await api(`/api/uploads/${id}/done`, 'POST')
  return id
}
