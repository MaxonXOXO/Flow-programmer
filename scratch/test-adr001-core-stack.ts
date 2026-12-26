import { compile } from '../lib/compiler/api';
import type { CompileRequest, GraphEdgeData, GraphNodeData } from '../lib/compiler/api/types';
import { buildProgramRelationshipModel } from '../lib/compiler/analysis';
import { resolveDependencies } from '../lib/compiler/dependencies';
import { buildIR, lowerIRForTarget } from '../lib/compiler/ir';
import { expandComponentGraphs } from '../lib/compiler/packages/componentExpander';
import { resolvePackageImplementation } from '../lib/compiler/packages/packageResolver';
import { validateComponentPackage } from '../lib/compiler/packages/packageValidator';
import { normalizeFlowGraph } from '../lib/compiler/parser/nodeNormalizer';
import { GraphToASTCompiler } from '../lib/compiler/parser/graphParser';
import { SemanticAnalyzer } from '../lib/compiler/semantic/semanticAnalyzer';
import { SymbolTable } from '../lib/compiler/symbols/symbolTable';
import { SimulationEngine } from '../lib/compiler/runtime/simulationEngine';
import { getTarget, resolveHardwareContractDetailed } from '../lib/registry/boards';
import { getAllComponents } from '../lib/registry/components';

console.log('=== ADR 001 CORE STACK ACCEPTANCE TEST SUITE ===\n');

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string): void {
  if (condition) {
    console.log(`✅ [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${msg}`);
    failed++;
  }
}

function buildUnoPinPool(): {
  analog: string[];
  pwm: string[];
  digital: string[];
  i2c: { sda: string; scl: string };
  spi: { mosi: string; miso: string; sck: string; cs: string };
  uart: { tx: string; rx: string };
} {
  return {
    analog: ['A0', 'A1', 'A2', 'A3'],
    pwm: ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    digital: ['D2', 'D4', 'D7', 'D8', 'D12', 'D13', 'D3', 'D5', 'D6', 'D9', 'D10', 'D11'],
    i2c: { sda: 'A4', scl: 'A5' },
    spi: { mosi: 'D11', miso: 'D12', sck: 'D13', cs: 'D10' },
    uart: { tx: 'D1', rx: 'D0' },
  };
}

// ─────────────────────────────────────────────────────────────────
// 1. Label-Change Invariance
// ─────────────────────────────────────────────────────────────────
console.log('--- 1. Label-Change Invariance ---');

function createLabelTestRequest(label: string): CompileRequest {
  return {
    project: {
      id: 'proj_label_invariance',
      name: 'Label Invariance Probe',
      version: 2,
      hardware: {
        boardId: 'arduino_uno',
        targetId: 'arduino_uno',
      },
    },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno', label: 'Arduino Uno' }, position: { x: 0, y: 0 } },
          {
            id: 'comp_ldr_1',
            type: 'componentNode',
            data: {
              packageId: 'ldr_light',
              componentInstanceId: 'comp_ldr_1',
              label,
            },
            position: { x: 250, y: 0 },
          },
        ],
        edges: [
          { id: 'se_ldr_1', source: 'board', target: 'comp_ldr_1', sourceHandle: 'A0', targetHandle: 'pin1' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start', label: 'Start' }, position: { x: 0, y: 0 } },
          {
            id: 'comp_ldr_1',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'ldr_light',
              componentInstanceId: 'comp_ldr_1',
              label,
              params: {
                packageId: 'ldr_light',
                componentInstanceId: 'comp_ldr_1',
                target: 'ambientLight',
              },
            },
            position: { x: 200, y: 0 },
          },
          {
            id: 'print_1',
            type: 'baseNode',
            data: { nodeType: 'print', label: 'Print', params: { message: 'ambientLight' } },
            position: { x: 400, y: 0 },
          },
        ],
        edges: [
          { id: 'fe1', source: 'start_1', target: 'comp_ldr_1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'fe2', source: 'comp_ldr_1', target: 'print_1', sourceHandle: 'flow', targetHandle: 'flow' },
        ],
      },
    },
  };
}

const labelReqA = createLabelTestRequest('Sunlight Sensor Alpha');
const labelReqB = createLabelTestRequest('Completely Renamed Display Label 999 !!!');

const labelResA = compile(labelReqA);
const labelResB = compile(labelReqB);

assert(labelResA.success === true, '1.1: First label variant compiled successfully');
assert(labelResB.success === true, '1.2: Second label variant compiled successfully');
assert(
  Boolean(labelResA.generatedCode?.main) && labelResA.generatedCode?.main === labelResB.generatedCode?.main,
  '1.3: Changing data.label produces byte-identical generated C++'
);
assert(
  JSON.stringify(labelResA.ir) === JSON.stringify(labelResB.ir),
  '1.4: Changing data.label produces identical IRProgram'
);
assert(
  JSON.stringify(labelResA.dependencies) === JSON.stringify(labelResB.dependencies),
  '1.5: Changing data.label produces identical ResolvedDependencies'
);
assert(
  JSON.stringify(labelResA.buildManifest) === JSON.stringify(labelResB.buildManifest),
  '1.6: Changing data.label produces identical ProjectBuildManifest'
);

const simA = new SimulationEngine();
const simB = new SimulationEngine();
simA.loadProgram(labelResA.loweredIr!, labelReqA.graph.schema.nodes);
simB.loadProgram(labelResB.loweredIr!, labelReqB.graph.schema.nodes);
const simKeysA = Object.keys((simA as unknown as { hardwareStates: Record<string, unknown> }).hardwareStates).sort();
const simKeysB = Object.keys((simB as unknown as { hardwareStates: Record<string, unknown> }).hardwareStates).sort();

assert(
  simKeysA.length > 0 && JSON.stringify(simKeysA) === JSON.stringify(simKeysB),
  `1.7: SimulationEngine hardwareStates keys are invariant under label change (${simKeysA.join(', ')})`
);
assert(
  simA.getHardwareState('ldr_light_comp_ldr_1') !== undefined &&
    simB.getHardwareState('ldr_light_comp_ldr_1') !== undefined,
  '1.8: SimulationEngine resolves canonical key "ldr_light_comp_ldr_1" regardless of label'
);

// ─────────────────────────────────────────────────────────────────
// 2. Duplicate Component Instances (Same Package & Same Label)
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 2. Duplicate Component Instances (Same Package & Same Label) ---');

