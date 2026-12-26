import type { GraphNodeData, GraphEdgeData } from '../api/types';
import type { ProgramNode } from '../ast/ast';
import { GeneratedCode, Connection, resolveBackendForTarget } from '../backend';

export type CodeGeneratorOutput = GeneratedCode;
export type { Connection };

/**
 * @deprecated Legacy backward-compatibility shim around `resolveBackendForTarget('arduino_uno')`.
 * New code should invoke `compile()` from `lib/compiler/api/compile` or resolve backends directly.
 */
export class ArduinoUnoGenerator {
  public generate(
    program: ProgramNode,
    schemaNodes: GraphNodeData[] = [],
    schemaEdges: GraphEdgeData[] = []
  ): CodeGeneratorOutput {
    const backend = resolveBackendForTarget('arduino_uno');
    return backend.generate(program, {
      targetId: 'arduino_uno',
      boardId: 'arduino_uno',
      schemaNodes,
      schemaEdges,
    });
  }
}
