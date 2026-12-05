import { getFeedSession, setFeedSession } from './modules/feedSession'
import { dest_api } from './target_config'

// Команда RISC-V из ответа API (поля совпадают с JSON бэкенда)
export interface RiscVCommand {
  id: number
  mnemonic: string
  description: string
  description_en?: string
  operand_count: number
  length_bits: number
  image_url: string
  video_url: string
  like_count: number
}

// Количество карточек на странице пагинации (limit метода GET /api/riscv_commands)
export const PAGE_LIMIT = 12

// Страница списка команд: GET /api/riscv_commands
export interface RiscVCommandPage {
  total: number
  data: RiscVCommand[]
}

export interface RiscVCommandFeed extends RiscVCommand {
  next_id: number
}

export interface FeedBatchItem extends RiscVCommand {
  position: number
}

export interface FeedBatch {
  session_id: string
  items: FeedBatchItem[]
}

// Плагин cors-fetch не передаёт ошибку Rust в fetch: запрос просто не завершается, а ошибка попадает в
// unhandledrejection. Последняя такая причина добавляется к сообщению для диагностики сети.
let lastRejection = ''
window.addEventListener('unhandledrejection', (event) => {
  lastRejection = String(event.reason)
})

// Запрос к бэкенду с ограничением времени: при недоступном адресе пользователь видит ошибку, а не бесконечную загрузку
const request = async (url: string): Promise<Response> => {
  lastRejection = ''
  try {
    return await fetch(url, { signal: AbortSignal.timeout(10000) })
  } catch {
    const reason = lastRejection ? ` Причина: ${lastRejection}` : ''
    throw new Error(`Нет связи с API через ${dest_api || 'прокси Vite'}. Проверьте, что запущены прокси и бэкенд.${reason}`)
  }
}

// Фильтрация и пагинация выполняются на бэкенде: загружается одна страница списка
export const getCommands = async (minOperands: number, maxOperands: number, page: number): Promise<RiscVCommandPage> => {
  const query = new URLSearchParams({
    min_operands: String(minOperands),
    max_operands: String(maxOperands),
    page: String(page),
    limit: String(PAGE_LIMIT),
  })
  const response = await request(`${dest_api}/api/riscv_commands?${query}`)
  if (!response.ok) throw new Error('Не удалось загрузить список команд.')
  return response.json()
}

// Лента без id возвращает первую команду, с id — указанную и идентификатор следующей.
export const getRiscVCommandFeed = async (id: number | null): Promise<RiscVCommandFeed> => {
  const query = id === null ? '' : `?id=${id}`
  const response = await request(`${dest_api}/api/riscv_commands/feed${query}`)
  if (response.status === 404) throw new Error('Команда не найдена.')
  if (!response.ok) throw new Error('Не удалось загрузить команду.')
  return response.json()
}

export const getRiscVCommandFeedBatch = async (refresh = false, sessionId = getFeedSession()): Promise<FeedBatch> => {
  const query = new URLSearchParams()
  if (sessionId) query.set('session_id', sessionId)
  if (refresh) query.set('refresh', 'true')

  const response = await request(`${dest_api}/api/riscv_commands/feed/batch?${query}`)
  if (!response.ok) throw new Error('Не удалось загрузить порцию ленты.')
  const batch: FeedBatch = await response.json()
  setFeedSession(batch.session_id)
  return batch
}