const dupRequest: CompileRequest = {
  project: {
    id: 'proj_dup_instances',
    name: 'Duplicate Instances',
    version: 2,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  },
  graph: {
    schema: {
      nodes: [
        { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno', label: 'Arduino Uno' }, position: { x: 0, y: 0 } },
        {
          id: 'us_left',
          type: 'componentNode',
          data: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_left', label: 'Ultrasonic Sensor' },
          position: { x: 250, y: 0 },
        },
        {
          id: 'us_right',
          type: 'componentNode',
          data: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_right', label: 'Ultrasonic Sensor' },
          position: { x: 250, y: 150 },
        },
      ],
      edges: [
        { id: 'se1', source: 'board', target: 'us_left', sourceHandle: 'D9', targetHandle: 'trig' },
        { id: 'se2', source: 'board', target: 'us_left', sourceHandle: 'D10', targetHandle: 'echo' },
        { id: 'se3', source: 'board', target: 'us_right', sourceHandle: 'D6', targetHandle: 'trig' },
        { id: 'se4', source: 'board', target: 'us_right', sourceHandle: 'D7', targetHandle: 'echo' },
      ],
    },
    flow: {
      nodes: [
        { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
        { id: 'decl_left', type: 'baseNode', data: { nodeType: 'variable', params: { name: 'distLeft', type: 'float', value: '0' } }, position: { x: 100, y: 0 } },
        { id: 'decl_right', type: 'baseNode', data: { nodeType: 'variable', params: { name: 'distRight', type: 'float', value: '0' } }, position: { x: 150, y: 0 } },
        {
          id: 'us_left',
          type: 'componentNode',
          data: {
            nodeType: 'component',
            packageId: 'ultrasonic_hcsr04',
            componentInstanceId: 'us_left',
            label: 'Ultrasonic Sensor',
            params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_left', target: 'distLeft' },
          },
          position: { x: 250, y: 0 },
        },
        {
          id: 'us_right',
          type: 'componentNode',
          data: {
            nodeType: 'component',
            packageId: 'ultrasonic_hcsr04',
            componentInstanceId: 'us_right',
            label: 'Ultrasonic Sensor',
            params: { packageId: 'ultrasonic_hcsr04', componentInstanceId: 'us_right', target: 'distRight' },
          },
          position: { x: 400, y: 0 },
        },
        {
          id: 'print_1',
          type: 'baseNode',
          data: { nodeType: 'print', params: { message: 'distLeft + distRight' } },
          position: { x: 600, y: 0 },
        },
      ],
      edges: [
        { id: 'fe0a', source: 'start_1', target: 'decl_left', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe0b', source: 'decl_left', target: 'decl_right', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe1', source: 'decl_right', target: 'us_left', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe2', source: 'us_left', target: 'us_right', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe3', source: 'us_right', target: 'print_1', sourceHandle: 'flow', targetHandle: 'flow' },
      ],
    },
  },
};

const dupRes = compile(dupRequest);
const dupCpp = dupRes.generatedCode?.main || '';

assert(dupRes.success === true, `2.1: Duplicate-instance project compiled cleanly (${dupRes.diagnostics.filter(d => d.severity === 'error').map(d => d.message).join('; ')})`);
assert(dupCpp.includes('#define ULTRASONIC_HCSR04_US_LEFT_TRIG 9'), '2.2: Left ultrasonic TRIG #define is collision-free');
assert(dupCpp.includes('#define ULTRASONIC_HCSR04_US_LEFT_ECHO 10'), '2.3: Left ultrasonic ECHO #define is collision-free');
assert(dupCpp.includes('#define ULTRASONIC_HCSR04_US_RIGHT_TRIG 6'), '2.4: Right ultrasonic TRIG #define is collision-free');
assert(dupCpp.includes('#define ULTRASONIC_HCSR04_US_RIGHT_ECHO 7'), '2.5: Right ultrasonic ECHO #define is collision-free');
assert(
  dupCpp.includes('us_left_duration') && dupCpp.includes('us_right_duration'),
  '2.6: Scoped internal variables (us_left_duration, us_right_duration) are distinct'
);
assert(
  !dupCpp.includes('ULTRASONIC_SENSOR_'),
  '2.7: Display label "Ultrasonic Sensor" never leaks into C++ identifiers'
);

// ─────────────────────────────────────────────────────────────────
// 3. All 22 flowpkg Components End-to-End Validation, Expansion & Compilation
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 3. All 22 flowpkg Components Validation, Expansion & Compilation ---');

const allComponents = getAllComponents();
assert(allComponents.length === 22, `3.0: Component registry contains 22 components (found ${allComponents.length})`);

for (const comp of allComponents) {
  const pkgValidation = validateComponentPackage(comp);
  assert(
    pkgValidation.valid,
    `3.1 [${comp.id}]: validateComponentPackage() passes (${pkgValidation.errors.join('; ')})`
  );

  const resolvedImpl = resolvePackageImplementation(comp, 'arduino_uno');
  assert(
    resolvedImpl.strategy === 'graph' && Boolean(resolvedImpl.graph),
    `3.2 [${comp.id}]: resolves to strategy "graph" on arduino_uno`
  );

  const pool = buildUnoPinPool();
  let analogIdx = 0;
  let pwmIdx = 0;
  let digitalIdx = 0;

  const schemaEdges: GraphEdgeData[] = [];
  const compInstanceId = `inst_${comp.id}`;

  for (const pin of comp.pins) {
    if (pin.signal === 'power' || pin.signal === 'ground') continue;
    let boardPin: string | undefined;

    if (pin.signal === 'i2c') {
      const lower = pin.id.toLowerCase();
      boardPin = lower.includes('scl') ? pool.i2c.scl : pool.i2c.sda;
    } else if (pin.signal === 'spi') {
      const lower = pin.id.toLowerCase();
      if (lower.includes('mosi')) boardPin = pool.spi.mosi;
      else if (lower.includes('miso')) boardPin = pool.spi.miso;
      else if (lower.includes('sck')) boardPin = pool.spi.sck;
      else boardPin = pool.spi.cs;
    } else if (pin.signal === 'uart') {
      const lower = pin.id.toLowerCase();
      boardPin = lower.includes('tx') ? pool.uart.tx : pool.uart.rx;
    } else if (pin.signal === 'analog_input' || pin.signal === 'analog_output') {
      boardPin = pool.analog[analogIdx++ % pool.analog.length];
    } else if (pin.signal === 'pwm_input' || pin.signal === 'pwm_output') {
      boardPin = pool.pwm[pwmIdx++ % pool.pwm.length];
    } else {
      boardPin = pool.digital[digitalIdx++ % pool.digital.length];
    }

    if (boardPin) {
      schemaEdges.push({
        id: `se_${comp.id}_${pin.id}`,
        source: 'board',
        target: compInstanceId,
        sourceHandle: boardPin,
        targetHandle: pin.id,
      });
    }
  }

  const schemaNodes: GraphNodeData[] = [
    { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno', label: 'Arduino Uno' }, position: { x: 0, y: 0 } },
    {
      id: compInstanceId,
      type: 'componentNode',
      data: { packageId: comp.id, componentInstanceId: compInstanceId, label: comp.name },
      position: { x: 250, y: 0 },
    },
  ];

  const primaryOut = comp.outputs[0]?.id;
  const flowParams: Record<string, unknown> = {
    packageId: comp.id,
    componentInstanceId: compInstanceId,
  };
  if (primaryOut) {
    flowParams[primaryOut] = `out_${comp.id}`;
    if (comp.outputs.length === 1) {
      flowParams.target = `out_${comp.id}`;
    }
  }

  const flowNodes: GraphNodeData[] = [
    { id: 'start_node', type: 'baseNode', data: { nodeType: 'start', label: 'Start' }, position: { x: 0, y: 0 } },
    {
      id: compInstanceId,
      type: 'componentNode',
      data: {
        nodeType: 'component',
        packageId: comp.id,
        componentInstanceId: compInstanceId,
        label: comp.name,
        params: flowParams,
      },
      position: { x: 200, y: 0 },
    },
  ];

  const flowEdges: GraphEdgeData[] = [
    { id: `fe_${comp.id}_1`, source: 'start_node', target: compInstanceId, sourceHandle: 'flow', targetHandle: 'flow' },
  ];

  if (primaryOut) {
    flowNodes.push({
      id: 'print_node',
      type: 'baseNode',
      data: { nodeType: 'print', params: { message: `out_${comp.id}` } },
      position: { x: 400, y: 0 },
    });
    flowEdges.push({
      id: `fe_${comp.id}_2`,
      source: compInstanceId,
      target: 'print_node',
      sourceHandle: 'flow',
      targetHandle: 'flow',
    });
  }

  const normalized = normalizeFlowGraph(flowNodes, flowEdges);
  try {
    const expanded = expandComponentGraphs(normalized.nodes, normalized.edges, schemaNodes, schemaEdges, {
      targetId: 'arduino_uno',
    });
    assert(
      expanded.hasExpandedComponents && !expanded.nodes.some(n => (n.data as Record<string, unknown>)?.nodeType === 'component'),
      `3.3 [${comp.id}]: expands cleanly to canonical primitives`
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    assert(false, `3.3 [${comp.id}]: expands cleanly to canonical primitives (${msg})`);
  }

  const compRes = compile({
    project: {
      id: `proj_${comp.id}`,
      name: `Test ${comp.id}`,
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: { nodes: schemaNodes, edges: schemaEdges },
      flow: { nodes: flowNodes, edges: flowEdges },
    },
  });

  const errorMsgs = compRes.diagnostics.filter(d => d.severity === 'error').map(d => `[${d.code}] ${d.message}`);
  assert(
    compRes.success === true && Boolean(compRes.generatedCode?.main) && Boolean(compRes.buildManifest),
    `3.4 [${comp.id}]: compiles end-to-end via compile() (errors: ${errorMsgs.join('; ') || 'none'})`
  );

  const cpp = compRes.generatedCode?.main || '';
  assert(
    !/\$[a-zA-Z_][a-zA-Z0-9_]*/.test(cpp),
    `3.5 [${comp.id}]: generated C++ has no unresolved $param tokens`
  );

  const globalsMatch = cpp.match(/\/\/ Global Instances\n([\s\S]*?)(?:\n\n|\nvoid setup)/);
  const globalLines = globalsMatch
    ? globalsMatch[1].split('\n').map(l => l.trim()).filter(Boolean)
    : [];
  assert(
    new Set(globalLines).size === globalLines.length,
    `3.6 [${comp.id}]: Global Instances has no duplicate lines`
  );

  const setupMatch = cpp.match(/void setup\(\)\s*\{([\s\S]*?)\n\}/);
  const setupLines = setupMatch
    ? setupMatch[1].split('\n').map(l => l.trim()).filter(Boolean)
    : [];
  assert(
    new Set(setupLines).size === setupLines.length,
    `3.7 [${comp.id}]: void setup() has no duplicate lines`
  );

  assert(
    !(/\.(uartWrite|uartRead|rfWrite|rfRead|drive)\(/.test(cpp)),
    `3.8 [${comp.id}]: generated C++ has no invalid generic peripheral method names`
  );

  const canonicalInst = `${comp.id}_inst_${comp.id}`;
  if (['dht11', 'servo_motor', 'lcd_16x2', 'oled_display', 'hc05_bluetooth', 'nrf24l01'].includes(comp.id)) {
    assert(
      globalLines.some(l => l.includes(canonicalInst)),
      `3.9 [${comp.id}]: global declaration uses canonical instance name (${canonicalInst})`
    );
  }
  if (comp.id === 'dht11' || comp.id === 'nrf24l01') {
    assert(
      !setupLines.some(l => l.startsWith('pinMode(')),
      `3.10 [${comp.id}]: setup() has no spurious pinMode() calls`
    );
  }
  if (comp.id === 'oled_display') {
    assert(
      cpp.includes(`${canonicalInst}.setTextSize(1);`) && cpp.includes(`${canonicalInst}.setCursor(0, 0);`),
      `3.10 [oled_display]: emits setTextSize(1) and 2-arg setCursor(0, 0)`
    );
  }
}

// 3.11: hc05_bluetooth on esp32_arduino uses HardwareSerial& / Serial2 and not SoftwareSerial.h
{
  const espHc05Res = compile({
    project: {
      id: 'proj_hc05_esp32',
      name: 'HC05 ESP32',
      version: 2,
      hardware: { boardId: 'esp32', targetId: 'esp32_arduino' },
    },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'esp32', label: 'ESP32' }, position: { x: 0, y: 0 } },
          { id: 'inst_hc05', type: 'componentNode', data: { packageId: 'hc05_bluetooth', componentInstanceId: 'inst_hc05', label: 'HC-05' }, position: { x: 250, y: 0 } },
        ],
        edges: [
          { id: 'se_tx', source: 'board', target: 'inst_hc05', sourceHandle: 'GPIO18', targetHandle: 'tx' },
          { id: 'se_rx', source: 'board', target: 'inst_hc05', sourceHandle: 'GPIO19', targetHandle: 'rx' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_node', type: 'baseNode', data: { nodeType: 'start', label: 'Start' }, position: { x: 0, y: 0 } },
          {
            id: 'inst_hc05',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'hc05_bluetooth',
              componentInstanceId: 'inst_hc05',
              label: 'HC-05',
              params: { packageId: 'hc05_bluetooth', componentInstanceId: 'inst_hc05', receivedData: 'bt_rx', target: 'bt_rx' },
            },
            position: { x: 200, y: 0 },
          },
        ],
        edges: [
          { id: 'fe_1', source: 'start_node', target: 'inst_hc05', sourceHandle: 'flow', targetHandle: 'flow' },
        ],
      },
    },
  });
  const espHc05Cpp = espHc05Res.generatedCode?.main || '';
  assert(
    espHc05Res.success === true &&
      espHc05Cpp.includes('HardwareSerial& hc05_bluetooth_inst_hc05 = Serial2;') &&
      !espHc05Cpp.includes('SoftwareSerial.h'),
    '3.11 [hc05_bluetooth @ esp32_arduino]: uses HardwareSerial& / Serial2 without SoftwareSerial.h'
  );
}

