# cjk-glyph-packs

[![CI](https://github.com/mapgrove/cjk-glyph-packs/actions/workflows/ci.yml/badge.svg)](https://github.com/mapgrove/cjk-glyph-packs/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/cjk-glyph-packs.svg)](https://www.npmjs.com/package/cjk-glyph-packs)

**한국어·중국어·일본어 지도 라벨의 글리프 요청 수와 전송량을 약 5분의 1로 줄여요.**
**MapLibre GL JS**와 **Mapbox GL JS**에 한 줄로 붙는 플러그인이고, 이미 서비스 중인 글리프 PBF로 묶음을 만드는 CLI가 함께 있어요.

[English README](README.md)

![서울 라벨 한 화면을 불러오는 모습: 256 구간 방식(위)과 cjk-glyph-packs(아래)](docs/media/loading.gif)

*페이지, 폰트, 라벨은 같아요. 캐시를 비우고 네트워크를 4 Mbps / 100 ms로 제한했어요. 오른쪽 패널은 브라우저가 실제로 보낸 글리프 요청을 하나씩 보여줘요.*

| 서울 한 화면 (z15 타일, 라벨 3,365개, 글자 659종) | 256 구간 (기존) | cjk-glyph-packs |
|---|---|---|
| 글리프 요청 | 60 | **11** (색인 1, 묶음 7, 한중일 외 구간 3) |
| 전송량 (gzip) | 5,513 KB | **925 KB** |
| 압축 전 | 8,560 KB | **1,366 KB** |
| 페이지 이동부터 라벨을 다 그릴 때까지 (4 Mbps, 100 ms) | 15.1초 | **5.1초** |

MapLibre GL JS 6.22.0과 AppleGothic으로 `demo/record/record.mjs`를 써서 쟀어요. 빈도는 서울·대구·광주 라벨로 셌어요. Mapbox GL JS 3.37.0도 요청이 똑같아요.

## 목차

- [왜 필요한가](#왜-필요한가)
- [동작 방식](#동작-방식)
- [빠른 시작](#빠른-시작)
- [단계별 사용법](#단계별-사용법)
- [네트워크 확인하기](#네트워크-확인하기)
- [API](#api)
- [CLI](#cli)
- [호환성과 한계](#호환성과-한계)
- [데모와 영상](#데모와-영상)
- [개발](#개발)

## 왜 필요한가

지도 라이브러리는 라벨 글리프를 SDF PBF로 받아요. 연속된 코드포인트 256개마다 파일이 하나예요(`{fontstack}/{range}.pbf`). 알파벳에는 잘 맞는 방식이에요.

하지만 한글 음절은 11,172자, 한자는 수만 자이고, 번호 순서가 쓰임새와 상관이 없어요. 그래서 한중일 화면 하나가 구간 파일 20~60개를 건드리고, 받는 글리프 대부분은 화면에 나오지 않아요.

그래서 MapLibre와 Mapbox는 기본 설정에서 한중일 글자를 기기 폰트로 직접 그려요(`localIdeographFontFamily`). 대신 모든 기기에서 CPU를 쓰고, OS마다 라벨 모양이 달라요.

지도에 나오는 글자는 고르게 분포하지 않아요. 몇천 자가 거의 모든 라벨을 덮어요. cjk-glyph-packs는 자주 쓰는 글자를 같은 파일에 모아서, 화면 하나가 파일 몇 개면 되게 해요.

## 동작 방식

```
기존 글리프 PBF ─┐
                 ├─ cjk-glyph-packs build ─→ packs/{fontstack}/index.pbf               (gzip 5–9 KB)
frequency.tsv  ──┘                           packs/{fontstack}/{build}/Hang-0.r8-24.pbf (256자씩)
                                                                       Hang-1 … Hani-0 … Kana-0 …
```

1. **그룹:** 폰트스택의 한중일 코드포인트를 Unicode 문자 종류로 나눠요.
   - 그룹은 `Hang`, `Hani`, `Hira`, `Kana`, `Bopo`예요.
   - `Zyyy`에는 한중일에서만 쓰는 문장부호(ー 「」 、 。 ・)가 들어가요.
   - 라틴, 숫자, 다른 문자는 묶지 않아요. 기존 `glyphs` 주소를 그대로 써요.
2. **순서:** 그룹 안에서 지도 라벨에 자주 나오는 순으로 줄 세우고 256자씩 나눠요. 라벨에 한 번도 안 나온 글자는 그 뒤에 코드포인트 순으로 와요.
3. **색인:** 폰트스택마다 작은 파일 하나가 어느 글자가 어느 묶음에 있는지 알려줘요.
4. **클라이언트:** 플러그인이 지도 라이브러리의 글리프 로딩에 끼어들어요.
   - 한중일 글자면 색인을 한 번 받고, 그 글자가 든 묶음을 받아요.
   - 그 밖의 글자는 라이브러리의 원래 경로로 받아요. 요청이 실패한 글자도 마찬가지예요.

묶음 안의 글리프는 기존 구간 파일의 글리프를 **바이트 그대로 복사**한 거예요. SDF 그림(24px)도, 글자 정보도 같아서 화면이 똑같이 그려져요. 다시 그리는 과정이 없어요.

## 빠른 시작

```bash
npm install cjk-glyph-packs

# 1. 라벨의 글자 빈도 세기 (한 번)
npx cjk-glyph-packs count --fields name,name:ko,name:ja,name:zh --out frequency.tsv labels.geojson

# 2. 이미 서비스 중인 글리프 폴더로 묶음 만들기 (폰트스택마다)
npx cjk-glyph-packs build --glyphs "fonts/Noto Sans CJK KR Regular" \
    --fontstack "Noto Sans CJK KR Regular" --frequency frequency.tsv --out packs

# 3. packs/ 를 폰트 옆에 올리기
```

```jsonc
// 4. 스타일: metadata 한 줄 (플러그인이 없는 클라이언트는 무시해요)
{
  "glyphs": "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
  "metadata": {"glyph-packs": "https://tiles.example.com/packs"}
}
```

```js
// 5. 클라이언트: 한 줄
import {installCjkGlyphPacks} from 'cjk-glyph-packs';

const map = new maplibregl.Map({container: 'map', style, localIdeographFontFamily: false});
installCjkGlyphPacks(map);
```

## 단계별 사용법

### 1. 지도에 나오는 글자 세기

묶음 순서는 라벨에 나오는 글자의 빈도표로 정해요. 실제로 지도에 나오는 라벨을 세세요. 타일을 만드는 원본 데이터에서, 스타일이 보여줄 수 있는 이름 필드를 모두 세면 돼요.

```bash
# GeoJSON: 지정한 속성을 셈
npx cjk-glyph-packs count --fields name,name:ko --out frequency.tsv places.geojson roads.geojson

# Overpass / OSM JSON ({"elements": [{"tags": {...}}]}): 지정한 태그를 셈
npx cjk-glyph-packs count --fields name,name:ja --out frequency.tsv tokyo.json

# 텍스트: 한 줄에 라벨 하나 (예: 타일 DB에서 뽑은 이름 목록)
npx cjk-glyph-packs count --out frequency.tsv labels.txt
```

결과 파일은 이렇게 생겼어요.

```
# source: places.geojson, roads.geojson
# fields: name,name:ko
# labels: 338548
# unicode: 18.0
# counted: 2026-12-13
U+B85C	92701
U+AE38	61240
…
```

**데이터는 얼마나 있어야 하나요?** 서비스하는 지역을 덮어야 해요.
- 측정해 보니, 다른 두 도시(대구·광주) 라벨로만 세면 한글이 973자만 순위에 들어갔어요. 그러면 서울 한 화면에 묶음이 7개가 아니라 33개 필요했어요.
- 한 번 세고 고정하면 돼요. 한 언어에서 자주 쓰는 글자는 거의 바뀌지 않아요.
- 다시 세는 건 새 지역을 추가하거나 폰트를 바꿀 때뿐이에요. 폰트를 바꾸면 어차피 전부 다시 만들어요.

### 2. 묶음 만들기

폰트스택마다 `build`를 한 번 실행해요. 그 폰트스택의 `{start}-{end}.pbf` 파일이 든 폴더를 지정하면 돼요. `fontnik`, `build-glyphs`, `font-maker` 같은 도구가 만든 폴더예요.

```bash
npx cjk-glyph-packs build --glyphs "fonts/Noto Sans CJK KR Regular" \
    --fontstack "Noto Sans CJK KR Regular" --frequency frequency.tsv --out packs
# 16492 of 17867 glyphs are CJK {"Hang":11392,"Hani":4892,"Hira":83,"Kana":86,"Zyyy":39}
# 68 packs (11761 KB), index 8662 B, build d8fe611600f0
```

이런 파일이 생겨요.

```
packs/
  Noto Sans CJK KR Regular/
    index.pbf                       ← 어느 글자가 어느 묶음에 있는지, 그리고 빌드 이름
    d8fe611600f0/                   ← 빌드 ID: 내용의 해시
      Hang-0.r8-24.pbf  Hang-1.r8-24.pbf  …  Hani-0.r8-24.pbf  …  Zyyy-0.r8-24.pbf
```

- `--fontstack`은 지도가 글리프 주소의 `{fontstack}`에 넣는 문자열과 정확히 같아야 해요. `text-font` 항목을 `,`로 이은 값이에요.
- 빌드마다 새 폴더가 생기고, `index.pbf`는 마지막에 써요. 그래서 클라이언트가 묶음이 없는 색인을 보는 일은 없어요.
- 이전 빌드 폴더는 한동안 남겨 두세요. 아직 이전 색인을 가진 클라이언트가 있을 수 있어요.

### 3. 올리기

`packs/`를 폰트와 같은 곳이나, CORS가 열린 아무 서버에 올려요.

| 파일 | Cache-Control | 이유 |
|---|---|---|
| `{fontstack}/index.pbf` | `public, max-age=3600` | 현재 빌드를 가리킴 |
| `{fontstack}/{build}/*.pbf` | `public, max-age=31536000, immutable` | 내용이 바뀌면 빌드 ID가 바뀜 |

`.pbf`에 gzip이나 brotli를 켜세요. SDF 그림이 약 3분의 1 줄어요. nginx라면 이렇게 설정해요.

```nginx
location /packs/ {
    gzip on;
    gzip_types application/x-protobuf application/octet-stream;
    location ~ /index\.pbf$ {
        add_header Access-Control-Allow-Origin *;
        add_header Cache-Control "public, max-age=3600";
    }
    add_header Access-Control-Allow-Origin *;
    add_header Cache-Control "public, max-age=31536000, immutable";
}
```

### 4. 스타일에 주소 넣기

스타일의 `metadata`에 묶음 주소를 넣어요.
- `glyphs`는 남겨 두세요. 한중일이 아닌 글자는 계속 여기서 받고, 묶음을 못 받을 때도 여기로 돌아가요.
- 플러그인이 없는 클라이언트는 `metadata`를 무시하고 지금처럼 동작해요.

```json
"glyphs": "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
"metadata": {"glyph-packs": "https://tiles.example.com/packs"}
```

코드로 넘길 수도 있어요: `installCjkGlyphPacks(map, {url: 'https://tiles.example.com/packs'})`

### 5. 클라이언트에서 켜기

**MapLibre GL JS**

```js
import maplibregl from 'maplibre-gl';
import {installCjkGlyphPacks} from 'cjk-glyph-packs';

const map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.example.com/style.json',
    localIdeographFontFamily: false   // 한중일 글자를 기기 폰트로 그리지 말고 받아 오게 함
});
const packs = installCjkGlyphPacks(map);
```

**Mapbox GL JS**

```js
import mapboxgl from 'mapbox-gl';
import {installCjkGlyphPacks} from 'cjk-glyph-packs';

mapboxgl.accessToken = '…';
const map = new mapboxgl.Map({container: 'map', style, localIdeographFontFamily: false});
const packs = installCjkGlyphPacks(map);
```

**번들러 없이**

```html
<script type="module">
  import {installCjkGlyphPacks} from 'https://cdn.jsdelivr.net/npm/cjk-glyph-packs/+esm';
  installCjkGlyphPacks(map);
</script>
```

지도를 만든 직후, 첫 라벨이 나오기 전에 호출하세요. `setStyle()`을 해도 계속 동작해요.

**`localIdeographFontFamily: false`는 꼭 필요해요.** 기본값(`'sans-serif'`)이면 두 라이브러리 모두 한글·한자·가나를 기기 폰트로 그리고 서버에 요청하지 않아요. 그러면 플러그인이 할 일이 없어서 콘솔에 경고를 띄워요.

## 네트워크 확인하기

브라우저 개발자 도구의 **Network** 탭에서 `.pbf`로 거르고, 캐시를 끈 뒤 새로고침하세요. 이렇게 보이면 돼요.

- 폰트스택마다 `index.pbf` 한 번, 그다음 묶음 `Hang-0.r8-24.pbf`, `Hang-1…`, `Hani-0…`
- `0-255.pbf` 등 구간 몇 개. 라틴·숫자·기호이고, 지금처럼 `glyphs` 주소에서 받아요.
- `44032-44287.pbf` 같은 한글·한자 구간 파일은 더 이상 없음

코드로 확인하려면:

```js
const packs = installCjkGlyphPacks(map);
map.on('idle', () => console.log(packs.library, packs.active, packs.stats));
// maplibre true {indexRequests: 1, packRequests: 7, packBytes: 1269852, fromPacks: 585, fallbacks: 74}
```

아래 데모 페이지는 같은 정보를 지도 옆 패널에 실시간으로 보여줘요. 위 영상이 이 페이지를 녹화한 거예요.

## API

### `installCjkGlyphPacks(map, options?) → Handle`

| 옵션 | 타입 | 기본값 | |
|---|---|---|---|
| `url` | `string` | `style.metadata["glyph-packs"]` | 묶음 주소: `{fontstack}/index.pbf`가 있는 폴더 |
| `fetchArrayBuffer` | `(url) => Promise<ArrayBuffer>` | `fetch` | 헤더, 인증, 자체 캐시를 넣고 싶을 때 바꿔요 |

| Handle 필드 | |
|---|---|
| `active` | 글리프 연결 지점을 찾았으면 `true`. `false`면 지도는 원래대로 동작 |
| `library` | `'maplibre'`, `'mapbox'` 또는 `null` |
| `stats` | `indexRequests`, `packRequests`, `packBytes`(압축 전), `fromPacks`(묶음에서 준 글자), `fallbacks`(`glyphs` 주소로 넘긴 글자) |
| `uninstall()` | 라이브러리 원래의 글리프 로딩으로 되돌림 |

낮은 수준의 함수도 내보내요: `createPackSource`, `readIndex`, `packOf`, `readPack`

### 실패 처리

| 상황 | 동작 |
|---|---|
| `metadata["glyph-packs"]`도 `url`도 없음 | 아무것도 바뀌지 않음 |
| 색인에 없는 글자 (라틴, 숫자, 다른 문자) | 지금처럼 라이브러리의 `glyphs` 주소 사용 |
| 그룹에는 있지만 폰트에 없는 글자 | 글리프 없음 (구간 파일과 같음) |
| 색인·묶음 요청 실패 | 그 글자는 `glyphs` 주소로 받고, 다음에 다시 시도 |
| 모르는 라이브러리 버전 (연결 지점 없음) | `active: false`, 콘솔 경고, 지도는 그대로 |

## CLI

```
cjk-glyph-packs count [--fields name,name:ko] --out frequency.tsv <labels...>
    labels: .geojson / .json (GeoJSON 또는 Overpass/OSM JSON), 그 외는 한 줄에 라벨 하나인 텍스트
    지물 하나의 이름 필드 하나 = 라벨 하나, 그 안의 글자마다 1씩 더함

cjk-glyph-packs build --glyphs <{start}-{end}.pbf 폴더> --fontstack <이름> --frequency <tsv> --out <폴더>
```

빌드 스크립트에서 같은 함수를 불러 쓸 수 있어요.

```js
import {buildPacks} from 'cjk-glyph-packs/tools/build';
import {countLabels, formatFrequency} from 'cjk-glyph-packs/tools/count';
```

파일 형식은 [docs/format.md](docs/format.md)에 있어요.

## 호환성과 한계

| 라이브러리 | 테스트한 버전 | 연결 지점 (내부 API) |
|---|---|---|
| MapLibre GL JS 6.x | 6.22.0 | `GlyphManager._downloadAndCacheRangePromise(stack, id)`: 글자 하나씩 오는 요청에 묶음으로 답함 |
| Mapbox GL JS 3.x | 3.37.0 | `GlyphManager.getGlyphs(glyphs, callback)`: 묶음 글리프를 캐시에 먼저 넣어서, 나머지만 구간으로 받게 함 |

- **두 연결 지점 모두 공개 API가 아니에요.** 플러그인은 시작할 때 함수가 있는지 확인하고, 없으면 꺼진 채로 둬요(`active: false`). 그래서 라이브러리를 올렸을 때 플러그인이 꺼질 수는 있어도 지도가 깨지지는 않아요.
- CI에서는 두 라이브러리의 글리프 관리자를 흉내 낸 객체로 두 어댑터를 모두 테스트해요.
- 기기에서 직접 그리는 글자가 우선이에요. MapLibre `font-faces`, 그리고 `localIdeographFontFamily`나 `localFontFamily` 때문에 라이브러리가 직접 그리는 글자예요.
- 묶음은 fontnik 계열이 만든 24px SDF PBF로 만들어요. 두 라이브러리가 읽는 형식이에요.
- 한중일만 묶어요. 다른 큰 문자 집합과 복잡한 셰이핑은 다루지 않아요.
- CLI는 Node 22 이상이 필요해요. 클라이언트 코드는 의존성 없는 ES2022예요.

## 데모와 영상

```bash
npm run build
demo/prepare.sh "<폰트스택 하나의 글리프 폴더>" "<fontstack>" labels.geojson [frequency.tsv]
node demo/serve.mjs 8766            # gzip 전송, 캐시 없음 (처음 방문과 같은 조건)
# http://localhost:8766/demo/?font=<fontstack> 열기
#   &packs=0 을 붙이면 기존 방식
#   &bbox=w,s,e,n 을 붙이면 그 영역 라벨만
```

먼저 `node_modules/maplibre-gl/dist`에서 `maplibre-gl.mjs`, `maplibre-gl-worker.mjs`, `maplibre-gl-shared.mjs`, `maplibre-gl.css`를 `demo/vendor/`에 복사하세요.

Mapbox GL JS로 보려면 `mapbox-gl.js`와 `mapbox-gl.css`를 `demo/vendor/mapbox/`에 복사하고 `?lib=mapbox&token=<액세스 토큰>`으로 여세요. Mapbox는 토큰이 없으면 아무것도 그리지 않아요.

영상을 직접 다시 만들려면 이렇게 하세요. headless Chrome만 쓰고 다른 의존성은 없어요.

```bash
node demo/record/record.mjs --mbps 4 --rtt 100 --out docs/media/loading.gif
```

## 개발

```bash
npm ci
npm test            # node:test, TypeScript 소스를 바로 실행
npm run typecheck
npm run build       # dist/
```

`v*` 태그를 올리면 `release` 워크플로가 npm에 배포해요.

## 라이선스

BSD-3-Clause. OpenStreetMap으로 센 빈도표는 ODbL 데이터의 파생물이에요. 공개할 때는 "© OpenStreetMap contributors"를 표시하세요.
