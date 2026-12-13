// Which CJK group a codepoint belongs to, from the Unicode data built into Node (process.versions.unicode).

export const GROUPS = ['Hang', 'Hani', 'Hira', 'Kana', 'Bopo'] as const;
export type GroupName = typeof GROUPS[number] | 'Zyyy';

const SCRIPT = GROUPS.map((s) => [s, new RegExp(`^\\p{Script=${s}}$`, 'u')] as const);
const SHARED = /^[\p{Script=Common}\p{Script=Inherited}]$/u;
const CJK_EXT = new RegExp(`^[${GROUPS.map((s) => `\\p{Script_Extensions=${s}}`).join('')}]$`, 'u');
const SPACE = /^\s$/u;

/**
 * "Hang", "Hani", "Hira", "Kana", "Bopo"; "Zyyy" for shared characters used only with CJK scripts
 * (ー 「」 、 。 〜 ・ and the like); null for everything else, which stays on the glyphs URL.
 */
export function cjkGroup(cp: number): GroupName | null {
    const ch = String.fromCodePoint(cp);
    if (SPACE.test(ch)) return null;
    for (const [name, re] of SCRIPT) if (re.test(ch)) return name;
    if (SHARED.test(ch) && CJK_EXT.test(ch)) return 'Zyyy';
    return null;
}
