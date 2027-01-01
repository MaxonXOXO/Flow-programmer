import assert from 'node:assert/strict'
import { compile } from '../lib/compiler/api'
import { SimulationEngine } from '../lib/compiler/runtime/simulationEngine'

function buildSirenProject(repeatCount: string) {
  return {
    project: {
      name: 'siren_test',
      version: 2,
      hardware: { boardId: 'arduino_uno', targetId: 'arduino_uno' },
    },
    graph: {
      schema: {
        nodes: [
          {
            id: 'board',
            type: 'boardNode',
            position: { x: 0, y: 0 },
            data: { boardId: 'arduino_uno', platform: 'arduino_uno' },
          },
        ],
        edges: [],
      },
      flow: {
        nodes: [
          { id: 'start', type: 'baseNode', position: { x: 0, y: 0 }, data: { label: 'Start', nodeType: 'start', params: {} } },
          { id: 'ir_var', type: 'baseNode', position: { x: 100, y: 0 }, data: { label: 'IR', nodeType: 'variable', params: { name: 'ir', value: '1' } } },
          { id: 'cond', type: 'baseNode', position: { x: 200, y: 0 }, data: { label: 'If IR', nodeType: 'condition', params: { condition: 'ir == 1' } } },
          { id: 'siren', type: 'baseNode', position: { x: 350, y: 0 }, data: { label: 'Siren', nodeType: 'simple_loop', params: { name: 'sirenBlink', repeatCount } } },
          { id: 'end', type: 'baseNode', position: { x: 500, y: 0 }, data: { label: 'End', nodeType: 'end', params: {} } },
        ],
        edges: [
          { id: 'e1', source: 'start', sourceHandle: 'flow', target: 'ir_var' },
          { id: 'e2', source: 'ir_var', sourceHandle: 'flow', target: 'cond' },
          { id: 'e3', source: 'cond', sourceHandle: 'true', target: 'siren' },
          { id: 'e4', source: 'siren', sourceHandle: 'flow', target: 'end' },
        ],
      },
      subFlows: {
        siren: {
          nodes: [
            { id: 'siren-start', type: 'baseNode', position: { x: 0, y: 0 }, data: { label: 'sirenBlink Start', nodeType: 'start', params: {} } },
            { id: 'r_on', type: 'baseNode', position: { x: 100, y: 0 }, data: { label: 'Red ON', nodeType: 'digital_write', params: { pin: '8', value: 'HIGH' } } },
            { id: 'd1', type: 'baseNode', position: { x: 200, y: 0 }, data: { label: 'Delay', nodeType: 'delay', params: { duration: '200', unit: 'ms' } } },
            { id: 'r_off', type: 'baseNode', position: { x: 300, y: 0 }, data: { label: 'Red OFF', nodeType: 'digital_write', params: { pin: '8', value: 'LOW' } } },
            { id: 'b_on', type: 'baseNode', position: { x: 400, y: 0 }, data: { label: 'Blue ON', nodeType: 'digital_write', params: { pin: '9', value: 'HIGH' } } },
            { id: 'd2', type: 'baseNode', position: { x: 500, y: 0 }, data: { label: 'Delay', nodeType: 'delay', params: { duration: '200', unit: 'ms' } } },
            { id: 'b_off', type: 'baseNode', position: { x: 600, y: 0 }, data: { label: 'Blue OFF', nodeType: 'digital_write', params: { pin: '9', value: 'LOW' } } },
            { id: 'siren-end', type: 'baseNode', position: { x: 700, y: 0 }, data: { label: 'Loop End', nodeType: 'end', params: {} } },
          ],
          edges: [
            { id: 'se1', source: 'siren-start', sourceHandle: 'flow', target: 'r_on' },
            { id: 'se2', source: 'r_on', sourceHandle: 'flow', target: 'd1' },
            { id: 'se3', source: 'd1', sourceHandle: 'flow', target: 'r_off' },
            { id: 'se4', source: 'r_off', sourceHandle: 'flow', target: 'b_on' },
            { id: 'se5', source: 'b_on', sourceHandle: 'flow', target: 'd2' },
            { id: 'se6', source: 'd2', sourceHandle: 'flow', target: 'b_off' },
            { id: 'se7', source: 'b_off', sourceHandle: 'flow', target: 'siren-end' },
          ],
        },
      },
    },
  }
}

