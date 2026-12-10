// The default language for every screen. ./te.ts has the same keys in the same
// order; the patient page and the TV switch to it when a device chooses Telugu.

/** The shape both languages fill. Functions take the same arguments. */
export type Strings = {
  [K in keyof typeof en]: (typeof en)[K] extends (...args: infer A) => string ? (...args: A) => string : string;
};

export const en = {
  yourToken: "Your token",
  room: (room: string) => `Room ${room}`,
  peopleAhead: (n: number) =>
    n === 1 ? "1 person ahead of you" : `${n} people ahead of you`,
  waitRange: (min: number, max: number) =>
    min === 0 ? `Under ${max} min` : `About ${min} to ${max} min`,
  youAreNext: "You're next. Head to the clinic.",
  yourTurn: (room: string) => `Your turn now. Go to room ${room}.`,
  inConsult: "You're with the doctor.",
  done: "Your consult is done. Thanks for waiting.",
  skipped: "Your number was called, but you weren't there.",
  tellDesk: "Tell the desk you're back",
  deskTold: "The desk knows you're back. Wait near reception.",
  noShow: "This token was cancelled. Ask the desk for a new one.",
  onBreak: "The doctor is on a break. The wait time is paused.",
  closed: "The clinic has closed for today.",
  expired: "This token is from an earlier day. Numbers start again every day.",
  nowServing: "Now serving",
  updatesItself: "This page updates on its own.",
  soundOn: "Alert me with sound",
  soundIsOn: "Sound alert is on",
  reconnecting: (seconds: number) =>
    `Last updated ${seconds}s ago, reconnecting`,

  tvNowServing: "Now serving",
  tvUpNext: "Up next",
  tvOnBreak: "Doctor on a break",
  tvClosed: "Closed for today",
  tvNobody: "Nobody waiting",

  callOut: (number: number, room: string) =>
    `Token number ${number}. Please come to room ${room}.`,

  // TV footer.
  scanSlip: "Scan the QR on your slip to follow your place in line on your phone.",
} as const;
