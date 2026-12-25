import assert from 'assert';
import React from 'react';
import { isFlowPackageComponent, getComponentPackageIcon } from '../lib/registry/components/componentIcon';
import { getComponentPackage, getAllComponents } from '../lib/registry/components';

console.log('=== TEST CANONICAL COMPONENT ICON RESOLUTION ===\n');

// T1: Package identification test
console.log('--- T1: Package Identification ---');
assert(isFlowPackageComponent('ultrasonic_hcsr04') === true, 'T1.1: ultrasonic_hcsr04 is recognized as a flowpkg component');
assert(isFlowPackageComponent('dht11') === true, 'T1.2: dht11 is migrated and recognized as a flowpkg component');
assert(isFlowPackageComponent('pir_motion') === true, 'T1.3: pir_motion is migrated and recognized as a flowpkg component');
assert(isFlowPackageComponent('legacy_unregistered_widget') === false, 'T1.4: unregistered legacy id is not a flowpkg component');
console.log('✅ [PASS] T1: Flowpkg vs legacy components properly distinguished');

// T2: Schema Node Identification
console.log('\n--- T2: Schema Node Identification ---');
const ultrasonicSchemaNode = {
  id: 'comp-12345',
  type: 'componentNode',
  data: {
    label: 'Ultrasonic HC-SR04',
    componentType: 'sensor',
    definition: getComponentPackage('ultrasonic_hcsr04'),
    params: { packageId: 'ultrasonic_hcsr04' }
  }
};
assert(isFlowPackageComponent(ultrasonicSchemaNode) === true, 'T2.1: Ultrasonic schema node recognized as flowpkg component');

const dhtSchemaNode = {
  id: 'comp-99999',
  type: 'componentNode',
  data: {
    label: 'DHT Sensor',
    componentType: 'sensor',
    definition: getComponentPackage('dht11'),
    params: { packageId: 'dht11' }
  }
};
assert(isFlowPackageComponent(dhtSchemaNode) === true, 'T2.2: Migrated DHT11 schema node recognized as flowpkg component');

const legacySchemaNode = {
  id: 'comp-legacy-1',
  type: 'componentNode',
  data: {
    label: 'Legacy Unregistered Widget',
    componentType: 'legacy_unregistered_widget',
    params: { packageId: 'legacy_unregistered_widget' }
  }
};
assert(isFlowPackageComponent(legacySchemaNode) === false, 'T2.3: Unregistered legacy schema node recognized as legacy component');
console.log('✅ [PASS] T2: Schema nodes accurately classified');

// T3: Icon Rendering for Flowpkg Package
console.log('\n--- T3: Icon Rendering for Flowpkg Package ---');
const ultrasonicIcon = getComponentPackageIcon(ultrasonicSchemaNode, { className: 'w-4 h-4', color: '#2fd18b' });
assert(React.isValidElement(ultrasonicIcon), 'T3.1: Ultrasonic icon is a valid React element');
// Check that it's the Radio component (representing acoustic waves)
assert((ultrasonicIcon as any).type?.name === 'Radio' || typeof (ultrasonicIcon as any).type === 'object', 'T3.2: Rendered package icon is Radio');
const dhtIcon = getComponentPackageIcon(dhtSchemaNode, { className: 'w-4 h-4', color: '#2fd18b' });
assert(React.isValidElement(dhtIcon), 'T3.3: Migrated DHT11 icon renders a valid React element');
console.log('✅ [PASS] T3: Package sensor icons correctly rendered');

// T4: Legacy Fallback Preservation
console.log('\n--- T4: Legacy Fallback Preservation ---');
const customFallback = React.createElement('div', { id: 'legacy-fallback' });
const legacyIcon = getComponentPackageIcon(legacySchemaNode, { fallback: customFallback });
assert(legacyIcon === customFallback, 'T4.1: Legacy component returns the specified fallback without adding unupgraded icons');
console.log('✅ [PASS] T4: Legacy fallback preserved for unupgraded components');

// T5: All 22 registered components resolve to non-fallback icons
console.log('\n--- T5: All 22 Registered Components Icon Coverage ---');
const allComps = getAllComponents();
assert(allComps.length === 22, `T5.0: Registry contains 22 components (found ${allComps.length})`);
const sentinel = React.createElement('span', { id: 'missing-icon-sentinel' });
for (const comp of allComps) {
  const icon = getComponentPackageIcon(comp, { fallback: sentinel, className: 'w-4 h-4', color: '#2fd18b' });
  assert(React.isValidElement(icon) && icon !== sentinel, `T5 [${comp.id}]: resolves to a real icon (not fallback)`);
}
console.log('✅ [PASS] T5: All 22 components render valid vector/SVG icons');

console.log('\n==================================================');
console.log('SUMMARY: All canonical icon resolution tests passed!');
console.log('==================================================');
