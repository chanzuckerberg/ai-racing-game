import {notNullish} from '../../../utils/miscUtils';
import {fastSigmoid as sigmoid} from '../../../utils/mathUtils';

export type Connection = {
  fromId: number;
  toId: number;
  weight: number;
};

export type Node = {
  nodeId: number;
  /**
   * The first layer of nodes (0) is the input layer, the last layer
   * is the output layer, and layers in between are "hidden" layers.
   */
  layer: number;
  /**
   * Connections are stored on the "to" node, not the "from" node.
   */
  incoming: Connection[];
  bias: number;
};

export type BespokeNeuralNetworkConfig = {
  inputSize: number;
  outputSize: number;
  /** The maximum number of hidden layers. */
  hiddenLayers: number;
} & (
  | {
      // `allNodes` is mutually exclusive with `layerSizes` and `connectLayers`.
      // TODO: Also make `inputSize` and `outputSize` mutually exclusive with `allNodes`?
      allNodes: (Node | null)[];
      hiddenLayerSizes?: undefined;
      connectionDensity?: undefined;
    }
  | {
      allNodes?: undefined;
      /** The initial size of each hidden layer. */
      hiddenLayerSizes: number[] | null;
      /** The rough initial portion of connections filled. */
      connectionDensity: number;
    }
);

export class BespokeNeuralNetwork {
  readonly inputSize: number;
  readonly outputSize: number;
  readonly hiddenLayers: number;
  private outputNodes: Node[];
  allNodes: (Node | null)[];
  private nodeCount: number;
  private connectionCount: number;
  private lastLayer: number;

  constructor(input: BespokeNeuralNetworkConfig) {
    const {inputSize, outputSize, hiddenLayers, allNodes} = input;
    this.inputSize = inputSize;
    this.outputSize = outputSize;
    this.hiddenLayers = hiddenLayers;
    this.lastLayer = hiddenLayers + 1;
    if (allNodes != null) {
      // If allNodes is provided, make a deep copy of it.
      [this.allNodes, this.outputNodes] = this.initializeFromAllNodes(allNodes);
    } else {
      [this.allNodes, this.outputNodes] = this.initializeFromLayerSizes(input);
    }
    this.nodeCount = this.allNodes.reduce(
      (acc, node) => acc + (node != null ? 1 : 0),
      0,
    );
    this.connectionCount = this.allNodes.reduce(
      (acc, node) => acc + (node?.incoming.length ?? 0),
      0,
    );
  }

  private initializeFromAllNodes(allNodesSource: (Node | null)[]) {
    const allNodes = allNodesSource.map(
      (node) =>
        node && {
          ...node,
          incoming: node.incoming.map((connection) => ({...connection})),
        },
    );
    const outputNodes = allNodes.filter(
      ((node) => node?.layer === this.lastLayer) as (
        node: Node | null,
      ) => node is Node,
    );
    return [allNodes, outputNodes] as const;
  }

  private initializeFromLayerSizes(config: {
    inputSize: number;
    outputSize: number;
    hiddenLayers: number;
    hiddenLayerSizes?: number[] | null;
    connectionDensity: number;
  }) {
    const {
      inputSize,
      outputSize,
      hiddenLayers,
      hiddenLayerSizes,
      connectionDensity,
    } = config;
    const fixedHiddenLayerSizes = hiddenLayerSizes ?? [];
    fixedHiddenLayerSizes.length = hiddenLayers;
    const layerSizes = [inputSize, ...fixedHiddenLayerSizes, outputSize];
    const allNodes: Node[] = [];
    let lastLayerNodes: Node[] = [];
    let nodeCount = 0;
    for (let layer = 0; layer <= layerSizes.length; layer++) {
      const layerSize = layerSizes[layer] ?? 0;
      if (layerSize === 0) {
        continue;
      }
      // Input nodes are first in the list of all nodes, then output
      // nodes, then hidden nodes.
      //
      // IMPORTANT: Some of the code depends on this order.
      const idOffset =
        layer == 0
          ? 0 // Input layer goes first.
          : layer == layerSizes.length - 1
          ? inputSize // Output layer goes right after input layer.
          : outputSize + nodeCount; // Hidden layers leave space for output layer.
      const layerNodes: Node[] = [];
      for (let nodeId = idOffset; nodeId < idOffset + layerSize; nodeId++) {
        const node = {
          nodeId,
          layer,
          bias: 0,
          incoming: lastLayerNodes
            .filter(() => Math.random() < connectionDensity)
            .map((fromNode) => ({
              fromId: fromNode.nodeId,
              toId: nodeId,
              weight: this.getInitialWeight(),
            })),
        };
        nodeCount += 1;
        layerNodes.push(node);
        allNodes[nodeId] = node;
      }
      lastLayerNodes = layerNodes;
    }
    return [allNodes, lastLayerNodes] as const;
  }

