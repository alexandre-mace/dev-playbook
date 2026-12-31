<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# dev-playbook

Comment se fait une feature, aujourd'hui, dans chacune des quatre piles de
[dev-standards](https://github.com/alexandre-mace/dev-standards). Quatre onglets de pile,
trois pistes par pile web, une seule pour Swift, et un deck d'écrans de code qui se
parcourt aux flèches. Le Swift montré se compile : un écran modifié se reconstruit
d'abord, à partir de `macos-menu-bar/template/`.

## Commandes

- `pnpm dev` développement
- `pnpm build` build de production, et c'est le contrôle : il type-check et échoue sur une erreur de compilation
- `pnpm lint` Biome, puis `scripts/check-mechanical.mjs`

## Stack

Next 16 en App Router, React 19 avec le compilateur, TypeScript strict, Tailwind 4,
shadcn sur base Base UI, kit `@alexandremace`. Coloration Shiki au build, carrousel Embla.

Conventions de la stack : `docs/next-guidelines.md`, `docs/react-guidelines.md` et
`docs/writing.md`, liens
vers [dev-standards](https://github.com/alexandre-mace/dev-standards).

## Le contenu est la moitié du projet

Tout vit dans `lib/playbook/`, une pile par fichier, en TypeScript typé par
`types.ts`. Un écran porte son code, ce que l'étape décide, le piège, et la section de
dev-standards qui fait autorité. Rien n'est chargé au runtime : `app/page.tsx` colore
tout au build par Shiki et descend le HTML en props.

**Quand une guideline bouge, l'écran correspondant bouge.** C'est le seul contrat du
dépôt, et rien ne l'automatise : le champ `source` de chaque écran dit où regarder.

## Une chose à savoir avant de toucher aux onglets

**Base UI garde un panneau monté après sa première activation.** Chaque piste déjà vue
laisserait donc un deck vivant derrière elle, qui écouterait les flèches et écrirait
l'ancre de l'URL. D'où la garde explicite dans `components/playbook.tsx` : le deck ne se
rend que pour la pile et la piste actives.

## La page tient dans l'écran, mais on ne l'y force pas

Rien ici ne verrouille la hauteur : pas de `h-dvh`, pas d'`overflow-hidden`. La page
défile comme n'importe quelle page. C'est la carte du deck qui est dimensionnée pour que,
en pratique, il n'y ait rien à faire défiler :

```
md:h-[clamp(22rem,calc(100dvh_-_21rem),42rem)]
```

Les `21rem` sont la somme mesurée de ce qui entoure la carte : l'en-tête, la thèse de la
pile, les deux rangées d'onglets, les commandes du deck et le footer. Le pari tient de
700px de haut (la carte fait alors 364px) jusqu'à 1000 et au-delà, où le plafond de
`42rem` reprend la main.

**Les deux bornes du clamp sont le filet, pas la contrainte.** Sous 700px de haut, le
plancher de `22rem` gagne et la page se met à défiler : c'est voulu, mieux vaut défiler
qu'écraser le bloc de code. Si une thèse passe à trois lignes ou qu'une rangée d'onglets
s'allonge, il faut remesurer les `21rem`, pas ajouter une contrainte de hauteur.

Sous `md`, le `md:` tombe : la carte reprend `h-[min(70vh,42rem)]`. Sans ce repli, le
bloc de code tombait à quatre lignes sur mobile.

## La porte refuse les règles qui se réduisent à un motif

`scripts/check-mechanical.mjs`, lancé par `pnpm lint`, refuse le point médian, le tiret
cadratin et un `target="_blank"` sans `rel`. Elle lit le code et la prose du dépôt, parce
que les règles de typographie de `docs/writing.md` visent d'abord ce qui se lit.

Deux exclusions qui ne sont pas des oublis. **Le bloc entre `<!-- BEGIN:nextjs-agent-rules -->`
et son `END` est sauté** : `next dev` le réécrit à chaque lancement, tirets cadratins
compris, et la section ci-dessus dit de le commiter sans l'éditer. **Les liens
symboliques aussi** : `docs/*.md` pointe vers dev-standards, qui appartient à un autre
dépôt et que `/gap-sota` corrige, pas cette porte.

La règle du `rel` lit la balise entière, pas une fenêtre de caractères : l'attribut et son
`rel` tiennent rarement sur la même ligne, et une fenêtre attrape le `rel` de la balise
d'à côté tout en ratant celui qui vient après un long `className`. Une règle qui crie au
loup finit désactivée, une règle qui se tait ne sert à rien.

## Biome ne voit pas le kit

`components/ui/`, `brand.tsx` et `made-with-love.tsx` viennent du registry
et sont exclus dans `biome.json` : les reformater créerait une dérive avec le kit, qui
est la source.

**`public/` est exclu aussi, pour une autre raison.** Biome 2.5 lit les SVG, et
`noSvgWithoutTitle` réclame un `<title>` sur `public/mark.svg`. Ce fichier n'est rendu
que par `<Brand>`, en `alt=""`, donc décoratif : lui donner un titre le ferait annoncer
en double avec le nom de la marque, ce que `docs/react-guidelines.md` §6 interdit.

## Les icônes se rendent au build, et ça coûte

`app/icon.tsx` et `app/apple-icon.tsx` rendent un emoji par `ImageResponse` plutôt que de
le poser dans un `<text>` SVG, dont le dessin dépendrait de la police du système. Le prix
est un aller-retour vers un CDN pour la police Noto : **le premier build froid passe de
2 s à 26 s**, les suivants retombent à 1,5 s. Vercel repart froid à chaque déploiement.

Leurs couleurs, et celles de l'image OG, viennent de `lib/theme.ts`, qui lit les tokens
hexadécimaux de `globals.css` au build. Ce module lit le disque : il n'a rien à faire
dans `lib/site.ts`, que `components/playbook.tsx` importe et qui part donc dans le bundle
client.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
