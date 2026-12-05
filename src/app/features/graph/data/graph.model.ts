// Modèles de vue de la vue graphe (fiche 04, handbook §2, couche 4 → 3) : préparés depuis les DTO
// par data/graph.api.ts (GET /api/patients/{id}/graph, POST …/graph/expand). Fonctions pures :
// lecture et écriture de la requête dans l'URL, filtre client des types d'entrées, fusion d'un
// super-nœud déplié.

import { ENTRY_TYPES, EntryType } from '../../../shared/ui';
import { LinkTypeCode, LinkTypeOption } from './link.model';

/** Profondeur du voisinage autour de la racine (1 à 3, défaut 2 ; 422 OUT_OF_RANGE sinon). */
export type GraphDepth = 1 | 2 | 3;
export const GRAPH_DEPTHS: readonly GraphDepth[] = [1, 2, 3];
export const DEFAULT_DEPTH: GraphDepth = 2;

/** Période du filtre (borne basse sur la date de début des nœuds) ; `all` : pas de borne. */
export type GraphPeriod = 'all' | '30d' | '90d' | '12m';
export const GRAPH_PERIODS: readonly GraphPeriod[] = ['all', '30d', '90d', '12m'];

/**
 * Lecture du graphe (G Q58) : ce qui décide de la place d'une carte. causal : les liens (ce qui
 * déclenche, puis ce qui en découle, puis ce qui y répond) ; type : une colonne par nature d'entrée ;
 * time : une colonne par mois.
 */
export type GraphReading = 'causal' | 'type' | 'time';
export const GRAPH_READINGS: readonly GraphReading[] = ['causal', 'type', 'time'];
export const DEFAULT_READING: GraphReading = 'causal';

/** Sens de lecture du graphe : de gauche à droite, ou de haut en bas. */
export type GraphDirection = 'right' | 'down';
export const GRAPH_DIRECTIONS: readonly GraphDirection[] = ['right', 'down'];
export const DEFAULT_DIRECTION: GraphDirection = 'right';

/** Valeur de `?names=` quand le nom des liens est masqué ; sans paramètre, il est affiché. */
export const LINK_NAMES_OFF = 'off';

/**
 * Les codes que `?linkTypes=` peut porter : ceux du contrat, types retirés compris (le filtre du
 * serveur les accepte, pour les liens anciens). Ce n'est pas la liste des types proposés : celle-là
 * vient du catalogue (`shownLinkTypes`).
 */
export const LINK_TYPE_CODES: readonly LinkTypeCode[] = [
  'triggers',
  'treats',
  'worsens',
  'relieves',
  'co_occurs',
  'caused_by',
  'follows',
  'part_of',
];

/** Paramètres d'URL du graphe (fiche 04 : /patients/:id/graph?root=<entryId>&depth=2). */
export const GRAPH_PARAMS = {
  root: 'root',
  depth: 'depth',
  linkTypes: 'linkTypes',
  types: 'types',
  period: 'period',
  reading: 'reading',
  direction: 'direction',
  linkNames: 'names',
} as const;

/**
 * Valeur de `?root=` pour « Tout le dossier » (UX-B3) : sans `root`, la page centre le graphe sur la
 * racine par défaut (la situation en cours la plus liée) ; « Tout le dossier » reste un choix
 * explicite, gardé dans l'URL.
 */
export const ROOT_ALL = 'all';

/** Ce que l'URL porte : la racine, la profondeur et les filtres. */
export interface GraphQuery {
  /** Entrée racine ; null : tout le dossier (les entrées les plus liées, `?root=all`). */
  root: string | null;
  depth: GraphDepth;
  /** Types de liens suivis (paramètre linkTypes du contrat) ; vide : tous. */
  linkTypes: LinkTypeCode[];
  /**
   * Types d'entrées montrés ; vide : tous. Le contrat n'a pas de paramètre `types` pour le graphe :
   * le filtre s'applique au graphe reçu (150 nœuds au plus), sans nouvelle requête.
   */
  types: EntryType[];
  period: GraphPeriod;
  /** Lecture et sens : affichage seulement, sans nouvelle requête (comme `types`). */
  reading: GraphReading;
  direction: GraphDirection;
  /** Nom des liens posé sur les traits (case de la barre d'outils) ; affichage seulement. */
  linkNames: boolean;
}

