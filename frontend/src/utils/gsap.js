import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, useGSAP)
  gsap.config({
    force3D: true,
    nullTargetWarn: false,
  })
  gsap.defaults({
    ease: 'power3.out',
    duration: 0.62,
    force3D: true,
  })
  ScrollTrigger.config({
    ignoreMobileResize: true,
  })
}

export const MOTION_QUERIES = {
  motion: '(prefers-reduced-motion: no-preference)',
  desktopMotion: '(min-width: 1041px) and (prefers-reduced-motion: no-preference)',
  finePointerMotion: '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
}

/**
 * Run GSAP setup inside a matchMedia guard so prefers-reduced-motion users
 * always keep static, immediately visible layouts.
 */
export function runWithMotion(setup) {
  const mm = gsap.matchMedia()
  mm.add(MOTION_QUERIES, (context) => setup(context.conditions))
  return () => mm.revert()
}

export { gsap, ScrollTrigger, useGSAP }
