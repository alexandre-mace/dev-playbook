import type { Stack } from "./types";

const featureFullstack = {
  id: "feature",
  label: "Feature full-stack",
  summary:
    "La séquence du playbook, dans l'ordre : le contrat backend, la route, les types générés, le composant, le cache, les tests, la porte qualité.",
  screens: [
    {
      id: "contrat",
      rank: "1",
      title: "Modéliser le contrat backend",
      intent:
        "PHP est la source de vérité. Les types et la validation vivent sur l'entité, et tout le reste en découle.",
      file: "src/Entity/SearchAlert.php",
      language: "php",
      source: "symfony-guidelines.md, Playbook 1, reactony.md §2",
      highlightedLines: [10, 11, 12],
      pitfall:
        "Charge utile 1:1 avec l'entité : l'entité directement. Sous-ensemble d'une grosse entité : un DTO allowlist plus ObjectMapper, pour la sécurité. Rien qui corresponde à une entité : un DTO simple.",
      code: `<?php

class SearchAlert
{
    #[ORM\\Id]
    #[ORM\\GeneratedValue(strategy: 'IDENTITY')]
    #[ORM\\Column]
    private ?int $id = null;  // privé et sans Groups : le Serializer l'ignore

    #[Assert\\NotBlank]
    #[Assert\\Count(min: 1)]
    #[Groups(['search_alert:read', 'search_alert:create'])]
    public array $channels = [];

    #[Assert\\Email]
    #[Groups(['search_alert:create'])]
    public ?string $email = null;
}`,
    },
    {
      id: "schema",
      rank: "1 bis",
      title: "Le schéma suit l'entité",
      intent:
        "Pas de migration écrite à la main : le hook de déploiement applique le schéma. On relit donc le SQL qu'il va jouer avant de commiter.",
      language: "bash",
      source: "symfony-guidelines.md, Playbook 1, §19",
      highlightedLines: [2],
      pitfall:
        "Une colonne qui se durcit (non nullable, unique) sur des lignes existantes fait échouer la mise à jour, donc le déploiement. La commande de back-fill se branche dans le hook, au-dessus de la ligne du schéma.",
      code: `# Le SQL que le déploiement va jouer, à lire avant de commiter :
php bin/console doctrine:schema:update --dump-sql

# Et le mapping reste cohérent avec la base :
php bin/console doctrine:schema:validate --skip-sync`,
    },
    {
      id: "route",
      rank: "2",
      title: "La route du contrôleur",
      intent:
        "format: 'json' est obligatoire, #[IsGranted] aussi. Le contrôleur oriente : Domain décide, Service exécute.",
      file: "src/Controller/SearchAlertController.php",
      language: "php",
      source: "symfony-guidelines.md §3, Playbook 2",
      highlightedLines: [3, 4, 5],
      pitfall:
        "Sans format: 'json', les erreurs 422 arrivent en HTML et le frontend ne sait plus les parser. Et un docblock en prose fuit dans le summary OpenAPI, donc dans le JSDoc du SDK : le garder en tags seulement.",
      code: `<?php

#[IsGranted('ROLE_USER')]
#[Route('/api/search-alerts', methods: ['POST'], format: 'json')]
#[Serialize(code: 201, context: ['groups' => ['search_alert:read']])]
public function create(
    #[MapRequestPayload(serializationContext: ['groups' => ['search_alert:create']])]
    SearchAlert $searchAlert,
): SearchAlert {
    // Le propriétaire vient de la session, jamais du payload.
    $searchAlert->setUser($this->getUser());

    // CRUD simple : l'EntityManager directement dans le contrôleur.
    $this->entityManager->persist($searchAlert);
    $this->entityManager->flush();

    return $searchAlert;
}`,
    },
    {
      id: "regle",
      rank: "2 bis",
      title: "La règle métier vit dans Domain",
      intent:
        "Dès qu'il y a une décision (un seuil, une éligibilité, un calcul), elle sort du contrôleur. Domain décide sans rien connaître d'extérieur, Service exécute, le contrôleur relie les deux.",
      file: "src/Domain/SearchAlert/SearchAlertRules.php",
      language: "php",
      source: "symfony-guidelines.md §2, §15, reactony.md §3",
      highlightedLines: [7, 9, 16],
      pitfall:
        "Un Domain qui injecte l'EntityManager ou un client HTTP n'est plus un Domain : il ne se teste plus sans mocks. Et un refus écrit pour l'utilisateur a sa propre classe d'exception : hors debug, Symfony remplace le message par le texte du statut (« Conflict »), sauf si un normalizer le recopie dans detail.",
      code: `<?php

final class SearchAlertRules
{
    private const MAX_ALERTS_PER_USER = 10;

    public function canCreate(int $existingAlerts): bool
    {
        return $existingAlerts < self::MAX_ALERTS_PER_USER;
    }
}

// Dans le contrôleur : le Domain décide, puis on exécute.
$count = $this->searchAlertRepository->countFor($this->getUser());

if (!$this->rules->canCreate($count)) {
    // Classe du projet, dont un normalizer recopie le message dans detail.
    // 409 et non 422 : le front lit un 422 comme des erreurs de champs.
    throw new UserFacingException(409, "Nombre maximal d'alertes atteint.");
}`,
    },
    {
      id: "types",
      rank: "3",
      title: "La génération de types",
      intent:
        "Une commande, et le contrat PHP devient des types TS, du Zod, un SDK et les queryOptions. Rien n'est écrit à la main de ce côté.",
      file: "package.json, script « types »",
      language: "bash",
      source: "symfony-guidelines.md, Playbook 3, §14, reactony.md §5",
      highlightedLines: [2, 3, 7],
      pitfall:
        "Le dump passe par un fichier temporaire. Redirigé droit dans openapi.yaml, il le vide avant que le noyau démarre, et un noyau qui ne démarre pas laisse un contrat vide dans le dépôt. Plus de Makefile : bin/ enchaîne les outils, package.json porte les tâches du front et les types.",
      code: `# pnpm types enchaîne ces trois commandes :
php -d memory_limit=512M bin/console nelmio:apidoc:dump --format=yaml > openapi.yaml.tmp
mv openapi.yaml.tmp openapi.yaml
openapi-ts

# En CI, la porte de dérive appelle le script, elle ne recopie pas ses commandes :
pnpm types
git diff --exit-code openapi.yaml assets/lib/api/`,
    },
    {
      id: "genere",
      rank: "3 bis",
      title: "Ce que la commande a écrit pour vous",
      intent:
        "Une commande, et tout le contrat backend existe en TypeScript : les types, les schémas Zod, une fonction par endpoint, les options TanStack Query. Ce dossier se consomme, il ne s'écrit pas.",
      file: "assets/lib/api/",
      language: "ts",
      source: "reactony.md §5",
      highlightedLines: [9, 10, 13, 16, 19],
      pitfall:
        "Le dossier est commité, comme openapi.yaml. La porte de dérive compare le généré au commité : git diff --exit-code ne verrait rien s'il était ignoré.",
      code: `// Écrit par \`pnpm types\`, commité, jamais édité à la main :
//
//   assets/lib/api/
//     types.gen.ts   les types du contrat, un par schéma OpenAPI
//     zod.gen.ts     les schémas Zod, tirés des contraintes #[Assert] du PHP
//     sdk.gen.ts     une fonction typée par endpoint, multipart compris
//     ...            les queryOptions et mutationOptions du plugin TanStack Query

import { getSearchAlertListOptions, postSearchAlert } from "@/lib/api";
import { zSearchAlert } from "@/lib/api/zod.gen";

// Lire : les options générées portent déjà la queryKey et le queryFn.
const { data } = useQuery({ ...getSearchAlertListOptions({ query: filters }) });

// Valider : le schéma descend des contraintes PHP, il ne se réécrit pas ici.
const form = useForm({ resolver: zodResolver(zSearchAlert) });

// Écrire : une fonction par endpoint, typée sur le corps attendu.
await postSearchAlert({ body: values });`,
    },
    {
      id: "montage",
      rank: "4",
      title: "Le montage dans la page Twig",
      intent:
        "Twig rend la page, React ne prend que l'îlot interactif. Les données initiales descendent en props, normalisées en tableau avec les mêmes groupes que l'API.",
      file: "templates/search_alert/index.html.twig",
      language: "twig",
      source: "symfony-guidelines.md, Playbook 4, reactony.md §6",
      highlightedLines: [6, 7, 9],
      pitfall:
        "L'îlot se monte après le premier affichage : sans squelette dans son conteneur, il passe de 0 px à sa hauteur et la page saute. La hauteur va sur le squelette, que createRoot efface au montage, pas sur le conteneur. Et l'îlot n'écrit pas de QueryClientProvider, le pont le pose pour tous : un îlot qui oubliait le sien donnait une page blanche.",
      code: `{% extends 'base.html.twig' %}

{% block body %}
    {# Une URL interne descend en prop : renommer la route casse au rendu, pas au clic. #}
    <div {{ react_component('search_alert/SearchAlertForm', {
        farm: farm|normalize('json', { groups: ['farm:read'] }),
        listUrl: path('app_search_alert_index'),
    }) }}>
        <div class="h-96 animate-pulse rounded-md bg-muted"></div>
    </div>
{% endblock %}

{# assets/lib/reactIslands.ts, le pont de montage :
   root.render(<IslandProviders><Island {...props} /></IslandProviders>);
   l'îlot exporte son composant, sans provider #}`,
    },
    {
      id: "formulaire",
      rank: "5",
      title: "Le composant React",
      intent:
        "Un seul patron de formulaire : Controller de RHF, la famille Field de shadcn, le Zod généré, useMutation. Le 422 revient champ par champ, et le focus va au premier champ fautif.",
      file: "assets/react/controllers/search_alert/SearchAlertForm.tsx",
      language: "tsx",
      source: "reactony.md §4, §3",
      highlightedLines: [16, 18, 23, 39, 40],
      pitfall:
        "ref, aria-invalid et aria-describedby vont sur le SelectTrigger, pas sur Select : sans ref, RHF ne peut pas y mener l'utilisateur. Le vieux <Form>/<FormField>/<FormMessage> n'est toléré que dans l'existant.",
      code: `const FIELD_ORDER = ["channels", "email"] as const; // l'ordre de l'écran

type FormValues = z.infer<typeof zSearchAlert>; // zod.gen, généré

const form = useForm<FormValues>({
  resolver: zodResolver(zSearchAlert),
  defaultValues: { channels: [], email: null },
});

const mutation = useMutation({
  mutationFn: async (values: FormValues) => {
    const result = await postSearchAlert({ body: values });
    const errors = handleSdkError(result);
    if (errors) {
      // Le premier champ fautif de l'écran prend le focus.
      const first = FIELD_ORDER.find((name) => name in errors);
      Object.entries(errors).forEach(([field, message]) =>
        form.setError(field as any, { message }, { shouldFocus: field === first }),
      );
      throw new Error("Validation failed");
    }
  },
  onError: (error: Error) => {
    if (error.message !== "Validation failed")
      form.setError("root", { message: sdkErrorMessage(error) });
  },
});

<form onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
  <Controller
    name="channels"
    control={form.control}
    render={({ field, fieldState }) => (
      <Field data-invalid={fieldState.invalid}>
        <FieldLabel htmlFor={field.name}>
          Canaux <span aria-hidden="true">*</span>
        </FieldLabel>
        <Select multiple items={CHANNELS} value={field.value} onValueChange={field.onChange}>
          <SelectTrigger ref={field.ref} id={field.name} aria-required
            aria-invalid={fieldState.invalid} aria-describedby="channels-error">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>{/* un SelectItem par canal */}</SelectContent>
        </Select>
        {fieldState.invalid && <FieldError id="channels-error" errors={[fieldState.error]} />}
      </Field>
    )}
  />
  {/* focusableWhenDisabled : le bouton garde le focus pendant l'envoi. */}
  <Button type="submit" disabled={mutation.isPending} focusableWhenDisabled>
    Enregistrer
  </Button>
</form>`,
    },
    {
      id: "action-simple",
      rank: "5 bis",
      title: "Action simple, édition en ligne",
      intent:
        "Un seul champ, un toggle, un date picker : RHF est de trop. useMutation, le SDK, handleSdkError, un toast.",
      language: "tsx",
      source: "reactony.md §4, §3",
      highlightedLines: [10, 13],
      pitfall:
        "sdkErrorMessage ne montre que le message d'une UserFacingError, et un texte générique pour tout le reste. Lever un simple Error ici, c'est annoncer une panne à la place de la raison que le serveur a donnée.",
      code: `import { toast } from "sonner";

import { postFieldUpdate } from "@/lib/api";
import { handleSdkError, sdkErrorMessage, UserFacingError } from "@/lib/parseViolations";

const mutation = useMutation({
  mutationFn: async (data: { id: string; value: string }) => {
    const result = await postFieldUpdate({ body: data });
    const errors = handleSdkError(result);
    if (errors) throw new UserFacingError(Object.values(errors)[0]);
  },
  onSuccess: () => toast.success("Enregistré"),
  onError: (error: Error) => toast.error(sdkErrorMessage(error)),
});`,
    },
    {
      id: "cache",
      rank: "6",
      title: "Invalider le cache",
      intent:
        "Toute mutation qui change une donnée lue ailleurs invalide, dans son onSuccess, avec les mêmes queryOptions générées.",
      language: "tsx",
      source: "reactony.md §2, §4, Playbook 5",
      highlightedLines: [8, 10, 11],
      pitfall:
        "Le SDK rend l'erreur, il ne la lève pas. Avec mutationFn: deleteSearchAlert tout court, un 403 passe pour un succès : onSuccess part, et l'utilisateur ne voit rien.",
      code: `import { deleteSearchAlert, getSearchAlertListOptions } from "@/lib/api";

const queryClient = useQueryClient();

const mutation = useMutation({
  mutationFn: async (id: number) => {
    const result = await deleteSearchAlert({ path: { id } });
    handleSdkError(result); // lève sur tout ce qui n'est pas un 422
  },
  onSuccess: () =>
    queryClient.invalidateQueries({ ...getSearchAlertListOptions({ query: filters }) }),
  onError: (error: Error) => toast.error(sdkErrorMessage(error)),
});`,
    },
    {
      id: "tests",
      rank: "7",
      title: "Les tests dus",
      intent:
        "Un fonctionnel PHPUnit par route /api/ non triviale, un unitaire sans mocks pour le Domain, Vitest et MSW pour les 422 d'un formulaire, un spec Playwright par nouveau parcours.",
      file: "tests/Functional/SearchAlertControllerTest.php",
      language: "php",
      source: "symfony-guidelines.md, Playbook 6, §13",
      highlightedLines: [10, 13, 25, 26],
      pitfall:
        "Un 422 affirmé sur son seul statut reste vert quand le payload est refusé pour une autre raison. On nomme le champ, et le refus a son jumeau accepté. Le calcul d'argent (frais, paliers, tranches) part, lui, avec un test basé sur les propriétés, via Eris.",
      code: `<?php

public function testCreateSearchAlert(): void
{
    $client = static::createClient();
    $client->loginUser(UserFactory::createOne());

    // Le contrat HTTP.
    $client->jsonRequest('POST', '/api/search-alerts', ['channels' => ['email']]);
    self::assertResponseStatusCodeSame(201);

    // Et l'état en base : les deux, pas l'un ou l'autre.
    SearchAlertFactory::assert()->count(1);
}

public function testRefusesAnAlertWithoutChannel(): void
{
    $client = static::createClient();
    $client->loginUser(UserFactory::createOne());

    $client->jsonRequest('POST', '/api/search-alerts', ['channels' => []]);
    self::assertResponseStatusCodeSame(422);

    // Le champ refusé, pas seulement le statut.
    $violations = json_decode($client->getResponse()->getContent(), true)['violations'];
    self::assertContains('channels', array_column($violations, 'propertyPath'));
}`,
    },
    {
      id: "dod",
      rank: "8",
      title: "Definition of Done",
      intent: "La feature est finie quand toutes ces lignes sont vertes.",
      language: "md",
      source: "symfony-guidelines.md, Definition of Done",
      code: `- [ ] /quality passe : PHPStan niveau 9+, PHP-CS-Fixer, oxlint, Knip, Prettier, \`tsc --noEmit\`, \`bin/check-mechanical\`
- [ ] \`bin/ci-local\` passe sur la branche fusionnée avec main
- [ ] \`pnpm types\` ne produit aucune dérive dans \`assets/lib/api/\`
- [ ] \`doctrine:schema:validate --skip-sync\` OK
- [ ] \`lint:container\` OK
- [ ] Un test fonctionnel par nouvelle route /api/ non triviale
- [ ] Un test basé sur les propriétés (Eris) sur tout nouveau calcul d'argent
- [ ] Un spec Playwright par nouveau parcours utilisateur
- [ ] /live-test joue : chemin nominal plus un cas limite, console et réseau propres
- [ ] \`#[IsGranted]\` et \`format: 'json'\` présents sur les nouvelles routes /api/
- [ ] Aucun anti-pattern de la liste : \`useEffect\` + fetch, \`$request->get()\`, \`new RetryableHttpClient\`, \`any\` hors du \`setError\` de RHF`,
    },
  ],
};

