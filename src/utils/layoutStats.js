import { getTableHeight } from "./utils";

const EPSILON = 1e-6;

const nearlyEqual = (a, b) => Math.abs(a - b) <= EPSILON;

const samePoint = (a, b) =>
  nearlyEqual(a.x, b.x) && nearlyEqual(a.y, b.y);

const orientation = (a, b, c) => {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  if (nearlyEqual(value, 0)) return 0;
  return value > 0 ? 1 : 2;
};

const onSegment = (a, b, c) =>
  b.x <= Math.max(a.x, c.x) + EPSILON &&
  b.x + EPSILON >= Math.min(a.x, c.x) &&
  b.y <= Math.max(a.y, c.y) + EPSILON &&
  b.y + EPSILON >= Math.min(a.y, c.y);

const segmentsIntersect = (p1, q1, p2, q2) => {
  if (
    samePoint(p1, p2) ||
    samePoint(p1, q2) ||
    samePoint(q1, p2) ||
    samePoint(q1, q2)
  ) {
    return false;
  }

  const o1 = orientation(p1, q1, p2);
  const o2 = orientation(p1, q1, q2);
  const o3 = orientation(p2, q2, p1);
  const o4 = orientation(p2, q2, q1);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(p1, p2, q1)) return true;
  if (o2 === 0 && onSegment(p1, q2, q1)) return true;
  if (o3 === 0 && onSegment(p2, p1, q2)) return true;
  if (o4 === 0 && onSegment(p2, q1, q2)) return true;
  return false;
};

const maxDepthFromNode = (startNodeId, adjacency) => {
  const queue = [[startNodeId, 0]];
  const visited = new Set([startNodeId]);
  let maxDepth = 0;

  while (queue.length > 0) {
    const [nodeId, depth] = queue.shift();
    maxDepth = Math.max(maxDepth, depth);
    adjacency.get(nodeId).forEach((neighborId) => {
      if (visited.has(neighborId)) return;
      visited.add(neighborId);
      queue.push([neighborId, depth + 1]);
    });
  }

  return maxDepth;
};

export const getLayoutStats = (
  tables,
  relationships,
  tableWidth,
  showComments,
) => {
  const tableCount = tables.length;
  const idToTable = new Map(tables.map((table) => [table.id, table]));
  const validEdges = relationships
    .map((relationship) => [relationship.startTableId, relationship.endTableId])
    .filter(([a, b]) => a !== b && idToTable.has(a) && idToTable.has(b));
  const relationshipCount = validEdges.length;

  const adjacency = new Map(tables.map((table) => [table.id, new Set()]));
  validEdges.forEach(([a, b]) => {
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  });

  const visited = new Set();
  let connectedComponents = 0;
  let maxDepth = 0;

  tables.forEach((table) => {
    if (visited.has(table.id)) return;
    connectedComponents++;

    const queue = [table.id];
    visited.add(table.id);
    while (queue.length > 0) {
      const nodeId = queue.shift();
      maxDepth = Math.max(maxDepth, maxDepthFromNode(nodeId, adjacency));
      adjacency.get(nodeId).forEach((neighborId) => {
        if (visited.has(neighborId)) return;
        visited.add(neighborId);
        queue.push(neighborId);
      });
    }
  });

  const edgeSegments = validEdges.map(([a, b]) => {
    const tableA = idToTable.get(a);
    const tableB = idToTable.get(b);
    const centerA = {
      x: tableA.x + tableWidth / 2,
      y: tableA.y + getTableHeight(tableA, tableWidth, showComments) / 2,
    };
    const centerB = {
      x: tableB.x + tableWidth / 2,
      y: tableB.y + getTableHeight(tableB, tableWidth, showComments) / 2,
    };
    return {
      a,
      b,
      p1: centerA,
      q1: centerB,
    };
  });

  let crossingCount = 0;
  for (let i = 0; i < edgeSegments.length; i++) {
    for (let j = i + 1; j < edgeSegments.length; j++) {
      const segmentA = edgeSegments[i];
      const segmentB = edgeSegments[j];
      if (
        segmentA.a === segmentB.a ||
        segmentA.a === segmentB.b ||
        segmentA.b === segmentB.a ||
        segmentA.b === segmentB.b
      ) {
        continue;
      }

      if (
        segmentsIntersect(
          segmentA.p1,
          segmentA.q1,
          segmentB.p1,
          segmentB.q1,
        )
      ) {
        crossingCount++;
      }
    }
  }

  const maxPossibleEdges =
    tableCount > 1 ? (tableCount * (tableCount - 1)) / 2 : 0;
  const density = maxPossibleEdges === 0 ? 0 : relationshipCount / maxPossibleEdges;

  return {
    tableCount,
    relationshipCount,
    connectedComponents,
    maxDepth,
    crossingCount,
    density,
  };
};
