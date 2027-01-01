import { describe, expect, test } from 'vitest';
import { deduplicatePinsById, getVisibleNodeParams } from '../../lib/registry/nodeParamUtils';

function keys(params: Record<string, any>): string[] {
  return getVisibleNodeParams(params).map(([k]) => k);
}

describe('node param and pin deduplication', () => {
  test('LCD 16x2 hides duplicate sdaPin/sclPin and generic pin', () => {
    const k = keys({
      packageId: 'lcd_16x2',
      text: '"Hello"',
      row: '0',
      col: '0',
      sda: 'A4',
      sdaPin: 'A4',
      scl: 'A5',
      sclPin: 'A5',
      pin: 'A4',
    });
    expect(k).toEqual(['text', 'row', 'col', 'sda', 'scl']);
  });

  test('DHT hides generic pin and dataPin alias when data is present', () => {
    const k = keys({
      packageId: 'dht11',
      varTemp: 'temp',
      varHum: 'hum',
      pin: '2',
      data: '2',
      dataPin: '2',
    });
    expect(k).toEqual(['varTemp', 'varHum', 'data']);
  });

  test('Ultrasonic hides trigPin/echoPin when trig/echo are present', () => {
    const k = keys({
      packageId: 'ultrasonic_hcsr04',
      target: 'distance',
      trig: '9',
      trigPin: '9',
      echo: '10',
      echoPin: '10',
      pin: '9',
    });
    expect(k).toEqual(['target', 'trig', 'echo']);
  });

  test('Servo hides signalPin and generic pin when signal is present', () => {
    const k = keys({
      packageId: 'servo_motor',
      pin: '9',
      signal: '9',
      signalPin: '9',
      angle: '90',
    });
    expect(k).toEqual(['signal', 'angle']);
  });

  test('Flame/Soil sensors hide generic pin and doPin/aoPin aliases', () => {
    const k = keys({
      packageId: 'flame_sensor',
      target: 'flameVal',
      pin: '4',
      do: '4',
      doPin: '4',
      ao: 'A0',
      aoPin: 'A0',
    });
    expect(k).toEqual(['target', 'do', 'ao']);
  });

  test('deduplicates keys case-insensitively keeping first occurrence', () => {
    const k = keys({
      sda: 'A4',
      SDA: 'A4',
      SdaPin: 'A4',
      SCL: 'A5',
      scl: 'A5',
    });
    expect(k).toEqual(['sda', 'SCL']);
  });

  test('deduplicatePinsById removes case-insensitive duplicate pin entries', () => {
    const pins = deduplicatePinsById([
      { id: 'vcc', label: 'VCC' },
      { id: 'sda', label: 'SDA' },
      { id: 'SDA', label: 'SDA duplicate' },
      { id: 'scl', label: 'SCL' },
      { id: 'gnd', label: 'GND' },
      { id: 'gnd', label: 'GND dup' },
    ]);
    expect(pins.map((p) => p.id)).toEqual(['vcc', 'sda', 'scl', 'gnd']);
  });
});
