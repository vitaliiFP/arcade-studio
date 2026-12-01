export const art = {
  ship: [
    '......a......', '.....aba.....', '.....aba.....', '....abba.....', '....accba....',
    '...abcccba...', '...abcccba...', '..abbcccbaa..', '.aabbbbbbaaa.', 'aaabbabbbaaaa',
    '...d.a.a.d...', '...e.....e...',
  ],
  drone: [
    '.a.........a.', '..a.......a..', '..aaaa.aaaa..', '.abbbbbbbbba.', 'abbcbbbcbbbba',
    'abbbbbbbbbbba', 'abbbbbbbbbbba', '.aaaaaaaaaaa.', '...a.....a...', '..a.......a..',
  ],
  beacon: ['....a....', '...aba...', '..ababa..', '.abababa.', 'ababcbaba', '.abababa.', '..ababa..', '...aba...', '....a....'],
};
export const palettes = {
  ship: { a: 0x49cda5, b: 0x126d68, c: 0xceffed, d: 0x649bfa, e: 0x37568c },
  drone: { a: 0xf7988d, b: 0x662f4f, c: 0xffded3 },
  beacon: { a: 0xf9c470, b: 0x8b5c31, c: 0xffeed0 },
};

export function tintColor(color: number, tint: number) {
  const channel = (shift: number) => Math.round(((color >> shift) & 255) * ((tint >> shift) & 255) / 255);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
