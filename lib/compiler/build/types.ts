import type { ResolvedHardwareContract } from '../api/types';
import type { ResolvedDependencies } from '../dependencies/types';

export interface ProjectBuildToolchain {
  framework: string;
  compiler: string;
  uploadProtocol?: string;
}

export interface ProjectBuildManifest {
  projectName: string;
  hardware: ResolvedHardwareContract;
  entrypoint: string;
  files: Record<string, string>; // main sketch, headers, platformio.ini / sketch.yaml
  dependencies: ResolvedDependencies;
  toolchain: ProjectBuildToolchain;
}
