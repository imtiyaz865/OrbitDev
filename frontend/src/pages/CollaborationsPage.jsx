import { useRef, useState } from 'react'
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Globe,
  GraduationCap,
  Handshake,
  Layers,
  LoaderCircle,
  Megaphone,
  Network,
  Sparkles,
  Users,
} from 'lucide-react'
import { BackNavButton } from '../components/BackNavButton.jsx'
import { useSeo } from '../seo/useSeo.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'
import { runSingleSubmission } from '../utils/singleSubmission.js'

const WEB3FORMS_URL = 'https://api.web3forms.com/submit'
const COOLDOWN_MS = 30_000

const PARTNER_TYPES = [
  {
    num: '01',
    title: 'Companies & Startups',
    description: "Connect with Hyderabad's developer ecosystem, showcase your technology, and engage with the next generation of builders.",
    Icon: Building2,
  },
  {
    num: '02',
    title: 'Tech Communities',
    description: 'Bring communities together, cross-promote events, share resources and create meaningful connections.',
    Icon: Users,
  },
  {
    num: '03',
    title: 'Event Organisers',
    description: 'Partner with us to reach relevant audiences and make your meetups, workshops and hackathons more discoverable.',
    Icon: Calendar,
  },
  {
    num: '04',
    title: 'Educational Institutions',
    description: 'Help students connect with industry professionals, discover opportunities and participate in the technology ecosystem.',
    Icon: GraduationCap,
  },
]

const COLLABORATION_AREAS = [
  {
    title: 'Event Partnerships',
    description: 'Co-host meetups, workshops, hackathons and conferences.',
    Icon: Calendar,
  },
  {
    title: 'Community Partnerships',
    description: 'Connect communities and create opportunities for cross-community engagement.',
    Icon: Network,
  },
  {
    title: 'Brand Partnerships',
    description: "Increase brand visibility and connect with Hyderabad's technology audience.",
    Icon: Megaphone,
  },
  {
    title: 'Knowledge Partnerships',
    description: 'Bring industry experts, speakers and mentors into the community.',
    Icon: Sparkles,
  },
  {
    title: 'Ecosystem Partnerships',
    description: "Build long-term relationships that strengthen Hyderabad's technology ecosystem.",
    Icon: Layers,
  },
]

const BENEFITS = [
  'Reach an active technology community.',
  'Connect with developers, founders and students.',
  'Increase event visibility and discoverability.',
  'Build meaningful ecosystem relationships.',
  'Create opportunities for long-term engagement.',
]

const INITIAL_FORM = {
  full_name: '',
  work_email: '',
  organisation_name: '',
  organisation_website: '',
  organisation_type: 'Company / Startup',
  collaboration_interest: 'Event Partnership',
  collaboration_idea: '',
  additional_info: '',
  botcheck: false,
}

