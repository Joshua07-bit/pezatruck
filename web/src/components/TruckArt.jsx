// Side views drawn to one scale: 10 units = 1 metre. That way a lowbed really does
// look four times as long as a pickup.
const Wheel = ({ x, r = 5 }) => (<><circle cx={x} cy={40 - r} r={r} fill="#16211d" /><circle cx={x} cy={40 - r} r={r * 0.42} fill="#c9d3ce" /></>);
// Cab facing right, front bumper at x.
const Cab = ({ x, h = 24, w = 19 }) => (
  <>
    <path d={`M${x - w} ${36 - h}h${w - 5}q2 0 2.6 2l2 9q.4 1 .4 3v${h - 14}h-${w}z`} fill="var(--truck, #ffc21a)" />
    <path d={`M${x - w * 0.55} ${39 - h}h${w * 0.55 - 5}l2 8.5h-${w * 0.55 - 3}z`} fill="#16211d" />
    <rect x={x - 2.5} y="30" width="3" height="3" fill="#fff" />
  </>
);
const Tape = ({ x, y, w }) => (
  <g>{Array.from({ length: Math.floor(w / 8) }, (_, i) => <rect key={i} x={x + i * 8} y={y} width="5" height="1.6" fill="#c8321f" />)}</g>
);

const ART = {
  pickup: { length: 52, art: <><path d="M1 22h24v-9h12q2 0 3 2l4 7 6 1.500q2 .5 2 3V33H1z" fill="var(--truck, #ffc21a)" /><path d="M28 15.500h8l3.5 6.500H28z" fill="#16211d" /><Wheel x={11} r={4.2} /><Wheel x={42} r={4.2} /></> },
  light: { length: 68, art: <><rect x="1" y="11" width="46" height="22" fill="#fff" stroke="#16211d" strokeWidth=".8" /><rect x="1" y="33" width="60" height="2" fill="#16211d" /><Tape x={3} y={30} w={44} /><Cab x={67} h={21} w={18} /><Wheel x={14} r={4.5} /><Wheel x={57} r={4.5} /></> },
  medium: { length: 95, art: <><path d="M1 9q35-3 70 0v24H1z" fill="#2c5f8f" />{[14, 28, 42, 56].map((x) => <path key={x} d={`M${x} 8v25`} stroke="#16211d" strokeWidth=".7" opacity=".5" />)}<rect x="1" y="33" width="87" height="2" fill="#16211d" /><Tape x={3} y={30.5} w={68} /><Cab x={94} h={26} w={21} /><Wheel x={16} /><Wheel x={27} /><Wheel x={82} /></> },
  reefer: { length: 100, art: <><rect x="1" y="4" width="73" height="29" fill="#fff" stroke="#16211d" strokeWidth=".8" /><rect x="74" y="6" width="5" height="11" fill="#7b8a83" /><rect x="1" y="33" width="92" height="2" fill="#16211d" /><Tape x={3} y={30} w={70} /><Cab x={99} h={25} w={20} /><Wheel x={16} /><Wheel x={27} /><Wheel x={87} /></> },
  tipper: { length: 88, art: <><path d="M2 12h58l5-4h6l-4 22H8z" fill="#c8321f" />{[16, 29, 42, 55].map((x) => <path key={x} d={`M${x} 12v18`} stroke="#16211d" strokeWidth="1" opacity=".45" />)}<rect x="6" y="31" width="74" height="3" fill="#16211d" /><Cab x={87} h={26} w={19} /><Wheel x={17} /><Wheel x={28} /><Wheel x={74} /></> },
  flatbed: { length: 170, art: <><rect x="1" y="26" width="128" height="4" fill="#7b8a83" /><rect x="1" y="9" width="2" height="17" fill="#7b8a83" opacity="0" /><rect x="126" y="10" width="3" height="18" fill="#7b8a83" /><g fill="#c79a5b" stroke="#16211d" strokeWidth=".6"><rect x="10" y="18" width="50" height="8" /><rect x="66" y="18" width="50" height="8" /><rect x="14" y="10" width="42" height="8" /></g><rect x="110" y="32" width="52" height="3" fill="#16211d" /><Tape x={3} y={28} w={122} /><Cab x={169} h={29} w={23} /><Wheel x={13} /><Wheel x={25} /><Wheel x={37} /><Wheel x={122} /><Wheel x={134} /><Wheel x={159} /></> },
  lowbed: { length: 205, art: <><path d="M1 27h44l5 5h72l10-9h27v4h-24l-10 9H47l-5-5H1z" fill="#7b8a83" /><g><rect x="62" y="24" width="46" height="8" rx="4" fill="#16211d" /><path d="M66 24V13h16V4h15v9h8v11z" fill="#ffc21a" /><path d="M85 6.500h9v7h-9z" fill="#16211d" /><path d="M66 15L50 3l-3 3 14 13z" fill="#ffc21a" /></g><rect x="145" y="32" width="52" height="3" fill="#16211d" /><Tape x={2} y={29} w={40} /><Cab x={204} h={29} w={23} /><Wheel x={9} /><Wheel x={20} /><Wheel x={31} /><Wheel x={154} /><Wheel x={166} /><Wheel x={193} /></> },
};

/** `scale` is pixels per metre. */
export default function TruckArt({ type, scale = 14 }) {
  const { length, art } = ART[type] ?? ART.light;
  return (
    <svg className="truck-art" viewBox={`0 0 ${length} 41`} style={{ width: (length / 10) * scale, aspectRatio: `${length} / 41` }} aria-hidden="true">
      {art}
    </svg>
  );
}
export const metres = (type) => Math.round((ART[type] ?? ART.light).length / 10);
