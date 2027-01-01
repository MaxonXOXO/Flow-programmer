import { resolvePackageImplementation } from '../lib/compiler/packages/packageResolver';
import { dispatchPackageExecution } from '../lib/compiler/packages/packageDispatcher';
import { UltrasonicHCSR04Package } from '../lib/registry/components/sensors/ultrasonic_hcsr04';
import { ArduinoUnoGenerator } from '../lib/compiler/generator/arduinoGenerator';
import { ProgramNode } from '../lib/compiler/ast/ast';

function runPackageExecutionTests() {
  console.log('--- STARTING PACKAGE EXECUTION MODEL TESTS ---');

  // Test 1: Resolve Package Implementation by ID
  console.log('\n[Test 1] Resolving HC-SR04 package by ID...');
  const resolvedById = resolvePackageImplementation('ultrasonic_hcsr04');
  console.log('Resolved by ID:', resolvedById);
  if (resolvedById.strategy !== 'graph') {
    throw new Error(`Test 1 failed: Expected strategy 'graph', got '${resolvedById.strategy}'`);
  }
  if (resolvedById.version !== 1) {
    throw new Error(`Test 1 failed: Expected version 1, got ${resolvedById.version}`);
  }
  if (resolvedById.packageId !== 'ultrasonic_hcsr04') {
    throw new Error(`Test 1 failed: Expected packageId 'ultrasonic_hcsr04', got '${resolvedById.packageId}'`);
  }

  // Test 2: Resolve Package Implementation by Package Object
  console.log('\n[Test 2] Resolving HC-SR04 package by PackageDefinition object...');
  const resolvedByObj = resolvePackageImplementation(UltrasonicHCSR04Package as any);
  console.log('Resolved by Object:', resolvedByObj);
  if (resolvedByObj.strategy !== 'graph') {
    throw new Error(`Test 2 failed: Expected strategy 'graph', got '${resolvedByObj.strategy}'`);
  }

  // Test 3: Dispatch Graph Strategy
  console.log('\n[Test 3] Dispatching graph strategy for HC-SR04...');
  const dispatchResult = dispatchPackageExecution('ultrasonic_hcsr04', { instanceName: 'ultrasonic_1' });
  console.log('Dispatch Result:', dispatchResult);
  if (!dispatchResult.handled || dispatchResult.strategy !== 'graph') {
    throw new Error('Test 3 failed: Dispatching graph package did not return handled graph result');
  }

  // Test 4: Subflow Strategy Dispatch (Normalized to 'graph')
  console.log('\n[Test 4] Testing Subflow strategy dispatch...');
  const mockSubflowPackage = {
    metadata: { id: 'mock_subflow', name: 'Mock Subflow' },
    pins: [],
    outputs: [],
    properties: [],
    dependencies: { includes: [], globals: [], setup: [] },
    implementation: { strategy: 'subflow' as const, version: 1 }
  };

  const subflowDispatch = dispatchPackageExecution(mockSubflowPackage as any);
  if (!subflowDispatch.handled || subflowDispatch.strategy !== 'graph') {
    throw new Error(`Test 4 failed: Expected handled graph dispatch for subflow, got ${JSON.stringify(subflowDispatch)}`);
  }

  // Test 5: Native Strategy Dispatch
  console.log('\n[Test 5] Testing Native strategy dispatch...');
  const mockNativePackage = {
    metadata: { id: 'mock_native', name: 'Mock Native' },
    pins: [],
    outputs: [],
    properties: [],
    dependencies: { includes: [], globals: [], setup: [] },
    implementation: { strategy: 'native' as const, version: 1 }
  };

  const nativeDispatch = dispatchPackageExecution(mockNativePackage as any);
  if (!nativeDispatch.handled || nativeDispatch.strategy !== 'native') {
    throw new Error(`Test 5 failed: Expected handled native dispatch, got ${JSON.stringify(nativeDispatch)}`);
  }

  // Test 6: Arduino Uno Generator Integration
  console.log('\n[Test 6] Testing Arduino Uno Generator with HC-SR04 connections...');
  const mockProgram: ProgramNode = {
    kind: 'Program',
    body: []
  };

  const schemaNodes = [
    {
      id: 'arduino-uno',
      type: 'boardNode',
      data: { label: 'Arduino Uno' },
      position: { x: 0, y: 0 }
    },
    {
      id: 'comp_ultrasonic',
      type: 'componentNode',
      data: { label: 'Ultrasonic HC-SR04', packageId: 'ultrasonic_hcsr04', params: { packageId: 'ultrasonic_hcsr04' } },
      position: { x: 100, y: 0 }
    }
  ];

  const schemaEdges = [
    {
      id: 'e1',
      source: 'comp_ultrasonic',
      target: 'arduino-uno',
      sourceHandle: 'trig',
      targetHandle: 'd9'
    },
    {
      id: 'e2',
      source: 'comp_ultrasonic',
      target: 'arduino-uno',
      sourceHandle: 'echo',
      targetHandle: 'd10'
    }
  ];

  const generator = new ArduinoUnoGenerator();
  const codeOutput = generator.generate(mockProgram, schemaNodes, schemaEdges);
  console.log('Generated Arduino Setup Code:\n', codeOutput.main);
  
  if (!codeOutput.main.includes('ULTRASONIC_HCSR04_COMP_ULTRASONIC_TRIG') || !codeOutput.main.includes('pinMode')) {
    throw new Error('Test 6 failed: Generated code output did not include expected canonical setup pins');
  }

  console.log('\n--- ALL PACKAGE EXECUTION MODEL TESTS PASSED ---');
}

runPackageExecutionTests();