// 3.12: flame_sensor with only DO wired drops unwired optional AO pinMode($ao, INPUT)
{
  const flameRes = compile({
    project: {
      id: 'proj_flame_do_only',
      name: 'Flame DO Only',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno', label: 'Arduino Uno' }, position: { x: 0, y: 0 } },
          { id: 'comp_flame', type: 'componentNode', data: { packageId: 'flame_sensor', componentInstanceId: 'comp_flame', instanceName: 'flame_sensor', label: 'Flame Sensor' }, position: { x: 250, y: 0 } },
        ],
        edges: [
          { id: 'se_do', source: 'board', target: 'comp_flame', sourceHandle: 'D11', targetHandle: 'do' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_node', type: 'baseNode', data: { nodeType: 'start', label: 'Start' }, position: { x: 0, y: 0 } },
          { id: 'read_fire', type: 'baseNode', data: { nodeType: 'digital_read', params: { pin: '11', target: 'fire' } }, position: { x: 200, y: 0 } },
        ],
        edges: [
          { id: 'fe_1', source: 'start_node', target: 'read_fire', sourceHandle: 'flow', targetHandle: 'flow' },
        ],
      },
    },
  });
  const flameCpp = flameRes.generatedCode?.main || '';
  assert(
    flameRes.success === true && flameCpp.includes('pinMode(11, INPUT);') && !flameCpp.includes('$ao'),
    '3.12 [flame_sensor]: drops unresolved pinMode($ao, INPUT) when optional AO pin is unwired'
  );
}

// 3.13: Two Flow LCD nodes referencing one Schema lcd_16x2 both emit calls on the schema instanceName
{
  const dualLcdRes = compile({
    project: {
      id: 'proj_dual_lcd_flow',
      name: 'Dual LCD Flow',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno', label: 'Arduino Uno' }, position: { x: 0, y: 0 } },
          { id: 'comp_lcd', type: 'componentNode', data: { packageId: 'lcd_16x2', componentInstanceId: 'comp_lcd', instanceName: 'lcd_16x2', label: 'LCD 16x2' }, position: { x: 250, y: 0 } },
        ],
        edges: [
          { id: 'se_sda', source: 'board', target: 'comp_lcd', sourceHandle: 'A4', targetHandle: 'sda' },
          { id: 'se_scl', source: 'board', target: 'comp_lcd', sourceHandle: 'A5', targetHandle: 'scl' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_node', type: 'baseNode', data: { nodeType: 'start', label: 'Start' }, position: { x: 0, y: 0 } },
          { id: 'read_fire', type: 'baseNode', data: { nodeType: 'digital_read', params: { pin: '11', target: 'fire' } }, position: { x: 160, y: 0 } },
          { id: 'cond_1', type: 'baseNode', data: { nodeType: 'condition', params: { condition: 'fire > 0' } }, position: { x: 320, y: 0 } },
          {
            id: 'lcd_then',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'lcd_16x2',
              componentInstanceId: 'comp_lcd',
              instanceName: 'lcd_16x2',
              params: { packageId: 'lcd_16x2', componentInstanceId: 'comp_lcd', text: '"Flame detected!"', row: '0', col: '0' },
            },
            position: { x: 520, y: -80 },
          },
          {
            id: 'lcd_else',
            type: 'componentNode',
            data: {
              nodeType: 'component',
              packageId: 'lcd_16x2',
              componentInstanceId: 'comp_lcd',
              instanceName: 'lcd_16x2_2',
              params: { packageId: 'lcd_16x2', componentInstanceId: 'comp_lcd', text: '"Flame not detected!"', row: '0', col: '0' },
            },
            position: { x: 520, y: 80 },
          },
        ],
        edges: [
          { id: 'fe_1', source: 'start_node', target: 'read_fire', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'fe_2', source: 'read_fire', target: 'cond_1', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'fe_3', source: 'cond_1', target: 'lcd_then', sourceHandle: 'true', targetHandle: 'flow' },
          { id: 'fe_4', source: 'cond_1', target: 'lcd_else', sourceHandle: 'false', targetHandle: 'flow' },
        ],
      },
    },
  });
  const dualLcdCpp = dualLcdRes.generatedCode?.main || '';
  assert(
    dualLcdRes.success === true &&
      dualLcdCpp.includes('LiquidCrystal_I2C lcd_16x2(0x27, 16, 2);') &&
      dualLcdCpp.includes('lcd_16x2.print("Flame detected!");') &&
      dualLcdCpp.includes('lcd_16x2.print("Flame not detected!");') &&
      !dualLcdCpp.includes('lcd_16x2_2'),
    '3.13 [dual lcd_16x2 flow nodes]: both branches bind to schema instanceName lcd_16x2 (no stale lcd_16x2_2)'
  );
}

// ─────────────────────────────────────────────────────────────────
// 4. Zero Silent Uno Fallback
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 4. Zero Silent Uno Fallback ---');

const emptyFlowGraph = {
  schema: { nodes: [], edges: [] },
  flow: {
    nodes: [{ id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } }],
    edges: [],
  },
};

const missingBoardRes = compile({
  project: { name: 'Missing Board', version: 2, hardware: { boardId: '', targetId: 'arduino_uno' } },
  graph: emptyFlowGraph,
});
assert(
  missingBoardRes.success === false &&
    missingBoardRes.diagnostics.some(d => d.severity === 'error' && d.code === 'HARDWARE_BOARD_MISSING'),
  '4.1: Missing boardId produces HARDWARE_BOARD_MISSING without silent Uno fallback'
);

const unknownBoardRes = compile({
  project: { name: 'Unknown Board', version: 2, hardware: { boardId: 'mystery_board_42', targetId: 'arduino_uno' } },
  graph: emptyFlowGraph,
});
assert(
  unknownBoardRes.success === false &&
    unknownBoardRes.diagnostics.some(d => d.severity === 'error' && d.code === 'HARDWARE_BOARD_UNKNOWN'),
  '4.2: Unknown boardId produces HARDWARE_BOARD_UNKNOWN without silent Uno fallback'
);

const missingTargetRes = compile({
  project: { name: 'Missing Target', version: 2, hardware: { boardId: 'arduino_uno', targetId: '' } },
  graph: emptyFlowGraph,
});
assert(
  missingTargetRes.success === false &&
    missingTargetRes.diagnostics.some(d => d.severity === 'error' && d.code === 'HARDWARE_TARGET_MISSING'),
  '4.3: Missing targetId produces HARDWARE_TARGET_MISSING without silent Uno fallback'
);

const unknownTargetRes = compile({
  project: { name: 'Unknown Target', version: 2, hardware: { boardId: 'arduino_uno', targetId: 'mystery_target_99' } },
  graph: emptyFlowGraph,
});
assert(
  unknownTargetRes.success === false &&
    unknownTargetRes.diagnostics.some(d => d.severity === 'error' && d.code === 'HARDWARE_TARGET_UNKNOWN'),
  '4.4: Unknown targetId produces HARDWARE_TARGET_UNKNOWN without silent Uno fallback'
);

const incompatibleHwRes = compile({
  project: { name: 'Incompatible HW', version: 2, hardware: { boardId: 'esp32', targetId: 'arduino_uno' } },
  graph: emptyFlowGraph,
});
assert(
  incompatibleHwRes.success === false &&
    incompatibleHwRes.diagnostics.some(d => d.severity === 'error' && d.code === 'HARDWARE_INCOMPATIBLE_TARGET'),
  '4.5: Incompatible ESP32 + arduino_uno produces HARDWARE_INCOMPATIBLE_TARGET error'
);

// ─────────────────────────────────────────────────────────────────
// 5. Target Lowering, Multi-Backend & Deterministic BuildManifest
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 5. Target Lowering, Multi-Backend & BuildManifest ---');

