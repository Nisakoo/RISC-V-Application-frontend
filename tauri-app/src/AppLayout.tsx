import { FC } from 'react'
import { Outlet } from 'react-router-dom'
import { BottomNavigation } from './components/BottomNavigation'

interface Props {
  gridURL: string
}

// Общая оболочка: экран приложения и нижняя навигация, которая
// не пересоздаётся при переходах между страницами
export const AppLayout: FC<Props> = ({ gridURL }) => (
  <div className="phone">
    <Outlet />
    <BottomNavigation gridURL={gridURL} />
  </div>
)
