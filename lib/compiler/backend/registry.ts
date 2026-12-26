import { CompilerBackend } from './types';
import { ArduinoCppBackend } from './arduinoBackend';
import { ESP32ArduinoBackend } from './esp32Backend';
import {
  ESP8266ArduinoBackend,
  GenericCppBackend,
  PicoSdkBackend,
  STM32ArduinoBackend,
} from './additionalBackends';

export { validateBackendCapabilities, validateLoweredIRCapabilities } from './capabilities';

class BackendRegistry {
  private backends: Map<string, CompilerBackend> = new Map();
  private targetMapping: Map<string, string> = new Map();

  constructor() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    // 1. Arduino Uno
    const unoBackend = new ArduinoCppBackend('arduino_uno', 'Arduino C++ Backend', 'arduino_cpp_backend');
    this.registerBackend(unoBackend);
    this.targetMapping.set('arduino_uno', unoBackend.id);
    this.targetMapping.set('arduino-uno', unoBackend.id);

    // 2. Arduino Mega
    const megaBackend = new ArduinoCppBackend('arduino_mega', 'Arduino Mega C++ Backend', 'arduino_mega_cpp_backend');
    this.registerBackend(megaBackend);
    this.targetMapping.set('arduino_mega', megaBackend.id);
    this.targetMapping.set('arduino_mega_2560', megaBackend.id);

    // 3. ESP32 Arduino Framework
    const esp32Backend = new ESP32ArduinoBackend();
    this.registerBackend(esp32Backend);
    this.targetMapping.set('esp32_arduino', esp32Backend.id);
    this.targetMapping.set('esp32', esp32Backend.id);

    // 4. ESP8266 Arduino Framework
    const esp8266Backend = new ESP8266ArduinoBackend();
    this.registerBackend(esp8266Backend);
    this.targetMapping.set('esp8266_arduino', esp8266Backend.id);
    this.targetMapping.set('esp8266', esp8266Backend.id);

    // 5. STM32 Arduino Framework
    const stm32Backend = new STM32ArduinoBackend();
    this.registerBackend(stm32Backend);
    this.targetMapping.set('stm32_arduino', stm32Backend.id);
    this.targetMapping.set('stm32', stm32Backend.id);

    // 6. Raspberry Pi Pico SDK
    const picoBackend = new PicoSdkBackend();
    this.registerBackend(picoBackend);
    this.targetMapping.set('pico_sdk', picoBackend.id);
    this.targetMapping.set('rp2040', picoBackend.id);

    // 7. Generic Universal Target
    const genericBackend = new GenericCppBackend();
    this.registerBackend(genericBackend);
    this.targetMapping.set('generic', genericBackend.id);
  }

  public registerBackend(backend: CompilerBackend): void {
    this.backends.set(backend.id, backend);
    this.targetMapping.set(backend.targetId, backend.id);
  }

  public getBackend(targetIdOrBackendId: string): CompilerBackend | undefined {
    if (this.backends.has(targetIdOrBackendId)) {
      return this.backends.get(targetIdOrBackendId);
    }
    const backendId = this.targetMapping.get(targetIdOrBackendId);
    if (backendId && this.backends.has(backendId)) {
      return this.backends.get(backendId);
    }
    return undefined;
  }

  public resolveBackendForTarget(targetId: string): CompilerBackend {
    const backend = this.getBackend(targetId);
    if (!backend) {
      throw new Error(`Compiler backend unavailable for target '${targetId}'.`);
    }
    return backend;
  }

  public getAllBackends(): CompilerBackend[] {
    return Array.from(new Set(this.backends.values()));
  }
}

// Global Singleton Registry
const backendRegistry = new BackendRegistry();

export function registerBackend(backend: CompilerBackend): void {
  backendRegistry.registerBackend(backend);
}

export function getBackend(targetIdOrBackendId: string): CompilerBackend | undefined {
  return backendRegistry.getBackend(targetIdOrBackendId);
}

export function resolveBackendForTarget(targetId: string): CompilerBackend {
  return backendRegistry.resolveBackendForTarget(targetId);
}

export function getAllBackends(): CompilerBackend[] {
  return backendRegistry.getAllBackends();
}
