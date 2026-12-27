# Learn Cubing

A course and trainer for CFOP, the most common speedcubing method. It teaches
one case at a time, brings old cases back before you forget them, and shows you
how to set up each case on your own cube.

https://ojasprabhune.github.io/learncubing/

## What's in it

- 214 cases: all of PLL, OLL and F2L, 28 advanced F2L tricks, COLL and Winter Variation
- A daily round of cases to recognize, with the clock running from the moment each one appears
- 12 practice problems per lesson, mixing in cases you already know
- Setups that play turn by turn on a 3D cube, or as plain letters
- Reviews scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs)
- A timer with cross, F2L, OLL and PLL splits, and a graph of each day's average
- Open to anyone for browsing and practice. Saving progress takes the owner's password, which the server checks on every request

## Running it

    npm install
    npm run dev

The browser tests use their own copy of Chrome: `npx playwright install chromium`.

## How the algorithms are checked

`npm test` builds every case from the rules of the cube rather than from a list,
then checks that:

- each set is complete, with nothing missing, repeated or mislabeled
- each algorithm solves its case and disturbs nothing else, in all four slots for F2L
- [cubing.js](https://github.com/cubing/cubing.js), a separate program, agrees on every result
- all 5,392 single-case setups reach their case, and the algorithm then solves the cube

`npm run test:browser` plays every algorithm on the 3D cube in Chrome and reads
the stickers back after each turn.

If you change an algorithm, run `npm run setups` to rebuild its setups.

Algorithms were chosen from [J Perm](https://jperm.net)'s and
[SpeedCubeDB](https://speedcubedb.com)'s lists.
