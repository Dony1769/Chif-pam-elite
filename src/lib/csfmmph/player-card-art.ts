import type { PlayerCardIcon } from './player-card';

function dataUri(svg: string) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** Grand trophée de la carte : une pièce d'orfèvrerie, pas une icône de liste. */
export function legendTrophyDataUri() {
  return dataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="760" viewBox="0 0 560 760">
  <defs>
    <linearGradient id="silver" x1="0" y1="0" x2="0.82" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.18" stop-color="#dfe8f4"/>
      <stop offset="0.42" stop-color="#8397b4"/>
      <stop offset="0.58" stop-color="#eef5ff"/>
      <stop offset="0.78" stop-color="#526985"/>
      <stop offset="1" stop-color="#d5e1ee"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#fff6cf"/>
      <stop offset="0.24" stop-color="#f4d979"/>
      <stop offset="0.54" stop-color="#c9962b"/>
      <stop offset="0.76" stop-color="#ffe8a0"/>
      <stop offset="1" stop-color="#9a6915"/>
    </linearGradient>
    <linearGradient id="dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#18253b"/>
      <stop offset="1" stop-color="#050a13"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="42%" r="58%">
      <stop offset="0" stop-color="#f7df94" stop-opacity="0.58"/>
      <stop offset="0.55" stop-color="#d4a63a" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#d4a63a" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="11"/></filter>
  </defs>

  <ellipse cx="280" cy="356" rx="252" ry="272" fill="url(#halo)"/>
  <g opacity="0.5" filter="url(#soft)" fill="#f1cf70">
    <ellipse cx="280" cy="642" rx="172" ry="28"/>
  </g>

  <!-- couronne -->
  <g>
    <path d="M214 203 202 126l55 38 23-70 23 70 55-38-12 77Z" fill="url(#gold)" stroke="#fff0b0" stroke-width="4" stroke-linejoin="round"/>
    <path d="M207 208h146l-10 25H217Z" fill="url(#gold)"/>
    <circle cx="202" cy="122" r="12" fill="#fff2b5" stroke="#a8731b" stroke-width="3"/>
    <circle cx="280" cy="89" r="15" fill="#fff2b5" stroke="#a8731b" stroke-width="3"/>
    <circle cx="358" cy="122" r="12" fill="#fff2b5" stroke="#a8731b" stroke-width="3"/>
    <circle cx="250" cy="185" r="5" fill="#7b2a2a"/>
    <circle cx="280" cy="176" r="6" fill="#2b4f86"/>
    <circle cx="310" cy="185" r="5" fill="#7b2a2a"/>
  </g>

  <!-- anses -->
  <path d="M174 247c-62 2-96 42-96 104 0 73 49 118 122 121" fill="none" stroke="url(#gold)" stroke-width="21" stroke-linecap="round"/>
  <path d="M386 247c62 2 96 42 96 104 0 73-49 118-122 121" fill="none" stroke="url(#gold)" stroke-width="21" stroke-linecap="round"/>
  <path d="M174 258c-45 5-69 35-69 84 0 56 34 91 87 98" fill="none" stroke="#fff2b5" stroke-width="4" stroke-linecap="round" opacity="0.52"/>
  <path d="M386 258c45 5 69 35 69 84 0 56-34 91-87 98" fill="none" stroke="#fff2b5" stroke-width="4" stroke-linecap="round" opacity="0.52"/>

  <!-- corps de coupe -->
  <path d="M166 232h228v88c0 91-51 158-114 158s-114-67-114-158Z" fill="url(#silver)" stroke="#fff" stroke-width="5"/>
  <path d="M182 249h196v68c0 75-42 132-98 132s-98-57-98-132Z" fill="#0d1728" opacity="0.16"/>
  <path d="M190 248c20 41 52 61 90 61s70-20 90-61" fill="none" stroke="#fff" stroke-width="5" opacity="0.62"/>
  <path d="M194 264v48c0 70 35 122 86 126" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity="0.36"/>

  <!-- médaillon central -->
  <circle cx="280" cy="345" r="72" fill="url(#gold)" stroke="#fff0b0" stroke-width="5"/>
  <circle cx="280" cy="345" r="57" fill="url(#dark)" stroke="#f4d979" stroke-width="3"/>
  <path d="m280 305 10 24 26 3-20 18 6 26-22-14-22 14 6-26-20-18 26-3Z" fill="url(#gold)"/>
  <path d="M238 345h-22M322 345h22M280 287v-20" stroke="#f4d979" stroke-width="4" stroke-linecap="round"/>

  <!-- pied et socle -->
  <path d="M258 480h44v44h-44Z" fill="url(#gold)"/>
  <path d="M228 520h104l26 44H202Z" fill="url(#gold)" stroke="#fff0b0" stroke-width="4"/>
  <path d="M184 562h192l36 66H148Z" fill="url(#dark)" stroke="#e7c366" stroke-width="5"/>
  <path d="M166 582h228l18 34H148Z" fill="url(#gold)" opacity="0.92"/>
  <path d="M196 606h168" stroke="#4f3710" stroke-width="4" stroke-linecap="round" opacity="0.55"/>

  <!-- lauriers -->
  <g fill="url(#gold)" opacity="0.95">
    <path d="M130 574c-58-44-73-112-45-176 6 45 28 74 67 93-24 20-31 47-22 83Z"/>
    <path d="M112 510c-23 2-42-5-57-20 20-7 36-4 51 9 8 4 10 8 6 11Z"/>
    <path d="M119 548c-21 9-42 8-60-2 17-12 34-14 52-5 8 3 10 5 8 7Z"/>
    <path d="M126 583c-17 16-37 21-58 16 13-17 29-23 49-19 8 1 11 2 9 3Z"/>
    <path d="M430 574c58-44 73-112 45-176-6 45-28 74-67 93 24 20 31 47 22 83Z"/>
    <path d="M448 510c23 2 42-5 57-20-20-7-36-4-51 9-8 4-10 8-6 11Z"/>
    <path d="M441 548c21 9 42 8 60-2-17-12-34-14-52-5-8 3-10 5-8 7Z"/>
    <path d="M434 583c17 16 37 21 58 16-13-17-29-23-49-19-8 1-11 2-9 3Z"/>
  </g>

  <g fill="url(#gold)" opacity="0.75">
    <circle cx="102" cy="250" r="5"/><circle cx="455" cy="226" r="4"/><circle cx="86" cy="344" r="3"/>
    <circle cx="482" cy="368" r="5"/><circle cx="132" cy="176" r="3"/><circle cx="430" cy="146" r="4"/>
    <path d="m118 280 4 9 10 1-8 7 2 10-8-5-9 5 3-10-8-7 10-1Z"/>
    <path d="m446 284 4 9 10 1-8 7 2 10-8-5-9 5 3-10-8-7 10-1Z"/>
  </g>
</svg>`);
}

const ICON_PATHS: Record<PlayerCardIcon, string> = {
  cup: '<path d="M18 11h28v13c0 11-6 18-14 18s-14-7-14-18Z"/><path d="M18 16H9v6c0 8 5 12 12 12M46 16h9v6c0 8-5 12-12 12"/><path d="M32 42v10M23 58h18M27 52h10"/>',
  boot: '<path d="M8 43h24c8 0 15-5 18-12l4-9-11-4-8-5H18l-4 13-6 4Z"/><path d="M17 17h12M13 48v5M24 48v5M35 48v5M45 42l5 4"/>',
  ball: '<circle cx="32" cy="32" r="23"/><path d="m32 17 11 8-4 13H25l-4-13Z"/><path d="M32 9v8M13 25l8 6M51 25l-8 6M19 50l7-12M45 50l-7-12"/>',
  shield: '<path d="m32 8 20 8v15c0 13-9 22-20 27-11-5-20-14-20-27V16Z"/><path d="m21 33 8 8 15-17"/>',
  star: '<path d="m32 8 7 15 17 2-12 12 3 17-15-8-15 8 3-17L8 25l17-2Z"/>',
  crown: '<path d="M10 46 7 18l13 10 12-17 12 17 13-10-3 28Z"/><path d="M13 52h38"/>',
  medal: '<path d="m20 7 12 18L44 7"/><circle cx="32" cy="38" r="16"/><path d="m32 28 3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',
};

export function achievementIconDataUri(icon: PlayerCardIcon) {
  return dataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#f4d979" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">
  <g>${ICON_PATHS[icon]}</g>
</svg>`);
}