export const DEFAULT_QUERY: GraphQuery = {
  root: null,
  depth: DEFAULT_DEPTH,
  linkTypes: [],
  types: [],
  period: 'all',
  reading: DEFAULT_READING,
  direction: DEFAULT_DIRECTION,
  linkNames: true,
};

/** Une entrée non archivée du dossier, nœud du graphe. */
export interface GraphNode {
  id: string;
  type: EntryType;
  title: string | null;
  /** Début de l'occurrence (occurred.from), ISO 8601 UTC ; null sans date. */
  occurred: string | null;
  /** 0 à 10 pour un ressenti, null sinon. */
  intensity: number | null;
  emotion: string | null;
  /** Liens acceptés de l'entrée dans tout le dossier. */
  degree: number;
  /** Sauts depuis la racine (0 : la racine). */
  distance: number;
  /**
   * Auteur de l'entrée (GraphNodeDto.authorType) : practitioner en V1. Lecture seule, place réservée
   * pour le compagnon patient (A11) : jamais dessiné.
   */
  readonly authorType: string;
}

/** Un lien accepté entre deux nœuds rendus. */
export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  linkType: LinkTypeCode;
  directed: boolean;
  /** manual en V1 (ai_suggested, ai_confirmed : V2). */
  provenance: string;
  /** accepted dans un graphe en V1 ; proposed (V2) se dessine en pointillé. */
  status: string;
}

/** Nœuds de degré 1 d'un même type reliés au même voisin, regroupés au-delà de 150 nœuds. */
export interface GraphSuperNode {
  /** sn:{neighborId}:{type}, à renvoyer tel quel à POST …/graph/expand. */
  id: string;
  type: EntryType;
  count: number;
  dominantEmotion: string | null;
  memberIds: string[];
  neighborId: string;
}

export interface GraphView {
  nodes: GraphNode[];
  edges: GraphEdge[];
  superNodes: GraphSuperNode[];
  /** Des nœuds ont été regroupés ou retirés pour tenir en 150 (500 pour un dépliage). */
  truncated: boolean;
}

export interface Point {
  x: number;
  y: number;
}

/** Zoom et position du canevas, rangés dans le shell (B2 : « Onglet Graphe (zoom conservé) »). */
export interface GraphViewport {
  zoom: number;
  /** Décalage du repère : depuis le bord gauche de la zone, depuis son bord droit en arabe (canevas). */
  pan: Point;
}

/** Glisser un nœud sur un autre : source et cible du lien à poser. */
export interface LinkDrop {
  sourceId: string;
  targetId: string;
}

/** Zoom et position remontés par le canevas, avec la racine du graphe dessiné. */
export interface GraphViewportChange {
  key: string;
  viewport: GraphViewport;
}

/** Lecture d'un paramètre d'URL (ParamMap d'Angular, URLSearchParams). */
export interface ParamReader {
  get(name: string): string | null;
}

function list(value: string | null): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/** La requête du graphe depuis l'URL ; une valeur inconnue est ignorée (défaut). */
export function parseQuery(params: ParamReader): GraphQuery {
  const raw = params.get(GRAPH_PARAMS.root)?.trim() || null;
  const root = raw === ROOT_ALL ? null : raw;
  const depth = Number(params.get(GRAPH_PARAMS.depth));
  const period = params.get(GRAPH_PARAMS.period) as GraphPeriod | null;
  const reading = params.get(GRAPH_PARAMS.reading) as GraphReading | null;
  const direction = params.get(GRAPH_PARAMS.direction) as GraphDirection | null;
  return {
    root,
    depth: GRAPH_DEPTHS.includes(depth as GraphDepth) ? (depth as GraphDepth) : DEFAULT_DEPTH,
    linkTypes: unique(
      list(params.get(GRAPH_PARAMS.linkTypes)).filter((code): code is LinkTypeCode =>
        LINK_TYPE_CODES.includes(code as LinkTypeCode),
      ),
    ),
    types: unique(
      list(params.get(GRAPH_PARAMS.types)).filter((type): type is EntryType =>
        ENTRY_TYPES.includes(type as EntryType),
      ),
    ),
    period: period && GRAPH_PERIODS.includes(period) ? period : 'all',
    reading: reading && GRAPH_READINGS.includes(reading) ? reading : DEFAULT_READING,
    direction: direction && GRAPH_DIRECTIONS.includes(direction) ? direction : DEFAULT_DIRECTION,
    linkNames: params.get(GRAPH_PARAMS.linkNames) !== LINK_NAMES_OFF,
  };
}

