import { getComponentPackage } from '../../registry/components';
import type { PositionedGraphNode } from '../../registry/components/types';
import type { GraphEdgeData } from '../api/types';
import type { IRComponentInstance, IRExpression, IRProgram, IRStatement } from '../ir/types';

export interface SynthesizedGraphs {
  schema: { nodes: PositionedGraphNode[]; edges: GraphEdgeData[] };
  flow: { nodes: PositionedGraphNode[]; edges: GraphEdgeData[] };
  subFlows: Record<string, { nodes: PositionedGraphNode[]; edges: GraphEdgeData[] }>;
}

const X_STEP = 230;
const Y_BRANCH_OFFSET = 140;

interface OpenTail {
  id: string;
  handle: string;
}

function stripPinForFlow(pin: string): string {
  const trimmed = String(pin || '').trim();
  if (/^D\d+$/i.test(trimmed)) return trimmed.slice(1);
  return trimmed;
}

export function exprToCodeString(expr: IRExpression): string {
  switch (expr.kind) {
    case 'Literal':
      if (expr.valueType === 'string') return `"${String(expr.value)}"`;
      return String(expr.value);
    case 'Var':
      return expr.name;
    case 'DigitalRead':
      return `digitalRead(${stripPinForFlow(expr.pin)})`;
    case 'AnalogRead':
      return `analogRead(${stripPinForFlow(expr.pin)})`;
    case 'PulseIn':
      return `pulseIn(${stripPinForFlow(expr.pin)}, ${exprToCodeString(expr.state)})`;
    case 'SerialReadInt':
      return 'Serial.parseInt()';
    case 'Unary':
      return `${expr.op}${exprToCodeString(expr.operand)}`;
    case 'Binary':
      return `(${exprToCodeString(expr.left)} ${expr.op} ${exprToCodeString(expr.right)})`;
    case 'Call':
      return `${expr.callee}(${expr.args.map(exprToCodeString).join(', ')})`;
  }
}

class FlowGraphBuilder {
  private nodeCounter = 0;
  private edgeCounter = 0;
  public nodes: PositionedGraphNode[] = [];
  public edges: GraphEdgeData[] = [];

  constructor(
    private readonly userFunctionNames: Set<string>,
    private readonly componentByInstance: Map<string, IRComponentInstance>
  ) {}

  private nextNodeId(prefix: string): string {
    this.nodeCounter++;
    return `rev_${prefix}_${this.nodeCounter}`;
  }

  private addEdge(
    source: string,
    target: string,
    sourceHandle = 'flow',
    targetHandle = 'flow'
  ): void {
    this.edgeCounter++;
    this.edges.push({
      id: `rev_edge_${this.edgeCounter}`,
      source,
      target,
      sourceHandle,
      targetHandle,
    });
  }

  private connectTails(tails: OpenTail[], targetId: string): void {
    for (const tail of tails) {
      this.addEdge(tail.id, targetId, tail.handle, 'flow');
    }
  }

  private ensureSingleTail(tails: OpenTail[], x: number, y: number): { id: string; handle: string; nextX: number } {
    if (tails.length === 1) {
      return { id: tails[0].id, handle: tails[0].handle, nextX: x };
    }
    const convergeId = this.nextNodeId('converge');
    this.nodes.push({
      id: convergeId,
      type: 'baseNode',
      position: { x, y },
      data: {
        label: 'Merge',
        nodeType: 'flow_converge',
        params: { branchCount: tails.length },
      },
    });
    this.connectTails(tails, convergeId);
    return { id: convergeId, handle: 'flow', nextX: x + X_STEP };
  }

