// Small line icons for the toolbar: what a button acts on (a file on disk, or the radio) and in
// which direction. Drawn with currentColor, so they follow the button's text colour.

import type { ReactNode } from 'react'

const Icon = ({ children }: { children: ReactNode }) => (
  <svg className="icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </g>
  </svg>
)

/** Open a file from disk: an open folder. */
export const OpenFileIcon = () => (
  <Icon>
    <path d="M2.5 15.5V4.5h5l1.5 2h7.5v2.5" />
    <path d="M2.5 15.5l2.5-6.5h13l-2.5 6.5z" />
  </Icon>
)

/** Save a file to disk: a floppy disk. */
export const SaveFileIcon = () => (
  <Icon>
    <path d="M3.5 3.5h10l3 3v10h-13z" />
    <path d="M6.5 3.5v4h6v-4" />
    <path d="M6 16.5v-5h8v5" />
  </Icon>
)

/** A handheld radio, with an arrow out of it (read) or into it (write). */
const Radio = ({ write }: { write: boolean }) => (
  <Icon>
    <path d="M5 1.5v4" />
    <rect x="3" y="5.5" width="7" height="13" rx="1.5" />
    <path d="M5 9h3M5 11.5h3" />
    {write ? <path d="M18.5 10h-6M15 6.5l-3 3.5 3 3.5" /> : <path d="M12.5 10h6M15.5 6.5l3 3.5-3 3.5" />}
  </Icon>
)

export const ReadRadioIcon = () => <Radio write={false} />
export const WriteRadioIcon = () => <Radio write />
