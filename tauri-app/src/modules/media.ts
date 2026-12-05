import { dest_api } from '../target_config'

export const DEFAULT_IMAGE_URL = `${import.meta.env.BASE_URL}defaults/image.svg`
export const DEFAULT_VIDEO_URL = `${import.meta.env.BASE_URL}defaults/video.mp4`

// Backend отдаёт относительные пути для файлов по умолчанию и полные URL для MinIO.
export const normalizeMediaUrl = (url: string): string => {
  if (!url) return url
  if (url.startsWith('/')) return dest_api + url
  const { pathname, search } = new URL(url)
  return dest_api + pathname + search
}
