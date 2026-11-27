// Lighter motion on touch devices. A different question from useIsPhone:
// that one is about width (layout), this one is about input (motion). A
// touch tablet keeps the desktop layout but still gets the lighter motion.
// CSS uses the same query: @media (hover: none), (pointer: coarse).
//
// Read once at load, like the REDUCED_MOTION constants: a device doesn't
// stop being touch-first mid-visit, and the hooks that read it set up
// listeners once.
export const TOUCH_QUERY = '(hover: none), (pointer: coarse)'

export const IS_TOUCH = typeof window !== 'undefined' && window.matchMedia(TOUCH_QUERY).matches
