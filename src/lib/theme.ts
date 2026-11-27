export type Theme = 'dark' | 'light'

// Set on <html> for the length of a theme swap (see ThemeToggle). Two jobs:
// - index.css switches CSS transitions off under it, so hover fades on
//   buttons and the vault header's background transition don't animate the
//   colour change on top of the reveal (they'd fight the snapshot);
// - the Quiet wall and the Continue stage check it each frame and hold
//   still, so nothing under the snapshot has to be repainted.
export const SWAP_ATTR = 'data-theme-swapping'
export const themeSwapping = () => document.documentElement.hasAttribute(SWAP_ATTR)
