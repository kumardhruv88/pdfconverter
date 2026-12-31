import {
  Archive, Camera, ClipboardList, Columns2, Combine, Crop, Eraser, FileCode, FileText, Globe, Hash, Image, Languages, LayoutGrid, Lock, LockOpen,
  MessagesSquare, Pencil, Presentation, RotateCw, ScanSearch, ScanText, Scissors, Shrink, Signature, Stamp, Table2, TextQuote, Wrench, type LucideIcon,
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  merge: Combine, split: Scissors, organize: LayoutGrid, rotate: RotateCw, crop: Crop,
  compress: Shrink, repair: Wrench, ocr: ScanText,
  'word-to-pdf': FileText, 'powerpoint-to-pdf': Presentation, 'excel-to-pdf': Table2, 'jpg-to-pdf': Image, 'html-to-pdf': Globe, 'scan-to-pdf': Camera,
  'pdf-to-word': FileText, 'pdf-to-powerpoint': Presentation, 'pdf-to-excel': Table2, 'pdf-to-jpg': Image, 'pdf-to-pdfa': Archive, 'pdf-to-markdown': FileCode,
  edit: Pencil, 'page-numbers': Hash, watermark: Stamp, forms: ClipboardList,
  protect: Lock, unlock: LockOpen, sign: Signature, redact: Eraser, compare: Columns2,
  summarize: TextQuote, translate: Languages, chat: MessagesSquare, 'pii-scan': ScanSearch,
}

export function ToolIcon({ id, size = 20, className }: { id: string; size?: number; className?: string }) {
  const Icon = ICONS[id] ?? FileText
  return <Icon aria-hidden size={size} strokeWidth={1.75} className={className} />
}
