export const mark = (
  <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
    <g transform="rotate(32 32 32)">
      <circle
        cx="32"
        cy="32"
        r="26"
        fill="none"
        stroke="#0B909C"
        strokeWidth="3.3"
        strokeDasharray="63 19"
        strokeDashoffset="-8"
      />
      <path d="M32 1 43 32 32 28 21 32Z" fill="#1263ae" />
      <path d="M32 63 21 32 32 36 43 32Z" fill="#069d99" />
      <circle cx="32" cy="32" r="4" fill="#ffae46" stroke="white" strokeWidth="2" />
    </g>
  </svg>
);
export const dial = (
  <svg className="dial" viewBox="0 0 600 600" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rim" x2=".84" y2="1">
        <stop stopColor="white" />
        <stop offset=".32" stopColor="#87dfd8" />
        <stop offset=".61" stopColor="white" />
        <stop offset="1" stopColor="#579ad0" />
      </linearGradient>
      <radialGradient id="face">
        <stop stopColor="#148bb1" stopOpacity=".18" />
        <stop offset="1" stopColor="#faffff" stopOpacity=".67" />
      </radialGradient>
    </defs>
    <circle cx="300" cy="300" r="284" fill="url(#face)" stroke="url(#rim)" strokeWidth="11" />
    <circle cx="300" cy="300" r="272" stroke="white" strokeWidth="4" />
    <circle cx="300" cy="300" r="223" stroke="#92c7dd" strokeWidth="1.5" />
    <g className="ticks">
      {Array.from({ length: 120 }, (_, i) => {
        const major = i % 5 === 0;
        return (
          <path
            key={i}
            d={major ? 'M300 41v18' : 'M300 41v7'}
            transform={`rotate(${i * 3} 300 300)`}
            stroke={major ? '#147e9a' : '#3798a9'}
            strokeWidth={major ? 3 : 1.5}
            strokeOpacity={major ? 0.66 : 0.4}
          />
        );
      })}
    </g>
    <g className="blade">
      <path d="M300 23 364 299 300 269Z" fill="#f7b142" />
      <path d="M300 23 237 299 300 269Z" fill="#ffe0a0" />
      <path d="M300 577 364 299 300 331Z" fill="#008893" />
      <path d="M300 577 236 299 300 331Z" fill="#24b4b1" />
      <path d="M17 300 300 266 578 300 300 334Z" fill="#237bac" opacity=".20" />
    </g>
    <g className="orbit">
      <circle cx="300" cy="300" r="295" stroke="#188ba1" opacity=".43" strokeDasharray="2 8" />
      <circle cx="300" cy="5" r="5" fill="#138894" />
      <circle cx="300" cy="595" r="5" fill="#138894" />
    </g>
  </svg>
);