  clone() {
    const {inputSize, outputSize, hiddenLayers, allNodes} = this;
    return new BespokeNeuralNetwork({
      inputSize,
      outputSize,
      hiddenLayers,
      allNodes,
    });
  }

  toJson() {
    const {inputSize, outputSize, hiddenLayers, allNodes} = this;
    return {inputSize, outputSize, hiddenLayers, allNodes};
  }

  getNodeCount() {
    return this.nodeCount;
  }

  getConnectionCount() {
    return this.connectionCount;
  }

  isInputNode(nodeId: number) {
    return nodeId < this.inputSize;
  }

  isOutputNode(nodeId: number) {
    return (
      nodeId >= this.inputSize && nodeId < this.inputSize + this.outputSize
    );
  }

  isHiddenNode(nodeId: number) {
    return nodeId >= this.inputSize + this.outputSize;
  }

  calculateOutputs(inputs: number[]): number[] {
    // Since this function is performance-critical, this code supports two
    // versions of it to allow for performance testing.
    if (globalNeuralNetworkConfig.calculationMode === 0) {
      return this.calculateOutputs_new(inputs);
    } else {
      return this.calculateOutputs_old(inputs);
    }
  }

  calculateOutputs_old(inputs: number[]): number[] {
    const nodeValues = [...inputs];
    return this.outputNodes.map((node) =>
      this.calculateNodeValue(node, nodeValues),
    );
  }

  calculateOutputs_new(inputs: number[]): number[] {
    // `new Array` and `splice` makes the overall function maybe 2% faster than:
    // const nodeValues = [...inputs];
    const nodeValues = new Array(this.allNodes.length);
    nodeValues.splice(0, inputs.length, ...inputs);
    return this.outputNodes.map((node) =>
      this.calculateNodeValue(node, nodeValues),
    );
  }

  private calculateNodeValue(node: Node, nodeValues: number[]): number {
    if (nodeValues[node.nodeId] != null) {
      return nodeValues[node.nodeId];
    }
    // totalInput is the sum of all node values from incoming
    // connections, each multiplied by the connection weight.
    const totalInput = node.incoming.reduce((acc, connection) => {
      const fromNode = this.allNodes[connection.fromId];
      const value =
        fromNode == null || connection.weight === 0
          ? 0
          : this.calculateNodeValue(fromNode, nodeValues) * connection.weight;
      return acc + value;
    }, node.bias);
    // All nodes are "sigmoid" nodes, which takes an input in the
    // range -infinity to +infinity and scales it to an output in
    // the range 0 to 1.
    const nodeValue = sigmoid(totalInput);
    nodeValues[node.nodeId] = nodeValue;
    return nodeValue;
  }

  mutateWeights(rate: number, factor: number) {
    for (const node of this.allNodes) {
      for (const connection of node?.incoming ?? []) {
        if (Math.random() < rate) {
          connection.weight += (Math.random() - 0.5) * factor;
        }
      }
    }
  }

  mutateBiases(rate: number, factor: number) {
    for (const node of this.allNodes) {
      if (node != null && Math.random() < rate) {
        node.bias += (Math.random() - 0.5) * factor;
      }
    }
  }

