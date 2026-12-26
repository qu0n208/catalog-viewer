import { createContext, useContext } from 'react'

import type { ViewerInitialData } from './schema'

export const ViewerDataContext = createContext<ViewerInitialData | null>(null)

export function useViewerInitialData(): ViewerInitialData | null {
  return useContext(ViewerDataContext)
}
