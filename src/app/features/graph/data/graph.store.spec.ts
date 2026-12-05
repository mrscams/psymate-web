import { TestBed } from '@angular/core/testing';

import { GraphApi } from './graph.api';
import { edge, expansion, graphView, superNode } from './graph.fixtures';
import { DEFAULT_QUERY, GraphQuery } from './graph.model';
import { GraphStore } from './graph.store';
import { LinkApi } from './link.api';
import { CATALOG, link, RETIRED_CATALOG, source } from './link.fixtures';

const serverError = { status: 500, code: 'INTERNAL_ERROR' };

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function setup(graph: Partial<Record<keyof GraphApi, unknown>> = {}, links: object = {}) {
  const graphApi = {
    neighbourhood: vi.fn().mockResolvedValue(graphView()),
    expand: vi.fn().mockResolvedValue(expansion()),
    emotionLabels: vi.fn().mockResolvedValue({ anxiety: 'Anxiété' }),
    ...graph,
  };
  const linkApi = {
    linkTypes: vi.fn().mockResolvedValue(CATALOG),
    retiredLinkTypes: vi.fn().mockResolvedValue(RETIRED_CATALOG),
    entry: vi.fn().mockResolvedValue(source({ id: 'e-feeling' })),
    linksOf: vi.fn().mockResolvedValue([link()]),
    ...links,
  };
  TestBed.configureTestingModule({
    providers: [
      GraphStore,
      { provide: GraphApi, useValue: graphApi },
      { provide: LinkApi, useValue: linkApi },
    ],
  });
  return { store: TestBed.inject(GraphStore), graphApi, linkApi };
}

const rooted: GraphQuery = { ...DEFAULT_QUERY, root: 'e-situation', depth: 3 };