const patterns = {
  id: "patterns",
  label: "Patterns du moment",
  summary:
    "Ce que Symfony 8.1, 8.2 et PHP 8.5 ont apporté, et les patrons qui ne dépendent pas d'une feature en cours.",
  screens: [
    {
      id: "serialize",
      rank: "SF 8.1",
      title: "#[Serialize], le miroir de MapRequestPayload",
      intent:
        "L'entrée avait son attribut, la sortie a le sien. Le contrôleur retourne le DTO, le tableau ou l'entité : plus de $this->json(...).",
      language: "php",
      source: "symfony-guidelines.md §3",
      highlightedLines: [5],
      pitfall:
        "Vérifié sur un cas réel : sortie identique à l'octet près, zéro dérive OpenAPI, SDK ou Zod. C'est le défaut pour les nouveaux endpoints /api/, l'existant migre à l'occasion.",
      code: `<?php

/** @return array<int, ModelSave> */
#[Route('/api/farm-model/saves', methods: ['GET'], format: 'json')]
#[Serialize(context: ['groups' => ['model_save:read']])]
public function getModelSaves(): array
{
    return $this->getUser()->getModelSaves()->toArray();
}`,
    },
    {
      id: "php85",
      rank: "PHP 8.5",
      title: "Le pipe et le clone avec modifications",
      intent:
        "Le runtime et le plancher composer.json sont en 8.5 : sa syntaxe est la norme, et PHP-CS-Fixer y réécrit le code avec @PHP8x5Migration, placé après @Symfony.",
      language: "php",
      source: "symfony-guidelines.md, PHP 8.5",
      highlightedLines: [4, 7],
      pitfall:
        "Un projet dont le composer.json dit encore >= 8.4 ne tient pas sa promesse dès qu'une ligne utilise |> : c'est un écart pour /gap-code, pas une tolérance.",
      code: `<?php

// Le pipe : la valeur traverse les fonctions dans l'ordre de lecture.
$slug = $title |> trim(...) |> strtolower(...);

// Un wither sur un objet readonly, sans constructeur recopié à la main.
$published = clone($draft, ['status' => Status::Published]);

// Une méthode dont on ne doit pas ignorer le retour.
#[\\NoDiscard]
public function withPrice(Money $price): static { /* ... */ }`,
    },
    {
      id: "filtres",
      rank: "Lecture",
      title: "Les filtres GET passent par un DTO",
      intent:
        "Le seul cas où un DTO se justifie d'office : des filtres ne sont pas une entité. Il passe par HTTP, donc il vit dans src/Dto/, pas dans Domain/.",
      language: "php",
      source: "reactony.md §1, symfony-guidelines.md §4",
      highlightedLines: [5, 7],
      code: `<?php

/** @return array<int, Farm> */
#[Route('/api/farms', methods: ['GET'], format: 'json')]
#[Serialize(context: ['groups' => ['farm:read']])]
public function list(
    #[MapQueryString] FarmFilterDto $filters = new FarmFilterDto(),
): array {
    return $this->farmRepository->findByFilters($filters);
}`,
    },
    {
      id: "allowlist",
      rank: "Écriture",
      title: "Le DTO allowlist, pour un sous-ensemble",
      intent:
        "Quand le formulaire édite quelques champs d'une grosse entité, le DTO est la liste de ce qui a le droit de bouger, et ObjectMapper fait le report.",
      file: "src/Dto/Profile/PartialProfileDto.php",
      language: "php",
      source: "symfony-guidelines.md §4, §18",
      highlightedLines: [3, 8, 11],
      pitfall:
        "Ni constructeur, ni = null, ni readonly : ObjectMapper ne saute que les champs restés non initialisés. Avec = null, un formulaire qui n'envoie que la ville efface la bio.",
      code: `<?php

#[Map(target: Profile::class)]
final class PartialProfileDto
{
    // Pas de valeur par défaut : absent du JSON, le champ n'est pas reporté.
    #[Assert\\Length(max: 120)]
    public ?string $bio;

    #[Assert\\Length(max: 80)]
    public ?string $city;
}

// Dans le contrôleur : $this->objectMapper->map($dto, $profile);
// Ce qui n'est pas dans le DTO ne peut pas être écrit, même envoyé.`,
    },
    {
      id: "upload",
      rank: "SF 8.1",
      title: "L'upload de fichier",
      intent:
        "Un DTO plat avec un ?UploadedFile et sa contrainte, par MapRequestPayload. L'identifiant vit dans la route.",
      language: "php",
      source: "symfony-guidelines.md §4, §3, reactony.md §2",
      highlightedLines: [7, 8, 11],
      pitfall:
        "Assert\\Image sans mimeTypes accepte tout image/*, SVG compris, et un SVG est un document XML qui peut référencer des fichiers. Côté frontend, garder file.size aligné sur maxSize : au-delà de upload_max_filesize, PHP jette le fichier en silence, le 422 revient vide et le toast reste muet.",
      code: `<?php

final class ProjectImageDto
{
    #[Assert\\NotNull]
    // Les formats d'une photo, nommés un par un.
    #[Assert\\Image(maxSize: '8M', mimeTypes: ['image/jpeg', 'image/png', 'image/webp'])]
    public ?UploadedFile $image = null;
}

#[RateLimit('upload')]
#[IsGranted('edit', subject: 'project')]
#[Route('/api/projects/{id}/image', requirements: ['id' => Int4::ID], methods: ['POST'], format: 'json')]
public function upload(Project $project, #[MapRequestPayload] ProjectImageDto $dto): Response
{
    // Le SDK généré gère le multipart via formDataBodySerializer : rien à assembler à la main.
}`,
    },
    {
      id: "voter",
      rank: "Sécurité",
      title: "Chaque affordance a le voter de son action",
      intent:
        "Une page ouverte à un rôle large n'autorise pas tous ses boutons. On garde chaque appel à l'action avec le voter de l'action visée, sur le sujet.",
      language: "twig",
      source: "symfony-guidelines.md §3",
      highlightedLines: [2, 3],
      pitfall:
        "Un is_granted('ROLE_X') brut sur un tel bouton est la fuite récurrente : le rôle voit la page, clique, et prend un 403 qui remonte dans Sentry comme un bug. Il reste juste quand le rôle est toute la règle : un bouton d'admin sur une page d'admin n'a pas besoin de voter.",
      code: `{# la page est ouverte à plusieurs rôles, les boutons ne le sont pas #}
{% if is_granted('edit', structure) %}...{% endif %}
{% if is_granted('show_groups', structure) %}...{% endif %}`,
    },
    {
      id: "foundry",
      rank: "Tests",
      title: "Foundry et le rollback transactionnel",
      intent:
        "Les entités de test se construisent par factory, et DAMA rend chaque test indépendant sans truncate manuel.",
      language: "php",
      source: "symfony-guidelines.md §13",
      code: `<?php

// Une factory dit l'intention du test, pas la forme de la table.
$searchAlert = SearchAlertFactory::createOne(['channels' => ['email']]);

SearchAlertFactory::createMany(3, ['channels' => ['sms']]);

// DAMA Doctrine Test Bundle enveloppe chaque test dans une transaction
// et la rejette à la fin : pas de nettoyage à écrire, pas de fuite entre tests.`,
    },
    {
      id: "limite-verrou",
      rank: "SF 8.2",
      title: "La limite et le verrou se posent en attributs",
      intent:
        "#[RateLimit] borne ce qui coûte ou s'essaie en rafale, #[Lock] empêche une action de tourner deux fois en même temps.",
      language: "php",
      source: "symfony-guidelines.md §6, §3",
      highlightedLines: [4, 11, 15],
      pitfall:
        "Les deux passent avant #[IsGranted] : une requête que le voter refuse consomme quand même un jeton. Quand le voter cache la ressource par un 404, la clé du verrou est une Expression sur args, déclarée sous #[IsGranted].",
      code: `<?php

// Par membre et non par IP. La condition évite d'évaluer la clé sans utilisateur.
#[RateLimit(
    'payment',
    key: new Expression('current_user().getUserIdentifier()'),
    if: new Expression('is_authenticated()'),
)]

// Deux clics simultanés : le second répond 409, il ne paie pas une deuxième fois.
#[Lock('order-{id}', ttl: 60)]

#[IsGranted('pay', subject: 'order')]
#[Route('/api/orders/{id}/payment', requirements: ['id' => Int4::ID], methods: ['POST'], format: 'json')]
public function pay(Order $order, ?LockConflictedException $conflict = null): Response
{
    // L'argument nullable reçoit l'échec de l'attribut : l'action y répond avec ses mots.
    if ($conflict) {
        throw new UserFacingException(409, 'Ce paiement est déjà en cours.');
    }

    // ...
}`,
    },
  ],
};

