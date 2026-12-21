import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { OrbitRings } from '../components/OrbitRings.jsx'
import { useSeo } from '../seo/useSeo.js'

export function HostingPage() {
  useSeo({
    title: 'Hosting on The Orbit · Coming Soon',
    description: 'The Orbit organizer and hosting experience is currently under development.',
  })

  return (
    <section className="orb-band orb-hosting-page" aria-labelledby="hosting-title">
      <div className="orb-hosting-rings" aria-hidden="true">
        <OrbitRings />
      </div>
      <div className="o-wrap orb-coming-soon-inner orb-hosting-inner">
        <Link to="/" className="orb-hosting-back-link">
          <ArrowLeft size={15} />
          <span>Back to Home</span>
        </Link>
        <p className="orb-eyebrow is-accent">FOR ORGANIZERS</p>
        <h1 id="hosting-title" className="orb-editorial-h2">
          Coming <em>Soon.</em>
        </h1>
        <p className="orb-editorial-sub">
          The Orbit hosting and organizer experience is currently under development.
          Have an event you&apos;d like to bring to The Orbit? We&apos;d love to hear from you.
        </p>
        <p className="orb-hosting-contact-copy">
          Reach out to{' '}
          <a href="mailto:connect2theorbit@gmail.com" className="orb-hosting-email-link">
            connect2theorbit@gmail.com
          </a>
        </p>
      </div>
    </section>
  )
}