  addRandomNode() {
    // Find a connection that can be split-- that is, it connects two
    // nodes that are not in adjacent layers.
    const existingConnection = this.pickSplittableConnection();
    if (existingConnection == null) {
      return null;
    }
    const toNode = this.allNodes[existingConnection.toId];
    const fromNode = this.allNodes[existingConnection.fromId];
    // Neither node on each end of the connection should be null, but
    // the types don't guarantee it.
    if (toNode == null || fromNode == null) {
      return null;
    }
    // Choose a random layer between the two nodes.
    const newNodeLayer =
      fromNode.layer +
      1 +
      Math.floor(Math.random() * (toNode.layer - fromNode.layer - 1));
    // Create a new node that splits the connection. The existing
    // connection becomes the downstream connection, and a new
    // connection is created upstream of the new node.
    const newNode = {
      nodeId: this.allNodes.length,
      layer: newNodeLayer,
      bias: 0,
      incoming: [
        {
          fromId: existingConnection.fromId,
          toId: this.allNodes.length,
          weight: this.getInitialWeight(),
        },
      ],
    };
    this.allNodes.push(newNode);
    existingConnection.fromId = newNode.nodeId;
    this.nodeCount += 1;
    this.connectionCount += 1;
    return existingConnection;
  }

  removeRandomNode() {
    const node = this.pickRandomNode(
      (node) => node.layer > 0 && node.layer < this.lastLayer,
    );
    if (node == null) {
      return null;
    }
    this.removeNode(node);
    return node;
  }

  removeNode(node: Node) {
    this.connectionCount -= node.incoming.length;
    // Remove all incoming connections on other nodes that come from
    // this node.
    for (const otherNode of this.allNodes) {
      if (otherNode != null) {
        const oldCount = otherNode.incoming.length;
        otherNode.incoming = otherNode.incoming.filter(
          (connection) => connection.fromId !== node.nodeId,
        );
        // There should be no more than one connection from one node to
        // another, but handle the case where there are more anyway.
        this.connectionCount -= oldCount - otherNode.incoming.length;
      }
    }
    this.allNodes[node.nodeId] = null;
    this.nodeCount -= 1;
  }

  addRandomConnection() {
    // Find how many upstream nodes are available for each layer. If
    // node has fewer incoming connections than the number of nodes
    // in upstream layers, it can accept a new connection.
    const nodeCntPerLayer = this.allNodes.reduce((acc, node) => {
      if (node != null) {
        acc[node.layer] = (acc[node.layer] ?? 0) + 1;
      }
      return acc;
    }, [] as number[]);
    const upstreamNodeCntPerLayer = nodeCntPerLayer.reduce(
      (acc, cnt, layer) => {
        acc.push(acc[layer - 1] + cnt);
        return acc;
      },
      [0],
    );
    const toNode = this.pickRandomNode(
      (node) => node.incoming.length < upstreamNodeCntPerLayer[node.layer],
    );
    if (toNode == null) {
      return null;
    }

    // Find a node in a layer upstream of toNode that is not already connected
    // to toNode.
    const existingFromIds = new Set(
      toNode.incoming.map((connection) => connection.fromId),
    );
    const fromNode = this.pickRandomNode(
      (node) => node.layer < toNode.layer && !existingFromIds.has(node.nodeId),
    );
    if (fromNode == null) {
      return null;
    }

    // Create a new connection from fromNode to toNode.
    const connection = {
      fromId: fromNode.nodeId,
      toId: toNode.nodeId,
      weight: this.getInitialWeight(),
    };
    toNode.incoming.push(connection);
    this.connectionCount += 1;
    return connection;
  }

  removeRandomConnection() {
    const connection = this.pickRandomConnection();
    if (connection == null) {
      return null;
    }
    this.removeConnection(connection);
    return connection;
  }

  removeConnection(connection: Connection) {
    const toNode = this.allNodes[connection.toId];
    if (toNode != null) {
      const oldCount = toNode.incoming.length;
      toNode.incoming = toNode.incoming.filter(
        (incomingConnection) => incomingConnection.fromId !== connection.fromId,
      );
      this.connectionCount -= oldCount - toNode.incoming.length;
    }
  }

  /**
   * Pick a random node from the list of all nodes, with an optional
   * filter function.
   */
  pickRandomNode(filter: (node: Node) => boolean = () => true) {
    let eligibleNodeCnt = 0;
    for (const node of this.allNodes) {
      if (node != null && filter(node)) {
        eligibleNodeCnt += 1;
      }
    }
    const randomNodeIndex = Math.floor(Math.random() * eligibleNodeCnt);
    let nodeIndex = 0;
    for (const node of this.allNodes) {
      if (node != null && filter(node)) {
        if (nodeIndex === randomNodeIndex) {
          return node;
        }
        nodeIndex += 1;
      }
    }
    return null;
  }

