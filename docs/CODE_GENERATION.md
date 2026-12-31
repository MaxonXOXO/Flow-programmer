# Code Generation & Modular Backends

Flow IDE's code generator emits clean, idiomatic, syntax-error-free C++ directly from the `LoweredIRProgram`. Instead of hardcoding one target, it uses a pluggable **`CompilerBackend` registry** in [`lib/compiler/backend/`](../lib/compiler/backend/).

---

## Registered Backends

All default backends are registered in [`lib/compiler/backend/registry.ts`](../lib/compiler/backend/registry.ts):

| Target ID (and aliases) | Backend Class | Framework / Toolchain | Monitor Baud |
| :--- | :--- | :--- | :--- |
| `arduino_uno`, `arduino-uno` | `ArduinoCppBackend` | Arduino AVR (`avr-g++`, `arduino:avr:uno`) | `9600` |
| `arduino_mega`, `arduino_mega_2560` | `ArduinoCppBackend` | Arduino AVR (`avr-g++`, `arduino:avr:mega`) | `9600` |
| `esp32_arduino`, `esp32` | `ESP32ArduinoBackend` | Arduino ESP32 (`xtensa-esp32-elf-g++`, LEDC PWM) | `115200` |
| `esp8266_arduino`, `esp8266` | `ESP8266ArduinoBackend` | Arduino ESP8266 (`xtensa-lx106-elf-g++`) | `115200` |
| `stm32_arduino`, `stm32` | `STM32ArduinoBackend` | STM32duino (`arm-none-eabi-g++`, `stlink`) | `115200` |
| `pico_sdk`, `rp2040` | `PicoSdkBackend` | Raspberry Pi Pico SDK (`arm-none-eabi-gcc`, `picotool`) | `115200` |
| `generic` | `GenericCppBackend` | Universal C++ output | — |

---

## How Code Emission Works

```mermaid
flowchart LR
    IR["LoweredIRProgram"] --> Dep["resolveDependencies()"]
    Dep --> BE["getBackend(targetId)"]
    BE --> Val["backend.validateIR()"]
    Val --> Base["BaseCppGenerator &amp;<br/>peripheralEmitters.ts"]
    Base --> Out["Generated C++ (.ino / main.cpp)"]
    Out --> Man["generateBuildManifest()<br/>(platformio.ini, sketch.yaml, FQBN)"]
```

- **`baseCppGenerator.ts`** handles core C++ formatting: `#include` headers, global declarations, `setup()`, `loop()`, user-defined helper functions, indentation, and safe expression printing.
- **`peripheralEmitters.ts`** maps `PeripheralOp` IR nodes to driver-specific calls (e.g., servo writes, DHT reads, OLED/LCD display operations, motor drivers).
- **`capabilities.ts`** validates that the selected backend supports every primitive used in the IR (`validateLoweredIRCapabilities`) before emitting a single line of code.

---

## Build Manifest Generation

In addition to C++ source code, [`lib/compiler/build/manifest.ts`](../lib/compiler/build/manifest.ts) produces a structured `ProjectBuildManifest` tailored to the target board:
- PlatformIO configuration (`platform`, `board`, `framework`, `monitor_speed`)
- Arduino CLI profile (`fqbn`, `arduinoPlatform`, `sketch.yaml`)
- Toolchain details (`compiler`, `uploadProtocol`)

This lets learners copy code into Arduino IDE, build with PlatformIO, or verify directly via Flow IDE's `/api/verify` route.

---

## How to Add a New Compiler Backend

Adding a new target backend (for example, native ESP-IDF or Zephyr) takes just three steps:

1. **Implement `CompilerBackend`** in `lib/compiler/backend/myBackend.ts`:
   ```ts
   import type { CompilerBackend, BackendContext, GeneratedCode } from './types';
   import type { LoweredIRProgram } from '../ir/types';
   import type { ResolvedDependencies } from '../dependencies/types';

   export class MyCustomBackend implements CompilerBackend {
     id = 'my_custom_backend';
     targetId = 'my_custom_target';
     name = 'My Custom Embedded Backend';

     validateIR(ir: LoweredIRProgram, ctx: BackendContext) {
       // Return any backend-specific diagnostics here
       return [];
     }

     generateFromIR(
       ir: LoweredIRProgram,
       deps: ResolvedDependencies,
       ctx: BackendContext
     ): GeneratedCode {
       // Emit target source code from ir.loweredSetup, ir.loweredLoop, ir.loweredFunctions
       return { code: '// generated code', language: 'cpp' };
     }
   }
   ```

2. **Register it** in `BackendRegistry.registerDefaults()` inside `lib/compiler/backend/registry.ts`:
   ```ts
   const myBackend = new MyCustomBackend();
   this.registerBackend(myBackend);
   this.targetMapping.set('my_custom_target', myBackend.id);
   ```

3. **Add a build profile** in `BOARD_AND_TARGET_PROFILES` inside `lib/compiler/build/manifest.ts` so `platformio.ini` and Arduino CLI manifests emit automatically.

Because the backend consumes `LoweredIRProgram`, you never have to re-implement graph parsing, subflow expansion, or semantic validation.
