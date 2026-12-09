// Seite „Über Helios“. Die Texte stehen in texte.ts, das Aussehen in ueber-helios.css.

import { LINKS, MOTTO, MOTTO_DE, MYTH } from './texte'

export function AboutView({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay about" role="dialog" aria-label="Über Helios">
      <div className="about-page">
        <button className="ghost about-close" onClick={onClose}>Schließen</button>
        <div className="about-hero">
          <svg width="112" height="112" viewBox="0 0 128 128" aria-hidden="true" className="sun">
            <g stroke="#ffd166" strokeWidth="2.5" strokeLinecap="round">
              <path d="M64 6v18M64 104v18M6 64h18M104 64h18M23 23l13 13M92 92l13 13M105 23L92 36M36 92l-13 13" />
              <path d="M41 10l6 16M81 102l6 16M10 87l16-6M102 47l16-6M87 10l-6 16M47 102l-6 16M10 41l16 6M102 81l16 6" opacity=".55" />
            </g>
            <circle cx="64" cy="64" r="28" fill="none" stroke="#ffd166" strokeWidth="2.5" />
            <circle cx="64" cy="64" r="19" fill="#ff9f1c" />
          </svg>
          <span className="greek">Ἥλιος</span>
          <h1 className="cinzel big">HELIOS</h1>
          <p className="motto">{MOTTO}</p>
          <p className="motto-de">{MOTTO_DE}</p>
        </div>
        <div className="meander" aria-hidden="true" />
        <div className="about-cols">
          <div>
            <h2 className="cinzel">Der Mythos</h2>
            {MYTH.map(([h, t]) => (
              <div key={h} className="about-item"><h3 className="cinzel">{h}</h3><p>{t}</p></div>
            ))}
          </div>
          <div>
            <h2 className="cinzel">Helios und dein Agent</h2>
            {LINKS.map(([h, t, red]) => (
              <div key={h} className={`about-card${red ? ' red' : ''}`}><h3 className="cinzel">{h}</h3><p>{t}</p></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