  /**
   * Pick a random connection from the list of all connections, with an
   * optional filter function.
   */
  pickRandomConnection(
    filter: (connection: Connection) => boolean = () => true,
  ) {
    let eligibleConnectionCnt = 0;
    for (const node of this.allNodes) {
      for (const connection of node?.incoming ?? []) {
        if (filter(connection)) {
          eligibleConnectionCnt += 1;
        }
      }
    }
    const randomConnectionIndex = Math.floor(
      Math.random() * eligibleConnectionCnt,
    );
    let connectionIndex = 0;
    for (const node of this.allNodes) {
      for (const connection of node?.incoming ?? []) {
        if (filter(connection)) {
          if (connectionIndex === randomConnectionIndex) {
            return connection;
          }
          connectionIndex += 1;
        }
      }
    }
    return null;
  }

  /**
   * Remove null entries from the list of all nodes and adjust node
   * IDs accordingly.
   */
  compact() {
    const newNodeIds: number[] = [];
    const newAllNodes = this.allNodes.filter(notNullish);
    for (let i = 0; i < newAllNodes.length; i++) {
      newNodeIds[newAllNodes[i].nodeId] = i;
      newAllNodes[i].nodeId = i;
    }
    for (const node of newAllNodes) {
      for (const connection of node.incoming) {
        connection.fromId = newNodeIds[connection.fromId];
        connection.toId = newNodeIds[connection.toId];
      }
    }
    this.allNodes = newAllNodes;
  }

  /**
   * Remove nodes in hidden layers that are not connected to the
   * output layer.
   */
  scrub() {
    // Walk the network starting from the output nodes. Any node
    // (other than input nodes) that is not encountered will be
    // removed. We also remove any nodes with no incoming connections.
    // We keep track which nodes to keep and which are removed in
    // `coverage`. Undefined means the node has not been encountered
    // yet. 'keep' means the node should be kept. A number means the
    // node had no incoming connections and has been removed, and that
    // number is the value of the node (coming from the bias), so it
    // can be incorporated into the bias of downstream nodes.
    const coverage: ('keep' | number | undefined)[] = [];
    for (const node of this.outputNodes) {
      this.scrubNode(node, coverage);
    }
    for (let i = 0; i < this.allNodes.length; i++) {
      const node = this.allNodes[i];
      if (
        node != null &&
        this.isHiddenNode(node.nodeId) &&
        coverage[i] !== 'keep'
      ) {
        this.removeNode(node);
      }
    }
    // Disable for now so that scrubbed and unscrubbed networks can
    // be compared more easily.
    //
    // this.compact();
  }

  private scrubNode(
    node: Node,
    coverage: ('keep' | number | undefined)[],
  ): void {
    if (coverage[node.nodeId] != null) {
      return;
    }
    let incomingCount = 0;
    for (const connection of [...node.incoming]) {
      const fromNode = this.allNodes[connection.fromId];
      if (fromNode != null) {
        this.scrubNode(fromNode, coverage);
        const value = coverage[connection.fromId];
        if (typeof value === 'number') {
          node.bias += connection.weight * value;
        } else {
          incomingCount += 1;
        }
      }
    }
    if (this.isHiddenNode(node.nodeId) && incomingCount === 0) {
      coverage[node.nodeId] = sigmoid(node.bias);
    } else {
      coverage[node.nodeId] = 'keep';
    }
  }

  private pickSplittableConnection() {
    return this.pickRandomConnection(
      (connection) => this.getConnectionLength(connection) > 1,
    );
  }

  private getConnectionLength(connection: Connection) {
    const fromNode = this.allNodes[connection.fromId];
    const toNode = this.allNodes[connection.toId];
    if (fromNode == null || toNode == null) {
      return 0;
    }
    return toNode.layer - fromNode.layer;
  }

  private getInitialWeight() {
    return Math.random() * 2 - 1;
  }
}

export const globalNeuralNetworkConfig: {calculationMode: 0 | 1} = {
  calculationMode: 0,
};
