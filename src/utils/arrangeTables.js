import {
  tableColorStripHeight,
  tableFieldHeight,
  tableHeaderHeight,
} from "../data/constants";

export function arrangeTables(diagram) {
  let maxHeight = -1;
  const tableWidth = 200;
  const gapX = 54;
  const gapY = 40;
  diagram.tables.forEach((table, i) => {
    if (i < diagram.tables.length / 2) {
      table.x = i * tableWidth + (i + 1) * gapX;
      table.y = gapY;
      const height =
        table.fields.length * tableFieldHeight +
        tableHeaderHeight +
        tableColorStripHeight;
      maxHeight = Math.max(height, maxHeight);
    } else {
      const index = diagram.tables.length - i - 1;
      table.x = index * tableWidth + (index + 1) * gapX;
      table.y = maxHeight + 2 * gapY;
    }
  });
}

const barycentricPass = (layers, getNeighborLayer, positions) => {
  for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
    const layer = layers[layerIndex];
    layer.sort((a, b) => {
      const aNeighbors = getNeighborLayer(a, layerIndex);
      const bNeighbors = getNeighborLayer(b, layerIndex);
      const aPos =
        aNeighbors.length === 0
          ? positions.get(a)
          : aNeighbors.reduce((acc, n) => acc + positions.get(n), 0) /
            aNeighbors.length;
      const bPos =
        bNeighbors.length === 0
          ? positions.get(b)
          : bNeighbors.reduce((acc, n) => acc + positions.get(n), 0) /
            bNeighbors.length;
      if (aPos === bPos) return String(a).localeCompare(String(b));
      return aPos - bPos;
    });
    layer.forEach((id, i) => positions.set(id, i));
  }
};

const countCrossings = (layers, edges, layerById) => {
  let crossings = 0;
  for (let layerIndex = 0; layerIndex < layers.length - 1; layerIndex++) {
    const topPositions = new Map(
      layers[layerIndex].map((id, i) => [id, i]),
    );
    const bottomPositions = new Map(
      layers[layerIndex + 1].map((id, i) => [id, i]),
    );
    const adjacentEdges = edges
      .filter(([a, b]) => {
        const la = layerById.get(a);
        const lb = layerById.get(b);
        return (
          (la === layerIndex && lb === layerIndex + 1) ||
          (lb === layerIndex && la === layerIndex + 1)
        );
      })
      .map(([a, b]) => {
        if (layerById.get(a) === layerIndex) {
          return [topPositions.get(a), bottomPositions.get(b)];
        }
        return [topPositions.get(b), bottomPositions.get(a)];
      });

    for (let i = 0; i < adjacentEdges.length; i++) {
      for (let j = i + 1; j < adjacentEdges.length; j++) {
        const [aTop, aBottom] = adjacentEdges[i];
        const [bTop, bBottom] = adjacentEdges[j];
        if ((aTop - bTop) * (aBottom - bBottom) < 0) {
          crossings++;
        }
      }
    }
  }
  return crossings;
};

const getTableHeight = (table) =>
  table.fields.length * tableFieldHeight + tableHeaderHeight + tableColorStripHeight;

export function autoArrangeTables(
  diagram,
  { tableWidth = 200, gapX = 80, gapY = 48, iterations = 8 } = {},
) {
  if (!diagram?.tables?.length) return;

  const tableById = new Map(diagram.tables.map((t) => [t.id, t]));
  const edges = (diagram.relationships || [])
    .map((r) => [r.startTableId, r.endTableId])
    .filter(([a, b]) => a !== b && tableById.has(a) && tableById.has(b));

  if (edges.length === 0) {
    arrangeTables(diagram);
    return;
  }

  const adjacency = new Map(diagram.tables.map((t) => [t.id, new Set()]));
  edges.forEach(([a, b]) => {
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  });

  const visited = new Set();
  const components = [];
  diagram.tables.forEach((table) => {
    if (visited.has(table.id)) return;
    const queue = [table.id];
    const component = [];
    visited.add(table.id);
    while (queue.length > 0) {
      const cur = queue.shift();
      component.push(cur);
      adjacency.get(cur).forEach((neighbor) => {
        if (visited.has(neighbor)) return;
        visited.add(neighbor);
        queue.push(neighbor);
      });
    }
    components.push(component);
  });

  const sortedComponents = components.sort((a, b) => b.length - a.length);
  let yOffset = gapY;

  sortedComponents.forEach((component) => {
    const degree = new Map(component.map((id) => [id, adjacency.get(id).size]));
    const root = component
      .slice()
      .sort((a, b) => degree.get(b) - degree.get(a) || String(a).localeCompare(String(b)))[0];

    const layerById = new Map([[root, 0]]);
    const bfs = [root];
    while (bfs.length > 0) {
      const cur = bfs.shift();
      const curLayer = layerById.get(cur);
      adjacency.get(cur).forEach((neighbor) => {
        if (layerById.has(neighbor)) return;
        layerById.set(neighbor, curLayer + 1);
        bfs.push(neighbor);
      });
    }

    component.forEach((id) => {
      if (!layerById.has(id)) layerById.set(id, 0);
    });

    const layerCount = Math.max(...layerById.values()) + 1;
    const layers = Array.from({ length: layerCount }, () => []);
    component.forEach((id) => layers[layerById.get(id)].push(id));
    layers.forEach((layer) =>
      layer.sort((a, b) => degree.get(b) - degree.get(a) || String(a).localeCompare(String(b))),
    );

    let bestLayers = layers.map((l) => [...l]);
    let positions = new Map();
    layers.forEach((layer) => layer.forEach((id, i) => positions.set(id, i)));
    let bestCrossings = countCrossings(layers, edges, layerById);

    for (let iter = 0; iter < iterations; iter++) {
      barycentricPass(
        layers.slice(1),
        (id, idx) => {
          const actualLayer = idx + 1;
          return [...adjacency.get(id)].filter(
            (neighbor) => layerById.get(neighbor) === actualLayer - 1,
          );
        },
        positions,
      );
      barycentricPass(
        layers.slice(0, -1).reverse(),
        (id, idx) => {
          const actualLayer = layerCount - idx - 2;
          return [...adjacency.get(id)].filter(
            (neighbor) => layerById.get(neighbor) === actualLayer + 1,
          );
        },
        positions,
      );

      const currentCrossings = countCrossings(layers, edges, layerById);
      if (currentCrossings < bestCrossings) {
        bestCrossings = currentCrossings;
        bestLayers = layers.map((l) => [...l]);
      }
    }

    const placed = new Map();
    let componentMaxY = yOffset;
    bestLayers.forEach((layer, layerIndex) => {
      let localY = yOffset;
      layer.forEach((tableId) => {
        const table = tableById.get(tableId);
        placed.set(tableId, {
          x: gapX + layerIndex * (tableWidth + gapX),
          y: localY,
        });
        localY += getTableHeight(table) + gapY;
      });
      componentMaxY = Math.max(componentMaxY, localY);
    });

    component.forEach((tableId) => {
      const table = tableById.get(tableId);
      const nextPos = placed.get(tableId);
      table.x = nextPos.x;
      table.y = nextPos.y;
    });
    yOffset = componentMaxY + gapY * 2;
  });
}
