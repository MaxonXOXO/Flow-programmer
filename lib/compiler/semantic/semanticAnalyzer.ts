import {
  ProgramNode,
  ExpressionNode,
  FunctionDeclarationNode,
  ProgramStatementNode,
  PeripheralOpNode,
} from '../ast/ast';
import {
  SymbolTable,
  VariableSymbol,
  FunctionSymbol,
} from '../symbols/symbolTable';
import { getBoard, pinSupports } from '../../registry/boards';
import type { ResolvedHardwareContract } from '../api/types';
import type { CompilerDiagnostic, DiagnosticSource, DiagnosticStage } from '../diagnostics/types';

export interface ValidationError {
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
  code?: string;
  stage?: DiagnosticStage;
  source?: DiagnosticSource;
  hint?: string;
}

const STANDARD_HARDWARE_CONSTANTS = new Set<string>([
  'HIGH',
  'LOW',
  'INPUT',
  'OUTPUT',
  'INPUT_PULLUP',
  'LED_BUILTIN',
  'true',
  'false',
  'NULL',
  'nullptr',
  'Serial',
  'Wire',
  'SPI',
]);

export class SemanticAnalyzer {
  private errors: ValidationError[] = [];
  private currentFunction: FunctionDeclarationNode | null = null;
  private hasReturnStatement = false;
  private activeBoardId?: string;
  private activeBoardName?: string;

  public analyze(
    program: ProgramNode,
    globalScope: SymbolTable,
    hardwareOrBoardId?: ResolvedHardwareContract | string
  ): ValidationError[] {
    this.errors = [];
    this.currentFunction = null;
    this.hasReturnStatement = false;

    const requestedBoardId =
      typeof hardwareOrBoardId === 'string'
        ? hardwareOrBoardId.trim() || undefined
        : hardwareOrBoardId?.boardId?.trim() || undefined;

    if (requestedBoardId) {
      const board = getBoard(requestedBoardId);
      if (!board) {
        this.activeBoardId = undefined;
        this.activeBoardName = undefined;
        this.pushDiagnostic(
          'error',
          'HARDWARE_BOARD_UNKNOWN',
          `Unknown board "${requestedBoardId}" supplied to semantic analyzer; pin capability checks cannot proceed.`
        );
      } else {
        this.activeBoardId = board.id;
        this.activeBoardName = board.name;
      }
    } else {
      this.activeBoardId = undefined;
      this.activeBoardName = undefined;
    }

    // Register standard library functions first
    this.registerStandardLibrary(globalScope);

    // First pass: Register all function declarations in the global scope
    program.body.forEach(stmt => {
      if (stmt.kind === 'FunctionDeclaration') {
        const fnSymbol: FunctionSymbol = {
          kind: 'function',
          name: stmt.name,
          returnType: stmt.returnType,
          parameters: stmt.params,
          nodeId: stmt.nodeId,
        };
        const success = globalScope.define(fnSymbol);
        if (!success) {
          this.pushDiagnostic(
            'error',
            'SEMANTIC_DUPLICATE_FUNCTION',
            `Duplicate declaration: Function "${stmt.name}" is already defined.`,
            stmt.nodeId
          );
        }
      }
    });

    // Second pass: Validate statements & expressions
    program.body.forEach(stmt => {
      this.validateStatement(stmt, globalScope);
    });

    return this.errors;
  }

  public analyzeDiagnostics(
    program: ProgramNode,
    globalScope: SymbolTable,
    hardwareOrBoardId?: ResolvedHardwareContract | string
  ): CompilerDiagnostic[] {
    return this.analyze(program, globalScope, hardwareOrBoardId).map(err => ({
      code: err.code || 'SEMANTIC_VALIDATION_ERROR',
      severity: err.severity,
      stage: err.stage || 'semantic',
      message: err.message,
      ...(err.source ? { source: err.source } : err.nodeId ? { source: { nodeId: err.nodeId } } : {}),
      ...(err.hint ? { hint: err.hint } : {}),
    }));
  }

  private pushDiagnostic(
    severity: 'error' | 'warning',
    code: string,
    message: string,
    nodeId?: string,
    source?: DiagnosticSource
  ) {
    this.errors.push({
      severity,
      code,
      stage: 'semantic',
      message,
      ...(nodeId ? { nodeId } : {}),
      ...(source ? { source } : nodeId ? { source: { nodeId } } : {}),
    });
  }

