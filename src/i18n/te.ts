// Every Telugu string in QueueLess lives in this file, so it can be reviewed
// in one sitting. English (./en.ts) is the default; these are shown instead,
// one language at a time, when a device chooses Telugu on the patient page or
// the TV. Same keys, same order. Numbers are passed in as digits (27).

import type { Strings } from "./en";

export const te = {
  // Patient page (/t/[tokenId])
  yourToken: "మీ టోకెన్",
  room: (room: string) => `గది ${room}`,
  peopleAhead: (n: number) =>
    n === 1 ? "మీ ముందు ఒకరు ఉన్నారు" : `మీ ముందు ${n} మంది ఉన్నారు`,
  waitRange: (min: number, max: number) =>
    min === 0
      ? `${max} నిమిషాల లోపు`
      : `సుమారు ${min} నుండి ${max} నిమిషాలు`,
  youAreNext: "తర్వాత మీ వంతే. క్లినిక్‌కు రండి.",
  yourTurn: (room: string) => `ఇప్పుడు మీ వంతు. గది ${room}కి వెళ్ళండి.`,
  inConsult: "డాక్టర్ మిమ్మల్ని చూస్తున్నారు.",
  done: "మీ సంప్రదింపు పూర్తయింది. ధన్యవాదాలు.",
  skipped: "మీ నంబర్ పిలిచారు, కానీ మీరు అక్కడ లేరు.",
  tellDesk: "నేను తిరిగి వచ్చానని డెస్క్‌కు తెలియజేయండి",
  deskTold: "డెస్క్‌కు తెలియజేశాం. రిసెప్షన్ దగ్గర వేచి ఉండండి.",
  noShow: "ఈ టోకెన్ రద్దయింది. కొత్త టోకెన్ కోసం డెస్క్‌ను అడగండి.",
  onBreak: "డాక్టర్ విరామంలో ఉన్నారు. వేచి ఉండే సమయం ఆగింది.",
  closed: "ఈ రోజు ఓపీ ముగిసింది.",
  expired: "ఈ టోకెన్ ఇంతకు ముందు రోజుది. టోకెన్ నంబర్లు ప్రతి రోజూ మళ్ళీ మొదలవుతాయి.",
  nowServing: "ఇప్పుడు పిలిచిన నంబర్",
  updatesItself: "ఈ పేజీ దానంతట అదే అప్‌డేట్ అవుతుంది.",
  soundOn: "శబ్దంతో హెచ్చరించు",
  soundIsOn: "శబ్ద హెచ్చరిక ఆన్‌లో ఉంది",
  reconnecting: (seconds: number) =>
    `${seconds} సెకన్ల క్రితం అప్‌డేట్ అయింది, మళ్ళీ కనెక్ట్ అవుతోంది`,

  // Waiting-room TV (/c/[clinic]/display)
  tvNowServing: "ఇప్పుడు",
  tvUpNext: "తర్వాత",
  tvOnBreak: "డాక్టర్ విరామంలో ఉన్నారు",
  tvClosed: "ఈ రోజు ఓపీ ముగిసింది",
  tvNobody: "వేచి ఉన్నవారు లేరు",

  // Spoken by the TV when a token is called.
  callOut: (number: number, room: string) =>
    `టోకెన్ నంబర్ ${number}. గది ${room}కి రండి.`,

  // TV footer.
  scanSlip: "స్లిప్‌పై ఉన్న QR స్కాన్ చేసి మీ వంతు ఎప్పుడో ఫోన్‌లో చూడండి.",
} as const satisfies Strings;