// 1. repeatCount = 1: inlined inside if (ir == 1), no function declaration
{
  const result = compile(buildSirenProject('1') as any)
  assert.equal(result.success, true, `Expected compile success, got diagnostics: ${JSON.stringify(result.diagnostics)}`)
  const code = result.generatedCode?.main || ''
  assert.equal(/void\s+sirenBlink\s*\(/.test(code), false, 'Should NOT emit a void sirenBlink() function declaration')
  assert.match(code, /if\s*\(\s*\(?\s*ir\s*==\s*1\s*\)?\s*\)/, 'Should contain if (ir == 1) branch')
  assert.match(code, /digitalWrite\(\s*8\s*,\s*HIGH\s*\)/, 'Should inline Red ON digitalWrite')
  assert.match(code, /digitalWrite\(\s*9\s*,\s*LOW\s*\)/, 'Should inline Blue OFF digitalWrite')
  assert.equal(/for\s*\(\s*int\s+_rep_/.test(code), false, 'repeatCount=1 should inline without wrapper for loop')

  const engine = new SimulationEngine()
  engine.loadProgram((result.loweredIr || result.ir || result.ast) as any)
  let steps = 0
  let done = false
  while (!done && steps < 50) {
    const res = engine.step()
    assert.equal(res.error, undefined, `Unexpected sim error: ${res.error}`)
    done = res.done
    steps++
  }
  assert.equal(done, true, 'Simulation should finish cleanly')
  console.log('PASS: 1. Simple Loop repeatCount=1 inlines inside if branch and simulates cleanly')
}

// 2. repeatCount = 3: wrapped in for loop < 3, no function declaration
{
  const result = compile(buildSirenProject('3') as any)
  assert.equal(result.success, true, `Expected compile success, got diagnostics: ${JSON.stringify(result.diagnostics)}`)
  const code = result.generatedCode?.main || ''
  assert.equal(/void\s+sirenBlink\s*\(/.test(code), false, 'Should NOT emit a void sirenBlink() function declaration')
  assert.match(code, /for\s*\(\s*int\s+_rep_siren\s*=\s*0\s*;\s*\(?\s*_rep_siren\s*<\s*3\s*\)?\s*;/, 'Should wrap sequence in for loop < 3')

  const engine = new SimulationEngine()
  engine.loadProgram((result.loweredIr || result.ir || result.ast) as any)
  let steps = 0
  let done = false
  while (!done && steps < 200) {
    const res = engine.step()
    assert.equal(res.error, undefined, `Unexpected sim error: ${res.error}`)
    done = res.done
    steps++
  }
  assert.equal(done, true, 'Simulation should finish cleanly after 3 repeats')
  const pinWrites = engine.getSnapshot().logs.filter((l) => l.source === 'pin')
  assert.equal(pinWrites.length, 12, `Expected 4 digitalWrites x 3 repeats = 12 pin logs, got ${pinWrites.length}`)
  console.log(`PASS: 2. Simple Loop repeatCount=3 wraps in for loop and executes 3x (${pinWrites.length} pin writes)`)
}

// 3. loopForever=true: emits for (int _rep_siren = 0; 1; ...) and runs multiple cycles in SimulationEngine
{
  const req = buildSirenProject('1') as any
  req.graph.flow.nodes[3].data.params.loopForever = true
  const result = compile(req)
  assert.equal(result.success, true, `Expected compile success, got diagnostics: ${JSON.stringify(result.diagnostics)}`)
  const code = result.generatedCode?.main || ''
  assert.equal(/void\s+sirenBlink\s*\(/.test(code), false, 'Should NOT emit a void sirenBlink() function declaration')
  assert.match(code, /for\s*\(\s*int\s+_rep_siren\s*=\s*0\s*;\s*1\s*;/, 'Should emit infinite for loop with condition 1')

  const engine = new SimulationEngine()
  engine.loadProgram((result.loweredIr || result.ir || result.ast) as any)
  for (let i = 0; i < 40; i++) {
    const res = engine.step()
    assert.equal(res.error, undefined, `Unexpected sim error: ${res.error}`)
    assert.equal(res.done, false, 'loopForever should keep repeating')
  }
  const pinWrites = engine.getSnapshot().logs.filter((l) => l.source === 'pin')
  assert.ok(pinWrites.length >= 8, `Expected >= 8 pin writes across multiple infinite loop cycles, got ${pinWrites.length}`)
  console.log(`PASS: 3. Simple Loop loopForever=true repeats continuously (${pinWrites.length} pin writes in 40 steps)`)
}

console.log('ALL SIMPLE LOOP TESTS PASSED')
