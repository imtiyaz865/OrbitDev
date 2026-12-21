import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSeo } from '../seo/useSeo.js'

export function ComingSoonPage({
  title = 'Coming Soon',
  eyebrow = 'THE ORBIT',
  description = 'This space is currently being crafted. Check back soon or explore upcoming events.',
  backTo = '/',
  backLabel = 'Back to Home',
}) {
  useSeo({ title: `${title} · The Orbit`, robots: 'noindex, nofollow' })

  return (
    <section className="orb-band orb-coming-soon" aria-labelledby="coming-soon-title">
      <div className="o-wrap orb-coming-soon-inner">
        <p className="orb-eyebrow is-accent">{eyebrow}</p>
        <h1 id="coming-soon-title" className="orb-editorial-h2">
          {title}
        </h1>
        <p className="orb-editorial-sub">{description}</p>
        <div className="orb-coming-soon-actions">
          <Link to={backTo} className="orb-btn orb-btn-primary">
            <ArrowLeft size={16} />
            <span>{backLabel}</span>
          </Link>
        </div>
      </div>
    </section>
  )
}