function createSimpleBlinkOrPwmRequest(
  boardId: string,
  targetId: string,
  pin: string,
  usePwm: boolean,
  projectName: string
): CompileRequest {
  return {
    project: {
      id: `proj_${targetId}`,
      name: projectName,
      version: 2,
      hardware: { boardId, targetId },
    },
    graph: {
      schema: {
        nodes: [{ id: 'board', type: 'boardNode', data: { boardId }, position: { x: 0, y: 0 } }],
        edges: [],
      },
      flow: {
        nodes: [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          usePwm
            ? {
                id: 'pwm_1',
                type: 'baseNode',
                data: { nodeType: 'pwm_write', params: { pin, value: '128' } },
                position: { x: 200, y: 0 },
              }
            : {
                id: 'gpio_1',
                type: 'baseNode',
                data: { nodeType: 'digital_write', params: { pin, value: 'HIGH' } },
                position: { x: 200, y: 0 },
              },
        ],
        edges: [
          {
            id: 'e1',
            source: 'start_1',
            target: usePwm ? 'pwm_1' : 'gpio_1',
            sourceHandle: 'flow',
            targetHandle: 'flow',
          },
        ],
      },
    },
  };
}

const unoBackendRes = compile(createSimpleBlinkOrPwmRequest('arduino_uno', 'arduino_uno', '9', true, 'Uno PWM'));
assert(unoBackendRes.success === true, '5.1: arduino_uno compiles cleanly');
assert(unoBackendRes.generatedCode?.main.includes('analogWrite(9, 128);') === true, '5.1b: arduino_uno emits analogWrite');
assert(
  Boolean(unoBackendRes.buildManifest?.files['platformio.ini']?.includes('board = uno')) &&
    Boolean(unoBackendRes.buildManifest?.files['sketch.yaml']?.includes('arduino:avr:uno')) &&
    Boolean(unoBackendRes.buildManifest?.files['flow-build.json']),
  '5.1c: arduino_uno manifest emits platformio.ini, sketch.yaml, and flow-build.json'
);

const esp32PwmRes = compile(createSimpleBlinkOrPwmRequest('esp32', 'esp32_arduino', 'GPIO18', true, 'ESP32 LEDC'));
const esp32Code = esp32PwmRes.generatedCode?.main || '';
assert(esp32PwmRes.success === true, '5.2: esp32_arduino PWM compiles cleanly');
assert(
  esp32Code.includes('ledcSetup(') && esp32Code.includes('ledcAttachPin(') && esp32Code.includes('ledcWrite('),
  '5.2b: esp32_arduino lowers pwm_write to LEDC API calls'
);
assert(
  Boolean(esp32PwmRes.buildManifest?.files['sketch.yaml']?.includes('esp32:esp32:esp32')),
  '5.2c: esp32_arduino manifest contains esp32:esp32:esp32 FQBN'
);

const esp8266Res = compile(createSimpleBlinkOrPwmRequest('nodemcu_v2', 'esp8266_arduino', 'D5', false, 'ESP8266 Blink'));
assert(
  esp8266Res.success === true &&
    Boolean(esp8266Res.generatedCode?.main.includes('ESP8266 (Arduino Framework)')) &&
    Boolean(esp8266Res.buildManifest?.files['sketch.yaml']?.includes('esp8266:esp8266:nodemcuv2')),
  '5.3: esp8266_arduino compiles and generates nodemcuv2 manifest'
);

const stm32Res = compile(createSimpleBlinkOrPwmRequest('stm32_bluepill', 'stm32_arduino', 'PC13', false, 'STM32 Blink'));
assert(
  stm32Res.success === true &&
    Boolean(stm32Res.generatedCode?.main.includes('STM32 (Arduino Framework)')) &&
    Boolean(stm32Res.buildManifest?.files['platformio.ini']?.includes('bluepill_f103c8')),
  '5.4: stm32_arduino compiles and generates bluepill_f103c8 manifest'
);

const picoRes = compile(createSimpleBlinkOrPwmRequest('raspberry_pi_pico', 'pico_sdk', 'GP25', false, 'Pico Blink'));
assert(
  picoRes.success === true &&
    Boolean(picoRes.generatedCode?.main.includes('#include "pico/stdlib.h"')) &&
    Boolean(picoRes.generatedCode?.main.includes('stdio_init_all()')),
  '5.5: pico_sdk compiles with pico/stdlib.h and stdio_init_all()'
);
assert(
  Boolean(picoRes.buildManifest?.files['CMakeLists.txt']?.includes('pico_sdk_init()')) &&
    picoRes.buildManifest?.entrypoint === 'src/main.cpp',
  '5.5b: pico_sdk manifest emits CMakeLists.txt and src/main.cpp entrypoint'
);

const genericRes = compile(createSimpleBlinkOrPwmRequest('stm32_bluepill', 'generic', 'PC13', false, 'Generic Blink'));
assert(
  genericRes.success === true &&
    Boolean(genericRes.generatedCode?.main.includes('Generic Universal Target')) &&
    Boolean(genericRes.buildManifest?.files['platformio.ini']?.includes('board = bluepill_f103c8')),
  '5.6: generic target compiles on stm32_bluepill without silent Uno fallback'
);

const picoResRepeat = compile(createSimpleBlinkOrPwmRequest('raspberry_pi_pico', 'pico_sdk', 'GP25', false, 'Pico Blink'));
assert(
  JSON.stringify(picoRes.buildManifest) === JSON.stringify(picoResRepeat.buildManifest),
  '5.7: ProjectBuildManifest is 100% deterministic across repeated invocations'
);

// ─────────────────────────────────────────────────────────────────
// 6. Central Dependency Resolver: Deduplication & Conflict Diagnostics
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 6. Central resolveDependencies Deduplication & Conflict Diagnostics ---');