  public build(statements: readonly IRStatement[]): {
    nodes: PositionedGraphNode[];
    edges: GraphEdgeData[];
  } {
    this.nodes = [];
    this.edges = [];
    this.nodeCounter = 0;
    this.edgeCounter = 0;

    const startId = this.nextNodeId('start');
    this.nodes.push({
      id: startId,
      type: 'baseNode',
      position: { x: 60, y: 200 },
      data: { label: 'Start', nodeType: 'start', params: {} },
    });

    const { tails, nextX } = this.layoutList(statements, 60 + X_STEP, 200, [{ id: startId, handle: 'flow' }]);

    const endId = this.nextNodeId('end');
    this.nodes.push({
      id: endId,
      type: 'baseNode',
      position: { x: nextX, y: 200 },
      data: { label: 'End', nodeType: 'end', params: {} },
    });
    // End natively accepts multiple incoming branches — no synthetic Merge node needed
    this.connectTails(tails, endId);

    return { nodes: this.nodes, edges: this.edges };
  }

  private layoutList(
    statements: readonly IRStatement[],
    startX: number,
    y: number,
    initialTails: OpenTail[]
  ): { tails: OpenTail[]; nextX: number } {
    let currTails = initialTails;
    let currX = startX;
    let idx = 0;

    while (idx < statements.length) {
      const stmt = statements[idx];

      // Skip PinMode statements (synthesized from wiring/usage by forward compiler)
      if (stmt.kind === 'PinMode') {
        idx++;
        continue;
      }

      // If we have multiple open tails (from a preceding If) and another statement follows,
      // converge explicitly before attaching the next non-End node.
      const folded = this.tryFoldPeripheralRun(statements, idx);
      if (folded) {
        const entry = this.ensureSingleTail(currTails, currX, y);
        const nodeId = this.nextNodeId(folded.prefix);
        this.nodes.push({
          ...folded.node,
          id: nodeId,
          position: { x: entry.nextX, y },
        });
        this.addEdge(entry.id, nodeId, entry.handle, 'flow');
        currTails = [{ id: nodeId, handle: 'flow' }];
        currX = entry.nextX + X_STEP;
        idx = folded.nextIndex;
        continue;
      }

      if (stmt.kind === 'If') {
        const entry = this.ensureSingleTail(currTails, currX, y);
        const ifX = entry.nextX;
        const ifId = this.nextNodeId('if');
        this.nodes.push({
          id: ifId,
          type: 'baseNode',
          position: { x: ifX, y },
          data: {
            label: 'If Condition',
            nodeType: 'condition',
            params: { condition: exprToCodeString(stmt.condition) },
          },
        });
        this.addEdge(entry.id, ifId, entry.handle, 'flow');

        const thenRes = this.layoutList(
          stmt.thenBody,
          ifX + X_STEP,
          y - Y_BRANCH_OFFSET,
          [{ id: ifId, handle: 'true' }]
        );
        const elseRes =
          stmt.elseBody && stmt.elseBody.length > 0
            ? this.layoutList(
                stmt.elseBody,
                ifX + X_STEP,
                y + Y_BRANCH_OFFSET,
                [{ id: ifId, handle: 'false' }]
              )
            : { tails: [{ id: ifId, handle: 'false' }], nextX: ifX + X_STEP };

        currTails = [...thenRes.tails, ...elseRes.tails];
        currX = Math.max(thenRes.nextX, elseRes.nextX);
        idx++;
        continue;
      }

      const entry = this.ensureSingleTail(currTails, currX, y);
      const placed = this.placeStatement(stmt, entry.nextX, y, entry.id, entry.handle);
      if (placed) {
        currTails = [{ id: placed.lastId, handle: placed.lastHandle }];
        currX = placed.nextX;
      }
      idx++;
    }

    return { tails: currTails, nextX: currX };
  }

