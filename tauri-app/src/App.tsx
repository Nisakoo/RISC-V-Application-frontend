import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'

import { AppLayout } from './AppLayout'
import { ROUTES, feedURL } from './Routes'
import type { FeedBatch } from './api'
import { useSiglipModel } from './hooks/useCommandSearch'
import { RiscVCommandsFeedPage } from './pages/RiscVCommandsFeedPage'
import { RiscVCommandsGridPage } from './pages/RiscVCommandsGridPage'

const RedirectToCommand = () => {
  const { id = '' } = useParams()
  return <Navigate to={feedURL(id)} replace />
}

// Порция ленты, модель SigLIP и параметры плитки сохраняются при переходах между страницами
export default function App() {
  const [batch, setBatch] = useState<FeedBatch | null>()
  const [gridSearch, setGridSearch] = useState('')
  const siglip = useSiglipModel()

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout gridURL={`${ROUTES.GRID}${gridSearch}`} />}>
          <Route path={ROUTES.FEED} element={<RiscVCommandsFeedPage batch={batch} onBatchChange={setBatch} />} />
          <Route path={ROUTES.GRID} element={<RiscVCommandsGridPage siglip={siglip} onSearchChange={setGridSearch} />} />
          <Route path="/commands/:id" element={<RedirectToCommand />} />
          <Route path="*" element={<Navigate to={ROUTES.FEED} replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