const dualI2cRes = compile({
  project: {
    name: 'Dual I2C',
    version: 2,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  },
  graph: {
    schema: {
      nodes: [
        { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
        { id: 'oled_1', type: 'componentNode', data: { packageId: 'oled_display', componentInstanceId: 'oled_1' }, position: { x: 200, y: 0 } },
        { id: 'lcd_1', type: 'componentNode', data: { packageId: 'lcd_16x2', componentInstanceId: 'lcd_1' }, position: { x: 200, y: 120 } },
      ],
      edges: [
        { id: 'e1', source: 'board', target: 'oled_1', sourceHandle: 'A4', targetHandle: 'sda' },
        { id: 'e2', source: 'board', target: 'oled_1', sourceHandle: 'A5', targetHandle: 'scl' },
        { id: 'e3', source: 'board', target: 'lcd_1', sourceHandle: 'A4', targetHandle: 'sda' },
        { id: 'e4', source: 'board', target: 'lcd_1', sourceHandle: 'A5', targetHandle: 'scl' },
      ],
    },
    flow: {
      nodes: [
        { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
        {
          id: 'oled_1',
          type: 'componentNode',
          data: { nodeType: 'component', packageId: 'oled_display', componentInstanceId: 'oled_1', params: { text: '"OLED"' } },
          position: { x: 200, y: 0 },
        },
        {
          id: 'lcd_1',
          type: 'componentNode',
          data: { nodeType: 'component', packageId: 'lcd_16x2', componentInstanceId: 'lcd_1', params: { text: '"LCD"' } },
          position: { x: 400, y: 0 },
        },
      ],
      edges: [
        { id: 'fe1', source: 'start_1', target: 'oled_1', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe2', source: 'oled_1', target: 'lcd_1', sourceHandle: 'flow', targetHandle: 'flow' },
      ],
    },
  },
});

const wireIncludesCount = (dualI2cRes.dependencies?.includes || []).filter(inc => inc.includes('Wire.h')).length;
assert(dualI2cRes.success === true, '6.1: Shared I2C bus (OLED + LCD on A4/A5) compiles without false pin conflict');
assert(wireIncludesCount === 1, `6.2: Wire.h deduplicated to exactly 1 include (got ${wireIncludesCount})`);

const pinConflictRes = compile({
  project: {
    name: 'Pin Conflict',
    version: 2,
    hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
  },
  graph: {
    schema: {
      nodes: [
        { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
        { id: 'led_1', type: 'componentNode', data: { packageId: 'led', componentInstanceId: 'led_1' }, position: { x: 200, y: 0 } },
        { id: 'led_2', type: 'componentNode', data: { packageId: 'led', componentInstanceId: 'led_2' }, position: { x: 200, y: 120 } },
      ],
      edges: [
        { id: 'e1', source: 'board', target: 'led_1', sourceHandle: 'D9', targetHandle: 'anode' },
        { id: 'e2', source: 'board', target: 'led_2', sourceHandle: 'D9', targetHandle: 'anode' },
      ],
    },
    flow: {
      nodes: [
        { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
        { id: 'led_1', type: 'componentNode', data: { nodeType: 'component', packageId: 'led', componentInstanceId: 'led_1' }, position: { x: 200, y: 0 } },
        { id: 'led_2', type: 'componentNode', data: { nodeType: 'component', packageId: 'led', componentInstanceId: 'led_2' }, position: { x: 400, y: 0 } },
      ],
      edges: [
        { id: 'fe1', source: 'start_1', target: 'led_1', sourceHandle: 'flow', targetHandle: 'flow' },
        { id: 'fe2', source: 'led_1', target: 'led_2', sourceHandle: 'flow', targetHandle: 'flow' },
      ],
    },
  },
});

assert(
  pinConflictRes.success === false &&
    pinConflictRes.diagnostics.some(d => d.code === 'DEPENDENCY_PIN_CONFLICT'),
  '6.3: Exclusive GPIO pin collision on D9 emits DEPENDENCY_PIN_CONFLICT'
);

// Direct resolveDependencies test for library version conflict, I2C address conflict, and target header incompatibility
const unoHw = resolveHardwareContractDetailed('arduino_uno', 'arduino_uno').hardware!;
const conflictIr = buildIR({ kind: 'Program', body: [] }, unoHw, [], []);
conflictIr.components.push(
  {
    instanceId: 'comp_a',
    packageId: 'pkg_a',
    instanceName: 'pkg_a_comp_a',
    pins: { sda: 'A4', scl: 'A5' },
    params: { address: '0x3C' },
    requiredHeaders: ['<Wire.h>', '<Wire.h>'],
    requiredLibraries: ['FastDriver@1.0.0'],
    globals: [],
    setupStatements: [],
  },
  {
    instanceId: 'comp_b',
    packageId: 'pkg_b',
    instanceName: 'pkg_b_comp_b',
    pins: { sda: 'A4', scl: 'A5' },
    params: { address: '0x3C' },
    requiredHeaders: ['Wire.h'],
    requiredLibraries: ['FastDriver@2.0.0'],
    globals: [],
    setupStatements: [],
  }
);
conflictIr.pinBindings.push(
  { componentInstanceId: 'comp_a', packageId: 'pkg_a', instanceName: 'pkg_a_comp_a', componentPin: 'cs', boardPin: 'D10', signal: 'spi_cs' },
  { componentInstanceId: 'comp_b', packageId: 'pkg_b', instanceName: 'pkg_b_comp_b', componentPin: 'csn', boardPin: 'D10', signal: 'spi_cs' }
);

const unoLoweredConflict = lowerIRForTarget(conflictIr, getTarget('arduino_uno'));
const depsConflict = resolveDependencies(unoLoweredConflict, getTarget('arduino_uno'));

assert(
  depsConflict.includes.filter(i => i.includes('Wire.h')).length === 1,
  '6.4: resolveDependencies deduplicates repeated Wire.h headers across components'
);
assert(
  depsConflict.diagnostics.some(d => d.code === 'DEPENDENCY_LIBRARY_VERSION_CONFLICT'),
  '6.5: resolveDependencies detects DEPENDENCY_LIBRARY_VERSION_CONFLICT'
);
assert(
  depsConflict.diagnostics.some(d => d.code === 'DEPENDENCY_I2C_ADDRESS_CONFLICT'),
  '6.6: resolveDependencies detects DEPENDENCY_I2C_ADDRESS_CONFLICT'
);
assert(
  depsConflict.diagnostics.some(d => d.code === 'DEPENDENCY_SPI_CS_CONFLICT'),
  '6.7: resolveDependencies detects DEPENDENCY_SPI_CS_CONFLICT'
);

const picoHw = resolveHardwareContractDetailed('raspberry_pi_pico', 'pico_sdk').hardware!;
const picoIncompatIr = buildIR({ kind: 'Program', body: [] }, picoHw, [], []);
picoIncompatIr.components.push({
  instanceId: 'servo_1',
  packageId: 'servo_motor',
  instanceName: 'servo_motor_servo_1',
  pins: { signal: 'GP2' },
  params: {},
  requiredHeaders: ['<Servo.h>'],
  requiredLibraries: [],
  globals: [],
  setupStatements: [],
});
const picoLowered = lowerIRForTarget(picoIncompatIr, getTarget('pico_sdk'));
const picoDeps = resolveDependencies(picoLowered, getTarget('pico_sdk'));
assert(
  picoDeps.diagnostics.some(d => d.code === 'DEPENDENCY_TARGET_INCOMPATIBLE'),
  '6.8: resolveDependencies flags Arduino-specific Servo.h on pico_sdk via DEPENDENCY_TARGET_INCOMPATIBLE'
);

// ─────────────────────────────────────────────────────────────────
// 7. Program Relationship Model & Board-Aware SemanticAnalyzer
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 7. buildProgramRelationshipModel & Board-Aware SemanticAnalyzer ---');

const relNodes: GraphNodeData[] = [
  { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
  {
    id: 'use_before_node',
    type: 'baseNode',
    data: { nodeType: 'print', params: { message: 'earlyVar' } },
    position: { x: 150, y: 0 },
  },
  {
    id: 'def_unused_node',
    type: 'baseNode',
    data: { nodeType: 'variable', params: { name: 'deadVar', type: 'int', value: '42' } },
    position: { x: 300, y: 0 },
  },
  {
    id: 'def_late_node',
    type: 'baseNode',
    data: { nodeType: 'variable', params: { name: 'earlyVar', type: 'int', value: '7' } },
    position: { x: 450, y: 0 },
  },
];
const relEdges: GraphEdgeData[] = [
  { id: 're1', source: 'start_1', target: 'use_before_node', sourceHandle: 'flow', targetHandle: 'flow' },
  { id: 're2', source: 'use_before_node', target: 'def_unused_node', sourceHandle: 'flow', targetHandle: 'flow' },
  { id: 're3', source: 'def_unused_node', target: 'def_late_node', sourceHandle: 'flow', targetHandle: 'flow' },
];

const relNorm = normalizeFlowGraph(relNodes, relEdges);
const relProgram = new GraphToASTCompiler(relNorm.nodes, relNorm.edges).compile();
const relModel = buildProgramRelationshipModel(relNorm.nodes, relNorm.edges, { program: relProgram });

assert(
  relModel.diagnostics.some(d => d.code === 'USE_BEFORE_DEF'),
  '7.1: buildProgramRelationshipModel detects USE_BEFORE_DEF'
);
assert(
  relModel.diagnostics.some(d => d.code === 'UNREAD_DEFINITION'),
  '7.2: buildProgramRelationshipModel detects UNREAD_DEFINITION'
);

const semAnalyzer = new SemanticAnalyzer();
const espValidAst = new GraphToASTCompiler(
  [
    { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
    { id: 'read_34', type: 'baseNode', data: { nodeType: 'analog_read', params: { pin: 'GPIO34', target: 'adcVal' } }, position: { x: 200, y: 0 } },
  ],
  [{ id: 'e1', source: 'start_1', target: 'read_34', sourceHandle: 'flow', targetHandle: 'flow' }]
).compile();
const espValidDiags = semAnalyzer.analyzeDiagnostics(espValidAst, new SymbolTable(null, 'global'), 'esp32');
assert(
  !espValidDiags.some(d => d.severity === 'error'),
  '7.3: Board-aware SemanticAnalyzer allows analogRead(GPIO34) on esp32'
);

const espInvalidAnalogAst = new GraphToASTCompiler(
  [
    { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
    { id: 'read_23', type: 'baseNode', data: { nodeType: 'analog_read', params: { pin: 'GPIO23', target: 'adcVal' } }, position: { x: 200, y: 0 } },
  ],
  [{ id: 'e1', source: 'start_1', target: 'read_23', sourceHandle: 'flow', targetHandle: 'flow' }]
).compile();
const espInvalidAnalogDiags = semAnalyzer.analyzeDiagnostics(espInvalidAnalogAst, new SymbolTable(null, 'global'), 'esp32');
assert(
  espInvalidAnalogDiags.some(d => d.code === 'SEMANTIC_PIN_NO_ANALOG'),
  '7.4: Board-aware SemanticAnalyzer rejects analogRead(GPIO23) on esp32 with SEMANTIC_PIN_NO_ANALOG'
);

const espInputOnlyWriteAst = new GraphToASTCompiler(
  [
    { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
    { id: 'write_34', type: 'baseNode', data: { nodeType: 'digital_write', params: { pin: 'GPIO34', value: 'HIGH' } }, position: { x: 200, y: 0 } },
  ],
  [{ id: 'e1', source: 'start_1', target: 'write_34', sourceHandle: 'flow', targetHandle: 'flow' }]
).compile();
const espInputOnlyDiags = semAnalyzer.analyzeDiagnostics(espInputOnlyWriteAst, new SymbolTable(null, 'global'), 'esp32');
assert(
  espInputOnlyDiags.some(d => d.code === 'SEMANTIC_PIN_NO_DIGITAL_OUTPUT'),
  '7.5: Board-aware SemanticAnalyzer rejects digitalWrite(GPIO34) on input-only ESP32 pin'
);

const unoInvalidAnalogAst = new GraphToASTCompiler(
  [
    { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
    { id: 'read_13', type: 'baseNode', data: { nodeType: 'analog_read', params: { pin: 'D13', target: 'adcVal' } }, position: { x: 200, y: 0 } },
  ],
  [{ id: 'e1', source: 'start_1', target: 'read_13', sourceHandle: 'flow', targetHandle: 'flow' }]
).compile();
const unoInvalidAnalogDiags = semAnalyzer.analyzeDiagnostics(unoInvalidAnalogAst, new SymbolTable(null, 'global'), 'arduino_uno');
assert(
  unoInvalidAnalogDiags.some(d => d.code === 'SEMANTIC_PIN_NO_ANALOG'),
  '7.6: Board-aware SemanticAnalyzer rejects analogRead(D13) on arduino_uno with SEMANTIC_PIN_NO_ANALOG'
);

// ─────────────────────────────────────────────────────────────────
// 8. Stateless Per-Invocation Compiler Isolation
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 8. Stateless Per-Invocation Compiler Isolation ---');

const isolatedReq = createLabelTestRequest('Stateless Probe');
const isolatedSnapshot = JSON.stringify(isolatedReq);

const firstRun = compile(isolatedReq);
// Interleave completely different target compilations between runs
compile(createSimpleBlinkOrPwmRequest('esp32', 'esp32_arduino', 'GPIO18', true, 'Interleave ESP32'));
compile(createSimpleBlinkOrPwmRequest('raspberry_pi_pico', 'pico_sdk', 'GP25', false, 'Interleave Pico'));
compile(dupRequest);
const secondRun = compile(isolatedReq);

assert(
  JSON.stringify(isolatedReq) === isolatedSnapshot,
  '8.1: compile() never mutates caller CompileRequest inputs'
);
assert(
  firstRun.success && secondRun.success &&
    firstRun.generatedCode?.main === secondRun.generatedCode?.main &&
    JSON.stringify(firstRun.ir) === JSON.stringify(secondRun.ir) &&
    JSON.stringify(firstRun.loweredIr) === JSON.stringify(secondRun.loweredIr) &&
    JSON.stringify(firstRun.dependencies) === JSON.stringify(secondRun.dependencies) &&
    JSON.stringify(firstRun.buildManifest) === JSON.stringify(secondRun.buildManifest),
  '8.2: Repeated compile() after interleaved multi-target compilations is 100% stateless & byte-identical'
);

// ─────────────────────────────────────────────────────────────────
// 9. Phase 1 Architecture Corrections (V-01 through V-05)
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 9. Phase 1 Architecture Corrections (V-01 through V-05) ---');

// V-01: MCU PinMode direction synthesis matches component-perspective pin signals
{
  const v01UnoHw = resolveHardwareContractDetailed('arduino_uno', 'arduino_uno').hardware!;
  const customSensorDef = {
    id: 'custom_dig_sensor',
    pins: [{ id: 'out', label: 'OUT', signal: 'digital_output', required: true }],
    outputs: [{ id: 'val', label: 'Val', type: 'bool' }],
    properties: [],
    dependencies: { includes: [], globals: [], setup: [] },
  };
  const customActuatorDef = {
    id: 'custom_dig_actuator',
    pins: [{ id: 'in', label: 'IN', signal: 'digital_input', required: true }],
    outputs: [],
    properties: [],
    dependencies: { includes: [], globals: [], setup: [] },
  };

  const v01Ir = buildIR(
    { kind: 'Program', body: [] },
    v01UnoHw,
    [
      { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
      { id: 's1', type: 'componentNode', data: { packageId: 'custom_dig_sensor', instanceName: 's1', definition: customSensorDef }, position: { x: 100, y: 0 } },
      { id: 'a1', type: 'componentNode', data: { packageId: 'custom_dig_actuator', instanceName: 'a1', definition: customActuatorDef }, position: { x: 100, y: 100 } },
    ],
    [
      { id: 'e_s1', source: 'board', target: 's1', sourceHandle: 'D4', targetHandle: 'out' },
      { id: 'e_a1', source: 'board', target: 'a1', sourceHandle: 'D7', targetHandle: 'in' },
    ]
  );
  const s1Mode = v01Ir.setup.find((s) => s.kind === 'PinMode' && s.pin === 'D4');
  const a1Mode = v01Ir.setup.find((s) => s.kind === 'PinMode' && s.pin === 'D7');
  assert(
    Boolean(s1Mode && s1Mode.kind === 'PinMode' && s1Mode.mode === 'INPUT'),
    '9.1a [V-01]: custom sensor (digital_output) synthesizes MCU PinMode INPUT'
  );
  assert(
    Boolean(a1Mode && a1Mode.kind === 'PinMode' && a1Mode.mode === 'OUTPUT'),
    '9.1b [V-01]: custom actuator (digital_input) synthesizes MCU PinMode OUTPUT'
  );

  // Conflict detection: explicit PinMode(D4, INPUT) + DigitalWrite(D4, HIGH)
  const conflictModeIr = buildIR(
    {
      kind: 'Program',
      body: [
        {
          kind: 'ExpressionStatement',
          expression: {
            kind: 'CallExpression',
            callee: 'pinMode',
            arguments: [
              { kind: 'Literal', value: 'D4', valueType: 'string' },
              { kind: 'Identifier', name: 'INPUT' },
            ],
          },
        },
        {
          kind: 'ExpressionStatement',
          expression: {
            kind: 'CallExpression',
            callee: 'digitalWrite',
            arguments: [
              { kind: 'Literal', value: 'D4', valueType: 'string' },
              { kind: 'Identifier', name: 'HIGH' },
            ],
          },
        },
      ],
    },
    v01UnoHw,
    [],
    []
  );
  assert(
    Boolean(conflictModeIr.diagnostics?.some((d) => d.code === 'IR_PIN_MODE_CONFLICT')),
    '9.1c [V-01]: conflicting PinMode(D4, INPUT) + digitalWrite(D4, HIGH) emits IR_PIN_MODE_CONFLICT'
  );
}

// V-02: Built-in third-party library components populate dependencies.libraries and manifest lib_deps
{
  const libChecks: Array<{ pkgId: string; expectedLib: string; pins: Array<[string, string]> }> = [
    { pkgId: 'dht11', expectedLib: 'adafruit/DHT sensor library', pins: [['D2', 'data']] },
    { pkgId: 'lcd_16x2', expectedLib: 'marcoschwartz/LiquidCrystal_I2C', pins: [['A4', 'sda'], ['A5', 'scl']] },
    { pkgId: 'oled_display', expectedLib: 'adafruit/Adafruit SSD1306', pins: [['A4', 'sda'], ['A5', 'scl']] },
    { pkgId: 'nrf24l01', expectedLib: 'nrf24/RF24', pins: [['D2', 'ce'], ['D4', 'csn'], ['D11', 'mosi'], ['D12', 'miso'], ['D13', 'sck']] },
  ];
  for (const check of libChecks) {
    const cid = `inst_${check.pkgId}`;
    const res = compile({
      project: { id: `v02_${check.pkgId}`, name: `v02_${check.pkgId}`, version: 2, hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } },
      graph: {
        schema: {
          nodes: [
            { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
            { id: cid, type: 'componentNode', data: { packageId: check.pkgId, componentInstanceId: cid }, position: { x: 200, y: 0 } },
          ],
          edges: check.pins.map(([bp, cp], idx) => ({ id: `e_${idx}`, source: 'board', target: cid, sourceHandle: bp, targetHandle: cp })),
        },
        flow: {
          nodes: [
            { id: 'start_n', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
            { id: cid, type: 'componentNode', data: { nodeType: 'component', packageId: check.pkgId, componentInstanceId: cid, params: { packageId: check.pkgId, componentInstanceId: cid } }, position: { x: 200, y: 0 } },
          ],
          edges: [{ id: 'fe1', source: 'start_n', target: cid, sourceHandle: 'flow', targetHandle: 'flow' }],
        },
      },
    });
    const pio = res.buildManifest?.files['platformio.ini'] || '';
    const yaml = res.buildManifest?.files['sketch.yaml'] || '';
    assert(
      res.success === true &&
        Boolean(res.dependencies?.libraries.some((l) => l.name === check.expectedLib)) &&
        pio.includes('lib_deps =') &&
        pio.includes(check.expectedLib) &&
        yaml.includes(check.expectedLib),
      `9.2 [${check.pkgId}]: V-02 declares "${check.expectedLib}" in dependencies, platformio.ini, and sketch.yaml`
    );
  }

  // servo_motor on esp32_arduino uses ESP32Servo; arduino_uno uses core Servo.h (no ESP32Servo)
  const espServoRes = compile({
    project: { id: 'v02_servo_esp32', name: 'v02_servo_esp32', version: 2, hardware: { boardId: 'esp32', targetId: 'esp32_arduino' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'esp32' }, position: { x: 0, y: 0 } },
          { id: 's1', type: 'componentNode', data: { packageId: 'servo_motor', componentInstanceId: 's1' }, position: { x: 200, y: 0 } },
        ],
        edges: [{ id: 'e1', source: 'board', target: 's1', sourceHandle: 'GPIO18', targetHandle: 'signal' }],
      },
      flow: {
        nodes: [
          { id: 'start_n', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 's1', type: 'componentNode', data: { nodeType: 'component', packageId: 'servo_motor', componentInstanceId: 's1', params: { packageId: 'servo_motor', componentInstanceId: 's1' } }, position: { x: 200, y: 0 } },
        ],
        edges: [{ id: 'fe1', source: 'start_n', target: 's1', sourceHandle: 'flow', targetHandle: 'flow' }],
      },
    },
  });
  assert(
    espServoRes.success === true &&
      Boolean(espServoRes.dependencies?.libraries.some((l) => l.name === 'madhephaestus/ESP32Servo')),
    '9.2b [servo_motor @ esp32_arduino]: V-02 declares madhephaestus/ESP32Servo'
  );
}

// V-03: Canonical IR is target-independent and preserves canonical pin IDs
{
  const unoHw = resolveHardwareContractDetailed('arduino_uno', 'arduino_uno').hardware!;
  const neutralIr = buildIR(
    { kind: 'Program', body: [] },
    unoHw,
    [
      { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
      { id: 'bt1', type: 'componentNode', data: { packageId: 'hc05_bluetooth', componentInstanceId: 'bt1', instanceName: 'bt1' }, position: { x: 200, y: 0 } },
    ],
    [
      { id: 'e_tx', source: 'board', target: 'bt1', sourceHandle: 'D1', targetHandle: 'tx' },
      { id: 'e_rx', source: 'board', target: 'bt1', sourceHandle: 'D2', targetHandle: 'rx' },
    ]
  );
  const irSnapshot = JSON.stringify(neutralIr);
  assert(
    neutralIr.components[0].pins.tx === 'D1' &&
      neutralIr.components[0].pins.rx === 'D2' &&
      neutralIr.components[0].globals.length === 0 &&
      neutralIr.components[0].setupStatements.length === 0 &&
      neutralIr.components[0].requiredHeaders.length === 0,
    '9.3a [V-03]: buildIR() preserves canonical pin IDs (D1/D2) with no target-specific globals/setup/headers'
  );
  const loweredUno = lowerIRForTarget(neutralIr, getTarget('arduino_uno'));
  const loweredEsp = lowerIRForTarget(neutralIr, getTarget('esp32_arduino'));
  assert(
    JSON.stringify(neutralIr) === irSnapshot &&
      Boolean(loweredUno.loweredComponents?.[0].globals.some((g) => g.includes('SoftwareSerial bt1('))) &&
      Boolean(loweredEsp.loweredComponents?.[0].globals.some((g) => g.includes('HardwareSerial& bt1 = Serial2;'))),
    '9.3b [V-03]: same IRProgram lowers independently to arduino_uno (SoftwareSerial) and esp32_arduino (Serial2) without mutation'
  );
}

// V-04: Unwired required pin placeholder in dep.globals emits error diagnostic instead of leaking $data
{
  const unwiredDhtRes = compile({
    project: { id: 'v04_dht_unwired', name: 'v04_dht_unwired', version: 2, hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
          { id: 'dht_u', type: 'componentNode', data: { packageId: 'dht11', componentInstanceId: 'dht_u' }, position: { x: 200, y: 0 } },
        ],
        edges: [],
      },
      flow: {
        nodes: [
          { id: 'start_n', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'dht_u', type: 'componentNode', data: { nodeType: 'component', packageId: 'dht11', componentInstanceId: 'dht_u', params: { packageId: 'dht11', componentInstanceId: 'dht_u' } }, position: { x: 200, y: 0 } },
        ],
        edges: [{ id: 'fe1', source: 'start_n', target: 'dht_u', sourceHandle: 'flow', targetHandle: 'flow' }],
      },
    },
  });
  assert(
    unwiredDhtRes.success === false &&
      unwiredDhtRes.diagnostics.some((d) => d.code === 'INSTANCE_REQUIRED_PIN_UNCONNECTED') &&
      !(unwiredDhtRes.generatedCode?.main || '').includes('$data'),
    '9.4a [V-04]: compile() rejects unwired dht11 data pin during expansion (no $data leak)'
  );

  // Direct lowering path (e.g. schema-only unwired component bypassing Flow expansion)
  const unoHwV04 = resolveHardwareContractDetailed('arduino_uno', 'arduino_uno').hardware!;
  const unwiredIr = buildIR(
    { kind: 'Program', body: [] },
    unoHwV04,
    [
      { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
      { id: 'dht_u', type: 'componentNode', data: { packageId: 'dht11', componentInstanceId: 'dht_u' }, position: { x: 200, y: 0 } },
    ],
    []
  );
  const unwiredLowered = lowerIRForTarget(unwiredIr, getTarget('arduino_uno'));
  assert(
    unwiredLowered.diagnostics.some((d) => d.code === 'LOWERING_UNRESOLVED_GLOBAL_PLACEHOLDER') &&
      !(unwiredLowered.loweredComponents?.[0].globals || []).some((g) => g.includes('$data')),
    '9.4b [V-04]: lowerIRForTarget() emits LOWERING_UNRESOLVED_GLOBAL_PLACEHOLDER and drops broken global'
  );
}

// V-05: Strict target compatibility rejects Arduino-only packages on non-Arduino native targets
{
  let dhtRejected = false;
  try {
    resolvePackageImplementation('dht11', 'pico_sdk');
  } catch (err: any) {
    dhtRejected = err?.code === 'UNSUPPORTED_TARGET';
  }
  assert(dhtRejected, '9.5a [V-05]: resolvePackageImplementation("dht11", "pico_sdk") throws UNSUPPORTED_TARGET');

  const ledPico = resolvePackageImplementation('led', 'pico_sdk');
  assert(
    ledPico.strategy === 'graph',
    '9.5b [V-05]: pure canonical-primitive package "led" still resolves cleanly on pico_sdk'
  );

  const picoServoRes = compile({
    project: { id: 'v05_servo_pico', name: 'v05_servo_pico', version: 2, hardware: { boardId: 'raspberry_pi_pico', targetId: 'pico_sdk' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'raspberry_pi_pico' }, position: { x: 0, y: 0 } },
          { id: 'sv1', type: 'componentNode', data: { packageId: 'servo_motor', componentInstanceId: 'sv1' }, position: { x: 200, y: 0 } },
        ],
        edges: [{ id: 'e1', source: 'board', target: 'sv1', sourceHandle: 'GP15', targetHandle: 'signal' }],
      },
      flow: {
        nodes: [
          { id: 'start_n', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'sv1', type: 'componentNode', data: { nodeType: 'component', packageId: 'servo_motor', componentInstanceId: 'sv1', params: { packageId: 'servo_motor', componentInstanceId: 'sv1' } }, position: { x: 200, y: 0 } },
        ],
        edges: [{ id: 'fe1', source: 'start_n', target: 'sv1', sourceHandle: 'flow', targetHandle: 'flow' }],
      },
    },
  });
  assert(
    picoServoRes.success === false &&
      picoServoRes.diagnostics.some((d) => d.code === 'UNSUPPORTED_TARGET'),
    '9.5c [V-05]: compile() with servo_motor on pico_sdk fails cleanly with UNSUPPORTED_TARGET'
  );
}

// ─────────────────────────────────────────────────────────────────
// 10. Phase 2 Architecture Corrections (V-06, V-07, V-09, V-11)
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 10. Phase 2 Architecture Corrections (V-06, V-07, V-09, V-11) ---');

// V-06: PicoSdkBackend uses overridden emitter hooks cleanly (no isPicoSdk flag in BaseCppGenerator)
{
  const picoReq = createSimpleBlinkOrPwmRequest('raspberry_pi_pico', 'pico_sdk', 'GP25', false, 'Pico Hook Test');
  picoReq.graph.flow.nodes.push({
    id: 'delay_1',
    type: 'baseNode',
    data: { nodeType: 'delay', params: { duration: '500', unit: 'ms' } },
    position: { x: 400, y: 0 },
  });
  picoReq.graph.flow.edges.push({
    id: 'e2',
    source: 'gpio_1',
    target: 'delay_1',
    sourceHandle: 'flow',
    targetHandle: 'flow',
  });
  const picoBlink = compile(picoReq);
  const picoCode = picoBlink.generatedCode?.main || '';
  assert(
    picoBlink.success === true &&
      picoCode.includes('int main()') &&
      picoCode.includes('gpio_init(') &&
      picoCode.includes('gpio_put(') &&
      picoCode.includes('sleep_ms('),
    '10.1 [V-06]: PicoSdkBackend emits native int main/gpio_init/gpio_put/sleep_ms via backend hooks'
  );

  // Check BaseCppGenerator delegates PeripheralOp without package/target flags
  const fs = require('fs');
  const baseCppSrc = fs.readFileSync('lib/compiler/backend/baseCppGenerator.ts', 'utf8');
  assert(
    baseCppSrc.includes('emitPeripheralOp(') &&
      !baseCppSrc.includes('isPicoSdk') &&
      !baseCppSrc.includes('useLedcForAnalogWrite') &&
      !baseCppSrc.includes("packageId === 'oled_display'") &&
      !baseCppSrc.includes("packageId === 'dc_motor'"),
    '10.2 [V-06]: BaseCppGenerator contains no isPicoSdk/useLedc/package-specific branches'
  );
}

// V-07 & V-11: Zero @xyflow/react imports in lib/compiler/ and lib/registry/components/types.ts; legacy generator deleted
{
  const fs = require('fs');
  const path = require('path');
  const filesToScan: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) filesToScan.push(full);
    }
  };
  walk('lib/compiler');
  filesToScan.push(path.join('lib', 'registry', 'components', 'types.ts'));
  const xyflowImports = filesToScan.filter((f) => fs.readFileSync(f, 'utf8').includes('@xyflow/react'));
  assert(
    xyflowImports.length === 0,
    `10.3 [V-07]: zero @xyflow/react imports in compiler & package contracts (found: ${xyflowImports.join(', ') || 'none'})`
  );
  const shimPath = path.join('lib', 'compiler', 'generator', 'arduinoGenerator.ts');
  const shimSrc = fs.existsSync(shimPath) ? fs.readFileSync(shimPath, 'utf8') : '';
  const prodImporters: string[] = [];
  const scanImporters = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (full.includes(path.join('lib', 'compiler', 'generator'))) continue;
      if (entry.isDirectory()) scanImporters(full);
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
        if (fs.readFileSync(full, 'utf8').includes('arduinoGenerator')) {
          prodImporters.push(full);
        }
      }
    }
  };
  ['app', 'components', 'store', 'lib'].forEach(scanImporters);
  assert(
    shimSrc.includes('@deprecated') &&
      !shimSrc.includes('@xyflow/react') &&
      shimSrc.includes("resolveBackendForTarget('arduino_uno')") &&
      prodImporters.length === 0,
    `10.4 [V-11]: legacy arduinoGenerator.ts is a React-free @deprecated shim unused in production (importers: ${prodImporters.join(', ') || 'none'})`
  );
}

