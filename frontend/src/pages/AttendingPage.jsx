import { ArrowLeft, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import { OrbitRings } from '../components/OrbitRings.jsx'
import { communityLinks, validExternalUrl } from '../data/communityLinks.js'
import { useSeo } from '../seo/useSeo.js'

export function AttendingPage() {
  useSeo({
    title: 'Attending · Coming Soon · The Orbit',
    description: "We're building a better experience for attendees to connect with Hyderabad's tech community and discover upcoming events.",
  })

  const whatsapp = communityLinks.find((item) => item.name === 'WhatsApp')
  const linkedin = communityLinks.find((item) => item.name === 'LinkedIn')
  const channelUrl = validExternalUrl(whatsapp?.url)
  const linkedinUrl = validExternalUrl(linkedin?.url)

  return (
    <section className="orb-band orb-hosting-page" aria-labelledby="attending-title">
      <div className="orb-hosting-rings" aria-hidden="true">
        <OrbitRings />
      </div>
      <div className="o-wrap orb-coming-soon-inner orb-hosting-inner">
        <Link to="/" className="orb-hosting-back-link">
          <ArrowLeft size={15} />
          <span>Back to Home</span>
        </Link>
        <p className="orb-eyebrow is-accent">FOR ATTENDEES</p>
        <h1 id="attending-title" className="orb-editorial-h2">
          Coming <em>Soon.</em>
        </h1>
        <p className="orb-editorial-sub">
          We&apos;re building a better experience for attendees to connect with Hyderabad&apos;s tech community and discover upcoming events.
        </p>
        <p className="orb-hosting-contact-copy">
          For updates, join our channel or follow us on LinkedIn.
        </p>
        {(channelUrl || linkedinUrl) && (
          <div className="orb-coming-soon-actions">
            {channelUrl && (
              <a
                href={channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="orb-btn orb-btn-primary"
              >
                <span>Join Our Channel</span>
                <ExternalLink size={15} />
              </a>
            )}
            {linkedinUrl && (
              <a
                href={linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="orb-btn orb-btn-secondary"
              >
                <span>Follow on LinkedIn</span>
                <ExternalLink size={15} />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
