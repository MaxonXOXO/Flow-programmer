import type { ResolvedHardwareContract } from '../api/types';
import type { GeneratedCode } from '../backend/types';
import type { ResolvedDependencies } from '../dependencies/types';
import type { LoweredIRProgram } from '../ir/types';
import type { ProjectBuildManifest, ProjectBuildToolchain } from './types';

interface TargetBuildProfile {
  envName: string;
  pioPlatform: string;
  pioBoard: string;
  pioFramework: string;
  fqbn: string;
  arduinoPlatform: string;
  monitorSpeed: number;
  isPicoSdk?: boolean;
  toolchain: ProjectBuildToolchain;
}

const BOARD_AND_TARGET_PROFILES: Record<string, TargetBuildProfile> = {
  arduino_uno: {
    envName: 'arduino_uno',
    pioPlatform: 'atmelavr',
    pioBoard: 'uno',
    pioFramework: 'arduino',
    fqbn: 'arduino:avr:uno',
    arduinoPlatform: 'arduino:avr',
    monitorSpeed: 9600,
    toolchain: {
      framework: 'arduino',
      compiler: 'avr-g++',
      uploadProtocol: 'arduino',
    },
  },
  arduino_mega: {
    envName: 'arduino_mega',
    pioPlatform: 'atmelavr',
    pioBoard: 'megaatmega2560',
    pioFramework: 'arduino',
    fqbn: 'arduino:avr:mega',
    arduinoPlatform: 'arduino:avr',
    monitorSpeed: 9600,
    toolchain: {
      framework: 'arduino',
      compiler: 'avr-g++',
      uploadProtocol: 'wiring',
    },
  },
  arduino_mega_2560: {
    envName: 'arduino_mega',
    pioPlatform: 'atmelavr',
    pioBoard: 'megaatmega2560',
    pioFramework: 'arduino',
    fqbn: 'arduino:avr:mega',
    arduinoPlatform: 'arduino:avr',
    monitorSpeed: 9600,
    toolchain: {
      framework: 'arduino',
      compiler: 'avr-g++',
      uploadProtocol: 'wiring',
    },
  },
  esp32_arduino: {
    envName: 'esp32_arduino',
    pioPlatform: 'espressif32',
    pioBoard: 'esp32dev',
    pioFramework: 'arduino',
    fqbn: 'esp32:esp32:esp32',
    arduinoPlatform: 'esp32:esp32',
    monitorSpeed: 115200,
    toolchain: {
      framework: 'arduino',
      compiler: 'xtensa-esp32-elf-g++',
      uploadProtocol: 'esptool',
    },
  },
  esp8266_arduino: {
    envName: 'esp8266_arduino',
    pioPlatform: 'espressif8266',
    pioBoard: 'nodemcuv2',
    pioFramework: 'arduino',
    fqbn: 'esp8266:esp8266:nodemcuv2',
    arduinoPlatform: 'esp8266:esp8266',
    monitorSpeed: 115200,
    toolchain: {
      framework: 'arduino',
      compiler: 'xtensa-lx106-elf-g++',
      uploadProtocol: 'esptool',
    },
  },
  stm32_arduino: {
    envName: 'stm32_arduino',
    pioPlatform: 'ststm32',
    pioBoard: 'bluepill_f103c8',
    pioFramework: 'arduino',
    fqbn: 'STMicroelectronics:stm32:GenF1',
    arduinoPlatform: 'STMicroelectronics:stm32',
    monitorSpeed: 115200,
    toolchain: {
      framework: 'arduino',
      compiler: 'arm-none-eabi-g++',
      uploadProtocol: 'stlink',
    },
  },
  pico_sdk: {
    envName: 'pico_sdk',
    pioPlatform: 'raspberrypi',
    pioBoard: 'pico',
    pioFramework: 'picosdk',
    fqbn: 'rp2040:rp2040:rpipico',
    arduinoPlatform: 'rp2040:rp2040',
    monitorSpeed: 115200,
    isPicoSdk: true,
    toolchain: {
      framework: 'pico-sdk',
      compiler: 'arm-none-eabi-gcc',
      uploadProtocol: 'picotool',
    },
  },
  esp32_idf: {
    envName: 'esp32_idf',
    pioPlatform: 'espressif32',
    pioBoard: 'esp32dev',
    pioFramework: 'espidf',
    fqbn: 'esp32:esp32:esp32',
    arduinoPlatform: 'esp32:esp32',
    monitorSpeed: 115200,
    toolchain: {
      framework: 'esp-idf',
      compiler: 'xtensa-esp32-elf-gcc',
      uploadProtocol: 'esptool',
    },
  },
  stm32_hal: {
    envName: 'stm32_hal',
    pioPlatform: 'ststm32',
    pioBoard: 'bluepill_f103c8',
    pioFramework: 'stm32cube',
    fqbn: 'STMicroelectronics:stm32:GenF1',
    arduinoPlatform: 'STMicroelectronics:stm32',
    monitorSpeed: 115200,
    toolchain: {
      framework: 'stm32cube',
      compiler: 'arm-none-eabi-gcc',
      uploadProtocol: 'stlink',
    },
  },
  generic: {
    envName: 'generic',
    pioPlatform: 'generic',
    pioBoard: 'generic',
    pioFramework: 'arduino',
    fqbn: 'generic:generic:generic',
    arduinoPlatform: 'generic:generic',
    monitorSpeed: 9600,
    toolchain: {
      framework: 'generic',
      compiler: 'c++',
      uploadProtocol: 'serial',
    },
  },
};