// V-09: backend.validateIR() enforces backend capabilities on lowered IR
{
  const { getBackend } = require('../lib/compiler/backend');
  const picoBackend = getBackend('pico_sdk');
  const espBackend = getBackend('esp32_arduino');
  const unoHwV09 = resolveHardwareContractDetailed('arduino_uno', 'arduino_uno').hardware!;
  const mockIr = buildIR({ kind: 'Program', body: [] }, unoHwV09, [], []);
  const unloweredToneIr = {
    ir: mockIr,
    targetId: 'pico_sdk',
    targetCapabilities: ['gpio'],
    loweredSetup: [],
    loweredLoop: [
      {
        kind: 'PeripheralOp' as const,
        instanceName: 'bz',
        packageId: 'buzzer',
        op: 'tone',
        args: [
          { kind: 'Literal' as const, value: 8, valueType: 'int' as const },
          { kind: 'Literal' as const, value: 1000, valueType: 'int' as const },
        ],
      },
    ],
    loweredFunctions: [],
    diagnostics: [],
  };
  const picoToneDiags = picoBackend.validateIR(unloweredToneIr, { targetId: 'pico_sdk' });
  assert(
    picoToneDiags.length > 0 && picoToneDiags.some((d: any) => d.message.includes('tone')),
    '10.5a [V-09]: PicoSdkBackend.validateIR rejects unlowered tone op'
  );

  const loweredLedcIr = {
    ir: mockIr,
    targetId: 'esp32_arduino',
    targetCapabilities: ['gpio', 'ledc_pwm'],
    loweredSetup: [],
    loweredLoop: [
      {
        kind: 'Expr' as const,
        expression: {
          kind: 'Call' as const,
          callee: 'ledcWrite',
          args: [
            { kind: 'Literal' as const, value: 0, valueType: 'int' as const },
            { kind: 'Literal' as const, value: 128, valueType: 'int' as const },
          ],
        },
      },
    ],
    loweredFunctions: [],
    diagnostics: [],
  };
  const espLedcDiags = espBackend.validateIR(loweredLedcIr, { targetId: 'esp32_arduino' });
  assert(
    espLedcDiags.length === 0,
    '10.5b [V-09]: ESP32ArduinoBackend.validateIR accepts lowered ledcWrite'
  );
}

