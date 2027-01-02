# Pack format (version 1)

A CJK profile of a general glyph-pack design: only CJK codepoints are packed; everything else stays on
the style's `glyphs` URL.

## Files

| File | URL | Cache |
|---|---|---|
| Index | `{base}/{fontstack}/index.pbf` | short, e.g. `max-age=3600` |
| Pack | `{base}/{fontstack}/{build}/{pack_name}-{n}.r8-24.pbf` | forever (`immutable`) |

`{base}` is the style's `metadata["glyph-packs"]`. `{fontstack}`, `{build}` and `{pack_name}-{n}` are
URL-encoded. `{build}` is a hash of the content, so a new build never overwrites a cached pack. The builder writes the index last.

`{pack_name}` is the font stack, with `/` and `\` replaced by `_`. `{n}` counts through all groups of the font
stack: `Noto Sans CJK KR Regular-0`, `Noto Sans CJK KR Regular-1`, …

## Groups

Every codepoint of the font stack goes to at most one group:

| Group | Codepoints |
|---|---|
| `Hang` `Hani` `Hira` `Kana` `Bopo` | Unicode `Script` of that value |
| `Zyyy` | `Script=Common` or `Inherited` whose `Script_Extensions` include a CJK script (ー 「」 、 。 ・ 〜 …) |
| — | anything else, and white space: not packed |

## Pack order

Within a group: codepoints seen in the frequency data, most frequent first (ties by codepoint), then the
rest by codepoint. Cut into packs of 256. A group of 256 or fewer is one pack. A pack never mixes groups: each group
starts at a new number, its `first_pack`.

Frequency data comes from the labels the map actually shows (`cjk-glyph-packs count`), counted once.

## index.pbf

```proto
message GlyphIndex {
  uint32 spec_version     = 1;  // 1
  string fontstack        = 2;
  string build            = 3;
  string unicode_version  = 4;
  repeated string formats = 6;  // "r8-24"
  double ascender         = 7;
  double descender        = 8;
  repeated Group groups   = 9;
  string pack_name        = 10; // packs are {pack_name}-{n}
}
message Group {
  string script  = 1;
  uint32 keyed_by = 2;                         // 0 = codepoint (others are ignored by this plugin)
  repeated uint32 codepoints = 3 [packed=true]; // ranges the group covers
  repeated uint32 ranked     = 5 [packed=true]; // frequency-ordered codepoints
  uint32 pack_count = 6;
  uint32 first_pack = 7;                       // number of the group's first pack
}
```

- `codepoints`: (start minus the previous range's exclusive end, length) pairs; the first start counts from 0.
- `ranked`: the ranked codepoints in runs of 256 (one run per pack); each run sorted, its first value
  absolute and the rest as differences.
- Pack number of codepoint `c`: its group's `first_pack` + `k`. `k` is the run number if `c` is ranked; otherwise
  `floor((R + t) / 256)`, where `R` is the number of ranked codepoints and `t` is the number of unranked
  group codepoints below `c`.
- An index without `pack_name` (written by 0.1.0) names its packs `{script}-{n}`, with `n` counted from 0 in each
  group. 0.1.0 clients ignore `pack_name` and look for those names, so they need an index written by 0.1.0.

## Pack files

```proto
message GlyphPack {
  uint32 spec_version = 1;    // 1
  string format       = 2;    // "r8-24"
  string pack         = 3;    // "Noto Sans CJK KR Regular-0"
  repeated Glyph glyphs = 4;  // pack order
}
```

`Glyph` is today's glyph PBF message, field for field (id, bitmap, width, height, left, top, advance).
The builder copies those messages byte for byte from the range files, so `r8-24` is exactly today's
24px SDF with a 3px border.
