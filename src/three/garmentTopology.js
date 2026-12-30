/**
 * Inspect garment topology after identifying
 * coincident vertices at UV seams.
 *
 * Coordinates are expressed in metres.
 */

export function inspectGarmentTopology(
  geometry,
  tolerance = 1e-6
) {
  const position = geometry?.getAttribute('position');
  const index = geometry?.getIndex();

  if (
    !position ||
    position.itemSize !== 3 ||
    !index ||
    index.count % 3 !== 0 ||
    !Number.isFinite(tolerance) ||
    tolerance <= 0
  ) {
    throw new Error('Invalid garment geometry');
  }

  const welded = new Map();
  const vertexIds = [];
  const edges = new Map();
  const adjacency = new Map();
  const boundary = new Map();

  let degenerateFaces = 0;
  let duplicateFaces = 0;

  const faces = new Set();

  for (let i = 0; i < position.count; i++) {
    const coordinates = [
      position.getX(i),
      position.getY(i),
      position.getZ(i),
    ];

    if (!coordinates.every(Number.isFinite)) {
      throw new Error('Non-finite garment vertex');
    }

    const key = coordinates
      .map(value => Math.round(value / tolerance))
      .join(':');

    if (!welded.has(key)) {
      welded.set(key, welded.size);
    }

    vertexIds.push(welded.get(key));
  }

  function connect(graph, a, b) {
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());

    graph.get(a).add(b);
    graph.get(b).add(a);
  }

  function addEdge(a, b) {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;

    if (!edges.has(key)) {
      edges.set(key, {
        a: Math.min(a, b),
        b: Math.max(a, b),
        count: 0,
        direction: 0,
      });
    }

    const edge = edges.get(key);

    edge.count++;
    edge.direction += a < b ? 1 : -1;

    connect(adjacency, a, b);
  }

  for (let i = 0; i < index.count; i += 3) {
    const raw = [
      index.getX(i),
      index.getX(i + 1),
      index.getX(i + 2),
    ];

    if (raw.some(id =>
      !Number.isInteger(id) ||
      id < 0 ||
      id >= position.count
    )) {
      throw new Error('Invalid triangle index');
    }

    const [a, b, c] = raw.map(id => vertexIds[id]);

    const [p, q, r] = raw.map(id => [
      position.getX(id),
      position.getY(id),
      position.getZ(id),
    ]);

    const u = q.map((value, j) => value - p[j]);
    const v = r.map((value, j) => value - p[j]);

    const areaVector = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];

    if (
      a === b ||
      b === c ||
      c === a ||
      Math.hypot(...areaVector) < tolerance ** 2
    ) {
      degenerateFaces++;
      continue;
    }

    const faceKey = [a, b, c]
      .sort((x, y) => x - y)
      .join(':');

    if (faces.has(faceKey)) {
      duplicateFaces++;
    }

    faces.add(faceKey);

    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }

  let nonManifoldEdges = 0;
  let inconsistentWindingEdges = 0;
  let boundaryEdges = 0;

  for (const edge of edges.values()) {
    if (edge.count > 2) nonManifoldEdges++;

    if (edge.count === 2 && edge.direction !== 0) {
      inconsistentWindingEdges++;
    }

    if (edge.count === 1) {
      boundaryEdges++;
      connect(boundary, edge.a, edge.b);
    }
  }

  function components(graph) {
    const visited = new Set();
    const groups = [];

    for (const start of graph.keys()) {
      if (visited.has(start)) continue;

      const stack = [start];
      const group = [];

      visited.add(start);

      while (stack.length) {
        const current = stack.pop();

        group.push(current);

        for (const next of graph.get(current)) {
          if (!visited.has(next)) {
            visited.add(next);
            stack.push(next);
          }
        }
      }

      groups.push(group);
    }

    return groups;
  }

  const connectedComponents =
    components(adjacency).length;

  const boundaryComponents = components(boundary);

  const boundaryLoops = boundaryComponents.filter(
    group => group.every(
      id => boundary.get(id).size === 2
    )
  ).length;

  const invalidBoundaryComponents =
    boundaryComponents.length - boundaryLoops;

  return {
    originalVertices: position.count,
    weldedVertices: welded.size,
    usedVertices: adjacency.size,
    unusedWeldedVertices:
      welded.size - adjacency.size,
    uniqueFaces: faces.size,
    edges: edges.size,
    connectedComponents,
    boundaryEdges,
    boundaryLoops,
    invalidBoundaryComponents,
    nonManifoldEdges,
    inconsistentWindingEdges,
    degenerateFaces,
    duplicateFaces,
    eulerCharacteristic:
      adjacency.size - edges.size + faces.size,
  };
}

export function isTrouserTopology(report) {
  return (
    report.connectedComponents === 1 &&
    report.boundaryLoops === 3 &&
    report.invalidBoundaryComponents === 0 &&
    report.nonManifoldEdges === 0 &&
    report.inconsistentWindingEdges === 0 &&
    report.degenerateFaces === 0 &&
    report.duplicateFaces === 0 &&
    report.unusedWeldedVertices === 0 &&
    report.eulerCharacteristic === -1
  );
}