const BOARD_ALIAS_PROFILES: Record<string, string> = {
  arduino_uno: 'arduino_uno',
  'arduino-uno': 'arduino_uno',
  arduino_mega: 'arduino_mega',
  arduino_mega_2560: 'arduino_mega',
  esp32: 'esp32_arduino',
  esp32_devkit_c: 'esp32_arduino',
  nodemcu_v2: 'esp8266_arduino',
  esp8266: 'esp8266_arduino',
  stm32_bluepill: 'stm32_arduino',
  stm32: 'stm32_arduino',
  raspberry_pi_pico: 'pico_sdk',
  rp2040: 'pico_sdk',
};

function sanitizeProjectSlug(projectName: string): string {
  const slug = projectName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'flow_project';
}

function resolveBuildProfile(hardware: ResolvedHardwareContract): TargetBuildProfile {
  const targetKey = (hardware.targetId || '').toLowerCase().replace(/-/g, '_');
  const boardKey = (hardware.boardId || '').toLowerCase().replace(/-/g, '_');

  if (targetKey !== 'generic' && BOARD_AND_TARGET_PROFILES[targetKey]) {
    return BOARD_AND_TARGET_PROFILES[targetKey];
  }

  const mappedBoardProfile = BOARD_ALIAS_PROFILES[boardKey];
  if (mappedBoardProfile && BOARD_AND_TARGET_PROFILES[mappedBoardProfile]) {
    return BOARD_AND_TARGET_PROFILES[mappedBoardProfile];
  }

  if (targetKey === 'generic') {
    return BOARD_AND_TARGET_PROFILES.generic;
  }

  throw new Error(
    `Build manifest profile unavailable for board "${hardware.boardId}" and target "${hardware.targetId}".`
  );
}

function ensureArduinoHeader(source: string): string {
  if (/^\s*#include\s+[<"]Arduino\.h[>"]/m.test(source)) {
    return source;
  }
  return `#include <Arduino.h>\n\n${source}`;
}

