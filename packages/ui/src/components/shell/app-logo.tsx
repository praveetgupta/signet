import { useId } from 'react'

import { logoColors } from '@ui/components/shell/constants.ts'

/**
 * The app icon drawn inline, next to the app name: a signature-like S on the blue-to-violet tile. The gradient ids
 * are unique per use, so two marks on one page don't share them.
 */
export const AppLogo = ({ className = '' }: { className?: string }) => {
  const id = useId()
  const tile = `${id}-tile`
  const spark = `${id}-spark`

  return (
    <svg
      aria-hidden="true"
      className={`size-6 shrink-0 ${className}`}
      focusable="false"
      viewBox="100 100 824 824"
    >
      <defs>
        <linearGradient id={tile} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={logoColors.tileFrom} />
          <stop offset="1" stopColor={logoColors.tileTo} />
        </linearGradient>
        <linearGradient id={spark} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor={logoColors.sparkFrom} />
          <stop offset="1" stopColor={logoColors.sparkTo} />
        </linearGradient>
      </defs>
      <rect
        fill={`url(#${tile})`}
        height="824"
        rx="185"
        width="824"
        x="100"
        y="100"
      />
      <path
        d="M690 350 C650 280 575 245 490 245 C390 245 320 305 320 385 C320 455 375 500 500 525 C645 555 710 610 710 695 C710 795 620 855 505 855 C410 855 330 815 285 740"
        fill="none"
        stroke={logoColors.phone}
        strokeLinecap="round"
        strokeWidth="82"
      />
    </svg>
  )
}
