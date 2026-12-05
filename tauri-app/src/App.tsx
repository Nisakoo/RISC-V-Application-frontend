import { useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'

import { AppLayout } from './AppLayout'
import { ROUTES, feedURL } from './Routes'
import type { FeedBatch } from './api'
import { RiscVCommandsFeedPage } from './pages/RiscVCommandsFeedPage'
import { RiscVCommandsGridPage } from './pages/RiscVCommandsGridPage'

const RedirectToCommand = () => {
  const { id = '' } = useParams()
  return <Navigate to={feedURL(id)} replace />
}

// Порция ленты сохраняется при переходе на плитку, маршруты работают и в собранном приложении.
export default function App() {
  const [batch, setBatch] = useState<FeedBatch | null>()

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path={ROUTES.FEED} element={<RiscVCommandsFeedPage batch={batch} onBatchChange={setBatch} />} />
          <Route path={ROUTES.GRID} element={<RiscVCommandsGridPage />} />
          <Route path="/commands/:id" element={<RedirectToCommand />} />
          <Route path="*" element={<Navigate to={ROUTES.FEED} replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