function formatPlatformIoIni(
  profile: TargetBuildProfile,
  deps: ResolvedDependencies
): string {
  const lines: string[] = [
    `[env:${profile.envName}]`,
    `platform = ${profile.pioPlatform}`,
    `board = ${profile.pioBoard}`,
    `framework = ${profile.pioFramework}`,
    `monitor_speed = ${profile.monitorSpeed}`,
  ];

  if (deps.libraries.length > 0) {
    const sortedLibs = [...deps.libraries].sort((a, b) => a.name.localeCompare(b.name));
    lines.push('lib_deps =');
    for (const lib of sortedLibs) {
      lines.push(`    ${lib.name}${lib.version ? `@${lib.version}` : ''}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function formatSketchYaml(
  profile: TargetBuildProfile,
  deps: ResolvedDependencies
): string {
  const lines: string[] = [
    `default_fqbn: ${profile.fqbn}`,
    `default_profile: ${profile.envName}`,
    'profiles:',
    `  ${profile.envName}:`,
    `    fqbn: ${profile.fqbn}`,
    '    platforms:',
    `      - platform: ${profile.arduinoPlatform}`,
  ];

  if (deps.libraries.length > 0) {
    const sortedLibs = [...deps.libraries].sort((a, b) => a.name.localeCompare(b.name));
    lines.push('    libraries:');
    for (const lib of sortedLibs) {
      lines.push(lib.version ? `      - ${lib.name} (${lib.version})` : `      - ${lib.name}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function formatPicoCMakeLists(projectSlug: string, deps: ResolvedDependencies): string {
  const libs = ['pico_stdlib'];
  if (deps.runtimeRequirements.includes('pwm')) libs.push('hardware_pwm');
  if (deps.runtimeRequirements.includes('adc')) libs.push('hardware_adc');
  if (deps.runtimeRequirements.includes('i2c')) libs.push('hardware_i2c');
  if (deps.runtimeRequirements.includes('spi')) libs.push('hardware_spi');

  const uniqueLibs = Array.from(new Set(libs)).sort((a, b) => {
    if (a === 'pico_stdlib') return -1;
    if (b === 'pico_stdlib') return 1;
    return a.localeCompare(b);
  });

  return [
    'cmake_minimum_required(VERSION 3.13)',
    'include(pico_sdk_import.cmake)',
    `project(${projectSlug} C CXX ASM)`,
    'set(CMAKE_C_STANDARD 11)',
    'set(CMAKE_CXX_STANDARD 17)',
    'pico_sdk_init()',
    `add_executable(${projectSlug}`,
    '  src/main.cpp',
    ')',
    `target_link_libraries(${projectSlug}`,
    ...uniqueLibs.map((lib) => `  ${lib}`),
    ')',
    `pico_enable_stdio_usb(${projectSlug} 1)`,
    `pico_enable_stdio_uart(${projectSlug} 1)`,
    `pico_add_extra_outputs(${projectSlug})`,
    '',
  ].join('\n');
}

/**
 * Generates a deterministic ProjectBuildManifest including source files,
 * `platformio.ini`, `sketch.yaml`, and `flow-build.json`.
 */
export function generateBuildManifest(
  loweredIr: LoweredIRProgram,
  generated: GeneratedCode,
  deps: ResolvedDependencies,
  hardware: ResolvedHardwareContract,
  projectName: string
): ProjectBuildManifest {
  const normalizedProjectName = (projectName || '').trim() || 'Flow Project';
  const projectSlug = sanitizeProjectSlug(normalizedProjectName);
  const profile = resolveBuildProfile(hardware);

  const rawFiles: Record<string, string> = {};

  let entrypoint: string;
  if (profile.isPicoSdk) {
    entrypoint = 'src/main.cpp';
    rawFiles['src/main.cpp'] = generated.main;
    rawFiles['CMakeLists.txt'] = formatPicoCMakeLists(projectSlug, deps);
  } else {
    entrypoint = `${projectSlug}.ino`;
    rawFiles[entrypoint] = generated.main;
    rawFiles['src/main.cpp'] = ensureArduinoHeader(generated.main);
  }

  // Deterministic placement of secondary generated files
  const extraKeys = Object.keys(generated.files || {}).sort((a, b) => a.localeCompare(b));
  for (const key of extraKeys) {
    rawFiles[key] = generated.files[key];
  }

  rawFiles['platformio.ini'] = formatPlatformIoIni(profile, deps);
  rawFiles['sketch.yaml'] = formatSketchYaml(profile, deps);

  const sortedComponents = [...(loweredIr.ir.components || [])]
    .sort((a, b) => a.instanceName.localeCompare(b.instanceName))
    .map((c) => ({
      instanceId: c.instanceId,
      packageId: c.packageId,
      instanceName: c.instanceName,
      pins: Object.fromEntries(
        Object.entries(c.pins || {}).sort(([k1], [k2]) => k1.localeCompare(k2))
      ),
    }));

  const sortedPinBindings = [...(loweredIr.ir.pinBindings || [])].sort((a, b) =>
    `${a.instanceName}:${a.componentPin}:${a.boardPin}`.localeCompare(
      `${b.instanceName}:${b.componentPin}:${b.boardPin}`
    )
  );

  const buildMetadata = {
    schemaVersion: 1,
    projectName: normalizedProjectName,
    entrypoint,
    hardware: {
      boardId: hardware.boardId,
      targetId: hardware.targetId,
      mcuId: hardware.mcuId,
      architecture: hardware.architecture,
      boardName: hardware.boardName,
      targetName: hardware.targetName,
    },
    toolchain: profile.toolchain,
    targetCapabilities: [...(loweredIr.targetCapabilities || [])].sort((a, b) =>
      a.localeCompare(b)
    ),
    dependencies: {
      includes: deps.includes,
      libraries: deps.libraries,
      runtimeRequirements: deps.runtimeRequirements,
      diagnosticCount: deps.diagnostics.length,
    },
    components: sortedComponents,
    pinBindings: sortedPinBindings,
    files: [...Object.keys(rawFiles), 'flow-build.json'].sort((a, b) => a.localeCompare(b)),
  };

  rawFiles['flow-build.json'] = `${JSON.stringify(buildMetadata, null, 2)}\n`;

  const sortedFiles: Record<string, string> = {};
  for (const key of Object.keys(rawFiles).sort((a, b) => a.localeCompare(b))) {
    sortedFiles[key] = rawFiles[key];
  }

  return {
    projectName: normalizedProjectName,
    hardware,
    entrypoint,
    files: sortedFiles,
    dependencies: deps,
    toolchain: profile.toolchain,
  };
}