describe('GraphStore', () => {
  it('load : le voisinage de la racine, le catalogue et les émotions', async () => {
    const { store, graphApi } = setup();
    await store.load('p-1', { ...rooted, linkTypes: ['worsens'], period: '30d' });
    await flush();
    expect(graphApi.neighbourhood).toHaveBeenCalledWith('p-1', {
      root: 'e-situation',
      depth: 3,
      linkTypes: ['worsens'],
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(store.graph().status).toBe('loaded');
    expect(store.counts()).toEqual({ nodes: 4, edges: 3 });
    expect(store.rootNode()?.title).toBe('Surcharge au travail');
    // Cinq types proposés (G Q85), dans l'ordre du catalogue ; les trois retirés sont lus à part.
    expect(store.catalog().data?.map((type) => type.code)).toEqual([
      'triggers',
      'treats',
      'worsens',
      'relieves',
      'co_occurs',
    ]);
    expect(store.retiredTypes().map((type) => type.code)).toEqual([
      'caused_by',
      'follows',
      'part_of',
    ]);
    expect(store.lineStyles()['treats']).toBe('double');
    expect(store.linkLabels()['co_occurs']).toBe('lié à');
    expect(store.emotionLabels()).toEqual({ anxiety: 'Anxiété' });
    expect(store.key()).toBe('e-situation');
  });

  it('sans lien ancien : la légende et le filtre ne montrent que les cinq types proposés', async () => {
    const { store } = setup();
    await store.load('p-1', rooted);
    await flush();
    expect(store.shownLinkTypes().map((type) => type.code)).toEqual([
      'triggers',
      'treats',
      'worsens',
      'relieves',
      'co_occurs',
    ]);
  });

  it.each([
    ['caused_by', 'est causé par', 'solid'],
    ['follows', 'fait suite à', 'thin'],
    ['part_of', 'fait partie de', 'thin'],
  ] as const)(
    'lien ancien %s : libellé et trait d’origine, type montré après les cinq proposés',
    async (code, label, line) => {
      const old = edge({ id: 'l-old', source: 'e-feeling', target: 'e-event', linkType: code });
      const { store } = setup({
        neighbourhood: vi.fn().mockResolvedValue(graphView({ edges: [...graphView().edges, old] })),
      });
      await store.load('p-1', rooted);
      await flush();
      expect(store.linkLabels()[code]).toBe(label);
      expect(store.lineStyles()[code]).toBe(line);
      expect(store.shownLinkTypes().map((type) => type.code)).toEqual([
        'triggers',
        'treats',
        'worsens',
        'relieves',
        'co_occurs',
        code,
      ]);
      // Jamais dans le catalogue des types proposés.
      expect(store.catalog().data?.some((type) => type.code === code)).toBe(false);
    },
  );

  it('un type retiré vu reste au filtre quand le filtre l’écarte ; un autre dossier l’oublie', async () => {
    const old = edge({ id: 'l-old', source: 'e-feeling', target: 'e-event', linkType: 'follows' });
    const neighbourhood = vi
      .fn()
      .mockResolvedValueOnce(graphView({ edges: [...graphView().edges, old] }))
      .mockResolvedValue(graphView());
    const { store } = setup({ neighbourhood });
    await store.load('p-1', rooted);
    await flush();
    // Filtre sur « aggrave » : le graphe relu n'a plus le lien ancien, le choix reste proposé.
    await store.load('p-1', { ...rooted, linkTypes: ['worsens'] });
    expect(store.graph().data?.edges.some((item) => item.linkType === 'follows')).toBe(false);
    expect(store.shownLinkTypes().map((type) => type.code)).toContain('follows');

    await store.load('p-2', DEFAULT_QUERY);
    expect(store.shownLinkTypes().map((type) => type.code)).not.toContain('follows');
    // Le catalogue, lui, est gardé d'un dossier à l'autre.
    expect(store.retiredTypes()).toHaveLength(3);
  });

  it('un type retiré filtré par l’URL est montré, même sans lien de ce type', async () => {
    const { store } = setup();
    await store.load('p-1', { ...rooted, linkTypes: ['part_of'] });
    await flush();
    expect(store.shownLinkTypes().map((type) => type.code)).toEqual([
      'triggers',
      'treats',
      'worsens',
      'relieves',
      'co_occurs',
      'part_of',
    ]);
  });

  it('types retirés illisibles : le catalogue passe en erreur, Réessayer relit les deux', async () => {
    const retiredLinkTypes = vi
      .fn()
      .mockRejectedValueOnce(serverError)
      .mockResolvedValue(RETIRED_CATALOG);
    const { store, linkApi } = setup({}, { retiredLinkTypes });
    await store.load('p-1', rooted);
    await flush();
    expect(store.catalog().status).toBe('error');
    await store.retryCatalog();
    expect(store.catalog().status).toBe('loaded');
    expect(linkApi.linkTypes).toHaveBeenCalledTimes(2);
    expect(store.retiredTypes()).toHaveLength(3);
  });

  it('filtre des types d’entrées : local, sans nouvelle requête', async () => {
    const { store, graphApi } = setup();
    await store.load('p-1', rooted);
    await store.load('p-1', { ...rooted, types: ['feeling'] });
    expect(graphApi.neighbourhood).toHaveBeenCalledTimes(1);
    expect(store.view()?.nodes.map((n) => n.id)).toEqual(['e-situation', 'e-feeling']);
    expect(store.counts()).toEqual({ nodes: 2, edges: 1 });
    // La profondeur, elle, relit le graphe.
    await store.load('p-1', { ...rooted, depth: 1 });
    expect(graphApi.neighbourhood).toHaveBeenCalledTimes(2);
  });

  it('erreur : le dernier graphe reste, Réessayer relit', async () => {
    const neighbourhood = vi
      .fn()
      .mockResolvedValueOnce(graphView())
      .mockRejectedValueOnce(serverError)
      .mockResolvedValueOnce(graphView({ edges: [] }));
    const { store } = setup({ neighbourhood });
    await store.load('p-1', rooted);
    await store.refresh();
    expect(store.graph().status).toBe('error');
    expect(store.graph().problem?.code).toBe('INTERNAL_ERROR');
    expect(store.graph().data?.edges).toHaveLength(3);
    await store.retry();
    expect(store.graph().status).toBe('loaded');
    expect(store.graph().data?.edges).toEqual([]);
  });

  it('erreur sans graphe précédent : 404 de la racine rangé tel quel', async () => {
    const { store } = setup({
      neighbourhood: vi.fn().mockRejectedValue({ status: 404, code: 'ENTRY_NOT_FOUND' }),
    });
    await store.load('p-1', rooted);
    expect(store.graph()).toMatchObject({ status: 'error', data: null });
    expect(store.graph().problem?.status).toBe(404);
  });

  it('seule la dernière réponse compte', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const neighbourhood = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(graphView({ edges: [] }));
    const { store } = setup({ neighbourhood });
    const first = store.load('p-1', rooted);
    await store.load('p-1', { ...rooted, depth: 1 });
    resolveFirst(graphView());
    await first;
    expect(store.graph().data?.edges).toEqual([]);
    expect(store.query().depth).toBe(1);
  });

  it('select : détail de l’entrée (entrée + liens), trois états ; un super-nœud n’a pas de détail', async () => {
    const entry = vi.fn().mockRejectedValueOnce(serverError).mockResolvedValue(source());
    const { store, linkApi } = setup({}, { entry });
    await store.load('p-1', rooted);
    store.select('e-feeling');
    expect(store.detail().status).toBe('loading');
    await flush();
    expect(store.detail().status).toBe('error');
    await store.retryDetail();
    expect(store.detail().data?.links).toEqual([link()]);
    expect(linkApi.linksOf).toHaveBeenCalledWith('e-feeling');
    expect(store.selectedNode()?.id).toBe('e-feeling');

    store.select('sn:e-situation:feeling');
    expect(store.detail().status).toBe('idle');
    store.select(null);
    expect(store.selectedNode()).toBeNull();
  });

  it('expandGroup : les membres remplacent le super-nœud, redéplié après une relecture', async () => {
    const withGroup = graphView({ superNodes: [superNode()], truncated: true });
    const { store, graphApi } = setup({
      neighbourhood: vi.fn().mockResolvedValue(withGroup),
    });
    await store.load('p-1', rooted);
    store.select('sn:e-situation:feeling');
    expect(store.selectedGroup()?.count).toBe(3);
    expect(store.counts()).toEqual({ nodes: 5, edges: 3 });

    expect(await store.expandGroup('sn:e-situation:feeling')).toBe(true);
    expect(graphApi.expand).toHaveBeenCalledWith('p-1', 'sn:e-situation:feeling');
    expect(store.graph().data?.superNodes).toEqual([]);
    expect(store.counts()).toEqual({ nodes: 7, edges: 6 });
    expect(store.selectedId()).toBeNull();
    expect(store.expanded()).toEqual(['sn:e-situation:feeling']);

    await store.refresh();
    expect(graphApi.expand).toHaveBeenCalledTimes(2);
    expect(store.counts()).toEqual({ nodes: 7, edges: 6 });
  });

  it('expandGroup : 404 SUPER_NODE_NOT_FOUND → problème rangé et graphe relu', async () => {
    const { store, graphApi } = setup({
      neighbourhood: vi.fn().mockResolvedValue(graphView({ superNodes: [superNode()] })),
      expand: vi.fn().mockRejectedValue({ status: 404, code: 'SUPER_NODE_NOT_FOUND' }),
    });
    await store.load('p-1', rooted);
    expect(await store.expandGroup('sn:e-situation:feeling')).toBe(false);
    expect(store.expandProblem()?.code).toBe('SUPER_NODE_NOT_FOUND');
    expect(graphApi.neighbourhood).toHaveBeenCalledTimes(2);
  });

  it('refresh : une sélection disparue est oubliée', async () => {
    const neighbourhood = vi
      .fn()
      .mockResolvedValueOnce(graphView())
      .mockResolvedValueOnce(graphView({ nodes: graphView().nodes.slice(0, 1), edges: [] }));
    const { store } = setup({ neighbourhood });
    await store.load('p-1', rooted);
    store.select('e-feeling');
    await store.refresh();
    expect(store.selectedId()).toBeNull();
  });

  it('zoom par racine ; snapshot puis restore sans rien déplacer', async () => {
    const { store, graphApi } = setup();
    await store.load('p-1', rooted);
    store.rememberViewport('e-situation', { zoom: 1.5, pan: { x: 10, y: 20 } });
    expect(store.currentViewport()).toEqual({ zoom: 1.5, pan: { x: 10, y: 20 } });
    store.select('e-feeling');
    await flush();

    const snapshot = store.snapshot();
    expect(snapshot).toMatchObject({
      patientId: 'p-1',
      query: rooted,
      selectedId: 'e-feeling',
      viewports: { 'e-situation': { zoom: 1.5 } },
    });

    TestBed.resetTestingModule();
    const again = setup();
    await again.store.restore(snapshot!);
    expect(again.store.currentViewport()?.zoom).toBe(1.5);
    expect(again.store.selectedId()).toBe('e-feeling');
    expect(again.store.graph().data?.nodes).toHaveLength(4);
    expect(again.store.seenLinkTypes()).toEqual(['worsens', 'triggers', 'treats']);
    // Relu en arrière-plan sans vider.
    expect(again.graphApi.neighbourhood).toHaveBeenCalledTimes(1);
    expect(graphApi.neighbourhood).toHaveBeenCalledTimes(1);

    again.store.forgetLayout('e-situation');
    expect(again.store.currentViewport()).toBeNull();
  });

  it('autre racine : la clé du canevas suit le graphe reçu, pas la requête en cours', async () => {
    let resolveSecond: (value: unknown) => void = () => undefined;
    const neighbourhood = vi
      .fn()
      .mockResolvedValueOnce(graphView())
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    const { store } = setup({ neighbourhood });
    await store.load('p-1', rooted);
    store.rememberViewport('e-situation', { zoom: 2, pan: { x: 0, y: 0 } });
    const pending = store.load('p-1', { ...rooted, root: 'e-med' });
    expect(store.key()).toBe('e-situation');
    expect(store.currentViewport()?.zoom).toBe(2);
    resolveSecond(graphView());
    await pending;
    expect(store.key()).toBe('e-med');
    expect(store.currentViewport()).toBeNull();
  });

  it('racine par défaut : la situation en cours la plus liée ; null si la synthèse échoue', async () => {
    const { store, graphApi } = setup({
      defaultRoot: vi.fn().mockResolvedValueOnce('e-situation').mockRejectedValue(serverError),
    });
    await store.load('p-1', rooted);
    expect(await store.resolveDefaultRoot('p-2')).toBe('e-situation');
    expect(graphApi.defaultRoot).toHaveBeenCalledWith('p-2');
    // Un autre dossier : l'état repart de zéro, le bloc graphe attend sa lecture.
    expect(store.patientId()).toBe('p-2');
    expect(store.graph().status).toBe('idle');
    expect(await store.resolveDefaultRoot('p-2')).toBeNull();
    await store.load('p-2', DEFAULT_QUERY);
    expect(graphApi.neighbourhood).toHaveBeenLastCalledWith(
      'p-2',
      expect.objectContaining({ root: null }),
    );
  });

  it('« Centré sur » : recherche dans tout le dossier, trois états, rien sans texte', async () => {
    const found = [{ ...source({ id: 'e-far' }) }];
    const targets = vi
      .fn()
      .mockResolvedValueOnce(found)
      .mockRejectedValueOnce(serverError)
      .mockReturnValueOnce(new Promise(() => undefined));
    const { store } = setup({}, { targets });
    await store.load('p-1', rooted);
    await store.searchRoots('  ');
    expect(targets).not.toHaveBeenCalled();
    expect(store.rootSearch().status).toBe('idle');
    await store.searchRoots('loin');
    expect(targets).toHaveBeenCalledWith('p-1', { q: 'loin', type: null });
    expect(store.rootSearch().data?.map((entry) => entry.id)).toEqual(['e-far']);
    await store.searchRoots('autre');
    expect(store.rootSearch().status).toBe('error');
    void store.searchRoots('encore');
    expect(store.rootSearch().status).toBe('loading');
    await store.searchRoots('');
    expect(store.rootSearch().status).toBe('idle');
  });

  it('un autre dossier repart de zéro', async () => {
    const { store } = setup();
    await store.load('p-1', rooted);
    store.rememberViewport('e-situation', { zoom: 2, pan: { x: 0, y: 0 } });
    store.select('e-feeling');
    await store.load('p-2', DEFAULT_QUERY);
    expect(store.patientId()).toBe('p-2');
    expect(store.viewports()).toEqual({});
    expect(store.selectedId()).toBeNull();
  });

  it('refresh : les libellés d’émotions sont relus (émotion personnalisée créée en notant)', async () => {
    const emotionLabels = vi.fn().mockResolvedValue({ anxiety: 'Anxiété' });
    const { store } = setup({ emotionLabels });
    await store.load('p-1', rooted);
    emotionLabels.mockResolvedValue({ anxiety: 'Anxiété', 'custom-relief': 'Soulagement' });
    await store.refresh();
    await Promise.resolve();
    expect(emotionLabels).toHaveBeenCalledTimes(2);
    expect(store.emotionLabels()['custom-relief']).toBe('Soulagement');
  });
});