// ─────────────────────────────────────────────────────────────────
// 11. Phase 3 Pipeline Quality, Dockview Persistence & Hardening
//     (V-08, V-13, V-14, V-15, V-16)
// ─────────────────────────────────────────────────────────────────
console.log('\n--- 11. Phase 3 Architecture Corrections (V-08, V-13, V-14, V-15, V-16) ---');

// 11.1 [V-08]: compile.ts reuses GraphToASTCompiler's expanded graph instead of double expansion
{
  const fs = require('fs');
  const compileSrc = fs.readFileSync('lib/compiler/api/compile.ts', 'utf8');
  const { GraphToASTCompiler } = require('../lib/compiler/parser/graphParser');
  assert(
    !compileSrc.includes('expandForRelationshipAnalysis') &&
      typeof GraphToASTCompiler.prototype.getExpandedGraph === 'function' &&
      typeof GraphToASTCompiler.prototype.getNormalizedSubFlows === 'function',
    '11.1 [V-08]: compile.ts reuses GraphToASTCompiler expanded graph (no double expandComponentGraphs)'
  );
}

// 11.2 [V-13]: dead parallel legacy loader lib/packages/packageLoader.ts is deleted
{
  const fs = require('fs');
  const path = require('path');
  assert(
    !fs.existsSync(path.join('lib', 'packages', 'packageLoader.ts')),
    '11.2 [V-13]: legacy lib/packages/packageLoader.ts is deleted'
  );
}