export function CollaborationsPage() {
  useSeo({
    title: 'Collaborate & Partner · The Orbit',
    description: "Partner with The Orbit to bring Hyderabad's technology ecosystem closer together.",
  })

  const pageRef = useRef(null)
  const formRef = useRef(null)
  const submissionLock = useRef(false)
  const lastSubmittedAt = useRef(0)

  const [form, setForm] = useState(INITIAL_FORM)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.orb-collab-hero-inner > *', {
        y: 18,
        opacity: 0,
        duration: 0.55,
        stagger: 0.07,
        clearProps: 'transform,opacity',
      })
    })
  }, { scope: pageRef })

  function scrollToSection(id) {
    const target = document.getElementById(id)
    if (!target) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (error) setError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.full_name.trim() || form.full_name.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.work_email.trim())) {
      setError('Please enter a valid work email address.')
      return
    }
    if (!form.organisation_name.trim() || form.organisation_name.trim().length < 2) {
      setError('Please enter your organisation or community name.')
      return
    }
    if (!form.collaboration_idea.trim() || form.collaboration_idea.trim().length < 10) {
      setError('Please tell us a little more about your collaboration idea (at least 10 characters).')
      return
    }

    if (form.botcheck) {
      setSubmitted(true)
      return
    }
    if (Date.now() - lastSubmittedAt.current < COOLDOWN_MS) {
      setError('Please wait a few seconds before sending another request.')
      return
    }
    const accessKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY?.trim()
    if (!accessKey) {
      console.error('Missing environment variable: VITE_WEB3FORMS_ACCESS_KEY')
      setError('Form is not configured')
      return
    }

    await runSingleSubmission(submissionLock, async () => {
      setSubmitting(true)
      setError('')
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 10_000)
      try {
        const response = await fetch(WEB3FORMS_URL, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            access_key: accessKey,
            subject: `New Collaboration Enquiry: ${form.organisation_name.trim()}`,
            from_name: 'The Orbit Website',
            replyto: form.work_email.trim(),
            name: form.full_name.trim(),
            email: form.work_email.trim(),
            organisation: form.organisation_name.trim(),
            website: form.organisation_website.trim() || 'Not provided',
            organisation_type: form.organisation_type,
            collaboration_interest: form.collaboration_interest,
            idea: form.collaboration_idea.trim(),
            additional_info: form.additional_info.trim() || 'None',
            botcheck: '',
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok || data.success !== true) {
          console.error('Web3Forms submission failed:', data.message || response.status)
          throw new Error('Could not send your collaboration request. Please try again.')
        }
        lastSubmittedAt.current = Date.now()
        setSubmitted(true)
      } catch (err) {
        setError(err.name === 'AbortError' ? 'Request timed out. Please try again.' : (err.message || 'Could not send your collaboration request. Please try again.'))
      } finally {
        window.clearTimeout(timer)
        setSubmitting(false)
      }
    })
  }

  return (
    <div ref={pageRef} className="orb-collab-page">
      {/* 1. Hero */}
      <section className="orb-band orb-collab-hero" aria-labelledby="collab-hero-title">
        <div className="o-wrap orb-collab-hero-inner">
          <BackNavButton fallback="/" />
          <p className="orb-eyebrow is-accent">PARTNERSHIPS &amp; COLLABORATIONS</p>
          <h1 id="collab-hero-title" className="orb-editorial-h2 orb-collab-h1">
            Let&apos;s Build Something <br />
            <em>Together.</em>
          </h1>
          <p className="orb-editorial-sub">
            Great communities grow through collaboration. Partner with The Orbit to bring Hyderabad&apos;s technology ecosystem closer together.
          </p>
          <div className="orb-coming-soon-actions">
            <button
              type="button"
              className="orb-btn orb-btn-secondary"
              onClick={() => scrollToSection('collab-opportunities')}
            >
              <span>Explore Collaboration</span>
            </button>
            <button
              type="button"
              className="orb-btn orb-btn-primary"
              onClick={() => scrollToSection('collab-enquiry-form')}
            >
              <span>Become a Partner</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Who Can Collaborate With Us? */}
      <section className="orb-band" aria-labelledby="collab-who-title">
        <div className="o-wrap">
          <header className="orb-editorial-head">
            <p className="orb-eyebrow is-accent">WHO CAN COLLABORATE WITH US</p>
            <h2 id="collab-who-title" className="orb-editorial-h2">
              Built for Builders &amp; <em>Organisations.</em>
            </h2>
          </header>
          <div className="orb-collab-grid-4">
            {PARTNER_TYPES.map(({ num, title, description, Icon }) => (
              <article key={num} className="orb-collab-card">
                <div className="orb-collab-card-top">
                  <span className="orb-collab-num">{num}</span>
                  <span className="orb-collab-icon" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. What Can We Collaborate On? */}
      <section id="collab-opportunities" className="orb-band orb-collab-alt" aria-labelledby="collab-what-title">
        <div className="o-wrap">
          <header className="orb-editorial-head">
            <p className="orb-eyebrow is-accent">OPPORTUNITIES</p>
            <h2 id="collab-what-title" className="orb-editorial-h2">
              What Can We <em>Collaborate On?</em>
            </h2>
          </header>
          <div className="orb-collab-grid-5">
            {COLLABORATION_AREAS.map(({ title, description, Icon }) => (
              <article key={title} className="orb-collab-opp-card">
                <span className="orb-collab-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Why Partner With The Orbit? */}
      <section className="orb-band" aria-labelledby="collab-why-title">
        <div className="o-wrap orb-collab-why-wrap">
          <header className="orb-editorial-head">
            <p className="orb-eyebrow is-accent">WHY PARTNER WITH THE ORBIT</p>
            <h2 id="collab-why-title" className="orb-editorial-h2">
              Meaningful Ecosystem <em>Reach.</em>
            </h2>
          </header>
          <ul className="orb-collab-benefits">
            {BENEFITS.map((item) => (
              <li key={item}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 5. Collaboration Enquiry Form */}
      <section id="collab-enquiry-form" ref={formRef} className="orb-band orb-collab-alt" aria-labelledby="collab-form-title">
        <div className="o-wrap orb-collab-form-wrap">
          <header className="orb-editorial-head">
            <p className="orb-eyebrow is-accent">ENQUIRY</p>
            <h2 id="collab-form-title" className="orb-editorial-h2">
              Let&apos;s Start a <em>Conversation.</em>
            </h2>
            <p className="orb-editorial-sub">
              Tell us a little about your organisation and what you have in mind. We&apos;ll get back to you.
            </p>
          </header>

          {submitted ? (
            <div className="orb-collab-success" role="status">
              <span className="orb-attending-badge" aria-hidden="true">
                <Handshake size={20} />
              </span>
              <h3>Your collaboration request has been received!</h3>
              <p>
                We appreciate your interest in partnering with The Orbit. Our team will review your enquiry and get back to you.
              </p>
            </div>
          ) : (
            <form className="orb-collab-form" onSubmit={handleSubmit} noValidate>
              {error && <div className="orb-collab-error" role="alert">{error}</div>}
              <input
                type="checkbox"
                name="botcheck"
                tabIndex={-1}
                aria-hidden="true"
                style={{ display: 'none' }}
                checked={form.botcheck}
                onChange={(e) => updateField('botcheck', e.target.checked)}
              />

              <div className="orb-collab-form-grid">
                <label className="orb-collab-field">
                  <span>Full Name <span className="orb-req">*</span></span>
                  <input
                    type="text"
                    required
                    disabled={submitting}
                    value={form.full_name}
                    onChange={(e) => updateField('full_name', e.target.value)}
                    placeholder="Your full name"
                  />
                </label>
                <label className="orb-collab-field">
                  <span>Work Email <span className="orb-req">*</span></span>
                  <input
                    type="email"
                    required
                    disabled={submitting}
                    value={form.work_email}
                    onChange={(e) => updateField('work_email', e.target.value)}
                    placeholder="you@company.com"
                  />
                </label>
                <label className="orb-collab-field">
                  <span>Organisation / Community Name <span className="orb-req">*</span></span>
                  <input
                    type="text"
                    required
                    disabled={submitting}
                    value={form.organisation_name}
                    onChange={(e) => updateField('organisation_name', e.target.value)}
                    placeholder="Company, community, or institution"
                  />
                </label>
                <label className="orb-collab-field">
                  <span>Organisation Website <small>(optional)</small></span>
                  <input
                    type="url"
                    disabled={submitting}
                    value={form.organisation_website}
                    onChange={(e) => updateField('organisation_website', e.target.value)}
                    placeholder="https://..."
                  />
                </label>
                <label className="orb-collab-field">
                  <span>Organisation Type <span className="orb-req">*</span></span>
                  <select
                    disabled={submitting}
                    value={form.organisation_type}
                    onChange={(e) => updateField('organisation_type', e.target.value)}
                  >
                    <option value="Company / Startup">Company / Startup</option>
                    <option value="Tech Community">Tech Community</option>
                    <option value="Event Organiser">Event Organiser</option>
                    <option value="Educational Institution">Educational Institution</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="orb-collab-field">
                  <span>Collaboration Interest <span className="orb-req">*</span></span>
                  <select
                    disabled={submitting}
                    value={form.collaboration_interest}
                    onChange={(e) => updateField('collaboration_interest', e.target.value)}
                  >
                    <option value="Event Partnership">Event Partnership</option>
                    <option value="Community Partnership">Community Partnership</option>
                    <option value="Brand Partnership">Brand Partnership</option>
                    <option value="Knowledge Partnership">Knowledge Partnership</option>
                    <option value="Ecosystem Partnership">Ecosystem Partnership</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="orb-collab-field orb-collab-field-full">
                  <span>Tell us about your collaboration idea <span className="orb-req">*</span></span>
                  <textarea
                    rows={4}
                    required
                    disabled={submitting}
                    value={form.collaboration_idea}
                    onChange={(e) => updateField('collaboration_idea', e.target.value)}
                    placeholder="Share your goals, timeline, or event format…"
                  />
                </label>
                <label className="orb-collab-field orb-collab-field-full">
                  <span>Additional Information <small>(optional)</small></span>
                  <textarea
                    rows={2}
                    disabled={submitting}
                    value={form.additional_info}
                    onChange={(e) => updateField('additional_info', e.target.value)}
                    placeholder="Any links, notes, or preferred contact details"
                  />
                </label>
              </div>

              <button type="submit" className="orb-btn orb-btn-primary orb-collab-submit" disabled={submitting}>
                {submitting && <LoaderCircle className="spin" size={16} />}
                <span>{submitting ? 'Sending Request…' : 'Send Collaboration Request →'}</span>
              </button>
            </form>
          )}
        </div>
      </section>

      {/* 6. Final CTA */}
      <section className="orb-band orb-collab-final" aria-labelledby="collab-final-title">
        <div className="o-wrap orb-collab-final-inner">
          <Globe size={24} className="orb-collab-final-icon" aria-hidden="true" />
          <h2 id="collab-final-title" className="orb-editorial-h2">
            Have Something in <em>Mind?</em>
          </h2>
          <p className="orb-editorial-sub">
            Whether you&apos;re a company, community or organisation, we&apos;d love to explore what we can build together.
          </p>
          <button
            type="button"
            className="orb-btn orb-btn-primary"
            onClick={() => scrollToSection('collab-enquiry-form')}
          >
            <span>Let&apos;s Collaborate →</span>
          </button>
        </div>
      </section>
    </div>
  )
}
