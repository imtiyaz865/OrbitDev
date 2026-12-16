import { useEffect, useRef, useState } from 'react'
import { Code2, Terminal, Users, Zap } from 'lucide-react'

const ROLES = [
  {
    id: 'developers',
    num: '01',
    label: 'Developers',
    benefit: 'Find meetups and hackathons that match your stack.',
    accent: '#55D6DF',
    Icon: Terminal,
  },
  {
    id: 'organisers',
    num: '02',
    label: 'Community Organizers',
    benefit: 'Get your events discovered by the right audience.',
    accent: '#91E9DF',
    Icon: Users,
  },
  {
    id: 'students',
    num: '03',
    label: 'Students',
    benefit: 'Learn, network and find opportunities on campus and beyond.',
    accent: '#45BBD0',
    Icon: Code2,
  },
  {
    id: 'founders',
    num: '04',
    label: 'Founders & Creators',
    benefit: 'Meet builders, collaborators and early users.',
    accent: '#60A5FA',
    Icon: Zap,
  },
]

function DeveloperIllustration() {
  return (
    <svg className="orb-illo-svg" viewBox="0 0 280 200" fill="none" aria-hidden="true">
      <g className="orb-illo-float">
        {/* Terminal window */}
        <rect
          x="28"
          y="26"
          width="176"
          height="128"
          rx="10"
          className="orb-illo-draw"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.25"
        />
        <line
          x1="28"
          y1="50"
          x2="204"
          y2="50"
          className="orb-illo-draw"
          pathLength="100"
          stroke="rgba(145, 233, 223, 0.45)"
          strokeWidth="1"
        />
        <circle cx="44" cy="38" r="2.2" fill="#55D6DF" />
        <circle cx="54" cy="38" r="2.2" fill="#91E9DF" fillOpacity="0.6" />
        <circle cx="64" cy="38" r="2.2" fill="#60A5FA" fillOpacity="0.6" />

        {/* Code brackets { } */}
        <path
          d="M74 74C66 74 65 78 65 84V92C65 96 61 99 57 100C61 101 65 104 65 108V116C65 122 66 126 74 126"
          className="orb-illo-draw is-d1"
          pathLength="100"
          stroke="#91E9DF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M126 74C134 74 135 78 135 84V92C135 96 139 99 143 100C139 101 135 104 135 108V116C135 122 134 126 126 126"
          className="orb-illo-draw is-d1"
          pathLength="100"
          stroke="#91E9DF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Code line + blinking cursor */}
        <line
          x1="82"
          y1="94"
          x2="114"
          y2="94"
          className="orb-illo-draw is-d2"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <line
          x1="82"
          y1="108"
          x2="104"
          y2="108"
          className="orb-illo-draw is-d2"
          pathLength="100"
          stroke="#60A5FA"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <rect x="110" y="103" width="6" height="10" rx="1" fill="#91E9DF" className="orb-illo-cursor" />

        {/* Connected network nodes */}
        <path
          d="M174 78L228 54L250 104L216 146L174 122"
          className="orb-illo-draw is-d2"
          pathLength="100"
          stroke="rgba(96, 165, 250, 0.65)"
          strokeWidth="1.15"
        />
        <circle cx="228" cy="54" r="4" className="orb-illo-node" fill="#55D6DF" />
        <circle cx="250" cy="104" r="3.5" className="orb-illo-node" fill="#91E9DF" />
        <circle cx="216" cy="146" r="4" className="orb-illo-node" fill="#60A5FA" />
        <circle cx="174" cy="78" r="3" fill="#55D6DF" />
      </g>
    </svg>
  )
}

