/**
 * The look's values, for the few places that cannot read a CSS variable (a
 * canvas, a next/og share card, an email, a preview that shows the OTHER
 * theme). The stylesheet is the truth: app/globals.css. Keep the two in step
 * — scripts/test-look.mjs reads both. No imports.
 */
export const LOOK = {
  black: '#0B0B0C',
  white: '#FFFFFF',
  paper: '#FAFAF8',
  light: { paper: '#FAFAF8', surface: '#FFFFFF', surface2: '#EFEDE8', ink: '#0B0B0C', ink2: '#45433F', ink3: '#65625C', line: '#E3E0D9', edge: '#8A8780', accent: '#C2410C', yes: '#1C7A4C', no: '#8E3020' },
  dark: { paper: '#000000', surface: '#0E0E10', surface2: '#1C1C1F', ink: '#F5F3EE', ink2: '#B8B5AE', ink3: '#99968F', line: '#2A2A2E', edge: '#6E6C67', accent: '#FF7A45', yes: '#4FB587', no: '#E0826D' },
  radius: { small: 4, card: 5, large: 6 },
  motionMs: 150,
  fonts: { display: 'Barlow Condensed', text: 'Inter' },
} as const