  /**
   * Folds adjacent `PeripheralOp` IR statements on the same component instance
   * back into native Flow-IDE Sidebar component blocks (`lcd_16x2`, `oled_display`,
   * `servo_motor`, `dht11`, etc.) so zero non-native `peripheral_op` nodes are emitted.
   */
  private tryFoldPeripheralRun(
    statements: readonly IRStatement[],
    startIdx: number
  ): { prefix: string; node: { type: string; data: Record<string, any> }; nextIndex: number } | null {
    const first = statements[startIdx];
    if (first.kind !== 'PeripheralOp') return null;

    const { instanceName, packageId } = first;
    const comp = this.componentByInstance.get(instanceName);

    // LCD 16x2: optional setCursor(col, row) + print(text)
    if (packageId === 'lcd_16x2') {
      let col = '0';
      let row = '0';
      let text = '""';
      let nextIdx = startIdx;

      if (first.op === 'setCursor') {
        col = first.args[0] ? exprToCodeString(first.args[0]) : '0';
        row = first.args[1] ? exprToCodeString(first.args[1]) : '0';
        nextIdx = startIdx + 1;
        const maybePrint = statements[nextIdx];
        if (
          maybePrint &&
          maybePrint.kind === 'PeripheralOp' &&
          maybePrint.instanceName === instanceName &&
          maybePrint.op === 'print'
        ) {
          text = maybePrint.args[0] ? exprToCodeString(maybePrint.args[0]) : '""';
          nextIdx++;
        }
      } else if (first.op === 'print') {
        text = first.args[0] ? exprToCodeString(first.args[0]) : '""';
        nextIdx = startIdx + 1;
      } else {
        return null;
      }

      return {
        prefix: 'lcd',
        nextIndex: nextIdx,
        node: {
          type: 'baseNode',
          data: {
            label: 'LCD 16x2 Text',
            nodeType: 'component',
            packageId: 'lcd_16x2',
            componentInstanceId: instanceName,
            instanceName,
            icon: '📺',
            params: {
              packageId: 'lcd_16x2',
              text,
              row,
              col,
            },
          },
        },
      };
    }

    // OLED Display: optional setTextSize/setCursor + print/println
    if (packageId === 'oled_display') {
      let col = '0';
      let row = '0';
      let size = String(comp?.params?.size ?? '1');
      let text = '""';
      let idx = startIdx;
      let consumed = false;

      while (idx < statements.length) {
        const s = statements[idx];
        if (s.kind !== 'PeripheralOp' || s.instanceName !== instanceName) break;
        if (s.op === 'setTextSize') {
          size = s.args[0] ? exprToCodeString(s.args[0]) : '1';
          idx++;
          consumed = true;
        } else if (s.op === 'setCursor') {
          col = s.args[0] ? exprToCodeString(s.args[0]) : '0';
          row = s.args[1] ? exprToCodeString(s.args[1]) : '0';
          idx++;
          consumed = true;
        } else if (s.op === 'print' || s.op === 'println') {
          text = s.args[0] ? exprToCodeString(s.args[0]) : '""';
          idx++;
          consumed = true;
          break;
        } else {
          break;
        }
      }

      if (!consumed) return null;

      return {
        prefix: 'oled',
        nextIndex: idx,
        node: {
          type: 'baseNode',
          data: {
            label: 'OLED Text',
            nodeType: 'component',
            packageId: 'oled_display',
            componentInstanceId: instanceName,
            instanceName,
            icon: '🖥',
            params: {
              packageId: 'oled_display',
              text,
              col,
              row,
              size,
            },
          },
        },
      };
    }

    // Servo Motor: write(angle)
    if (packageId === 'servo_motor' && first.op === 'write') {
      const angle = first.args[0] ? exprToCodeString(first.args[0]) : '90';
      const pin = comp?.pins?.signal ? stripPinForFlow(comp.pins.signal) : undefined;
      return {
        prefix: 'servo',
        nextIndex: startIdx + 1,
        node: {
          type: 'baseNode',
          data: {
            label: 'Servo Motor',
            nodeType: 'component',
            packageId: 'servo_motor',
            componentInstanceId: instanceName,
            instanceName,
            icon: '🔧',
            params: {
              packageId: 'servo_motor',
              ...(pin ? { pin } : {}),
              angle,
            },
          },
        },
      };
    }

    // DHT11: fold adjacent readTemperature / readHumidity
    if (packageId === 'dht11' && (first.op === 'readTemperature' || first.op === 'readHumidity')) {
      let varTemp = 'temp';
      let varHum = 'hum';
      let idx = startIdx;

      while (idx < statements.length) {
        const s = statements[idx];
        if (s.kind !== 'PeripheralOp' || s.instanceName !== instanceName) break;
        if (s.op === 'readTemperature') {
          varTemp = s.assignTo || 'temp';
          idx++;
        } else if (s.op === 'readHumidity') {
          varHum = s.assignTo || 'hum';
          idx++;
        } else {
          break;
        }
      }

      const pin = comp?.pins?.data ? stripPinForFlow(comp.pins.data) : undefined;
      return {
        prefix: 'dht',
        nextIndex: idx,
        node: {
          type: 'baseNode',
          data: {
            label: 'DHT Sensor',
            nodeType: 'component',
            packageId: 'dht11',
            componentInstanceId: instanceName,
            instanceName,
            icon: '🌡',
            params: {
              packageId: 'dht11',
              ...(pin ? { pin } : {}),
              temperature: varTemp,
              humidity: varHum,
            },
          },
        },
      };
    }

    // Generic fallback for any other registered component package (e.g. nrf24l01, hc05_bluetooth)
    const pkg = getComponentPackage(packageId);
    return {
      prefix: packageId || 'comp',
      nextIndex: startIdx + 1,
      node: {
        type: 'baseNode',
        data: {
          label: pkg?.metadata?.name || pkg?.name || instanceName,
          nodeType: 'component',
          packageId,
          componentInstanceId: instanceName,
          instanceName,
          params: {
            packageId,
            componentInstanceId: instanceName,
            instanceName,
            ...(first.assignTo ? { target: first.assignTo } : {}),
          },
        },
      },
    };
  }

