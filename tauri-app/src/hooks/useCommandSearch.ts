import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { RiscVCommand } from '../api'
import { cosineSimilarity } from '../modules/math'
import { SIMILARITY_THRESHOLD, TOP_K } from '../search_config'

// Команда списка с оценкой сходства с загруженным изображением
interface ProcessedCommand extends RiscVCommand {
  score: number
}

export const useCommandSearch = (commands: RiscVCommand[]) => {
  const [embeddings, setEmbeddings] = useState<Map<string, number[]>>(new Map())
  const [imageEmbedding, setImageEmbedding] = useState<number[] | null>(null)
  const [ready, setReady] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [searchPending, setSearchPending] = useState(false)

  const workerRef = useRef<Worker | null>(null)
  const requestedRef = useRef(new Set<string>())
  const imageRequest = useRef(0)

  // 1. Воркер с моделью создаётся один раз и сразу начинает загрузку нейросети
  useEffect(() => {
    const worker = new Worker(new URL('../workers/search.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    requestedRef.current.clear()

    worker.onmessage = (e) => {
      const { type, data, requestId } = e.data
      switch (type) {
        case 'progress':
          if (data.status === 'progress') setProgress(data.progress)
          break
        case 'ready':
          setReady(true)
          break
        case 'text_embeddings_ready':
          setEmbeddings((previous) => new Map([...previous, ...data]))
          break
        case 'image_embedding_ready':
          if (requestId === imageRequest.current) {
            setImageEmbedding(data)
            setSearchPending(false)
          }
          break
        case 'error':
          if (requestId !== undefined && requestId !== imageRequest.current) break
          setSearchPending(false)
          setError('Не удалось выполнить поиск по изображению.')
          break
      }
    }

    worker.postMessage({ type: 'init' })
    return () => worker.terminate()
  }, [])

  // 2. Ключом служит описание, чтобы изменения в БД учитывались и для уже просмотренных команд.
  useEffect(() => {
    const descriptions = new Set(commands.flatMap(({ description_en }) => description_en ? [description_en] : []))
    const fresh = [...descriptions].filter((description) => !requestedRef.current.has(description))
    if (fresh.length === 0) return
    fresh.forEach((description) => requestedRef.current.add(description))
    workerRef.current?.postMessage({ type: 'texts', data: fresh })
  }, [commands])

  // 3. Ранжирование: сходство изображения с описаниями, порог, сортировка и TopK
  const items = useMemo<ProcessedCommand[]>(() => {
    if (!imageEmbedding) return commands.map((command) => ({ ...command, score: 0 }))

    return commands
      .flatMap((command) => {
        const embedding = embeddings.get(command.description_en ?? '')
        return embedding ? [{ ...command, score: cosineSimilarity(imageEmbedding, embedding) }] : []
      })
      .filter((command) => command.score > SIMILARITY_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, TOP_K)
  }, [commands, embeddings, imageEmbedding])

  const searchByImage = (file: File) => {
    setError('')
    setSearchPending(true)
    workerRef.current?.postMessage({ type: 'image', data: file, requestId: ++imageRequest.current })
  }

  const resetSearch = useCallback(() => {
    imageRequest.current += 1
    setImageEmbedding(null)
    setSearchPending(false)
  }, [])

  const canSearch = ready && commands.length > 0 &&
    commands.every(({ description_en }) => !description_en || embeddings.has(description_en))

  return { items, ready, canSearch, progress, error, searchPending, hasSearchResults: imageEmbedding !== null, searchByImage, resetSearch }
}
