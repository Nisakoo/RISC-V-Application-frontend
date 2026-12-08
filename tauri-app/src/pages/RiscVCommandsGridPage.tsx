import { ChangeEvent, useEffect, useRef, useState } from 'react'
import { Button, ProgressBar } from 'react-bootstrap'
import { useLocation, useSearchParams } from 'react-router-dom'

import { RiscVCommand, PAGE_LIMIT, getCommands } from '../api'
import { RiscVCommandCard } from '../components/RiscVCommandCard'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { OPERAND_COUNT_MAX, OPERAND_COUNT_MIN, OperandRange, OperandRangeFilter } from '../components/OperandRangeFilter'
import { Pagination } from '../components/Pagination'
import { SiglipModel, useCommandSearch } from '../hooks/useCommandSearch'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

interface Props {
  siglip: SiglipModel
  onSearchChange: (search: string) => void
}

const operandCountParameter = (value: string | null, fallback: number): number => {
  if (value === null || !/^\d+$/.test(value)) return fallback
  const count = Number(value)
  return count >= OPERAND_COUNT_MIN && count <= OPERAND_COUNT_MAX ? count : fallback
}

// Страница «Плитка»: фильтр по операндам и пагинация (на бэкенде),
// поиск похожих карточек по изображению — только среди карточек текущей страницы
export function RiscVCommandsGridPage({ siglip, onSearchChange }: Props) {
  useDocumentTitle('Команды · RISC-V')
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const minimum = operandCountParameter(searchParams.get('min_operands'), OPERAND_COUNT_MIN)
  const maximum = operandCountParameter(searchParams.get('max_operands'), OPERAND_COUNT_MAX)
  const minOperands = Math.min(minimum, maximum)
  const maxOperands = Math.max(minimum, maximum)
  const pageParameter = searchParams.get('page') ?? ''
  const page = /^[1-9]\d{0,6}$/.test(pageParameter) ? Number(pageParameter) : 1
  const [total, setTotal] = useState(0)
  const [commands, setCommands] = useState<RiscVCommand[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloads, setReloads] = useState(0)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // В поиск передаются только команды загруженной страницы
  const {
    items,
    ready,
    canSearch,
    progress,
    initError,
    error: searchError,
    searchPending,
    hasSearchResults,
    searchByImage,
    resetSearch,
    retryInit,
  } = useCommandSearch(commands, siglip)

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT))

  // Сохраняем параметры фильтра и страницы, чтобы возврат из «Ленты» через нижнюю панель не сбрасывал их
  useEffect(() => {
    onSearchChange(location.search)
  }, [location.search, onSearchChange])

  // Страница загружается при смене фильтра, номера страницы или по кнопке «Обновить»
  useEffect(() => {
    let actual = true
    setLoading(true)
    setError('')
    resetSearch()
    getCommands(minOperands, maxOperands, page)
      .then((result) => {
        if (!actual) return
        setCommands(result.data)
        setTotal(result.total)
      })
      .catch((e: Error) => actual && setError(e.message))
      .finally(() => actual && setLoading(false))
    return () => {
      actual = false
    }
  }, [minOperands, maxOperands, page, reloads, resetSearch])

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  // Результат поиска относится к одной странице, поэтому при её смене сбрасывается вместе с файлом
  const clearFile = () => {
    setFile(null)
    setPreview(null)
    resetSearch()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleFilter = (next: OperandRange) => {
    clearFile()
    setSearchParams({ min_operands: String(next.min_operands), max_operands: String(next.max_operands) })
  }

  const handlePageChange = (next: number) => {
    clearFile()
    setSearchParams({
      min_operands: String(minOperands),
      max_operands: String(maxOperands),
      page: String(next),
    })
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    if (!chosen) return
    resetSearch()
    setFile(chosen)
    setPreview(URL.createObjectURL(chosen))
  }

  return (
    <main className="page-view">
      <section className="page-content">
        <header className="page-header">
          <h1>Команды RISC-V</h1>
          <Button variant="outline-dark" size="sm" onClick={() => setReloads((count) => count + 1)}>
            Обновить
          </Button>
        </header>

        <div className="panels">
          <section className="panel" aria-label="Фильтрация">
            <OperandRangeFilter
              key={`${minOperands}-${maxOperands}`}
              range={{ min_operands: minOperands, max_operands: maxOperands }}
              onSubmit={handleFilter}
            />
          </section>

          <section className="panel" aria-label="Поиск по изображению">
            <h2 className="panel__title">Поиск по изображению</h2>
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              className="visually-hidden"
              onChange={handleFileChange}
            />
            <div className="panel__buttons">
              <Button variant="outline-dark" onClick={() => fileInputRef.current?.click()}>
                Выбрать файл
              </Button>
              <Button
                variant="riscv"
                onClick={() => file && searchByImage(file)}
                disabled={!canSearch || !file || loading || !!error || searchPending}
              >
                {!ready ? 'Загрузка нейросети…' : searchPending ? 'Идёт поиск…' : 'Найти похожие'}
              </Button>
            </div>
            {!ready && !initError && <ProgressBar now={progress} label={`${Math.round(progress)}%`} animated />}
            <div className="panel__file">
              {preview && <img src={preview} alt="Изображение для поиска" className="preview-image" />}
              <span>{file ? file.name : 'Файл не выбран'}</span>
              {file && (
                <button type="button" className="link-button" onClick={clearFile}>
                  Сбросить
                </button>
              )}
            </div>
          </section>
        </div>

        {initError && (
          <p className="form-error d-flex justify-content-between align-items-center gap-2" role="alert">
            <span>{initError}</span>
            <button type="button" className="link-button" onClick={retryInit}>
              Повторить загрузку
            </button>
          </p>
        )}
        {searchError && <p className="form-error" role="alert">{searchError}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="results-header">
          <h2>{hasSearchResults ? 'Результаты поиска' : 'Каталог команд'}</h2>
          {hasSearchResults ? (
            <button type="button" className="link-button" onClick={clearFile}>
              Весь каталог
            </button>
          ) : (
            !loading && !error && total > 0 && <span className="results-header__meta">Найдено: {total} · страница {page} из {totalPages}</span>
          )}
        </div>

        {loading && <LoadingIndicator />}

        {!loading && !error && (
          <div className="instruction-grid">
            {items.map((command) => (
              <RiscVCommandCard key={command.id} riscvCommand={command} />
            ))}
            {items.length === 0 && (
              <p className="instruction-empty">
                {hasSearchResults ? 'Похожих команд на этой странице не найдено.' : 'Для выбранного диапазона команд нет.'}
              </p>
            )}
          </div>
        )}

        {!hasSearchResults && !loading && !error && (
          <div className="d-flex justify-content-center">
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={handlePageChange} />
          </div>
        )}
      </section>
    </main>
  )
}
