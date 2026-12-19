import { gsap, runWithMotion } from './gsap.js'

export const TEXT_MOTION = {
  hero: { duration: 0.85, y: 32, stagger: 0.06, ease: 'power3.out' },
  heading: { duration: 0.75, y: 28, stagger: 0.05, ease: 'power3.out', start: 'top 86%' },
  body: { duration: 0.65, y: 18, delay: 0.08, ease: 'power3.out', start: 'top 88%' },
  label: { duration: 0.5, y: 12, stagger: 0.04, ease: 'power2.out', start: 'top 90%' },
}

export function revealTextGroup(trigger, targets, level = 'heading') {
  return runWithMotion(({ motion }) => {
    if (!motion) return undefined
    const cfg = TEXT_MOTION[level] || TEXT_MOTION.heading
    return gsap.from(targets, {
      y: cfg.y,
      autoAlpha: 0,
      duration: cfg.duration,
      delay: cfg.delay || 0,
      stagger: cfg.stagger || 0,
      ease: cfg.ease,
      clearProps: 'transform,opacity,visibility',
      scrollTrigger: trigger
        ? { trigger, start: cfg.start || 'top 86%', once: true }
        : undefined,
    })
  })
}