// 11.3 [V-14]: Dockview layout persistence is versioned and strictly validated
{
  const {
    LAYOUT_SCHEMA_VERSION,
    parsePersistedDockviewLayout,
  } = require('../store/usePanelStore');
  const validPayload = JSON.stringify({
    version: LAYOUT_SCHEMA_VERSION,
    layout: {
      grid: { root: {}, width: 1200, height: 800, orientation: 'HORIZONTAL' },
      panels: {
        workspace: { id: 'workspace', contentComponent: 'workspace' },
        sidebar: { id: 'sidebar', contentComponent: 'sidebar' },
      },
    },
    panelWidths: { sidebar: 999, properties: 100 },
  });
  const parsedValid = parsePersistedDockviewLayout(validPayload);
  assert(
    parsePersistedDockviewLayout(null) === null &&
      parsePersistedDockviewLayout('{bad json') === null &&
      parsePersistedDockviewLayout(JSON.stringify({ grid: {}, panels: { workspace: { contentComponent: 'workspace' } } })) === null &&
      parsePersistedDockviewLayout(JSON.stringify({ version: LAYOUT_SCHEMA_VERSION, layout: { grid: {}, panels: { sidebar: { contentComponent: 'sidebar' } } } })) === null &&
      parsePersistedDockviewLayout(JSON.stringify({ version: LAYOUT_SCHEMA_VERSION, layout: { grid: {}, panels: { workspace: { contentComponent: 'workspace' }, bogus: { contentComponent: 'evil' } } } })) === null &&
      parsedValid !== null &&
      parsedValid.panelWidths.sidebar === 500 &&
      parsedValid.panelWidths.properties === 180,
    '11.3 [V-14]: parsePersistedDockviewLayout rejects invalid/v1/corrupted layouts and clamps valid v2 widths'
  );
}

// 11.4 [V-15]: TARGET_GENERIC & GenericCppBackend have no hidden AVR / Arduino boilerplate defaults
{
  const { TARGET_GENERIC } = require('../lib/registry/boards/targets');
  const genericCompile = compile(createSimpleBlinkOrPwmRequest('stm32_bluepill', 'generic', 'PC13', false, 'Generic Clean'));
  assert(
    TARGET_GENERIC.mcuId !== 'atmega328p' &&
      TARGET_GENERIC.defaultCompiler !== 'arduino_cpp' &&
      genericCompile.success === true &&
      !genericCompile.generatedCode?.main.includes('Serial.begin(9600)'),
    '11.4 [V-15]: TARGET_GENERIC has no hidden atmega328p/arduino_cpp default and emits no Serial.begin(9600)'
  );
}

// 11.5 [V-16]: Duplicate explicit instanceName emits IR_DUPLICATE_INSTANCE_NAME and fails compile()
{
  const dupRes = compile({
    project: { id: 'v16_dup', name: 'v16_dup', version: 2, hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
          { id: 'led_a', type: 'componentNode', data: { packageId: 'led', componentInstanceId: 'led_a', instanceName: 'dup_led' }, position: { x: 200, y: 0 } },
          { id: 'led_b', type: 'componentNode', data: { packageId: 'led', componentInstanceId: 'led_b', instanceName: 'dup_led' }, position: { x: 200, y: 120 } },
        ],
        edges: [
          { id: 'e1', source: 'board', target: 'led_a', sourceHandle: 'D8', targetHandle: 'anode' },
          { id: 'e2', source: 'board', target: 'led_b', sourceHandle: 'D9', targetHandle: 'anode' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
        ],
        edges: [],
      },
    },
  });
  assert(
    dupRes.success === false &&
      dupRes.diagnostics.some((d) => d.code === 'IR_DUPLICATE_INSTANCE_NAME'),
    '11.5 [V-16]: duplicate explicit instanceName fails compile() with IR_DUPLICATE_INSTANCE_NAME'
  );
}

// 11.6: Auto-generated UI timestamp node IDs never leak into generated C++ variable/instance names
{
  const tsRes = compile({
    project: { id: 'ts_clean', name: 'ts_clean', version: 2, hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' } },
    graph: {
      schema: {
        nodes: [
          { id: 'board', type: 'boardNode', data: { boardId: 'arduino_uno' }, position: { x: 0, y: 0 } },
          { id: 'comp-1798301854645', type: 'componentNode', data: { packageId: 'ultrasonic_hcsr04' }, position: { x: 200, y: 0 } },
        ],
        edges: [
          { id: 'e1', source: 'board', target: 'comp-1798301854645', sourceHandle: 'D11', targetHandle: 'trig' },
          { id: 'e2', source: 'board', target: 'comp-1798301854645', sourceHandle: 'D10', targetHandle: 'echo' },
        ],
      },
      flow: {
        nodes: [
          { id: 'start_1', type: 'baseNode', data: { nodeType: 'start' }, position: { x: 0, y: 0 } },
          { id: 'node-1798301854645', type: 'componentNode', data: { nodeType: 'component', packageId: 'ultrasonic_hcsr04', params: { packageId: 'ultrasonic_hcsr04', target: 'distance1' } }, position: { x: 180, y: 0 } },
          { id: 'node-1798301859999', type: 'componentNode', data: { nodeType: 'component', packageId: 'ultrasonic_hcsr04', params: { packageId: 'ultrasonic_hcsr04', target: 'distance2' } }, position: { x: 360, y: 0 } },
        ],
        edges: [
          { id: 'fe1', source: 'start_1', target: 'node-1798301854645', sourceHandle: 'flow', targetHandle: 'flow' },
          { id: 'fe2', source: 'node-1798301854645', target: 'node-1798301859999', sourceHandle: 'flow', targetHandle: 'flow' },
        ],
      },
    },
  });
  const tsCode = tsRes.generatedCode?.main || '';
  assert(
    tsRes.success === true &&
      tsCode.includes('ultrasonic_hcsr04_duration') &&
      tsCode.includes('ultrasonic_hcsr04_2_duration') &&
      !tsCode.includes('1798301854645') &&
      !tsCode.includes('1798301859999') &&
      !tsCode.includes('node_179') &&
      !tsCode.includes('comp_179'),
    '11.6: auto-generated timestamp IDs produce clean ultrasonic_hcsr04_duration / ultrasonic_hcsr04_2_duration with zero timestamp leakage'
  );
}

// 11.7 [V-12]: Legacy cppParser.ts and layout.ts are retired (replaced by canonical lib/compiler/reverse)
{
  const fs = require('fs');
  const path = require('path');
  assert(
    !fs.existsSync(path.join('lib', 'ir', 'cppParser.ts')) &&
      !fs.existsSync(path.join('lib', 'ir', 'layout.ts')),
    '11.7 [V-12]: legacy lib/ir/cppParser.ts and lib/ir/layout.ts are deleted'
  );
}

console.log('\n==================================================');
console.log(`SUMMARY: ${passed} passed, ${failed} failed`);
console.log('==================================================\n');

if (failed > 0) {
  process.exit(1);
}
