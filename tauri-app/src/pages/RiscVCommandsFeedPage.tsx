import { MouseEvent, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { FeedBatch, getRiscVCommandFeed, getRiscVCommandFeedBatch, RiscVCommandFeed } from '../api'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { RiscVCommandFeedView } from '../components/RiscVCommandFeedView'
import { StatusMessage } from '../components/StatusMessage'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { ROUTES, feedURL } from '../Routes'

interface Props {
  batch: FeedBatch | null | undefined
  onBatchChange: (batch: FeedBatch | null) => void
}

type CommandRequest =
  | { id: number | null; command: RiscVCommandFeed }
  | { id: number | null; error: string }

export function RiscVCommandsFeedPage({ batch, onBatchChange }: Props) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const idParameter = searchParams.get('id')
  const id = idParameter === null ? null : Number(idParameter)
  const invalidId = idParameter !== null && (!/^[1-9]\d*$/.test(idParameter) || !Number.isSafeInteger(id))
  const [request, setRequest] = useState<CommandRequest | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (invalidId || batch !== undefined) return
    let actual = true
    getRiscVCommandFeedBatch()
      .then((result) => actual && onBatchChange(result))
      .catch(() => actual && onBatchChange(null))
    return () => { actual = false }
  }, [batch, invalidId, onBatchChange])

  const listed = batch?.items ?? []
  const index = id === null ? 0 : listed.findIndex((item) => item.id === id)
  const batchItem = listed[index]
  const needsCommand = !invalidId && batch !== undefined && !batchItem

  // Прямая ссылка открывает команду даже вне текущей порции или при недоступном Redis.
  useEffect(() => {
    if (!needsCommand) return
    let actual = true
    getRiscVCommandFeed(id)
      .then((command) => actual && setRequest({ id, command }))
      .catch((error: Error) => actual && setRequest({ id, error: error.message }))
    return () => { actual = false }
  }, [id, needsCommand])

  const currentRequest = request?.id === id ? request : null
  const command = batchItem ?? (currentRequest && 'command' in currentRequest ? currentRequest.command : null)
  const nextId = batchItem
    ? listed[(index + 1) % listed.length].id
    : (currentRequest && 'command' in currentRequest ? currentRequest.command.next_id : 0)
  const isLastInBatch = !!batchItem && index === listed.length - 1
  useDocumentTitle(command ? `${command.mnemonic} · RISC-V` : 'Лента · RISC-V')

  const handleNext = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isLastInBatch || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (refreshing) return
    setRefreshing(true)
    setRefreshError('')
    try {
      const nextBatch = await getRiscVCommandFeedBatch(true, batch?.session_id)
      const first = nextBatch.items[0]
      if (!first) throw new Error('В новой порции ленты нет команд.')
      onBatchChange(nextBatch)
      if (mounted.current) navigate(feedURL(first.id))
    } catch (error) {
      setRefreshError((error as Error).message)
    } finally {
      setRefreshing(false)
    }
  }

  const error = invalidId
    ? 'Идентификатор команды должен быть положительным целым числом.'
    : currentRequest && 'error' in currentRequest ? currentRequest.error : null
  if (error && (invalidId || !command)) {
    return (
      <StatusMessage
        heading={invalidId ? 'Некорректный идентификатор' : 'Не удалось открыть ленту'}
        message={error}
        actionURL={idParameter === null ? ROUTES.GRID : ROUTES.FEED}
        actionLabel={idParameter === null ? 'Открыть плитку' : 'Открыть ленту'}
      />
    )
  }

  return (
    <main className="page-view feed-page">
      {refreshError && <p className="feed-error" role="alert">{refreshError}</p>}
      {command && (
        <RiscVCommandFeedView
          key={command.id}
          riscvCommand={command}
          nextId={nextId}
          position={batchItem?.position}
          onNext={handleNext}
        />
      )}
      {(!command || refreshing) && <LoadingIndicator overlay />}
    </main>
  )
}
