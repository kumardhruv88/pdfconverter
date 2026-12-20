'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

/**
 * Files the user dropped, shared across pages so "drop on the Desk -> pick a tool" and
 * "continue with another tool" don't require re-uploading. Memory only, never persisted.
 */
type FilesState = { files: File[]; setFiles: (f: File[]) => void; addFiles: (f: File[]) => void; clear: () => void }

const FilesContext = createContext<FilesState | null>(null)

export function FilesProvider({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<File[]>([])
  const value = useMemo<FilesState>(
    () => ({
      files,
      setFiles,
      addFiles: (f) => setFiles((prev) => [...prev, ...f]),
      clear: () => setFiles([]),
    }),
    [files],
  )
  return <FilesContext.Provider value={value}>{children}</FilesContext.Provider>
}

export function useFiles(): FilesState {
  const ctx = useContext(FilesContext)
  if (!ctx) throw new Error('useFiles must be used inside <FilesProvider>')
  return ctx
}
