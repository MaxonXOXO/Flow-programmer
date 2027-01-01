import assert from 'node:assert/strict'
import { SimulationEngine } from '../lib/compiler/runtime/simulationEngine'
import type { IRProgram } from '../lib/compiler/ir/types'

function createBaseProgram(setup: IRProgram['setup'], loop: IRProgram['loop']): IRProgram {
  return {
    hardware: {
      boardId: 'arduino_uno',
      boardName: 'Arduino Uno',
      mcuId: 'atmega328p',
      architectureId: 'avr',
      targetId: 'arduino_avr',
      targetName: 'Arduino AVR',
      framework: 'arduino',
    } as any,
    components: [],
    pinBindings: [],
    functions: [],
    setup,
    loop,
  }
}

// 1. PinMode, DigitalWrite, AnalogWrite, DigitalRead, AnalogRead
{
  const engine = new SimulationEngine()
  const program = createBaseProgram(
    [
      { kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' },
      { kind: 'PinMode', pin: 'D2', mode: 'INPUT' },
      { kind: 'PinMode', pin: 'D9', mode: 'OUTPUT' },
    ],
    [
      { kind: 'DigitalWrite', pin: 'D13', value: { kind: 'Literal', value: 1, valueType: 'int' } },
      { kind: 'AnalogWrite', pin: 'D9', value: { kind: 'Literal', value: 200, valueType: 'int' } },
      { kind: 'VarDecl', name: 'btn', dataType: 'int', init: { kind: 'DigitalRead', pin: 'D2' } },
      { kind: 'VarDecl', name: 'adc', dataType: 'int', init: { kind: 'AnalogRead', pin: 'A0' } },
      { kind: 'VarDecl', name: 'rx', dataType: 'int', init: { kind: 'SerialReadInt' } },
    ]
  )

  engine.loadProgram(program)
  engine.setPinInput('D2', 1, 'digital')
  engine.setPinInput('A0', 777, 'analog')
  engine.pushSerialInput('42')

  let steps = 0
  let done = false
  while (!done && steps < 50) {
    const res = engine.step()
    assert.equal(res.error, undefined, `Unexpected runtime error: ${res.error}`)
    done = res.done
    steps++
  }

  assert.equal(done, true, 'Default mode should complete in a single pass')
  const snap = engine.getSnapshot()
  assert.equal(snap.pinStates.D13?.value, 1, 'D13 digital output should be HIGH (1)')
  assert.equal(snap.pinStates.D13?.kind, 'digital')
  assert.equal(snap.pinStates.D9?.value, 200, 'D9 PWM output should be 200')
  assert.equal(snap.pinStates.D9?.kind, 'analog')
  assert.equal(snap.pinStates.D2?.value, 1, 'D2 digital input should reflect injected value 1')
  assert.equal(snap.pinStates.A0?.value, 777, 'A0 analog input should reflect injected value 777')
  assert.equal(snap.variables.btn, 1, 'btn variable should read DigitalRead(D2) === 1')
  assert.equal(snap.variables.adc, 777, 'adc variable should read AnalogRead(A0) === 777')
  assert.equal(snap.variables.rx, 42, 'rx variable should read SerialReadInt() === 42')
  console.log('PASS: 1. Pin I/O, AnalogRead/Write, and SerialReadInt')
}

// 2. continuousLoop runs setup once and repeats loop
{
  const engine = new SimulationEngine()
  const program = createBaseProgram(
    [{ kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' }],
    [
      { kind: 'DigitalWrite', pin: 'D13', value: { kind: 'Literal', value: 1, valueType: 'int' } },
      { kind: 'SerialPrint', args: [{ kind: 'Literal', value: 'tick', valueType: 'string' }], newline: true },
    ]
  )

  engine.loadProgram(program, [], { continuousLoop: true })

  // Step through setup + multiple loop iterations
  for (let i = 0; i < 7; i++) {
    const res = engine.step()
    assert.equal(res.done, false, 'continuousLoop should not terminate')
    assert.equal(res.error, undefined)
  }

  const snap = engine.getSnapshot()
  assert.ok(snap.cycleCount >= 2, `Expected cycleCount >= 2, got ${snap.cycleCount}`)
  const serialLogs = snap.logs.filter((l) => l.source === 'serial')
  assert.ok(serialLogs.length >= 3, `Expected >= 3 serial logs, got ${serialLogs.length}`)
  const pinLogs = snap.logs.filter((l) => l.source === 'pin')
  assert.ok(pinLogs.length >= 3, `Expected >= 3 pin logs, got ${pinLogs.length}`)
  console.log(`PASS: 2. continuousLoop (cycleCount=${snap.cycleCount}, serialLogs=${serialLogs.length})`)
}

// 3. Default continuousLoop=false finishes after one pass
{
  const engine = new SimulationEngine()
  const program = createBaseProgram(
    [],
    [{ kind: 'SerialPrint', args: [{ kind: 'Literal', value: 'once', valueType: 'string' }], newline: true }]
  )
  engine.loadProgram(program)
  const first = engine.step()
  assert.equal(first.done, false)
  const second = engine.step()
  assert.equal(second.done, true)
  assert.equal(engine.getSnapshot().cycleCount, 0)
  console.log('PASS: 3. Default single-pass completion')
}

// 4. Built-in Arduino constants (LOW/HIGH) + pin normalization ("13" vs "D13") + Ultrasonic PulseIn
{
  const engine = new SimulationEngine()
  const program: IRProgram = {
    ...createBaseProgram(
      [
        { kind: 'PinMode', pin: 'D13', mode: 'OUTPUT' },
        { kind: 'PinMode', pin: 'D12', mode: 'INPUT' },
      ],
      [
        { kind: 'DigitalWrite', pin: '13', value: { kind: 'Var', name: 'LOW' } },
        { kind: 'DigitalWrite', pin: '13', value: { kind: 'Var', name: 'HIGH' } },
        {
          kind: 'VarDecl',
          name: 'duration',
          dataType: 'float',
          init: { kind: 'PulseIn', pin: '12', state: { kind: 'Var', name: 'HIGH' } },
        },
        {
          kind: 'VarDecl',
          name: 'distCm',
          dataType: 'float',
          init: {
            kind: 'Binary',
            op: '/',
            left: {
              kind: 'Binary',
              op: '*',
              left: { kind: 'Var', name: 'duration' },
              right: { kind: 'Literal', value: 0.034, valueType: 'float' },
            },
            right: { kind: 'Literal', value: 2, valueType: 'int' },
          },
        },
        {
          kind: 'VarDecl',
          name: 'modTest',
          dataType: 'int',
          init: {
            kind: 'Binary',
            op: '%',
            left: { kind: 'Literal', value: 10, valueType: 'int' },
            right: { kind: 'Literal', value: 3, valueType: 'int' },
          },
        },
      ]
    ),
    components: [
      {
        instanceId: 'comp_us_1',
        packageId: 'ultrasonic_hcsr04',
        instanceName: 'ultrasonic_hcsr04_comp_us_1',
        pins: { TRIG: 'D13', ECHO: 'D12' },
        params: {},
        requiredHeaders: [],
        requiredLibraries: [],
        globals: [],
        setupStatements: [],
      },
    ],
    pinBindings: [
      {
        componentInstanceId: 'comp_us_1',
        packageId: 'ultrasonic_hcsr04',
        instanceName: 'ultrasonic_hcsr04_comp_us_1',
        componentPin: 'ECHO',
        boardPin: 'D12',
        signal: 'digital',
      },
    ],
  }

  engine.loadProgram(program)
  engine.setHardwareMockValue('ultrasonic_hcsr04_comp_us_1', 'distance', 120)

  let steps = 0
  let done = false
  while (!done && steps < 50) {
    const res = engine.step()
    assert.equal(res.error, undefined, `Unexpected runtime error: ${res.error}`)
    done = res.done
    steps++
  }

  const snap = engine.getSnapshot()
  assert.equal(snap.pinStates.D13?.value, 1, 'Pin "13" should resolve to D13 and be HIGH (1)')
  assert.equal(snap.pinStates['13'], undefined, 'Should not create duplicate pin entry "13"')
  assert.ok(
    Math.abs(Number(snap.variables.distCm) - 120) < 0.1,
    `Expected distCm ~= 120, got ${snap.variables.distCm}`
  )
  assert.equal(snap.variables.modTest, 1, '10 % 3 should equal 1')
  console.log(`PASS: 4. Built-in LOW/HIGH constants, pin normalization, Ultrasonic PulseIn (distCm=${snap.variables.distCm})`)
}

console.log('ALL SIMULATION ENGINE TESTS PASSED')
