import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { RiscVCommand } from '../api'
import { cosineSimilarity } from '../modules/math'
import { SIMILARITY_THRESHOLD, TOP_K } from '../search_config'

// Команда списка с оценкой сходства с загруженным изображением
interface ProcessedCommand extends RiscVCommand {
  score: number
}

interface PendingImageRequest {
  resolve: (vector: number[]) => void
  reject: (error: Error) => void
}

// Хранит воркер SigLIP и кэш текстовых эмбеддингов на уровне всего приложения,
// чтобы модель не загружалась заново при переходах между «Плиткой» и «Лентой»
export const useSiglipModel = () => {
  const [embeddings, setEmbeddings] = useState<Map<string, number[]>>(new Map())
  const [ready, setReady] = useState(false)
  const [progress, setProgress] = useState(0)
  const [initError, setInitError] = useState('')

  const workerRef = useRef<Worker | null>(null)
  const requestedRef = useRef(new Set<string>())
  const pendingImagesRef = useRef(new Map<number, PendingImageRequest>())
  const nextRequestIdRef = useRef(0)

  useEffect(() => {
    const worker = new Worker(new URL('../workers/search.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    const requested = requestedRef.current
    const pendingImages = pendingImagesRef.current
    requested.clear()

    worker.onmessage = (e) => {
      const { type, data, requestId } = e.data
      switch (type) {
        case 'progress':
          if (data.status === 'progress') setProgress(data.progress)
          break
        case 'ready':
          setReady(true)
          setInitError('')
          break
        case 'init_error':
          setReady(false)
          setInitError('Не удалось загрузить нейросеть. Проверьте подключение к интернету.')
          break
        case 'text_embeddings_ready':
          setEmbeddings((previous) => new Map([...previous, ...data]))
          break
        case 'texts_error':
          // Убираем описания из списка запрошенных, чтобы их можно было пересчитать повторно
          for (const description of (data?.descriptions ?? []) as string[]) {
            requested.delete(description)
          }
          break
        case 'image_embedding_ready': {
          const pending = pendingImages.get(requestId)
          if (pending) {
            pendingImages.delete(requestId)
            pending.resolve(data)
          }
          break
        }
        case 'error': {
          const pending = pendingImages.get(requestId)
          if (pending) {
            pendingImages.delete(requestId)
            pending.reject(new Error('Не удалось выполнить поиск по изображению.'))
          }
          break
        }
      }
    }

    worker.postMessage({ type: 'init' })
    return () => {
      worker.terminate()
      workerRef.current = null
      requested.clear()
      pendingImages.clear()
    }
  }, [])

  const retryInit = useCallback(() => {
    setInitError('')
    setProgress(0)
    setReady(false)
    workerRef.current?.postMessage({ type: 'init' })
  }, [])

  const ensureEmbeddings = useCallback((descriptions: string[]) => {
    const fresh = [...new Set(descriptions)].filter((description) => description && !requestedRef.current.has(description))
    if (fresh.length === 0) return
    fresh.forEach((description) => requestedRef.current.add(description))
    workerRef.current?.postMessage({ type: 'texts', data: fresh })
  }, [])

  const encodeImage = useCallback((file: File): Promise<number[]> => {
    const worker = workerRef.current
    if (!worker) return Promise.reject(new Error('Нейросеть не инициализирована.'))
    return new Promise((resolve, reject) => {
      const requestId = ++nextRequestIdRef.current
      pendingImagesRef.current.set(requestId, { resolve, reject })
      worker.postMessage({ type: 'image', data: file, requestId })
    })
  }, [])

  return useMemo(
    () => ({ embeddings, ready, progress, initError, retryInit, ensureEmbeddings, encodeImage }),
    [embeddings, ready, progress, initError, retryInit, ensureEmbeddings, encodeImage],
  )
}

export type SiglipModel = ReturnType<typeof useSiglipModel>

export const useCommandSearch = (commands: RiscVCommand[], siglip: SiglipModel) => {
  const [imageEmbedding, setImageEmbedding] = useState<number[] | null>(null)
  const [searchError, setSearchError] = useState('')
  const [searchPending, setSearchPending] = useState(false)

  const imageRequest = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 1. Запрашиваем эмбеддинги только после готовности модели; ключом служит сам текст description_en,
  // чтобы изменения в БД учитывались и для уже просмотренных команд
  useEffect(() => {
    if (!siglip.ready) return
    const descriptions = commands.flatMap(({ description_en }) => (description_en ? [description_en] : []))
    siglip.ensureEmbeddings(descriptions)
  }, [commands, siglip])

  // 2. Ранжирование: сходство изображения с описаниями, порог, сортировка и TopK
  const items = useMemo<ProcessedCommand[]>(() => {
    if (!imageEmbedding) return commands.map((command) => ({ ...command, score: 0 }))

    return commands
      .flatMap((command) => {
        const embedding = siglip.embeddings.get(command.description_en ?? '')
        return embedding ? [{ ...command, score: cosineSimilarity(imageEmbedding, embedding) }] : []
      })
      .filter((command) => command.score > SIMILARITY_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_K)
  }, [commands, siglip.embeddings, imageEmbedding])

  const searchByImage = useCallback(
    (file: File) => {
      const requestId = ++imageRequest.current
      setSearchError('')
      setSearchPending(true)
      siglip
        .encodeImage(file)
        .then((vector) => {
          if (!mountedRef.current || requestId !== imageRequest.current) return
          setImageEmbedding(vector)
          setSearchPending(false)
        })
        .catch(() => {
          if (!mountedRef.current || requestId !== imageRequest.current) return
          setSearchPending(false)
          setSearchError('Не удалось выполнить поиск по изображению.')
        })
    },
    [siglip],
  )

  const resetSearch = useCallback(() => {
    imageRequest.current += 1
    setImageEmbedding(null)
    setSearchPending(false)
    setSearchError('')
  }, [])

  const canSearch =
    siglip.ready &&
    commands.length > 0 &&
    commands.every(({ description_en }) => !description_en || siglip.embeddings.has(description_en))

  return {
    items,
    ready: siglip.ready,
    canSearch,
    progress: siglip.progress,
    initError: siglip.initError,
    error: searchError,
    searchPending,
    hasSearchResults: imageEmbedding !== null,
    searchByImage,
    resetSearch,
    retryInit: siglip.retryInit,
  }
}
