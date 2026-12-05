// Подбор порога и TopK: считает сходство изображений с описаниями текущей страницы.
// Запуск: npm run tune-search -- [пути к дополнительным изображениям].
// Требуется запущенный backend (описания берутся из API).
import { readFile } from 'node:fs/promises'
import { basename, dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AutoProcessor, AutoTokenizer, RawImage, SiglipTextModel, SiglipVisionModel } from '@huggingface/transformers'

const MODEL_ID = 'Xenova/siglip-base-patch16-224'
const imagesDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../backend/assets/images')
const apiUrl = process.env.API_URL ?? 'http://localhost:8080'
const pageNumber = process.env.SEARCH_PAGE ?? '1'

const cosine = (a, b) => {
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

const query = new URLSearchParams({ page: pageNumber, limit: '12' })
const response = await fetch(`${apiUrl}/api/riscv_commands?${query}`)
if (!response.ok) throw new Error(`Не удалось загрузить плитку: HTTP ${response.status}`)
const page = await response.json()
// DESCRIPTIONS_FILE: JSON { "ADD": "описание" } подменяет описания из БД при подборе формулировок
const overrides = process.env.DESCRIPTIONS_FILE ? JSON.parse(await readFile(process.env.DESCRIPTIONS_FILE, 'utf8')) : {}
const commands = page.data
  .map((command) => ({ ...command, description_en: overrides[command.mnemonic] ?? command.description_en }))
  .filter((command) => command.description_en)
if (commands.length === 0) throw new Error('На странице нет команд с английским описанием.')

const tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID)
const processor = await AutoProcessor.from_pretrained(MODEL_ID)
const textModel = await SiglipTextModel.from_pretrained(MODEL_ID, { dtype: 'q8' })
const visionModel = await SiglipVisionModel.from_pretrained(MODEL_ID, { dtype: 'q8' })

const textInputs = await tokenizer(commands.map((command) => command.description_en), { padding: 'max_length', truncation: true })
const { pooler_output: textOutput } = await textModel(textInputs)
const size = textOutput.dims[1]
const textVectors = commands.map((_, i) => Array.from(textOutput.data.slice(i * size, (i + 1) * size)))

console.log('Запрос (изображение) -> сходство с каждой командой, по убыванию')
const examples = [...new Set(commands.map(({ mnemonic }) => mnemonic))]
  .map((mnemonic) => resolve(imagesDir, `${mnemonic}.png`))
const paths = [...examples, ...process.argv.slice(2).map((path) => resolve(path))]
for (const path of paths) {
  const bytes = await readFile(path).catch((error) => {
    if (error.code === 'ENOENT' && examples.includes(path)) return null
    throw error
  })
  if (bytes === null) continue
  const image = await RawImage.fromBlob(new Blob([bytes]))
  const { pooler_output } = await visionModel(await processor(image))
  const scores = commands
    .map((command, i) => ({ mnemonic: command.mnemonic, score: cosine(Array.from(pooler_output.data), textVectors[i]) }))
    .sort((a, b) => b.score - a.score)
  const label = basename(path, extname(path))
  console.log(`${label.padEnd(5)} -> ${scores.map((s) => `${s.mnemonic} ${s.score.toFixed(3)}`).join(' | ')}`)
}