function OrganizerIllustration() {
  return (
    <svg className="orb-illo-svg" viewBox="0 0 280 200" fill="none" aria-hidden="true">
      <g className="orb-illo-float">
        {/* Stage spotlight cone */}
        <path
          d="M140 24L84 156H196L140 24Z"
          fill="url(#orbSpotlight)"
          opacity="0.45"
        />
        <circle cx="140" cy="24" r="4.5" className="orb-illo-node" fill="#91E9DF" />

        {/* Calendar card */}
        <rect
          x="92"
          y="64"
          width="96"
          height="84"
          rx="10"
          className="orb-illo-draw"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.3"
        />
        <line
          x1="92"
          y1="86"
          x2="188"
          y2="86"
          className="orb-illo-draw"
          pathLength="100"
          stroke="rgba(145, 233, 223, 0.5)"
          strokeWidth="1.1"
        />
        <line x1="116" y1="56" x2="116" y2="70" stroke="#91E9DF" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="164" y1="56" x2="164" y2="70" stroke="#91E9DF" strokeWidth="1.4" strokeLinecap="round" />

        {/* Calendar grid nodes */}
        <rect x="108" y="98" width="12" height="10" rx="2" stroke="rgba(164,175,202,0.5)" strokeWidth="1" />
        <rect x="134" y="98" width="12" height="10" rx="2" fill="rgba(85,214,223,0.35)" stroke="#55D6DF" strokeWidth="1" />
        <rect x="160" y="98" width="12" height="10" rx="2" stroke="rgba(164,175,202,0.5)" strokeWidth="1" />
        <rect x="108" y="120" width="12" height="10" rx="2" stroke="rgba(164,175,202,0.5)" strokeWidth="1" />
        <rect x="134" y="120" width="12" height="10" rx="2" stroke="rgba(164,175,202,0.5)" strokeWidth="1" />
        <circle cx="166" cy="125" r="4" className="orb-illo-node" fill="#91E9DF" />

        {/* Broadcast rings expanding outward */}
        <path
          d="M68 78C56 92 56 120 68 134"
          className="orb-illo-draw is-d1 orb-illo-pulse"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M50 64C32 86 32 126 50 148"
          className="orb-illo-draw is-d2 orb-illo-pulse"
          pathLength="100"
          stroke="rgba(96, 165, 250, 0.65)"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M212 78C224 92 224 120 212 134"
          className="orb-illo-draw is-d1 orb-illo-pulse"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M230 64C248 86 248 126 230 148"
          className="orb-illo-draw is-d2 orb-illo-pulse"
          pathLength="100"
          stroke="rgba(96, 165, 250, 0.65)"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      </g>
      <defs>
        <linearGradient id="orbSpotlight" x1="140" y1="24" x2="140" y2="156" gradientUnits="userSpaceOnUse">
          <stop stopColor="#91E9DF" stopOpacity="0.38" />
          <stop offset="1" stopColor="#080A18" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function StudentIllustration() {
  return (
    <svg className="orb-illo-svg" viewBox="0 0 280 200" fill="none" aria-hidden="true">
      <g className="orb-illo-float">
        {/* Graduation cap */}
        <path
          d="M112 42L168 62L112 82L56 62L112 42Z"
          className="orb-illo-draw"
          pathLength="100"
          stroke="#91E9DF"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M78 71V92C78 99 93 105 112 105C131 105 146 99 146 92V71"
          className="orb-illo-draw is-d1"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <line x1="168" y1="62" x2="168" y2="92" stroke="#55D6DF" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="168" cy="95" r="3" className="orb-illo-node" fill="#91E9DF" />

        {/* Upward stepped path */}
        <path
          d="M52 162H96V140H142V118H190V96H236"
          className="orb-illo-draw is-d1"
          pathLength="100"
          stroke="#45BBD0"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="96" cy="140" r="3" className="orb-illo-node" fill="#55D6DF" />
        <circle cx="142" cy="118" r="3" className="orb-illo-node" fill="#91E9DF" />
        <circle cx="190" cy="96" r="3.5" className="orb-illo-node" fill="#55D6DF" />
        <circle cx="236" cy="96" r="4.5" className="orb-illo-node" fill="#91E9DF" />

        {/* Orbiting stars / ellipse */}
        <ellipse
          cx="148"
          cy="104"
          rx="96"
          ry="44"
          transform="rotate(-14 148 104)"
          stroke="rgba(164, 175, 202, 0.25)"
          strokeWidth="1"
          strokeDasharray="4 5"
        />
        <path d="M214 44L217 50L223 53L217 56L214 62L211 56L205 53L211 50L214 44Z" fill="#91E9DF" className="orb-illo-node" />
        <circle cx="48" cy="122" r="2.6" fill="#60A5FA" />
      </g>
    </svg>
  )
}

function FounderIllustration() {
  return (
    <svg className="orb-illo-svg" viewBox="0 0 280 200" fill="none" aria-hidden="true">
      <g className="orb-illo-float">
        {/* Curved orbital trajectory */}
        <path
          d="M36 164C74 108 134 68 214 48"
          className="orb-illo-draw"
          pathLength="100"
          stroke="#55D6DF"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          d="M44 174C88 124 144 88 218 68"
          className="orb-illo-draw is-d2"
          pathLength="100"
          stroke="rgba(96, 165, 250, 0.55)"
          strokeWidth="1"
          strokeDasharray="4 5"
        />

        {/* Ringed planet */}
        <circle
          cx="220"
          cy="132"
          r="20"
          className="orb-illo-draw is-d1"
          pathLength="100"
          stroke="#60A5FA"
          strokeWidth="1.25"
        />
        <ellipse
          cx="220"
          cy="132"
          rx="34"
          ry="9"
          transform="rotate(-18 220 132)"
          className="orb-illo-draw is-d2"
          pathLength="100"
          stroke="#91E9DF"
          strokeWidth="1.15"
        />

        {/* Rocket on trajectory */}
        <g transform="translate(158 56) rotate(32)">
          <path
            d="M0 -24C8 -14 10 -2 10 12H-10C-10 -2 -8 -14 0 -24Z"
            className="orb-illo-draw is-d1"
            pathLength="100"
            stroke="#91E9DF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M-10 4L-18 14H-10" stroke="#55D6DF" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M10 4L18 14H10" stroke="#55D6DF" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="0" cy="-4" r="3.2" className="orb-illo-node" fill="#55D6DF" />
          <path d="M-4 14L0 26L4 14" stroke="#60A5FA" strokeWidth="1.3" strokeLinecap="round" />
        </g>

        <circle cx="72" cy="122" r="3" className="orb-illo-node" fill="#91E9DF" />
        <circle cx="116" cy="88" r="2.4" fill="#55D6DF" />
      </g>
    </svg>
  )
}

function PanelIllustration({ id }) {
  if (id === 'developers') return <DeveloperIllustration />
  if (id === 'organisers') return <OrganizerIllustration />
  if (id === 'students') return <StudentIllustration />
  return <FounderIllustration />
}

export function WhoItsForPanels() {
  const [activeId, setActiveId] = useState('developers')
  const hoverTimerRef = useRef(0)

  useEffect(() => {
    return () => window.clearTimeout(hoverTimerRef.current)
  }, [])

  const scheduleHover = (id) => {
    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return
    }
    window.clearTimeout(hoverTimerRef.current)
    hoverTimerRef.current = window.setTimeout(() => {
      setActiveId(id)
    }, 60)
  }

  const cancelHover = () => {
    window.clearTimeout(hoverTimerRef.current)
  }

  const handleSelect = (id) => {
    window.clearTimeout(hoverTimerRef.current)
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 960
    setActiveId((curr) => (isMobile && curr === id ? null : id))
  }

  return (
    <section className="orb-band orb-band-roles" id="who-its-for" aria-labelledby="roles-title">
      <div className="o-wrap">
        <div className="orb-editorial-head">
          <p className="orb-eyebrow is-accent">WHO IT&apos;S FOR</p>
          <h2 id="roles-title" className="orb-editorial-h2">
            Built To Power <em>The Community.</em>
          </h2>
          <p className="orb-editorial-sub">
            Whether you write code, host rooms, or launch products.
          </p>
        </div>

        <div className="orb-panels" onMouseLeave={cancelHover}>
          {ROLES.map(({ id, num, label, benefit, accent, Icon }) => {
            const isActive = activeId === id
            return (
              <button
                key={id}
                type="button"
                className={`orb-panel${isActive ? ' is-active' : ''}`}
                style={{ '--panel-accent': accent }}
                onMouseEnter={() => scheduleHover(id)}
                onFocus={() => {
                  cancelHover()
                  setActiveId(id)
                }}
                onClick={() => handleSelect(id)}
                aria-expanded={isActive}
              >
                <span className="orb-panel-glow" aria-hidden="true" />

                <div className="orb-panel-head">
                  <span className="orb-panel-num">{num}</span>
                  <span className="orb-panel-icon" style={{ color: accent }} aria-hidden="true">
                    <Icon size={18} strokeWidth={1.75} />
                  </span>
                </div>

                {/* Desktop & mobile illustration */}
                <div className="orb-panel-visual" aria-hidden="true">
                  <PanelIllustration id={id} />
                </div>

                <div className="orb-panel-foot">
                  <h3 className="orb-panel-title">{label}</h3>
                  <div className="orb-panel-collapse">
                    <div className="orb-panel-collapse-inner">
                      <p className="orb-panel-benefit">{benefit}</p>
                    </div>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