/**
 * Les paramètres d'URL d'une requête, à fusionner (queryParamsHandling: 'merge') : null retire un
 * paramètre à sa valeur par défaut, pour une URL courte (?root=…&depth=… seulement si utiles). La
 * racine est toujours écrite (`all` pour tout le dossier) : sans elle, la page choisit la racine
 * par défaut.
 */
export function toQueryParams(query: GraphQuery): Record<string, string | null> {
  return {
    [GRAPH_PARAMS.root]: query.root ?? ROOT_ALL,
    [GRAPH_PARAMS.depth]: query.root && query.depth !== DEFAULT_DEPTH ? String(query.depth) : null,
    [GRAPH_PARAMS.linkTypes]: query.linkTypes.length ? query.linkTypes.join(',') : null,
    [GRAPH_PARAMS.types]: query.types.length ? query.types.join(',') : null,
    [GRAPH_PARAMS.period]: query.period !== 'all' ? query.period : null,
    [GRAPH_PARAMS.reading]: query.reading !== DEFAULT_READING ? query.reading : null,
    [GRAPH_PARAMS.direction]: query.direction !== DEFAULT_DIRECTION ? query.direction : null,
    [GRAPH_PARAMS.linkNames]: query.linkNames ? null : LINK_NAMES_OFF,
  };
}

/**
 * Les types de lien de la légende et du filtre (fiche 04, G Q85) : les types proposés, dans l'ordre
 * du catalogue, puis les types retirés de la saisie que le graphe du dossier a montrés (`seen`) ou
 * que le filtre retient (`selected`, depuis l'URL). Un type retiré absent du dossier n'apparaît pas.
 */
export function shownLinkTypes(
  active: readonly LinkTypeOption[],
  retired: readonly LinkTypeOption[],
  seen: readonly LinkTypeCode[],
  selected: readonly LinkTypeCode[],
): LinkTypeOption[] {
  return [
    ...active,
    ...retired.filter((type) => seen.includes(type.code) || selected.includes(type.code)),
  ];
}

/** Les types de lien déjà vus, plus ceux des arêtes d'un graphe reçu (sans doublon, ordre gardé). */
export function withSeenLinkTypes(
  seen: readonly LinkTypeCode[],
  edges: readonly Pick<GraphEdge, 'linkType'>[],
): LinkTypeCode[] {
  const next = [...seen];
  for (const edge of edges) if (!next.includes(edge.linkType)) next.push(edge.linkType);
  return next.length === seen.length ? (seen as LinkTypeCode[]) : next;
}

/** L'URL ne dit pas sur quoi centrer le graphe : la racine par défaut est à choisir (UX-B3). */
export function needsDefaultRoot(params: ParamReader): boolean {
  return !params.get(GRAPH_PARAMS.root)?.trim();
}

/** L'URL porte-t-elle au moins un paramètre du graphe ? (sinon : reprise de l'état rangé) */
export function hasGraphParams(params: ParamReader): boolean {
  return Object.values(GRAPH_PARAMS).some((name) => params.get(name) !== null);
}

export function sameQuery(a: GraphQuery, b: GraphQuery): boolean {
  const sameList = (x: readonly string[], y: readonly string[]) => {
    if (x.length !== y.length) return false;
    const sorted = [...y].sort();
    return [...x].sort().every((value, i) => value === sorted[i]);
  };
  return (
    a.root === b.root &&
    a.depth === b.depth &&
    a.period === b.period &&
    a.reading === b.reading &&
    a.direction === b.direction &&
    a.linkNames === b.linkNames &&
    sameList(a.linkTypes, b.linkTypes) &&
    sameList(a.types, b.types)
  );
}

