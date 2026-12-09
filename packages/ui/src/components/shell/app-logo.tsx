import { useId } from 'react'

import { logoColors } from '@ui/components/shell/constants.ts'

/**
 * The app icon drawn inline, next to the app name: a phone with a spark on the indigo tile. The gradient ids are
 * unique per use, so two marks on one page don't share them.
 */
export const AppLogo = () => {
  const id = useId()
  const tile = `${id}-tile`
  const spark = `${id}-spark`

  return (
    <svg
      aria-hidden="true"
      className="size-6 shrink-0"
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
        d="M278 620 L420 360 L545 570 L686 300"
        fill="none"
        stroke={logoColors.phone}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="58"
      />
      <circle cx="686" cy="300" fill={logoColors.phone} r="50" />
      <rect
        fill={logoColors.phone}
        height="42"
        rx="21"
        width="132"
        x="278"
        y="700"
      />
    </svg>
  )
}
