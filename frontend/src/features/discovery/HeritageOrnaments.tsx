// Decorative paper lanterns and cloud scrolls; the cords extend to the top of the banner.
export function HeritageOrnaments() {
  return <div className="heritage-ornaments" aria-hidden="true">
    <svg className="silk-lanterns" viewBox="0 0 170 226" fill="none">
      <defs>
        <radialGradient id="vermilion-silk" cx="45%" cy="48%" r="54%">
          <stop stopColor="#ffae49"/><stop offset=".47" stopColor="#e94c24"/><stop offset=".8" stopColor="#b71f1e"/><stop offset="1" stopColor="#771325"/>
        </radialGradient>
        <radialGradient id="amber-silk" cx="44%" cy="45%" r="58%">
          <stop stopColor="#fff5bf"/><stop offset=".65" stopColor="#ffbc42"/><stop offset="1" stopColor="#c4541d"/>
        </radialGradient>
        <linearGradient id="brass"><stop stopColor="#733218"/><stop offset=".48" stopColor="#ffdb81"/><stop offset="1" stopColor="#94421c"/></linearGradient>
        <g id="lantern-finial">
          <rect x="-13" y="-3" width="26" height="7" rx="2" fill="url(#brass)" stroke="#81331a" strokeWidth=".8"/>
          <path d="M-11 0H11" stroke="#ffc763"/>
        </g>
        <g id="silk-fringe">
          <path d="M0 2V18" stroke="#98172a" strokeWidth="2"/>
          <circle cy="10" r="4" fill="url(#brass)"/>
          <path d="M-3 18Q-8 35-5 55L6 54Q2 40 3 18Z" fill="#aa2022"/>
          <path d="M-3 21Q-6 44-4 53M0 21Q-2 44 0 56M3 22Q1 35 5 52" stroke="#f07635"/>
          <rect x="-4" y="16" width="8" height="6" rx="2" fill="url(#brass)"/>
        </g>
      </defs>
      <g className="lantern-small">
        <path d="M124 -300V16" stroke="#956026" strokeWidth="1.25"/>
        <g transform="translate(124 15) scale(.68)">
          <path d="M-10 0Q-55 20-32 56L-10 90H10L32 56Q55 20 10 0Z" fill="url(#amber-silk)" stroke="#b26b2d"/>
          <path d="M-8 0Q-46 21-6 90M-4 0Q-20 21-2 90M4 0Q20 21 2 90M8 0Q46 21 6 90" stroke="#bc6226" strokeWidth="1.4"/>
          <use href="#lantern-finial"/><use href="#lantern-finial" y="90"/><use href="#silk-fringe" y="90"/>
        </g>
      </g>
      <g className="lantern-large">
        <path d="M51 -300V61" stroke="#a2642d" strokeWidth="1.25"/>
        <g transform="translate(51 59)">
          <path d="M-11 0C-63 14-54 75-11 92H11C54 75 63 14 11 0Z" fill="url(#vermilion-silk)" stroke="#9b281c"/>
          <path d="M-10 0C-47 18-37 73-10 92M-6 0C-26 22-20 72-6 92M0 0V92M6 0C26 22 20 72 6 92M10 0C47 18 37 73 10 92" stroke="#ffce6e" strokeOpacity=".78" strokeWidth="1.25"/>
          <path d="M-35 16Q0 30 35 16M-31 75Q0 64 31 75" stroke="#ffdc89" strokeWidth="1.3"/>
          <use href="#lantern-finial"/><use href="#lantern-finial" y="92"/><use href="#silk-fringe" y="92"/>
        </g>
      </g>
    </svg>
    <svg className="cloud-scrolls" viewBox="0 0 250 90" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <g id="cloud-scroll">
        <path d="M4 62H116C141 62 144 33 125 33C110 33 110 50 121 50C128 50 128 42 123 42M30 55H102C84 43 94 21 111 23C122-3 165 4 164 32C185 22 202 49 181 62H232"/>
        <path d="M59 48H86C79 30 90 16 106 16M137 56H170C189 56 187 36 173 38C164 39 165 49 173 48M121 25C131 7 161 19 154 39C152 46 142 47 142 41C142 36 148 36 148 39M77 69H206M114 76H246"/>
      </g>
    </svg>
    <svg className="cloud-echo" viewBox="0 0 250 90" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><use href="#cloud-scroll"/></svg>
  </div>
}
