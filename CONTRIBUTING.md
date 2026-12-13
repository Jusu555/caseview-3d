# Contributing

Thanks for helping improve CaseView 3D.

## Setup

```bash
npm install
npm run dev        # site on :5173, scanning API on :8787
```

Before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
```

## Where things live

- **Phone models:** `src/data/phones.ts` holds dimensions, camera layout, buttons and colours.
  Geometry is built from this data in `src/three/phone/`. To add a model or fix a measurement,
  start with the catalogue.
- **Case generator:** `src/three/case/`. A case is a true offset of the phone outline
  (`src/three/shared/geometry.ts`), so phone and case always share the same shape.
- **Store support:** add or improve an adapter in `server/adapters/`. Add a small *synthetic*
  HTML or JSON fixture in `tests/fixtures/` and a test in `tests/server/`. Please don't commit
  real product pages or images.
- **Visual testing:** `lab/phone.html` and `lab/case.html` (served by `npm run dev:web`) render
  the viewer with query parameters such as `?phone=iphone-duo&fold=1&sample=clear`.

## Guidelines

- Keep shared contracts in `src/shared/types.ts` stable, or update every user of them.
- Don't add trademarked logos, product photos or Apple artwork.
- If you add or change dependencies, run `npm run notices` to update the third-party notices.
- Keep commits focused and describe the *why* in the message.