  private placeStatement(
    stmt: IRStatement,
    x: number,
    y: number,
    prevId: string,
    prevHandle: string
  ): { lastId: string; lastHandle: string; nextX: number } | null {
    switch (stmt.kind) {
      case 'PinMode':
      case 'If':
      case 'PeripheralOp':
        return null;

      case 'For': {
        const loopId = this.nextNodeId('for');
        const varName = stmt.init.kind === 'VarDecl' ? stmt.init.name : 'i';
        const fromVal = stmt.init.kind === 'VarDecl' ? exprToCodeString(stmt.init.init) : '0';
        const toVal =
          stmt.condition.kind === 'Binary'
            ? exprToCodeString(stmt.condition.right)
            : '10';
        let stepVal = '1';
        if (
          typeof stmt.update === 'object' &&
          'kind' in stmt.update &&
          stmt.update.kind === 'Assign' &&
          stmt.update.value.kind === 'Binary'
        ) {
          stepVal = exprToCodeString(stmt.update.value.right);
        }

        this.nodes.push({
          id: loopId,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'For Loop',
            nodeType: 'loop',
            params: { var: varName, from: fromVal, to: toVal, step: stepVal },
          },
        });
        this.addEdge(prevId, loopId, prevHandle, 'flow');

        const bodyRes = this.layoutList(
          stmt.body,
          x + X_STEP,
          y - Math.round(Y_BRANCH_OFFSET * 0.75),
          [{ id: loopId, handle: 'body' }]
        );

        return {
          lastId: loopId,
          lastHandle: 'done',
          nextX: Math.max(x + X_STEP, bodyRes.nextX),
        };
      }

      case 'VarDecl': {
        if (stmt.init.kind === 'Call' && this.userFunctionNames.has(stmt.init.callee)) {
          const declId = this.nextNodeId('var');
          this.nodes.push({
            id: declId,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Variable',
              nodeType: 'variable',
              params: {
                name: stmt.name,
                varType: stmt.dataType,
                value: stmt.dataType === 'float' || stmt.dataType === 'double' ? '0.0' : '0',
              },
            },
          });
          this.addEdge(prevId, declId, prevHandle, 'flow');

          const callId = this.nextNodeId('call');
          this.nodes.push({
            id: callId,
            type: 'baseNode',
            position: { x: x + X_STEP, y },
            data: {
              label: 'Function Call',
              nodeType: 'function_call',
              params: {
                functionName: stmt.init.callee,
                arguments: stmt.init.args.map(exprToCodeString),
                assignTo: stmt.name,
              },
            },
          });
          this.addEdge(declId, callId, 'flow', 'flow');
          return { lastId: callId, lastHandle: 'flow', nextX: x + X_STEP * 2 };
        }
        if (stmt.init.kind === 'DigitalRead') {
          const id = this.nextNodeId('dr');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Digital Read',
              nodeType: 'digital_read',
              params: { pin: stripPinForFlow(stmt.init.pin), target: stmt.name },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        if (stmt.init.kind === 'AnalogRead') {
          const id = this.nextNodeId('ar');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Analog Read',
              nodeType: 'analog_read',
              params: { pin: stripPinForFlow(stmt.init.pin), target: stmt.name },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        if (stmt.init.kind === 'PulseIn') {
          const id = this.nextNodeId('pi');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Pulse In',
              nodeType: 'pulse_in',
              params: {
                pin: stripPinForFlow(stmt.init.pin),
                value: exprToCodeString(stmt.init.state),
                target: stmt.name,
              },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        if (stmt.init.kind === 'SerialReadInt') {
          const id = this.nextNodeId('input');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'User Input',
              nodeType: 'input',
              params: { prompt: '""', var: stmt.name },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        const id = this.nextNodeId('var');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Variable',
            nodeType: 'variable',
            params: {
              name: stmt.name,
              varType: stmt.dataType,
              value: exprToCodeString(stmt.init),
            },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'Assign': {
        if (stmt.value.kind === 'Call' && this.userFunctionNames.has(stmt.value.callee)) {
          const id = this.nextNodeId('call');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Function Call',
              nodeType: 'function_call',
              params: {
                functionName: stmt.value.callee,
                arguments: stmt.value.args.map(exprToCodeString),
                assignTo: stmt.target,
              },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        const id = this.nextNodeId('assign');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Assignment',
            nodeType: 'assignment',
            params: { target: stmt.target, expression: exprToCodeString(stmt.value) },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'DigitalWrite': {
        const id = this.nextNodeId('dw');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Digital Write',
            nodeType: 'digital_write',
            params: {
              pin: stripPinForFlow(stmt.pin),
              value: exprToCodeString(stmt.value),
            },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'AnalogWrite': {
        const id = this.nextNodeId('pwm');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'PWM Write',
            nodeType: 'pwm_write',
            params: {
              pin: stripPinForFlow(stmt.pin),
              value: exprToCodeString(stmt.value),
            },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'Delay': {
        const id = this.nextNodeId('delay');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Delay',
            nodeType: 'delay',
            params: {
              duration: exprToCodeString(stmt.duration),
              unit: stmt.unit,
            },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'SerialPrint': {
        const id = this.nextNodeId('print');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Print',
            nodeType: 'print',
            params: {
              message: stmt.args.map(exprToCodeString).join(', '),
              newline: stmt.newline,
            },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'Return': {
        const id = this.nextNodeId('ret');
        this.nodes.push({
          id,
          type: 'baseNode',
          position: { x, y },
          data: {
            label: 'Return',
            nodeType: 'return',
            params: { value: stmt.value ? exprToCodeString(stmt.value) : '' },
          },
        });
        this.addEdge(prevId, id, prevHandle, 'flow');
        return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
      }

      case 'Expr': {
        if (stmt.expression.kind === 'Call') {
          const id = this.nextNodeId('call');
          this.nodes.push({
            id,
            type: 'baseNode',
            position: { x, y },
            data: {
              label: 'Function Call',
              nodeType: 'function_call',
              params: {
                functionName: stmt.expression.callee,
                arguments: stmt.expression.args.map(exprToCodeString),
                assignTo: '',
              },
            },
          });
          this.addEdge(prevId, id, prevHandle, 'flow');
          return { lastId: id, lastHandle: 'flow', nextX: x + X_STEP };
        }
        return null;
      }
    }
  }
}

/**
 * Synthesizes visual Schema Designer, Main Flow, and SubFlow graphs from a canonical `IRProgram`
 * using 100% native Flow-IDE editor nodes and component blocks.
 * Purely React-free and deterministic.
 */
export function irToGraphs(ir: IRProgram): SynthesizedGraphs {
  // 1. Schema Graph
  const schemaNodes: PositionedGraphNode[] = [
    {
      id: 'board',
      type: 'boardNode',
      position: { x: 460, y: 80 },
      data: {
        boardId: ir.hardware.boardId,
        label: ir.hardware.boardName,
      },
    },
  ];

  const componentByInstance = new Map<string, IRComponentInstance>();
  ir.components.forEach((comp, idx) => {
    componentByInstance.set(comp.instanceName, comp);
    const pkg = getComponentPackage(comp.packageId);
    const colX = idx % 2 === 0 ? 120 : 840;
    const rowY = 80 + Math.floor(idx / 2) * 190;
    schemaNodes.push({
      id: comp.instanceId,
      type: 'componentNode',
      position: { x: colX, y: rowY },
      data: {
        label: pkg?.metadata?.name || pkg?.name || comp.instanceName,
        nodeType: 'component',
        packageId: comp.packageId,
        componentInstanceId: comp.instanceId,
        instanceName: comp.instanceName,
        componentType: comp.packageId,
        ...(pkg ? { definition: pkg } : {}),
        params: {
          ...comp.params,
          packageId: comp.packageId,
          componentInstanceId: comp.instanceId,
          instanceName: comp.instanceName,
        },
      },
    });
  });

  const schemaEdges: GraphEdgeData[] = ir.pinBindings.map((binding, idx) => ({
    id: `rev_wire_${idx + 1}`,
    source: 'board',
    target: binding.componentInstanceId,
    sourceHandle: binding.boardPin,
    targetHandle: binding.componentPin,
  }));

  const userFunctionNames = new Set(ir.functions.map((f) => f.name));

  // 2. Main Flow Graph (include global/setup VarDecls before loop body so initializations aren't dropped)
  const setupVarDecls = ir.setup.filter((stmt) => stmt.kind === 'VarDecl');
  const mainBuilder = new FlowGraphBuilder(userFunctionNames, componentByInstance);
  const flow = mainBuilder.build([...setupVarDecls, ...ir.loop]);

  // 3. Native Function Definition nodes (on Main Flow) + SubFlows keyed by fnNodeId
  const subFlows: Record<string, { nodes: PositionedGraphNode[]; edges: GraphEdgeData[] }> = {};
  ir.functions.forEach((fn, idx) => {
    const fnNodeId = `rev_fn_${fn.name}`;
    const paramList = fn.params.map((p) => ({ name: p.name, type: p.dataType }));
    flow.nodes.push({
      id: fnNodeId,
      type: 'baseNode',
      position: { x: 60 + idx * 260, y: 460 },
      data: {
        label: fn.name,
        nodeType: 'function',
        params: {
          name: fn.name,
          returnType: fn.returnType,
          parameters: paramList,
          inputs: paramList,
        },
      },
    });
    const fnBuilder = new FlowGraphBuilder(userFunctionNames, componentByInstance);
    subFlows[fnNodeId] = fnBuilder.build(fn.body);
  });

  return {
    schema: { nodes: schemaNodes, edges: schemaEdges },
    flow,
    subFlows,
  };
}