  private registerStandardLibrary(scope: SymbolTable) {
    const stdFns: FunctionSymbol[] = [
      {
        kind: 'function',
        name: 'Serial.println',
        returnType: 'void',
        parameters: [{ name: 'val', dataType: 'any' }],
      },
      {
        kind: 'function',
        name: 'Serial.print',
        returnType: 'void',
        parameters: [{ name: 'val', dataType: 'any' }],
      },
      {
        kind: 'function',
        name: 'Serial.parseInt',
        returnType: 'int',
        parameters: [],
      },
      {
        kind: 'function',
        name: 'delay',
        returnType: 'void',
        parameters: [{ name: 'ms', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'delayMicroseconds',
        returnType: 'void',
        parameters: [{ name: 'us', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'pinMode',
        returnType: 'void',
        parameters: [{ name: 'pin', dataType: 'int' }, { name: 'mode', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'digitalWrite',
        returnType: 'void',
        parameters: [{ name: 'pin', dataType: 'int' }, { name: 'value', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'digitalRead',
        returnType: 'int',
        parameters: [{ name: 'pin', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'analogRead',
        returnType: 'int',
        parameters: [{ name: 'pin', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'analogWrite',
        returnType: 'void',
        parameters: [{ name: 'pin', dataType: 'int' }, { name: 'value', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'pulseIn',
        returnType: 'unsigned long',
        parameters: [{ name: 'pin', dataType: 'int' }, { name: 'value', dataType: 'int' }],
      },
      {
        kind: 'function',
        name: 'tone',
        returnType: 'void',
        parameters: [
          { name: 'pin', dataType: 'int' },
          { name: 'frequency', dataType: 'int' },
        ],
      },
      {
        kind: 'function',
        name: 'noTone',
        returnType: 'void',
        parameters: [{ name: 'pin', dataType: 'int' }],
      },
    ];

    stdFns.forEach(fn => scope.define(fn));
  }

  private validateStatement(stmt: ProgramStatementNode, scope: SymbolTable) {
    if (!stmt) return;

    switch (stmt.kind) {
      case 'BlockStatement': {
        const blockScope = new SymbolTable(scope, scope.scopeType);
        stmt.body.forEach(s => this.validateStatement(s, blockScope));
        break;
      }

      case 'FunctionDeclaration': {
        const funcScope = new SymbolTable(scope, 'function');
        this.currentFunction = stmt;
        this.hasReturnStatement = false;

        // Register parameters in function scope
        stmt.params.forEach(param => {
          funcScope.define({
            kind: 'variable',
            name: param.name,
            type: param.dataType,
            scope: 'function',
            nodeId: stmt.nodeId,
          });
        });

        // Validate body
        stmt.body.body.forEach(s => this.validateStatement(s, funcScope));

        // Validate return path if not void
        if (stmt.returnType !== 'void' && !this.hasReturnStatement) {
          this.pushDiagnostic(
            'error',
            'SEMANTIC_MISSING_RETURN',
            `Missing return value for non-void function "${stmt.name}"`,
            stmt.nodeId
          );
        }

        this.currentFunction = null;
        break;
      }

      case 'VariableDeclaration': {
        const varSymbol: VariableSymbol = {
          kind: 'variable',
          name: stmt.name,
          type: stmt.varType,
          scope: scope.scopeType,
          nodeId: stmt.nodeId,
        };
        const existingLocal = scope.lookupLocal(stmt.name);
        if (existingLocal) {
          if (!(stmt.autoDeclare && existingLocal.kind === 'variable')) {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_REDECLARATION',
              `Redeclaration Error: Variable "${stmt.name}" is already defined in this scope.`,
              stmt.nodeId
            );
          }
        } else {
          scope.define(varSymbol);
        }
        this.validateExpression(stmt.value, scope);
        if (stmt.value && stmt.value.kind === 'CallExpression') {
          const fnSymbol = scope.lookup(stmt.value.callee);
          if (fnSymbol && fnSymbol.kind === 'function' && fnSymbol.returnType === 'void') {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_VOID_ASSIGNMENT',
              `Cannot assign void function result`,
              stmt.nodeId
            );
          }
        }
        break;
      }

      case 'Assignment': {
        const symbol = scope.lookup(stmt.name);
        if (!symbol) {
          this.pushDiagnostic(
            'error',
            'SEMANTIC_UNDEFINED_VARIABLE',
            `Undefined variable: ${stmt.name}`,
            stmt.nodeId
          );
        } else if (symbol.kind !== 'variable') {
          this.pushDiagnostic(
            'error',
            'SEMANTIC_INVALID_ASSIGNMENT',
            `Cannot assign to non-variable "${stmt.name}".`,
            stmt.nodeId
          );
        }
        this.validateExpression(stmt.value, scope);
        if (stmt.value && stmt.value.kind === 'CallExpression') {
          const fnSymbol = scope.lookup(stmt.value.callee);
          if (fnSymbol && fnSymbol.kind === 'function' && fnSymbol.returnType === 'void') {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_VOID_ASSIGNMENT',
              `Cannot assign void function result`,
              stmt.nodeId
            );
          }
        }
        break;
      }

      case 'PeripheralOp': {
        const opStmt = stmt as PeripheralOpNode;
        opStmt.arguments.forEach(arg => this.validateExpression(arg, scope));
        if (opStmt.assignTo) {
          const existing = scope.lookup(opStmt.assignTo);
          if (!existing) {
            scope.define({
              kind: 'variable',
              name: opStmt.assignTo,
              type: opStmt.varType || 'float',
              scope: scope.scopeType,
              nodeId: opStmt.nodeId,
            });
          } else if (existing.kind !== 'variable') {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_INVALID_ASSIGNMENT',
              `Cannot assign peripheral operation result to non-variable "${opStmt.assignTo}".`,
              opStmt.nodeId,
              { nodeId: opStmt.nodeId, packageId: opStmt.packageId }
            );
          }
        }
        break;
      }

      case 'IfStatement':
        this.validateExpression(stmt.condition, scope);
        this.validateStatement(stmt.consequent, scope);
        if (stmt.alternate) {
          this.validateStatement(stmt.alternate, scope);
        }
        break;

      case 'ForLoop': {
        const loopScope = new SymbolTable(scope, 'loop');

        this.validateStatement(stmt.init, loopScope);
        this.validateExpression(stmt.condition, loopScope);

        if (stmt.update.kind === 'Assignment') {
          this.validateStatement(stmt.update, loopScope);
        } else {
          this.validateExpression(stmt.update, loopScope);
        }

        this.validateStatement(stmt.body, loopScope);
        break;
      }

      case 'ReturnStatement': {
        this.hasReturnStatement = true;
        if (this.currentFunction) {
          const expectedType = this.currentFunction.returnType;
          if (expectedType === 'void') {
            if (stmt.value) {
              this.pushDiagnostic(
                'error',
                'SEMANTIC_VOID_RETURN_VALUE',
                `Void function "${this.currentFunction.name}" should not return a value.`,
                stmt.nodeId
              );
            }
          } else {
            if (!stmt.value) {
              this.pushDiagnostic(
                'error',
                'SEMANTIC_MISSING_RETURN_VALUE',
                `Missing return value for non-void function "${this.currentFunction.name}"`,
                stmt.nodeId
              );
            } else {
              this.validateExpression(stmt.value, scope);
            }
          }
        } else if (stmt.value) {
          this.validateExpression(stmt.value, scope);
        }
        break;
      }

      case 'ExpressionStatement':
        this.validateExpression(stmt.expression, scope, stmt.nodeId);
        break;
    }
  }

  private validateExpression(expr: ExpressionNode, scope: SymbolTable, fallbackNodeId?: string) {
    if (!expr) return;
    const effectiveNodeId = expr.nodeId ?? fallbackNodeId;

    switch (expr.kind) {
      case 'Literal':
        break;

      case 'Identifier': {
        const symbol = scope.lookup(expr.name);
        if (!symbol) {
          const isBuiltInConstant = STANDARD_HARDWARE_CONSTANTS.has(expr.name);
          const isActiveBoardPin = Boolean(
            this.activeBoardId && this.resolveBoardPinId(this.activeBoardId, expr.name)
          );
          if (!isBuiltInConstant && !isActiveBoardPin) {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_UNDEFINED_VARIABLE',
              `Undefined variable: ${expr.name}`,
              effectiveNodeId
            );
          }
        }
        break;
      }

      case 'BinaryExpression':
        this.validateExpression(expr.left, scope, effectiveNodeId);
        this.validateExpression(expr.right, scope, effectiveNodeId);
        break;

      case 'UnaryExpression':
        this.validateExpression(expr.argument, scope, effectiveNodeId);
        break;

      case 'CallExpression': {
        const symbol = scope.lookup(expr.callee);
        if (!symbol) {
          // Check standard API exceptions (like apiMock)
          if (expr.callee !== 'apiMock') {
            // Check if it is a hardware member function (e.g. dht.readTemperature)
            const parts = expr.callee.split('.');
            const hardwareSymbol = parts.length > 1 ? scope.lookup(parts[0]) : null;

            if (!hardwareSymbol || hardwareSymbol.kind !== 'hardware') {
              this.pushDiagnostic(
                'error',
                'SEMANTIC_UNDEFINED_FUNCTION',
                `Undefined Function: Call to undefined function "${expr.callee}()".`,
                effectiveNodeId
              );
            }
          }
        } else if (symbol.kind === 'function') {
          const expectedCount = symbol.parameters.length;
          const receivedCount = expr.arguments.length;

          const isSerialPrint = symbol.name === 'Serial.print' || symbol.name === 'Serial.println';
          const isTone = symbol.name === 'tone';
          if (isTone) {
            if (receivedCount < 2 || receivedCount > 3) {
              this.pushDiagnostic(
                'error',
                'SEMANTIC_ARGUMENT_COUNT_MISMATCH',
                `Function tone expects 2 or 3 arguments but received ${receivedCount}`,
                effectiveNodeId
              );
            }
          } else if (!isSerialPrint && expectedCount !== receivedCount) {
            this.pushDiagnostic(
              'error',
              'SEMANTIC_ARGUMENT_COUNT_MISMATCH',
              `Function ${symbol.name} expects ${expectedCount} arguments but received ${receivedCount}`,
              effectiveNodeId
            );
          }
        }

        // Validate arguments
        expr.arguments.forEach(arg => this.validateExpression(arg, scope, effectiveNodeId));

        // Target-aware pin capability validation (only when an active board is resolved)
        if (this.activeBoardId && expr.arguments.length >= 1) {
          const pinName = this.extractPinName(expr.arguments[0]);
          if (pinName) {
            this.validateCallPinCapability(expr.callee, pinName, effectiveNodeId);
          }
        }
        break;
      }
    }
  }

  private validateCallPinCapability(callee: string, rawPinName: string, nodeId?: string) {
    if (!this.activeBoardId) return;
    const boardId = this.activeBoardId;
    const boardLabel = this.activeBoardName || boardId;
    const resolvedPin = this.resolveBoardPinId(boardId, rawPinName);

    if (callee === 'analogRead') {
      if (!resolvedPin || (!pinSupports(boardId, resolvedPin, 'analog') && !pinSupports(boardId, resolvedPin, 'analog_in'))) {
        this.pushDiagnostic(
          'error',
          'SEMANTIC_PIN_NO_ANALOG',
          `Pin ${rawPinName} does not support analog input on ${boardLabel}`,
          nodeId,
          { nodeId, pinId: rawPinName }
        );
      }
    } else if (callee === 'analogWrite') {
      if (!resolvedPin || (!pinSupports(boardId, resolvedPin, 'pwm') && !pinSupports(boardId, resolvedPin, 'dac'))) {
        this.pushDiagnostic(
          'error',
          'SEMANTIC_PIN_NO_PWM',
          `Pin ${rawPinName} does not support PWM capability on ${boardLabel}`,
          nodeId,
          { nodeId, pinId: rawPinName }
        );
      }
    } else if (callee === 'digitalWrite' || callee === 'tone' || callee === 'noTone') {
      if (!resolvedPin || !pinSupports(boardId, resolvedPin, 'digital_out')) {
        this.pushDiagnostic(
          'error',
          'SEMANTIC_PIN_NO_DIGITAL_OUTPUT',
          `Pin ${rawPinName} does not support digital output capability on ${boardLabel}`,
          nodeId,
          { nodeId, pinId: rawPinName }
        );
      }
    } else if (callee === 'digitalRead' || callee === 'pulseIn') {
      if (!resolvedPin || !pinSupports(boardId, resolvedPin, 'digital_in')) {
        this.pushDiagnostic(
          'error',
          'SEMANTIC_PIN_NO_DIGITAL_INPUT',
          `Pin ${rawPinName} does not support digital input capability on ${boardLabel}`,
          nodeId,
          { nodeId, pinId: rawPinName }
        );
      }
    }
  }

  private resolveBoardPinId(boardId: string, rawPinName: string): string | undefined {
    const board = getBoard(boardId);
    if (!board) return undefined;
    const trimmed = rawPinName.trim();
    if (!trimmed) return undefined;

    if (board.pins[trimmed]) return trimmed;

    if (/^\d+$/.test(trimmed)) {
      const candidates = [`D${trimmed}`, `GPIO${trimmed}`, `GP${trimmed}`, `IO${trimmed}`];
      for (const candidate of candidates) {
        if (board.pins[candidate]) {
          return candidate;
        }
      }
    }

    const upper = trimmed.toUpperCase();
    for (const key of Object.keys(board.pins)) {
      if (key.toUpperCase() === upper) {
        return key;
      }
    }

    return undefined;
  }

  private extractPinName(expr: ExpressionNode): string | null {
    if (!expr) return null;
    if (expr.kind === 'Literal') {
      return String(expr.value);
    }
    if (expr.kind === 'Identifier') {
      return expr.name;
    }
    return null;
  }
}
