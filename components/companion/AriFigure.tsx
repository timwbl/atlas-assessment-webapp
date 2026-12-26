import { memo } from "react";

// One fixed skeleton in 224 × 160 design units. All poses share the same paws,
// coat, muzzle and scarf. Only the rig writes to the named SVG groups.
export const AriFigure = memo(function AriFigure() {
  return <svg aria-hidden="true" viewBox="0 -9 224 169" fill="none" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <radialGradient id="ari-coat" cx=".46" cy=".32" r=".72">
        <stop stopColor="#ffb137"/><stop offset=".48" stopColor="#ff8310"/>
        <stop offset=".8" stopColor="#da5406"/><stop offset="1" stopColor="#973009"/>
      </radialGradient>
      <linearGradient id="ari-cream" x2=".2" y2="1">
        <stop stopColor="#fffef0"/><stop offset=".6" stopColor="#ffeed8"/><stop offset="1" stopColor="#dbab8c"/>
      </linearGradient>
      <radialGradient id="ari-paw" cx=".36" cy=".25" r=".8">
        <stop stopColor="#99502a"/><stop offset=".55" stopColor="#603016"/><stop offset="1" stopColor="#34180e"/>
      </radialGradient>
      <linearGradient id="ari-eye" x2="0" y2="1">
        <stop stopColor="#201110"/><stop offset=".57" stopColor="#491d09"/><stop offset="1" stopColor="#b95b17"/>
      </linearGradient>
      <linearGradient id="ari-navy" x2=".72" y2="1">
        <stop stopColor="#0c1426"/><stop offset=".53" stopColor="#304667"/><stop offset="1" stopColor="#0b192f"/>
      </linearGradient>
      <radialGradient id="ari-gloss" cx=".30" cy=".24" r=".83">
        <stop stopColor="#fff" stopOpacity=".52"/><stop offset=".42" stopColor="#fff" stopOpacity=".03"/>
        <stop offset=".7" stopColor="#300530" stopOpacity=".04"/><stop offset=".91" stopColor="#300530" stopOpacity=".28"/>
        <stop offset="1" stopColor="#fff" stopOpacity=".18"/>
      </radialGradient>
      <path id="ari-balloon" d="M0 0 C-13 -1 -53 -31 -53 -70 C-53 -101 -30 -122 0 -122 C30 -122 53 -101 53 -70 C53 -31 13 -1 0 0Z"/>
      <g id="ari-ear">
        <path d="M-4 4 Q-22 -16 -13 -46 Q-10 -51 -1 -45 Q19 -32 23 -12 L9 4" fill="url(#ari-paw)" stroke="#431908" strokeWidth="2"/>
        <path d="M-8 4 Q-17 -8 -15 -23 L-11 -16 L-9 -29 L-3 -21 L5 -32 L20 -18 L19 0" fill="url(#ari-coat)"/>
        <path d="M-7 -40 Q-16 -14 -2 -5 L14 -16 Q7 -31 -7 -40" fill="#f2ae88" stroke="#67230b" strokeWidth="1.5"/>
        <path d="M8 -14 Q-7 -17 -7 -25 L-1 -24 L-5 -31 Q4 -29 13 -17" fill="url(#ari-cream)"/>
      </g>
      <g id="ari-toes">
        <path d="M-10 -1 Q-13 -8 -5 -12 Q8 -17 10 -6 Q12 1 4 1 L-5 1Z" fill="url(#ari-paw)" stroke="#431f11" strokeWidth="1.6"/>
        <path d="M-5 0 Q-7 -4 -4 -7 M1 0 Q-1 -3 2 -6" stroke="#39190e" strokeWidth="1.5"/>
      </g>
      <g id="ari-leg">
        <path d="M-11 2 Q-11 -11 2 -11 Q14 -10 11 4 L8 32 L-8 32Z" stroke="#8b390e" strokeWidth="1.6" fill="url(#ari-coat)"/>
        <path d="M-9 16 L-5 21 L-1 16 L0 20 L9 12 L8 32 L-8 32Z" fill="url(#ari-paw)"/>
      </g>
    </defs>
    <g data-part="facing">
      <ellipse data-part="shadow" cx="112" cy="151" rx="64" ry="5" fill="#49210d" opacity=".16"/>
      <g data-part="line" opacity="0">
        <path d="M0 0 Q6 -54 36 -108 M0 0 C-13 18 13 20 -3 32 Q-9 37 -6 44" stroke="#fffaf1" strokeWidth="4.6" opacity=".75"/>
        <path d="M0 0 Q6 -54 36 -108 M0 0 C-13 18 13 20 -3 32 Q-9 37 -6 44" stroke="#4c4354" strokeWidth="2.3"/>
        <g data-part="ball">
          <g data-part="latex" fill="#f33245" stroke="#401331" strokeOpacity=".35" strokeWidth="1.8">
            <path d="M-2 -3 L-8 9 Q0 6 8 9 L2 -3Z"/>
            <use href="#ari-balloon"/>
          </g>
          <use href="#ari-balloon" fill="url(#ari-gloss)"/>
          <path d="M-5 1 H5" stroke="#601831" strokeOpacity=".46" strokeWidth="3.4"/>
          <path d="M-39 -79 Q-36 -100 -13 -108 Q-11 -103 -21 -96 Q-30 -89 -33 -79 Q-38 -75 -39 -79" fill="#fff" opacity=".9"/>
          <ellipse cx="-40" cy="-68" rx="3.3" ry="4.8" fill="#fff" opacity=".72"/>
          <path d="M39 -80 Q46 -53 24 -30" stroke="#fff" strokeWidth="3" opacity=".34"/>
        </g>
      </g>
      <g data-part="tail">
        <path d="M-3 10 C14 22 55 20 61 -8 Q68 -30 55 -41 L60 -45 Q40 -59 20 -42 Q7 -31 -3 10" fill="url(#ari-coat)" stroke="#7d3109" strokeWidth="2"/>
        <path d="M17 -38 Q36 -59 60 -45 L55 -41 Q69 -29 60 -9 L55 -20 L52 -11 L47 -24 L33 -16 L36 -31 L20 -24 L26 -36 L15 -31Z" fill="url(#ari-cream)"/>
        <path d="M12 9 Q38 2 48 -10 L44 -1 L56 -7 Q47 10 12 9" fill="#a03a0b" opacity=".42"/>
      </g>
      {[0, 1].map(i => <g key={i} opacity=".89">
        <use href="#ari-leg" data-part={`leg${i}`}/><use href="#ari-toes" data-part={`foot${i}`}/>
      </g>)}
      <g data-part="body">
        <ellipse rx="34" ry="36" fill="url(#ari-coat)" stroke="#842907" strokeWidth="1.8"/>
        <path d="M-29 -12 Q-37 13 -8 32 L-7 27 L0 31 Q18 8 13 -17" fill="url(#ari-cream)"/>
        <path d="M-30 -15 L-35 6 L-27 2 L-23 11 L-20 4 L-12 12 L4 -8" fill="#fff6e5"/>
      </g>
      <g data-part="haunch">
        <path d="M-17 12 Q-18 -14 -1 -24 Q18 -32 22 -3 Q26 15 12 18 L-12 18Z" fill="url(#ari-coat)" stroke="#983906" strokeWidth="1.6"/>
        <path d="M-10 1 Q-2 -22 12 -13 L4 -10 L6 -8" fill="#ffb43a" opacity=".64"/>
      </g>
      {[2, 3].map(i => <g key={i}>
        <use href="#ari-leg" data-part={`leg${i}`}/><use href="#ari-toes" data-part={`foot${i}`}/>
      </g>)}
      <g data-part="scarf">
        <path d="M17 0 Q37 -12 44 0 L35 4 L40 16 L26 12Z" fill="url(#ari-navy)" stroke="#121c31" strokeWidth="2"/>
        <path d="M-26 -7 Q-32 8 -8 31 Q4 26 26 6 L30 -6Z" fill="url(#ari-navy)" stroke="#101b33" strokeWidth="2"/>
        <path d="M-22 2 Q-6 10 17 3 M11 12 L21 7" stroke="#6a85a6" strokeWidth="1.6" opacity=".58"/>
        <g data-part="compass" stroke="#fff8e5" strokeWidth="1">
          <circle r="6.6"/><path d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2Z M-5 -5 L5 5 M5 -5 L-5 5"/>
        </g>
      </g>
      <g data-part="head">
        <g data-part="leftEar"><use href="#ari-ear"/></g>
        <g data-part="rightEar"><use href="#ari-ear" transform="scale(-1 1)"/></g>
        <path d="M-52 8 Q-46 5 -41 -6 Q-33 -32 -15 -36 L-10 -43 L-9 -37 L-1 -45 L1 -38 L13 -41 L10 -36 Q33 -32 42 -5 Q46 4 54 7 L49 12 L53 14 Q39 30 0 30 Q-36 31 -51 16 L-47 14Z" stroke="#72300c" strokeWidth="2" fill="url(#ari-coat)"/>
        <path d="M-36 -16 Q-27 -31 -14 -33 M-11 -35 L-4 -40" stroke="#ffdb82" strokeWidth="2.4"/>
        <g data-part="face">
          {[-1, 1].map(side => <g key={side} transform={`translate(${side * 19} 0)`}>
            <g data-part={side < 0 ? "leftBrow" : "rightBrow"}>
              <ellipse cy="-18" rx="4.6" ry="2.6" transform={`rotate(${side * 22} 0 -18)`} fill="#fff7e2"/>
            </g>
            <g data-part={side < 0 ? "leftEye" : "rightEye"}>
              <ellipse cy="1" rx="9.8" ry="10.6" fill="#fff3d7" stroke="#552609" strokeWidth="2"/>
              <g data-part={side < 0 ? "leftIris" : "rightIris"}>
                <ellipse cy="1" rx="7.7" ry="10.3" fill="url(#ari-eye)"/>
                <ellipse cy="-.8" rx="5.3" ry="7" fill="#28120d"/>
                <circle cx="2.6" cy="-3.8" r="2.7" fill="white"/><circle cx="-3" cy="4.5" r="1.25" fill="#ffcf6b"/>
              </g>
            </g>
            <path data-part={side < 0 ? "leftLid" : "rightLid"} d="M-8 3 Q0 -5 8 3" stroke="#3d1b0e" strokeWidth="3.5"/>
          </g>)}
          <path d="M-51 13 Q-41 12 -37 9 L-42 7 Q-34 5 -28 9 Q-14 13 -9 7 Q0 2 9 7 Q14 13 28 9 Q34 5 42 7 L37 9 Q41 12 51 13 L44 20 L46 20 Q36 28 11 29 L2 32 L-1 30 Q-35 30 -46 20 L-44 20Z" fill="url(#ari-cream)"/>
          <path d="M-5 6 Q0 3 5 6 Q6 9 0 12 Q-6 10 -5 6" fill="#34180e"/><ellipse cy="6.6" cx="-1" rx="2.3" ry="1" fill="#a76d48"/>
          <path data-part="smile" d="M-9 14 C-6 20 6 20 9 14" stroke="#4d2413" strokeWidth="1.9"/>
          <path data-part="soft" d="M-5 17 Q0 15 5 17" stroke="#613119" strokeWidth="1.8"/>
          <g data-part="yawn">
            <ellipse cy="18" rx="7.4" ry="7.7" fill="#522010"/>
            <path d="M-6 21 Q0 17 6 21 Q1 30 -6 21" fill="#fc8a63"/>
          </g>
          <g fill="#fa8647" opacity=".56"><ellipse cx="-27" cy="13" rx="7" ry="3"/><ellipse cx="27" cy="13" rx="7" ry="3"/></g>
        </g>
      </g>
      <g data-part="raised">
        <path d="M-4 9 Q-12 4 -9 -2 L-9 -26 L8 -27 Q12 6 4 8Z" fill="url(#ari-coat)" stroke="#80310d" strokeWidth="2"/>
        <ellipse cy="-27" rx="11" ry="13" fill="url(#ari-paw)" stroke="#43200f" strokeWidth="1.6"/>
        <g fill="#f89665"><ellipse cy="-24" rx="5" ry="4"/><circle cx="-6" cy="-30" r="2"/><circle cy="-34" r="2.5"/><circle cx="6" cy="-30" r="2"/></g>
      </g>
      <g data-part="carry" opacity="0">
        <g data-part="sleeve">
          <path d="M-7 7 Q-11 1 -9 -10 L-8 -38 L9 -38 L10 -3 Q11 6 5 8Z" fill="url(#ari-coat)" stroke="#873409" strokeWidth="2"/>
          <path d="M-9 -37 L9 -37 L10 -19 L5 -23 L1 -17 L-4 -23 L-10 -18Z" fill="url(#ari-paw)"/>
        </g>
        <g data-part="grip">
          <path d="M-10 5 Q-15 -5 -8 -10 Q-5 -14 0 -11 Q6 -13 10 -7 Q15 1 7 8 Q-3 14 -10 5Z" fill="url(#ari-paw)" stroke="#492111" strokeWidth="2"/>
          <path d="M-5 -9 L-4 -4 M1 -10 L2 -5 M8 -5 Q3 -7 1 -2 Q-1 3 6 3" stroke="#401b10" strokeWidth="2.2"/>
          <path d="M-9 -4 L-8 -6 M4 -3 L6 -3" stroke="#e08a54" strokeWidth="2"/>
        </g>
      </g>
      <g data-part="curl">
        <path d="M4 -44 Q27 -13 -8 -3 Q-45 7 -88 -5 Q-106 -10 -113 -15 Q-96 -30 -72 -27 Q-42 -24 -30 -44 Q-10 -60 4 -44" fill="url(#ari-coat)" stroke="#883107" strokeWidth="2"/>
        <path d="M-113 -15 Q-94 -33 -65 -26 L-76 -20 L-62 -17 L-78 -12 L-73 -4 Q-93 -5 -113 -15" fill="url(#ari-cream)"/>
      </g>
    </g>
  </svg>;
});