const pieges = {
  id: "pieges",
  label: "Pièges",
  summary:
    "Les anti-patterns fermés. Trouvés dans l'existant, ils sont à refactorer, pas à recopier.",
  screens: [
    {
      id: "fetch",
      rank: "Données",
      title: "useEffect + fetch, et le fetch nu",
      intent:
        "Les queryOptions sont générées par hey-api : les écrire à la main, ou pire les contourner, c'est perdre le typage et le cache d'un coup.",
      language: "tsx",
      source: "reactony.md §10",
      highlightedLines: [2, 3, 4, 7],
      code: `// Non.
useEffect(() => {
  fetch("/api/search-alerts").then((r) => r.json()).then(setSearchAlerts);
}, []);

// Non plus : un fetch nu contourne le SDK généré.
const response = await fetch("/api/search-alerts", { method: "POST" });

// Oui.
const { data } = useQuery({ ...getSearchAlertListOptions({ query: filters }) });`,
    },
    {
      id: "422",
      rank: "Formulaire",
      title: "Une mutation sans handleSdkError",
      intent:
        "Les 422 sont silencieusement perdus pour l'utilisateur : le formulaire ne bouge pas, aucun champ ne rougit, rien n'explique.",
      language: "tsx",
      source: "reactony.md §10, §3",
      highlightedLines: [2, 5],
      code: `// Non.
const mutation = useMutation({ mutationFn: postSearchAlert });

// Oui : les violations remontent champ par champ, et le focus va au premier.
const errors = handleSdkError(result);
if (errors) {
  const first = FIELD_ORDER.find((name) => name in errors);
  Object.entries(errors).forEach(([field, message]) =>
    form.setError(field as any, { message }, { shouldFocus: field === first }),
  );
}

// form.setError(field as any, ...) est le seul any toléré du projet :
// c'est le contournement documenté du typage de Object.entries avec RHF.`,
    },
    {
      id: "stimulus",
      rank: "Twig",
      title: "Un nouveau contrôleur Stimulus",
      intent:
        "Stimulus n'est que le pont de montage. Plus aucun contrôleur neuf, même sans état et de quelques lignes : toute interactivité est un îlot React.",
      language: "twig",
      source: "reactony.md §6, §10, principe 6",
      highlightedLines: [9, 10],
      pitfall:
        "Un formulaire ne se discute pas : simple ou non, en Symfony Form ou en HTML écrit à la main, il devient un îlot React. Deux exceptions seulement, l'authentification et les formulaires qu'un bundle construit lui-même, le CRUD d'EasyAdmin par exemple. Et réactiver Turbo Drive sans décision explicite remonte les îlots React et leur fait perdre leur état : le site est délibérément en data-turbo=\"false\".",
      code: `{# Un îlot visible, avec son squelette. #}
<div {{ react_component('search_alert/SearchAlertForm', {
    farm: farm|normalize('json', { groups: ['farm:read'] }),
}) }}>
    <div class="h-96 animate-pulse rounded-md bg-muted"></div>
</div>

{# Un comportement qui n'affiche rien est un îlot aussi : son composant rend null. #}
{# ilot-sans-hauteur: pousse un événement de mesure, ne rend rien #}
<div {{ react_component('analytics/TrackVisit', { page: 'farm_show' }) }}></div>`,
    },
    {
      id: "focus-perdu",
      rank: "Accessibilité",
      title: "La confirmation qui remplace le bouton cliqué",
      intent:
        "Démonter le bouton qui avait le focus le repose sur <body>, et un lecteur d'écran ne dit rien. Une alerte créée, une suggestion envoyée, un écran de remerciement : tous muets.",
      language: "tsx",
      source: "react-guidelines.md §6",
      highlightedLines: [5, 6, 15],
      pitfall:
        "L'autre moitié de la règle se mesure : une cible tactile fait au moins 24 × 24 pixels CSS (WCAG 2.2, critère 2.5.8, niveau AA). La règle target-size d'axe la mesure mais dort par défaut, on l'allume dans la vérification E2E.",
      code: `// Non : le bouton disparaît, le focus tombe sur <body>, rien n'est annoncé.
{sent ? <p>Merci !</p> : <Button onClick={send}>Envoyer</Button>}

// Oui : le titre de la confirmation prend le focus en arrivant.
const heading = useRef<HTMLHeadingElement>(null);
useEffect(() => { if (sent) heading.current?.focus(); }, [sent]);

return sent ? (
  <h2 ref={heading} tabIndex={-1}>Merci, votre demande est partie.</h2>
) : (
  <Button onClick={send}>Envoyer</Button>
);

// Ou bien, sans déplacer le focus : une région qui s'annonce toute seule.
<div role="status">{sent && "Merci, votre demande est partie."}</div>`,
    },
    {
      id: "query-order",
      rank: "Doctrine",
      title: "Une requête sans ORDER BY n'a pas d'ordre",
      intent:
        "Postgres rend les lignes dans l'ordre qui l'arrange, et il change avec le plan. Le tri stable se déclare.",
      language: "php",
      source: "symfony-guidelines.md §7",
      highlightedLines: [6],
      pitfall:
        "KnpPaginator place son tri devant le vôtre. Quand l'ordre compte, une mise en avant par exemple, le repository porte tout l'ORDER BY et le contrôleur retire sort et direction de la requête.",
      code: `<?php

return $this->createQueryBuilder('a')
    ->andWhere('a.active = true')
    // Sans cette ligne, l'ordre dépend du plan d'exécution.
    ->orderBy('a.createdAt', \\SortDirection::Descending)
    ->addOrderBy('a.id', \\SortDirection::Descending) // départage, pour rendre l'ordre total
    ->getQuery()
    ->getResult();

// L'enum de PHP 8.6, par symfony/polyfill-php86 en attendant :
// ORM 3.7 déprécie 'ASC' et 'DESC' dans orderBy() et #[ORM\\OrderBy].`,
    },
    {
      id: "204",
      rank: "HTTP",
      title: "Un 200 qui porte {ok: true}",
      intent:
        "Un succès sans rien à retourner répond 204. Une seule convention, parce qu'un client qui lit le corps doit savoir s'il y en a un.",
      language: "php",
      source: "symfony-guidelines.md §3",
      highlightedLines: [4, 14],
      pitfall:
        "Un projet a fini avec 17 routes en 200 et 29 en 204, les deux dans le même contrôleur. Le front finit alors par parser défensivement partout, et personne ne sait plus laquelle fait quoi.",
      code: `<?php

// Non.
return $this->json(['ok' => true]);

// Oui : rien à dire, donc pas de corps.
#[IsGranted('edit', subject: 'searchAlert')]
#[Route('/api/search-alerts/{id}', requirements: ['id' => Int4::ID], methods: ['DELETE'], format: 'json')]
public function delete(SearchAlert $searchAlert): Response
{
    $this->entityManager->remove($searchAlert);
    $this->entityManager->flush();

    return new Response(null, Response::HTTP_NO_CONTENT);
}`,
    },
    {
      id: "secret-log",
      rank: "Logs",
      title: "Ce qu'un log ne doit pas emporter",
      intent:
        "HttpClient journalise chaque appel en INFO avec l'URL complète, query string comprise. Une API amont qui s'authentifie par un paramètre key ou token écrit donc son propre identifiant dans les logs, et dans les breadcrumbs Sentry.",
      file: "src/Logger/RedactQueryStringSecretsProcessor.php",
      language: "php",
      source: "symfony-guidelines.md, Logging & Sentry",
      highlightedLines: [5, 9, 10, 11],
      pitfall:
        "Le contrat appartient à l'amont, donc le paramètre ne peut en général pas passer en en-tête : on caviarde à la sortie. Et avec un handler fingers_crossed, ces lignes INFO remontent dès que quoi que ce soit d'autre échoue dans la même requête, c'est-à-dire précisément quand l'amont est instable.",
      code: `<?php

// Appliqué à tous les canaux : la requête part intacte, seule la ligne de log change.
#[AsMonologProcessor]
final class RedactQueryStringSecretsProcessor
{
    private const SENSITIVE = ['key', 'token', 'api_key', 'access_token', 'password'];

    public function __invoke(LogRecord $record): LogRecord
    {
        return $record->with(message: preg_replace(
            '/\\b('.implode('|', self::SENSITIVE).')=[^&"\\s]+/i',
            '$1=[REDACTED]',
            $record->message,
        ));
    }
}

// L'autre moitié de la règle est dans l'appel lui-même : l'exception sous la clé
// exception, la seule que le handler Sentry lit pour attacher la trace, et
// l'enregistrement nommé par son id. Le contexte part chez Sentry et chez le
// drain de logs de l'hébergeur, où une donnée personnelle n'a rien à faire.
$this->logger->error('Synchronisation amont échouée', [
    'exception' => $e,
    'searchAlertId' => $searchAlert->getId(),
]);

// Pour /gap-code : un client d'API qui passe un identifiant dans query est un
// constat Haute tant que rien ne caviarde à la sortie.`,
    },
    {
      id: "requirements",
      rank: "Route",
      title: "Un {id} sans requirements",
      intent:
        "Une URL forgée atteint alors PostgreSQL, qui refuse la valeur : une 500 journalisée comme un bug, là où il fallait un 404. Chaque paramètre de route déclare ce qu'il accepte.",
      language: "php",
      source: "symfony-guidelines.md §3, §18",
      highlightedLines: [4, 7, 13],
      pitfall:
        "Des chiffres ne suffisent pas : Requirement::DIGITS laisse passer 99999999999, que PostgreSQL refuse pour une colonne int4. Même 500. bin/check-mechanical refuse donc DIGITS, '\\d+' et '[0-9]+' à la place de la constante du projet.",
      code: `<?php

// Non : /api/adverts/abc et /api/adverts/99999999999 répondent 500.
#[Route('/api/adverts/{id}', methods: ['GET'], format: 'json')]

// Oui : une URL impossible ne correspond à aucune route, donc 404.
#[Route('/api/adverts/{id}', requirements: ['id' => Int4::ID], methods: ['GET'], format: 'json')]
#[Route('/alertes/{token}', requirements: ['token' => Requirement::UUID])]

// src/Domain/Support/Database/Int4.php, une fois par projet.
final class Int4
{
    public const string ID = '[1-9]\\d{0,8}'; // neuf chiffres au plus, sous le plafond
    public const int MAX = 2147483647; // pour un DTO : #[Assert\\Range(max: Int4::MAX)]
}`,
    },
  ],
};

export const SYMFONY_REACT: Stack = {
  id: "symfony-react",
  label: "Symfony, îlots React",
  shortLabel: "Symfony + React",
  thesis:
    "Twig rend les pages, React prend la main là où il faut de l'interaction. PHP est la source de vérité, les types TS en descendent.",
  guideline: "symfony-react/symfony-guidelines.md et reactony.md",
  tracks: [featureFullstack, patterns, pieges],
};