/**
 * Ce qui change la requête au serveur : le filtre des types d'entrées, la lecture, le sens et le nom
 * des liens restent locaux.
 */
export function sameServerQuery(a: GraphQuery, b: GraphQuery): boolean {
  const local = {
    types: [],
    reading: DEFAULT_READING,
    direction: DEFAULT_DIRECTION,
    linkNames: true,
  };
  return sameQuery({ ...a, ...local }, { ...b, ...local });
}

const DAY_MS = 86_400_000;

/** Borne basse (from, ISO 8601 UTC) d'une période, à la minute près ; null pour `all`. */
export function periodFrom(period: GraphPeriod, now: Date): string | null {
  const days = { all: 0, '30d': 30, '90d': 90, '12m': 365 }[period];
  if (!days) return null;
  const from = new Date(now.getTime() - days * DAY_MS);
  from.setUTCSeconds(0, 0);
  return from.toISOString();
}

/** Clé du zoom mémorisé : une par racine. */
export function layoutKey(query: Pick<GraphQuery, 'root'>): string {
  return query.root ?? '*';
}

/**
 * Le graphe montré pour un filtre de types d'entrées (vide : tout) : nœuds des types retenus (la
 * racine reste toujours), arêtes entre nœuds montrés, super-nœuds des types retenus dont le voisin
 * est montré.
 */
export function visibleView(
  view: GraphView,
  types: readonly EntryType[],
  root: string | null,
): GraphView {
  if (!types.length) return view;
  const nodes = view.nodes.filter((node) => node.id === root || types.includes(node.type));
  const ids = new Set(nodes.map((node) => node.id));
  return {
    nodes,
    edges: view.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
    superNodes: view.superNodes.filter(
      (group) => types.includes(group.type) && ids.has(group.neighborId),
    ),
    truncated: view.truncated,
  };
}

/**
 * Remplace un super-nœud par ses membres (réponse de POST …/graph/expand) : les membres s'ajoutent
 * (sans doublon), les arêtes incidentes aussi quand leurs deux extrémités sont rendues ; le groupe
 * disparaît. Les nœuds déjà présents gardent leur distance.
 */
export function mergeExpansion(
  view: GraphView,
  superNodeId: string,
  expansion: GraphView,
): GraphView {
  const known = new Set(view.nodes.map((node) => node.id));
  const nodes = [...view.nodes, ...expansion.nodes.filter((node) => !known.has(node.id))];
  const ids = new Set(nodes.map((node) => node.id));
  const edgeIds = new Set(view.edges.map((edge) => edge.id));
  const edges = [
    ...view.edges,
    ...expansion.edges.filter(
      (edge) => !edgeIds.has(edge.id) && ids.has(edge.source) && ids.has(edge.target),
    ),
  ];
  return {
    nodes,
    edges,
    superNodes: view.superNodes.filter((group) => group.id !== superNodeId),
    truncated: view.truncated || expansion.truncated,
  };
}

/**
 * Au-delà de ce nombre de nœuds, les noms des liens se masquent (UX-B3) : ils ne se lisent plus et
 * chevauchent tout. Ceux du fil de l'entrée sélectionnée restent.
 */
export const LABELS_MAX_NODES = 60;

/** Le graphe est-il vide (aucun lien, aucun groupe) ? Une racine seule ne montre rien de relié. */
export function isEmptyGraph(view: GraphView): boolean {
  return view.edges.length === 0 && view.superNodes.length === 0;
}

/** Identifiant d'un super-nœud (sn:…), par opposition à celui d'une entrée (uuid). */
export function isSuperNodeId(id: string): boolean {
  return id.startsWith('sn:');
}

/**
 * Paramètre de la timeline qui la positionne sur une entrée (double-clic sur un nœud, « Voir dans
 * la timeline »). Même valeur que TIMELINE_FOCUS_PARAM de features/timeline : redéclarée ici parce
 * qu'importer l'index de la timeline tirerait sa page dans le morceau du graphe (vérifié par
 * graph.model.spec.ts).
 */
export const TIMELINE_FOCUS = 'focus';
