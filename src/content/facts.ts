/** Names, addresses and other facts. Sentences live in copy.json. */
/** Names and addresses that are printed as they are. */
export const NAMES = { github: 'GitHub', llms: 'llms.txt', llmsFull: 'llms-full.txt' } as const;

export const SITE_URL = 'https://ericmalamisura.com';

export const PERSON = {
  name: 'Eric Malamisura',
  firstName: 'Eric',
  lastName: 'Malamisura',
  github: 'https://github.com/elucidsoft',
  githubHandle: 'elucidsoft',
  /** Where the source of the current open source work is kept. */
  workHandle: 'upstat-io',
} as const;

export const COMPANY = {
  name: 'Elucidsoft',
  legalName: 'Elucidsoft LLC',
  url: 'https://elucidsoft.com',
  id: 'https://elucidsoft.com/#organization',
  founded: 2010,
} as const;

/** The contact form posts to Web3Forms; no address is ever shown. */
export const FORM = {
  key: 'c9a6b09e-d9b9-47c4-80ff-63b92acff698',
  endpoint: 'https://api.web3forms.com/submit',
} as const;

/** The day the facts on the site were last checked. */
export const REVIEWED = '2026-12-28';

/**
 * Real code in the language Ori was before it became a compiler for Rust, from
 * that compiler's specification tests; only its comment is site text.
 */
export const ORI_SAMPLE = `use std.testing { assert_eq }

type Shape = Circle(radius: float) | Square(side: float);

@area (s: Shape) -> float = match s {
    Circle(radius:) -> radius * radius * 3.14,
    Square(side:) -> side * side,
}

@test_area tests @area () -> void = {
    assert_eq(
        actual: area(s: Circle(radius: 2.0)),
        expected: 12.56
    );
    assert_eq(
        actual: area(s: Square(side: 3.0)),
        expected: 9.0
    )
}`;

/**
 * Clean debug builds, in milliseconds, as measured on December 25, 2026 and set
 * out at ori-lang.com/speed. The last column is rustc with its borrow check
 * taken off, which Ori does not have yet.
 */
export interface Bench {
  url: string;
  /** The names of the two compilers. */
  ours: string;
  theirs: string;
  rows: { key: string; ori: number; rustc: number; unchecked: number }[];
}

export const ORI_BENCH: Bench = {
  url: 'https://ori-lang.com/speed/',
  ours: 'Ori',
  theirs: 'rustc',
  rows: [
    { key: 'tiny', ori: 8.1, rustc: 34, unchecked: 31 },
    { key: 'large', ori: 921, rustc: 4730, unchecked: 3440 },
  ],
};

export const EARLIER = [
  { key: 'stellar', name: 'dotnet-stellar-sdk', stars: 114, url: 'https://github.com/elucidsoft/dotnet-stellar-sdk' },
  { key: 'vue', name: 'aspnetcore-Vue-starter-signalR', stars: 106, url: 'https://github.com/elucidsoft/aspnetcore-Vue-starter-signalR' },
  { key: 'bip39', name: 'dotnetstandard-bip39', stars: 13, url: 'https://github.com/elucidsoft/dotnetstandard-bip39' },
] as const;
